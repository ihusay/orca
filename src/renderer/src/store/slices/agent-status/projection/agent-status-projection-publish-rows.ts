import type { AppState } from '../../../types'
import type { DashboardAgentRow } from '@/lib/agent-status/presentation/dashboard-agent-row'
import type { AgentStatusEntry } from '#shared/agent-status/contracts/agent-status-types'
import { compareWorktreeAgentRows } from '@/store/slices/agent-status/projection/worktree-agent-row-order'
import { placeEvictionCandidate } from './agent-status-projection-capacity'
import { agentTypeToIconAgent } from '#shared/agent-status/presentation/agent-type-icon-agent'
import { structuralValuesEqualIgnoringUndefined as equal } from '#shared/collections/structural-value-equality'
import { parsePaneKey } from '#shared/workspace-layout/stable-pane-id'
import { EMPTY_KEYS, type PreparedRow } from './agent-status-projection-types'
import type { AgentStatusProjectionState } from './agent-status-projection-state'
import type { ProjectionTopology } from './agent-status-projection-topology'
import type { ProjectionRows } from './agent-status-projection-rows'
import { moveKey, noteRowChange } from './agent-status-projection-row-indexes'
import { agentRowEntriesEqual } from '@/store/slices/agent-status/projection/worktree-agent-live-index-patch'

function hasPaneKey(rows: readonly { paneKey: string }[], targetKey: string): boolean {
  for (let i = 0; i < rows.length; i += 1) {
    if (rows[i].paneKey === targetKey) {
      return true
    }
  }
  return false
}

function setOrDelete<Value>(
  map: Map<string, Value>,
  key: string,
  value: Value | null | undefined
): void {
  if (value) {
    map.set(key, value)
  } else {
    map.delete(key)
  }
}

/** Drops the rows this source no longer shows, or shows in another workspace. */
function removeStaleRows(
  data: AgentStatusProjectionState,
  key: string,
  next: PreparedRow,
  arrange: Set<string>
): void {
  const owner = data.ownerForSource.get(key)
  for (const rowKey of data.rowsForSource.get(key) ?? EMPTY_KEYS) {
    if (owner === next.worktreeId && hasPaneKey(next.rows, rowKey)) {
      continue
    }
    if (owner) {
      data.getBucket(owner).keys.delete(rowKey)
      noteRowChange(data, owner, rowKey)
      arrange.add(owner)
    }
    data.rows.delete(rowKey)
  }
}

/** Whether the row may sort or nest differently than the one it replaces. */
function movesInArrangement(prior: DashboardAgentRow, row: DashboardAgentRow): boolean {
  const before = prior.entry
  const after = row.entry
  return (
    compareWorktreeAgentRows(prior, row) !== 0 ||
    before.orchestration?.parentPaneKey !== after.orchestration?.parentPaneKey ||
    before.orchestration?.restoredParentPaneKey !== after.orchestration?.restoredParentPaneKey ||
    before.terminalHandle !== after.terminalHandle ||
    before.orchestration?.parentTerminalHandle !== after.orchestration?.parentTerminalHandle ||
    before.orchestration?.coordinatorHandle !== after.orchestration?.coordinatorHandle
  )
}

function publishRow(
  data: AgentStatusProjectionState,
  worktreeId: string,
  row: DashboardAgentRow,
  arrange: Set<string>
): void {
  const { keys } = data.getBucket(worktreeId)
  const prior = data.rows.get(row.paneKey)
  if (!keys.has(row.paneKey) || !prior || movesInArrangement(prior, row)) {
    arrange.add(worktreeId)
  }
  keys.add(row.paneKey)
  if (
    !prior ||
    !agentRowEntriesEqual(prior.entry, row.entry) ||
    !equal(prior, { ...row, entry: prior.entry, lineage: prior.lineage, crew: prior.crew })
  ) {
    data.rows.set(
      row.paneKey,
      prior?.lineage || prior?.crew ? { ...row, lineage: prior.lineage, crew: prior.crew } : row
    )
    noteRowChange(data, worktreeId, row.paneKey)
  }
}

function publishRowOwner(data: AgentStatusProjectionState, key: string, next: PreparedRow): void {
  const hadOwner = data.ownerForSource.has(key)
  const owner = next.rows.length ? next.worktreeId : undefined
  setOrDelete(data.ownerForSource, key, owner)
  if (owner) {
    const rowKeys: string[] = []
    for (let i = 0; i < next.rows.length; i += 1) {
      rowKeys.push(next.rows[i].paneKey)
    }
    data.rowsForSource.set(key, rowKeys)
  } else {
    data.rowsForSource.delete(key)
  }
  if (hadOwner !== Boolean(owner)) {
    data.rowOwnersRevision++
  }
}

function publishMobileOwner(
  data: AgentStatusProjectionState,
  key: string,
  owner: string | undefined,
  accepted: boolean
): void {
  const previous = data.mobileOwners.get(key)
  if (previous !== owner) {
    moveKey(data.mobileKeys, key, previous, owner)
    setOrDelete(data.mobileOwners, key, owner)
  }
  if (previous !== owner || accepted) {
    for (const worktreeId of [previous, owner]) {
      if (worktreeId) {
        data.mobileOutputs.delete(worktreeId)
      }
    }
  }
}

function publishTerminalHandle(
  data: AgentStatusProjectionState,
  key: string,
  handle: string | undefined
): void {
  const previous = data.handleByKey.get(key)
  if (previous !== handle) {
    moveKey(data.keysByHandle, key, previous, handle)
    setOrDelete(data.handleByKey, key, handle)
  }
}

function publishAcceptedTab(
  data: AgentStatusProjectionState,
  key: string,
  tabId: string | undefined
): void {
  moveKey(data.acceptedByTab, key, data.acceptedTabByKey.get(key), tabId)
  setOrDelete(data.acceptedTabByKey, key, tabId)
}

/** Finished rows whose tab is gone, filed under the workspace they ran in. */
function publishOrphanOwner(
  data: AgentStatusProjectionState,
  key: string,
  owner: string | undefined
): void {
  // Removed before it is added again: a refreshed orphan goes last in its workspace.
  moveKey(data.orphansByOwner, key, data.orphanOwners.get(key), undefined)
  data.orphanOwners.delete(key)
  if (owner) {
    moveKey(data.orphansByOwner, key, undefined, owner)
    data.orphanOwners.set(key, owner)
  }
}

/** Keeps an accepted row's arrival rank until it moves or goes. */
function publishRank(
  data: AgentStatusProjectionState,
  key: string,
  accepted: boolean,
  moved: boolean
): void {
  if (moved || !accepted) {
    data.ranks.delete(key)
  }
  if (accepted && !data.ranks.has(key)) {
    data.ranks.set(key, data.nextRank++)
  }
}

function publishEvictionCandidate(
  data: AgentStatusProjectionState,
  key: string,
  spec: PreparedRow['candidate'],
  now: number
): void {
  const candidate = spec ? { ...spec, rank: data.ranks.get(key) ?? 0 } : null
  setOrDelete(data.candidates, key, candidate)
  placeEvictionCandidate(
    {
      dead: data.deadCandidates,
      fresh: data.freshCandidates,
      liveDone: data.liveDoneCandidates,
      expiries: data.candidateExpiries
    },
    key,
    candidate,
    now
  )
}

function publishIcon(
  data: AgentStatusProjectionState,
  key: string,
  entry: AgentStatusEntry | undefined,
  moved: boolean
): void {
  const prior = data.icons.get(key)
  const agent = agentTypeToIconAgent(entry?.agentType)
  const parsed = parsePaneKey(key)
  const icon =
    agent && entry && parsed
      ? {
          tabId: parsed.tabId,
          done: entry.state === 'done',
          pane: { leafId: parsed.leafId, agent }
        }
      : undefined
  if (!moved && equal(prior, icon)) {
    return
  }
  if (prior) {
    data.replaceIcon(key, prior, false)
  }
  setOrDelete(data.icons, key, icon)
  if (icon) {
    data.replaceIcon(key, icon, true)
  }
}

export function publishProjectionRows(
  data: AgentStatusProjectionState,
  state: AppState,
  topology: ProjectionTopology,
  rows: ProjectionRows
): { arrange: Set<string>; cleanup: Set<string> } {
  const { moved, acceptedKeys, now, ownerOf } = topology
  const arrange = new Set<string>()
  const cleanup = new Set<string>()
  for (const [key, next] of rows.prepared) {
    const { worktreeId, tabId } = next
    for (const touched of [
      data.contributions.get(key)?.worktreeId,
      next.contribution?.worktreeId,
      data.ownerForSource.get(key),
      worktreeId
    ]) {
      if (touched) {
        cleanup.add(touched)
      }
    }
    data.replaceContribution(key, next.contribution)
    removeStaleRows(data, key, next, arrange)
    if (worktreeId) {
      for (const row of next.rows) {
        publishRow(data, worktreeId, row, arrange)
      }
    }
    publishRowOwner(data, key, next)

    const entry = state.agentStatusByPaneKey.get(key)
    const isMobileSource = state.agentStatusByPaneKey.has(key) && tabId && data.tabs.has(tabId)
    publishMobileOwner(
      data,
      key,
      isMobileSource ? data.tabWorktrees.get(tabId) : undefined,
      acceptedKeys.has(key)
    )
    publishTerminalHandle(data, key, entry?.terminalHandle)
    const isOrphan = entry?.state === 'done' && tabId && !ownerOf(tabId)
    publishOrphanOwner(data, key, isOrphan ? entry.worktreeId : undefined)
    publishAcceptedTab(data, key, entry ? tabId : undefined)
    publishRank(data, key, entry !== undefined, moved.has(key))
    publishEvictionCandidate(data, key, next.candidate, now)
    publishIcon(data, key, entry, moved.has(key))
  }
  return { arrange, cleanup }
}

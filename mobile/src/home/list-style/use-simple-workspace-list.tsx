import { useCallback, type ReactElement } from 'react'
import { RowBoundary } from '../../components/feedback/RowBoundary'
import { FoldFooter, FoldRow } from '../../components/list/section-fold'
import { useHostListFolds } from '../../host-screen/workspace-list/host-list-fold'
import { HostWorkspaceRow } from '../../host-screen/workspace-list/host-workspace-row'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import type { MobileLineageScope } from '../../worktree/agent-lineage/mobile-workspace-lineage'
import { rowWithoutLiveState } from '../../worktree/row-presentation/row-without-live-state'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import {
  getWorktreeDotStatus,
  hasWorktreeAgentState
} from '../../worktree/workspace-list/workspace-list-ordering'
import type {
  Section,
  WorkspaceListItem,
  Worktree
} from '../../worktree/workspace-list/workspace-list-types'
import { SimpleSectionBlock } from './SimpleSectionHeading'
import { isLastLineageChild } from './simple-workspace-fold'
import { homeSessionsOpenKey, useHomeWorkspaceActs } from './use-home-workspace-acts'
import { useLineageFolds } from './use-lineage-folds'
import {
  useChildrenNeedingYou,
  useCombinedFoldPhase,
  useInactiveFolds
} from './use-simple-workspace-parts'

const childKey = (computer: string | undefined, worktreeId: string) =>
  `${computer ?? ''}\u0000${worktreeId}`

// Home scopes listed rows' ids with their computer ("id\0host"); the rows it draws carry the wire id.
function unscoped(id: string, computer: string | undefined): string {
  const suffix = `\u0000${computer ?? ''}`
  return computer && id.endsWith(suffix) ? id.slice(0, -suffix.length) : id
}

const asListed = (row: Worktree): Worktree => row

/** Home's Workspaces in the computer page's rows: project headings, a row per workspace that opens to its
 *  sessions, and older rows folded. */
export function useSimpleWorkspaceList(props: {
  sections: readonly Section[]
  allRows: readonly Worktree[]
  lineageScopeOf: (row: Worktree) => MobileLineageScope | undefined
  collapsedGroups: ReadonlySet<string>
  openSessions: ReadonlySet<string>
  searching: boolean
  computerOf: (row: Worktree) => string | undefined
  computerTitle: (row: Worktree) => string | null
  /** Its computer isn't answering: dimmed, with no state or menu. */
  isAway: (row: Worktree) => boolean
  /** Project headings already name each row's project, except a child from another one. */
  groupByRepo: boolean
  onOpen: (row: Worktree, computerId?: string, paneKey?: string) => void
  onOpenMenu: (row: Worktree, computerId?: string) => void
  onToggleCollapsed: (key: string) => void
  onToggleLineage: (item: WorkspaceListItem) => void
  repoColorOf?: (row: Worktree) => string | undefined
  /** Bot rows keep their own drawing. */
  renderBotItem: (info: { item: WorkspaceListItem }) => ReactElement
}) {
  const { searching, collapsedGroups, openSessions, computerOf } = props
  const reduced = useReduceMotion()
  const keyOf = useCallback(
    (item: WorkspaceListItem) =>
      childKey(computerOf(item.row), item.view.sectionListKey ?? getWorktreeRowIdentity(item.row)),
    [computerOf]
  )
  // Listed rows carry scoped ids, drawn rows wire ids; both key to the same computer, host and workspace.
  const attentionKeyOf = useCallback(
    (row: Worktree) => {
      const computer = computerOf(row)
      return `${childKey(computer, unscoped(row.worktreeId, computer))}\u0000${row.hostId ?? ''}`
    },
    [computerOf]
  )
  const childrenNeedingYou = useChildrenNeedingYou(
    props.allRows,
    attentionKeyOf,
    props.lineageScopeOf
  )
  const holdsAttention = useCallback(
    ({ row }: WorkspaceListItem) => (childrenNeedingYou.get(attentionKeyOf(row)) ?? 0) > 0,
    [childrenNeedingYou, attentionKeyOf]
  )
  const inactive = useInactiveFolds(props.sections, !searching, holdsAttention, reduced)
  const folds = useHostListFolds({
    sections: inactive.sections,
    collapsedGroups,
    toggleCollapsed: props.onToggleCollapsed,
    reduced
  })
  const { toggle: toggleCollapsed, phaseOf: sectionPhaseOf } = folds
  const lineage = useLineageFolds({
    sections: folds.sections,
    onToggle: props.onToggleLineage,
    keyOf,
    reduced
  })
  const firstKey = lineage.sections[0]?.key

  const renderSectionHeader = useCallback(
    ({ section }: { section: Section }) => {
      const collapseKey = section.collapseKey ?? section.key
      return (
        <SimpleSectionBlock
          section={section}
          first={section.key === firstKey}
          collapsed={searching ? false : collapsedGroups.has(collapseKey)}
          onToggle={searching ? undefined : () => toggleCollapsed(collapseKey)}
        />
      )
    },
    [collapsedGroups, searching, toggleCollapsed, firstKey]
  )

  const { renderFooter } = inactive
  const renderSectionFooter = useCallback(
    ({ section }: { section: Section }) => (
      <FoldFooter phase={sectionPhaseOf(section, 0)} reduced={reduced}>
        {renderFooter(section)}
      </FoldFooter>
    ),
    [renderFooter, sectionPhaseOf, reduced]
  )

  const { computerTitle, isAway, renderBotItem, groupByRepo, repoColorOf } = props
  const { actsByComputer, rowsMoved, justMoved } = useHomeWorkspaceActs(props)
  const { toggle: toggleLineage } = lineage
  const rowPhaseOf = useCombinedFoldPhase(lineage.phaseOf, inactive.phaseOf)
  const phaseFor = useCombinedFoldPhase(sectionPhaseOf, rowPhaseOf)
  const renderItem = useCallback(
    (info: { item: WorkspaceListItem; index: number; section: Section }) => {
      const { row, view } = info.item
      if (view.botFacts || view.botChatLine || view.botWorkspace) {
        return (
          <FoldRow phase={sectionPhaseOf(info.section, info.index)} reduced={reduced}>
            <RowBoundary of={[info.item]}>{renderBotItem(info)}</RowBoundary>
          </FoldRow>
        )
      }
      const away = isAway(row)
      const computer = computerOf(row)
      const acts = actsByComputer.get(computer ?? '')
      if (!acts) {
        return null
      }
      const named = computerTitle(row) ? view : { ...view, hostContextLabel: undefined }
      return (
        <FoldRow phase={phaseFor(info.section, info.index)} reduced={reduced}>
          <RowBoundary of={[info.item]}>
            <HostWorkspaceRow
              item={row}
              computerId={computer}
              drawnRow={away ? rowWithoutLiveState : asListed}
              view={away ? { ...named, dimmed: true } : named}
              status={!away && hasWorktreeAgentState(row) ? getWorktreeDotStatus(row) : null}
              statusLive={!away}
              ground="groupedPage"
              showsTime
              reduced={reduced}
              sessionsOpen={openSessions.has(homeSessionsOpenKey(row, computer))}
              hideProject={groupByRepo && !view.showProjectName}
              repoColor={repoColorOf?.(row)}
              childrenNeedingYou={away ? 0 : (childrenNeedingYou.get(attentionKeyOf(row)) ?? 0)}
              lastChild={isLastLineageChild(info.section.data, info.index)}
              onPress={acts.open}
              onLongPress={away ? undefined : acts.openMenu}
              onToggleSessions={acts.toggleSessions}
              onRowsMoved={rowsMoved}
              justMoved={justMoved}
              onToggleLineage={searching ? undefined : toggleLineage}
            />
          </RowBoundary>
        </FoldRow>
      )
    },
    [
      renderBotItem,
      computerTitle,
      isAway,
      groupByRepo,
      repoColorOf,
      childrenNeedingYou,
      attentionKeyOf,
      computerOf,
      openSessions,
      actsByComputer,
      rowsMoved,
      justMoved,
      searching,
      toggleLineage,
      phaseFor,
      sectionPhaseOf,
      reduced
    ]
  )

  return { sections: lineage.sections, renderItem, renderSectionHeader, renderSectionFooter }
}

// Hand desktop-only editors and browser tabs to server main before gating frame drawing; server-only frames would otherwise drop them.
// Restored editors still named by their pre-server owner are re-owned first: frames name the server's file by its own id and would drop the window's draft.

import {
  desktopOnlyBrowserHandovers,
  type DesktopTabHandover
} from './server-layout-browser-handover'
import { PrioritySemaphore } from '#shared/concurrency/priority-semaphore'
import { readBrowserClientHostId } from '../../browser/client-hosting/browser-client-host-identity'
import type { AppState } from '@/store/types'
import { editorTabContent } from '@/store/slices/editor/tabs/editor-tab-open-through-layout-owner'
import { isEditorTabContentType } from '@/store/slices/editor/tabs/editor-tab-content-type'
import { isRowlessEditorView } from '#shared/workspace-layout/published-layout/session-tabs-rowless-tabs'
import type { PublishedWorkspaceLayout } from '#shared/workspace-layout/published-layout/workspace-layout-published'
import type { LayoutApplyReply } from '#shared/workspace-layout/workspace-layout-command-types'
import { sendToServerMain, type WindowLayoutCommand } from '../commands/layout-apply-send'
import { serverEditorOpen } from './server-layout-apply'
import { closeWebRuntimeSessionTab } from '../../web-session-tabs-sync/actions/web-runtime-session-tab-lifecycle'
import type { OpenFile } from '@/store/slices/editor/types/open-file'
import type { RuntimeWorkspaceFileRoute } from '@/lib/files/access/runtime-workspace-file-route'
import { unsavedTextOfTab } from './held-draft-entries'
import { restoredEditorReowns } from './server-layout-restored-editors'
import { migrateRestoredEditorFileOwner } from '@/lib/editor/file-operations/migrate-restored-editor-file-owner'

type EditorOpen = Extract<WindowLayoutCommand, { type: 'openEditorTab' }>
type HandedOver = Pick<DesktopTabHandover, 'tabId' | 'entityId' | 'closesByLayout'> & {
  /** Its open got no answer: the server may hold the tab or not. */
  uncertain?: true
}
/** `unanswered`: the close may not have arrived. */
type ServerClose = 'closed' | 'refused' | 'unanswered'

/** Sends each command once the one before was applied; answers with the first refusal, else the last reply. */
function sendInOrder(
  environmentId: string,
  key: string,
  commands: readonly WindowLayoutCommand[],
  answer: (reply: LayoutApplyReply | null) => void
): void {
  const [command, ...rest] = commands
  if (!command) {
    return
  }
  sendToServerMain(environmentId, key, command, (reply) =>
    reply?.ok && rest.length > 0 ? sendInOrder(environmentId, key, rest, answer) : answer(reply)
  )
}

/** Closes a handed-over tab on the server. */
function closeServerTab(
  environmentId: string,
  key: string,
  tab: HandedOver,
  retriesItself: boolean
): Promise<ServerClose> {
  if (!tab.closesByLayout) {
    return closeWebRuntimeSessionTab({
      worktreeId: key,
      tabId: tab.tabId,
      environmentId,
      reason: 'user',
      // A replay beside our own retries could close the tab id's next file.
      ...(retriesItself ? { replaysUndelivered: false } : {})
    }).then((outcome) => (outcome === 'failed' ? 'unanswered' : 'closed'))
  }
  return new Promise((resolve) =>
    sendToServerMain(environmentId, key, { type: 'closeTabs', tabIds: [tab.tabId] }, (reply) =>
      resolve(
        !reply ? 'unanswered' : reply.ok || reply.code === 'tab_not_found' ? 'closed' : 'refused'
      )
    )
  )
}

/** This desktop's editor tabs and own browser tabs, as server writes. */
function desktopOnlyHandovers(
  state: AppState,
  key: string,
  layout: PublishedWorkspaceLayout | undefined,
  ownPairedDeviceId: string | null
): DesktopTabHandover[] {
  return [
    ...desktopOnlyEditorOpens(state, key, layout).map((open) => ({
      tabId: open.tabId,
      entityId: open.fileId,
      commands: [serverEditorOpen(key, open)],
      closesByLayout: isRowlessEditorView(open.contentType, open.view)
    })),
    ...desktopOnlyBrowserHandovers(state, key, layout, readBrowserClientHostId(), ownPairedDeviceId)
  ]
}

/** One server stream's hand-overs; a new stream starts with none. */
export type ServerEditorHandover = {
  /** Whether a workspace not yet gated may gate now; if not, hands its desktop-only tabs over. */
  admits: (key: string) => boolean
  /** Its tabs are handed over, with an answer still to come. */
  isWaiting: (key: string) => boolean
  /** Asked before and kept on the mirror, with no answer still to come. */
  keepsOnMirror: (key: string) => boolean
  /** A workspace waits on a restored file with no route yet: closing or moving it may free the gate. */
  waitsOnFiles: () => boolean
  /** True while any workspace still has pending desktop-only tab handovers, reowns, or refusals. */
  hasPending: () => boolean
  /** A new connection of either kind: workspaces kept back only for want of an answer may ask again. True if any did. */
  retryUnanswered: () => boolean
  /** The stream is gone: answers still to come change nothing. */
  close: () => void
}

/**
 * The editor tabs the window shows in a workspace that the server's layout does not list, as
 * opens under their own ids, in tab order. A file the mirror drew from the server is the server's.
 */
function desktopOnlyEditorOpens(
  state: AppState,
  key: string,
  layout: PublishedWorkspaceLayout | undefined
): EditorOpen[] {
  const listed = new Set(layout?.tabs.map((tab) => tab.id))
  const tabs = new Map((state.unifiedTabsByWorktree[key] ?? []).map((tab) => [tab.id, tab]))
  const order = new Set((state.groupsByWorktree[key] ?? []).flatMap((group) => group.tabOrder))
  return [...order].flatMap((tabId) => {
    const tab = tabs.get(tabId)
    if (!tab || listed.has(tab.id) || !isEditorTabContentType(tab.contentType)) {
      return []
    }
    const file = state.openFiles.find((open) => open.id === tab.entityId && open.worktreeId === key)
    if (!file || file.mirroredFromRuntimeSession === true) {
      return []
    }
    // The server had this tab and lists it no more: another client closed it. Unsaved text keeps it.
    if (tab.serverEntityId === tab.entityId && unsavedTextOfTab(state, file) === undefined) {
      return []
    }
    return [
      {
        type: 'openEditorTab',
        tabId: tab.id,
        fileId: tab.entityId,
        contentType: tab.contentType,
        ...editorTabContent(file),
        // A group only this desktop drew is not the server's: its main then places the tab itself.
        ...(layout?.groups.some((group) => group.id === tab.groupId)
          ? { groupId: tab.groupId }
          : {}),
        ...(tab.isPreview ? { preview: true } : {}),
        createdAt: tab.createdAt
      }
    ]
  })
}

/** Whether the window still shows the tab with this desktop's own file, not a mirror's copy. */
function showsDesktopTab(
  state: AppState,
  key: string,
  open: Pick<DesktopTabHandover, 'tabId' | 'entityId'>
): boolean {
  return (state.unifiedTabsByWorktree[key] ?? []).some(
    (tab) => tab.id === open.tabId && tab.entityId === open.entityId
  )
}

type HandedOverTabs = Map<string, Map<string, HandedOver>>

function remember(handedOver: HandedOverTabs, key: string, tab: HandedOver): void {
  const tabs = handedOver.get(key) ?? new Map<string, HandedOver>()
  handedOver.set(key, tabs.set(tab.tabId, tab))
}

const MAX_CONCURRENT_HANDOVERS = 4
const MAX_UNANSWERED_RETRIES = 3
const UNANSWERED_RETRY_MS = 1_000

const GONE_CHECK_MS = 100
const GONE_CHECKS = 30

/** A close can be answered as done and still leave the tab: only the server's layout tells. */
async function isGoneFromLayout(
  layout: () => PublishedWorkspaceLayout | undefined,
  tabId: string,
  isOver: () => boolean
): Promise<boolean> {
  for (let check = 0; check < GONE_CHECKS && !isOver(); check++) {
    if (!layout()?.tabs.some((tab) => tab.id === tabId)) {
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, GONE_CHECK_MS))
  }
  return false
}

type CloseContext = {
  environmentId: string
  serverLayout: (key: string) => PublishedWorkspaceLayout | undefined
  retriesUnanswered?: boolean
}

/** A caller that asks again also wants to know the tab is really gone. */
async function closeAndConfirm(
  { environmentId, serverLayout, retriesUnanswered }: CloseContext,
  key: string,
  tab: HandedOver,
  isOver: () => boolean
): Promise<ServerClose> {
  const outcome = await closeServerTab(environmentId, key, tab, retriesUnanswered === true)
  return outcome === 'closed' &&
    retriesUnanswered &&
    !(await isGoneFromLayout(() => serverLayout(key), tab.tabId, isOver))
    ? 'unanswered'
    : outcome
}

/** Hand over desktop-only editors before gating. Idempotent reopen succeeds; any refusal (including tab_exists) or failed call retains mirror drawing for this stream. Tabs closed meanwhile must close on server before gating or frames resurrect them. */
export function createServerEditorHandover(options: {
  environmentId: string
  getState: () => AppState
  pairedDeviceId?: () => string | null
  serverLayout: (key: string) => PublishedWorkspaceLayout | undefined
  /** A workspace's hand-overs all answered: it may gate now. */
  onAnswered: () => void
  /** A call without an answer is asked again a few times per connection, not given up for good. */
  retriesUnanswered?: boolean
}): ServerEditorHandover {
  /** Per workspace: each handed-over tab, by its id. */
  const handedOver: HandedOverTabs = new Map()
  const waiting = new Map<string, number>()
  const notGateable = new Set<string>()
  /** Workspaces held by a restored file whose route is not known yet. */
  const awaitingRoute = new Set<string>()
  /** Of `notGateable`: kept back by a call that got no answer, not by a refusal. */
  const unanswered = new Set<string>()
  const retries = new Map<string, number>()
  /** Workspaces already counted for the round of answers still coming in. */
  const countedRound = new Set<string>()
  const slots = new PrioritySemaphore(MAX_CONCURRENT_HANDOVERS)
  const abort = new AbortController()
  let closed = false

  const answered = (key: string): void => {
    const left = (waiting.get(key) ?? 1) - 1
    if (left > 0) {
      waiting.set(key, left)
      return
    }
    waiting.delete(key)
    countedRound.delete(key)
    options.onAnswered()
  }

  /** Keeps the workspace waiting, then asks again: the lost call may have been applied, which the frames show by then. */
  const answeredWithout = (key: string): void => {
    if (!countedRound.has(key)) {
      countedRound.add(key)
      retries.set(key, (retries.get(key) ?? 0) + 1)
    }
    const round = retries.get(key) ?? 1
    if (options.retriesUnanswered && round <= MAX_UNANSWERED_RETRIES) {
      setTimeout(() => !closed && answered(key), UNANSWERED_RETRY_MS * 2 ** (round - 1))
      return
    }
    if (options.retriesUnanswered && !notGateable.has(key)) {
      unanswered.add(key)
    }
    notGateable.add(key)
    answered(key)
  }

  /** The server said no: a new connection does not change that. */
  const refusedBy = (key: string): void => {
    unanswered.delete(key)
    notGateable.add(key)
    answered(key)
  }

  /** The server holds a tab the user closed meanwhile: its close goes there too. */
  const closeOnServer = (key: string, tab: HandedOver): void => {
    void closeAndConfirm(options, key, tab, () => closed).then((outcome) => {
      if (closed) {
        return
      }
      if (outcome !== 'closed') {
        // A gate now would draw the server's copy back; an undelivered close replays meanwhile.
        console.warn('[layout-owner] a closed tab could not be closed on the server')
        // Remembered, so the next ask closes it again.
        remember(handedOver, key, tab)
        ;(outcome === 'refused' ? refusedBy : answeredWithout)(key)
        return
      }
      answered(key)
    })
  }

  const answer =
    (key: string, open: DesktopTabHandover) =>
    (reply: LayoutApplyReply | null): void => {
      if (closed) {
        return
      }
      if (reply?.ok && !showsDesktopTab(options.getState(), key, open)) {
        closeOnServer(key, open)
        return
      }
      if (reply?.ok) {
        remember(handedOver, key, open)
      } else {
        console.warn('[layout-owner] a tab stays on this desktop:', reply?.code ?? 'call_failed')
        if (reply) {
          refusedBy(key)
          return
        }
        if (options.retriesUnanswered) {
          // Closed here before the next ask, it must close there too.
          remember(handedOver, key, { ...open, uncertain: true })
        }
        answeredWithout(key)
        return
      }
      answered(key)
    }

  /** Re-owns a restored file so the server's frames find the window's file, draft included, under their id. */
  const reown = (key: string, file: OpenFile, route: RuntimeWorkspaceFileRoute): void => {
    void migrateRestoredEditorFileOwner(file.id, route, options.environmentId)
      .then(
        (result) => result.ok,
        () => false
      )
      .then((ok) => {
        if (closed) {
          return
        }
        const stillRestored = restoredEditorReowns(
          options.getState(),
          key,
          options.environmentId
        ).some((left) => left.file.id === file.id)
        if (!ok && stillRestored) {
          // A gate now would draw the server's file over this one and drop its unsaved text.
          console.warn('[layout-owner] a restored editor could not move to the server')
          notGateable.add(key)
        }
        answered(key)
      })
  }

  const sendHandover = (key: string, open: DesktopTabHandover): void => {
    void slots.acquire(0, abort.signal).then(
      (release) => {
        if (closed) {
          release()
          return
        }
        const finish = answer(key, open)
        sendInOrder(options.environmentId, key, open.commands, (reply) => {
          release()
          finish(reply)
        })
      },
      () => {}
    )
  }

  return {
    admits: (key) => {
      if (closed || notGateable.has(key) || waiting.has(key)) {
        return false
      }
      // Recomputed on each ask: a tab opened meanwhile goes too, and a tab closed meanwhile does not.
      const state = options.getState()
      const reowns = restoredEditorReowns(state, key, options.environmentId)
      if (reowns.some(({ route }) => !route)) {
        awaitingRoute.add(key)
      } else {
        awaitingRoute.delete(key)
      }
      if (reowns.length > 0) {
        // Hand-overs wait: a re-owned file's tab is then named as the server names it. A file whose
        // route is not known yet holds the gate until a routing change asks again.
        const ready = reowns.flatMap(({ file, route }) => (route ? [{ file, route }] : []))
        if (ready.length > 0) {
          waiting.set(key, ready.length)
          for (const { file, route } of ready) {
            reown(key, file, route)
          }
        }
        return false
      }
      const tabs = handedOver.get(key)
      const handovers = desktopOnlyHandovers(
        state,
        key,
        options.serverLayout(key),
        options.pairedDeviceId?.() ?? null
      ).filter(({ tabId }) => !tabs?.has(tabId) || tabs.get(tabId)?.uncertain)
      // Handed over, then closed here before the gate: the server's frames would draw it back.
      const closedSince = [...(tabs?.values() ?? [])].filter(
        (tab) => !showsDesktopTab(state, key, tab)
      )
      const closingIds = new Set(closedSince.map(({ tabId }) => tabId))
      const opens: DesktopTabHandover[] = []
      // A tab that shows another file by now goes over once the server let go of the first.
      for (const open of handovers.filter(({ tabId }) => !closingIds.has(tabId))) {
        if (open.commands.length === 0) {
          remember(handedOver, key, open)
        } else {
          opens.push(open)
        }
      }
      if (opens.length === 0 && closedSince.length === 0) {
        return true
      }
      waiting.set(key, opens.length + closedSince.length)
      for (const tab of closedSince) {
        handedOver.get(key)?.delete(tab.tabId)
        closeOnServer(key, tab)
      }
      for (const open of opens) {
        sendHandover(key, open)
      }
      return false
    },
    isWaiting: (key) => waiting.has(key),
    keepsOnMirror: (key) => notGateable.has(key) || awaitingRoute.has(key),
    waitsOnFiles: () => awaitingRoute.size > 0,
    hasPending: () => waiting.size > 0 || notGateable.size > 0 || awaitingRoute.size > 0,
    retryUnanswered: () => {
      const freed = [...unanswered]
      for (const key of freed) {
        notGateable.delete(key)
      }
      unanswered.clear()
      retries.clear()
      return freed.length > 0
    },
    close: () => {
      closed = true
      abort.abort()
    }
  }
}

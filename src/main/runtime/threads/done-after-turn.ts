import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import type { AgentStatusIpcPayload } from '#shared/agent-status/contracts/agent-status-ipc-payload'
import { threadKey, threadTurn } from '#shared/threads/thread-record'
import { getStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import type { ThreadRow } from '../push/notifications/thread-notification-snoozes'
import { withChatFacts } from './open-thread-states'
import type { LocatedThread } from './thread-changes'
import { threadOfRow } from './thread-tabs'
import type { Threads, ThreadsDeps } from './threads-contract'

/** Long enough for a message or a worker's result that waited behind the turn to start the next one. */
const SETTLE_MS = 3000
/** Busy agents change many times a second, and each look reads every row. */
const GATHER_MS = 1000

export type PaneThread = { id: string; row: ThreadRow; running: boolean }

type Request = {
  /** The thread that asked: its pane can go on to hold another one. */
  id: string
  at: number
  /** A message typed into a running terminal turn can change only this. */
  prompt: string
  /** What the agent had asked the person by then, such as leave to run this very command. */
  promptIds: readonly string[]
  /** Since when nothing of it ran. */
  idleSince?: number
}

/** Agents that asked to be marked done: each is once the turn it asked in ends well and nothing follows it.
 *  A restart, or a tab that fails to close, drops the request, and the thread stays open. */
export class DoneAfterTurn {
  /** By pane. */
  private readonly asked = new Map<string, Request>()
  private readonly timers = new Map<string, NodeJS.Timeout>()

  constructor(
    private readonly deps: {
      find: (pane: string) => PaneThread | undefined
      hasQueuedMessage: (pane: string) => Promise<boolean>
      markDone: (id: string) => Promise<unknown>
    }
  ) {}

  /** False for a pane that holds no thread of the person's. */
  ask(pane: string): boolean {
    const found = this.deps.find(pane)
    if (!found) {
      return false
    }
    const { prompt, pendingPromptIds: promptIds = [] } = found.row
    this.asked.set(pane, { id: found.id, at: Date.now(), prompt, promptIds })
    this.lookLater(pane, GATHER_MS)
    return true
  }

  /** Judged at once: a question answered right away is gone by the next look. */
  rowChanged(row: AgentStatusIpcPayload): void {
    const request = this.asked.get(row.paneKey)
    if (request && isOffSince(request, withChatFacts(row))) {
      this.asked.delete(row.paneKey)
    }
    this.lookAtAll()
  }

  rowEnded(pane: string): void {
    this.asked.delete(pane)
    this.lookAtAll()
  }

  /** Any agent's change can be what an asking one waited for, such as its worker's end. */
  private lookAtAll(): void {
    for (const [pane, request] of this.asked) {
      // Noted at once: a short run is over by the next look.
      if (request.idleSince !== undefined && !isIdle(this.deps.find(pane))) {
        request.idleSince = undefined
      }
      this.lookLater(pane, GATHER_MS)
    }
  }

  private lookLater(pane: string, ms: number): void {
    if (this.timers.has(pane)) {
      return
    }
    const timer = setTimeout(() => {
      this.timers.delete(pane)
      const request = this.asked.get(pane)
      void this.look(pane).catch((error: unknown) => {
        // It can have asked again meanwhile.
        if (this.asked.get(pane) === request) {
          this.asked.delete(pane)
        }
        console.warn('[threads] could not mark a thread done for its agent', error)
      })
    }, ms)
    timer.unref()
    this.timers.set(pane, timer)
  }

  /** The request, while its thread is idle. Drops one that is off. */
  private idleRequest(pane: string): Request | undefined {
    const request = this.asked.get(pane)
    const found = request && this.deps.find(pane)
    if (!request || found?.id !== request.id || isOffSince(request, found.row)) {
      this.asked.delete(pane)
      return undefined
    }
    if (!isIdle(found)) {
      request.idleSince = undefined
      return undefined
    }
    return request
  }

  private async look(pane: string): Promise<void> {
    const request = this.idleRequest(pane)
    if (!request) {
      return
    }
    const idleSince = (request.idleSince ??= Date.now())
    const settlesIn = idleSince + SETTLE_MS - Date.now()
    if (settlesIn > 0) {
      this.lookLater(pane, settlesIn)
      return
    }
    const queued = await this.deps.hasQueuedMessage(pane)
    // A turn or a worker can have started during that read, and even ended.
    if (this.idleRequest(pane) !== request || request.idleSince !== idleSince) {
      return
    }
    this.asked.delete(pane)
    if (!queued) {
      await this.deps.markDone(request.id)
    }
  }
}

const isIdle = (found: PaneThread | undefined): boolean =>
  !!found && !found.running && found.row.state === 'done'

/** Something came after the agent asked, its turn failed or was stopped, or it waits on the person. */
function isOffSince({ at, prompt, promptIds }: Request, row: ThreadRow): boolean {
  const outcome = row.mainAgent?.outcome
  const ended = row.state === 'done'
  const asks = row.state === 'waiting' || row.state === 'blocked'
  return (
    Math.max(threadTurn(row) ?? 0, row.personSentAt ?? 0) > at ||
    row.prompt !== prompt ||
    // A chat dates its question by the turn, so only the id tells that it is new.
    !!row.pendingPromptIds?.some((id) => !promptIds.includes(id)) ||
    (asks && row.stateStartedAt > at) ||
    (ended &&
      (!!row.pendingPromptIds?.length || !!row.interrupted || (!!outcome && outcome !== 'success')))
  )
}

export function doneAfterTurnOf(
  { agents }: Pick<ThreadsDeps, 'agents'>,
  {
    locate,
    change
  }: { locate: (id: string) => LocatedThread | undefined } & Pick<Threads, 'change'>
): DoneAfterTurn {
  return new DoneAfterTurn({
    find: (pane) => {
      const [status] = agents.readAgentStatusOfPanes([pane])
      const thread = status && threadOfRow(status)
      const id = thread && threadKey(thread)
      const { row, running } = (id && locate(id)) || {}
      // Two panes can have resumed one session, and only the first is found by its id.
      return id && row?.paneKey === pane ? { id, row, running: !!running } : undefined
    },
    // Its text would be lost from sight with the tab.
    hasQueuedMessage: async (pane) => {
      const chat = chatPaneKeySessionId(pane)
      return !!chat && !!(await getStructuredAgentSessionHost()?.reads.hasQueuedMessage(chat))
    },
    markDone: (id) => change({ id, action: 'done' })
  })
}

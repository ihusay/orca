import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DoneAfterTurn, type PaneThread } from './done-after-turn'

const NOW = 1_800_000_000_000
const pane = 'tab-1:leaf-1'

let thread: PaneThread
let queued: () => Promise<boolean>
let marked: string[]
let agents: DoneAfterTurn

const change = (row: Partial<PaneThread['row']>, running = false) => {
  thread = { ...thread, running, row: { ...thread.row, ...row } }
  agents.rowChanged(thread.row)
}
const endTurn = (row: Partial<PaneThread['row']> = {}) =>
  change({ state: 'done', stateStartedAt: Date.now(), ...row })
const settle = () => vi.advanceTimersByTimeAsync(10_000)

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  thread = {
    id: 'thread',
    running: true,
    row: {
      paneKey: pane,
      connectionId: null,
      state: 'working',
      prompt: '/done',
      receivedAt: NOW - 60_000,
      stateStartedAt: NOW - 60_000,
      turnStartedAt: NOW - 60_000,
      personSentAt: NOW - 60_000
    }
  }
  queued = async () => false
  marked = []
  agents = new DoneAfterTurn({
    find: () => thread,
    hasQueuedMessage: () => queued(),
    markDone: async (id) => marked.push(id)
  })
  agents.ask(pane)
})

afterEach(() => vi.useRealTimers())

describe('an agent that asked to be marked done', () => {
  it('is marked once, after its turn ended and settled', async () => {
    await settle()
    endTurn()
    await vi.advanceTimersByTimeAsync(2_900)
    expect(marked).toEqual([])
    await settle()
    endTurn()
    await settle()
    expect(marked).toEqual(['thread'])
  })

  it('waits for its worker, also one whose row just goes, and then settles again', async () => {
    endTurn()
    thread = { ...thread, running: true }
    await settle()
    expect(marked).toEqual([])
    thread = { ...thread, running: false }
    agents.rowEnded('worker')
    await vi.advanceTimersByTimeAsync(2_900)
    expect(marked).toEqual([])
    await settle()
    expect(marked).toEqual(['thread'])
  })

  it('settles again after a worker that ran for less than that', async () => {
    endTurn()
    await vi.advanceTimersByTimeAsync(1_000)
    thread = { ...thread, running: true }
    agents.rowChanged({ ...thread.row, paneKey: 'worker' })
    await vi.advanceTimersByTimeAsync(1_900)
    thread = { ...thread, running: false }
    agents.rowEnded('worker')
    await vi.advanceTimersByTimeAsync(2_900)
    expect(marked).toEqual([])
    await settle()
    expect(marked).toEqual(['thread'])
  })

  it.each<[string, Partial<PaneThread['row']>]>([
    ['a message sent during the turn', { personSentAt: NOW + 500 }],
    ['a message that only changes a terminal prompt', { prompt: 'wait' }],
    ['a later turn', { turnStartedAt: NOW + 500 }],
    ['a stopped turn', { state: 'done', interrupted: true }],
    [
      'a failed turn',
      { state: 'done', mainAgent: { state: 'done', stateStartedAt: NOW, outcome: 'failure' } }
    ],
    ['a question', { state: 'waiting', stateStartedAt: NOW + 500 }],
    ['a question dated by its turn', { state: 'waiting', pendingPromptIds: ['question-1'] }]
  ])('stays open for good after %s, however short', async (_name, row) => {
    const before = thread.row
    change(row, true)
    thread = { ...thread, row: before }
    endTurn()
    await settle()
    expect(marked).toEqual([])
  })

  it('is not called off by the approval of its own command', async () => {
    change({ state: 'waiting', stateStartedAt: NOW - 1_000 }, true)
    endTurn()
    await settle()
    expect(marked).toEqual(['thread'])
  })

  it('leaves another thread that took its pane alone', async () => {
    endTurn()
    thread = { ...thread, id: 'other' }
    await settle()
    expect(marked).toEqual([])
  })

  it('keeps a later request when an earlier one fails', async () => {
    let fail = (_error: Error): void => {}
    queued = () => new Promise((_resolve, reject) => (fail = reject))
    endTurn()
    await settle()
    agents.ask(pane)
    queued = async () => false
    fail(new Error('unreadable'))
    await settle()
    expect(marked).toEqual(['thread'])
  })

  it('stays open when a message is queued, or starts a turn while the queue is read', async () => {
    queued = async () => true
    endTurn()
    await settle()
    expect(marked).toEqual([])

    agents.ask(pane)
    queued = async () => {
      thread = { ...thread, row: { ...thread.row, turnStartedAt: Date.now() } }
      return false
    }
    await settle()
    expect(marked).toEqual([])
  })
})

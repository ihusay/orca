import { beforeEach, expect, it, vi } from 'vitest'
import type { QueuedMessageCard } from '#shared/agent-session/view/structured-agent-session-queued-cards'
import { nativeChatQueuedSideChatTool } from './native-chat-queued-side-chat'

const returned = vi.hoisted(() => vi.fn())
vi.mock(
  '@/lib/agent-session/messaging/structured-delivery/structured-agent-session-message-hand-back',
  () => ({ returnMessageToComposer: returned })
)
beforeEach(() => returned.mockClear())

const card: QueuedMessageCard = {
  messageId: 'm1',
  position: 0,
  text: 'Why?',
  state: 'waiting',
  hold: 'turn'
}

async function press(taken: 'taken' | 'kept' | 'unconfirmed', sent: boolean) {
  const open = vi.fn(async () => sent)
  const tool = nativeChatQueuedSideChatTool(
    card,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the tool reads only these fields.
    { sessionId: 's', sideChat: { queued: { notReadyReason: null, open } } } as never,
    async () => taken
  )
  tool!.onClick()
  await vi.waitFor(() => Promise.resolve())
  await new Promise((resolve) => setImmediate(resolve))
  return { opened: open.mock.calls.length, returned: returned.mock.calls.length }
}

it('sends a card only once it left the queue, and never loses its text', async () => {
  expect(await press('taken', true)).toEqual({ opened: 1, returned: 0 })
  expect(await press('kept', true)).toEqual({ opened: 0, returned: 0 })
  expect(await press('taken', false)).toEqual({ opened: 1, returned: 1 })
  returned.mockClear()
  expect(await press('unconfirmed', true)).toEqual({ opened: 0, returned: 1 })
})

it('leaves cards the side chat could not carry in full', () => {
  for (const extra of [
    { switchesTo: 'claude' },
    { targetsOtherAgent: true as const },
    { pickedSkills: true as const },
    { notEditable: true as const },
    { hold: 'sending' as const }
  ]) {
    expect(
      nativeChatQueuedSideChatTool(
        { ...card, ...extra },
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the tool reads only these fields.
        { sessionId: 's', sideChat: { queued: { notReadyReason: null } } } as never,
        async () => 'taken'
      )
    ).toBeUndefined()
  }
})

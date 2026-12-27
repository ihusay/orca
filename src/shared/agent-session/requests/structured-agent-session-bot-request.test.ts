import { expect, it } from 'vitest'
import type { AgentJournalRenderItem } from '../journal/agent-session-journal-types'
import { structuredAgentSessionLatestUserPrompt } from './structured-agent-session-bot-request'

const said = (text: string, from?: object) =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the message body is read.
  ({
    itemId: 'm1',
    body: {
      kind: 'message',
      role: 'user',
      blocks: [{ type: 'text', text }],
      ...(from ? { from } : {})
    }
  }) as unknown as AgentJournalRenderItem

// Privacy: this text is saved to disk and shown on the phone.
it('leaves attachment paths out of the newest message a person wrote', () => {
  const mail = said('mail', { name: 'other' })
  const read = (...items: AgentJournalRenderItem[]) =>
    structuredAgentSessionLatestUserPrompt(items, 'mail')
  expect(read(mail, said('Review this @/home/demo/secret.txt'))).toEqual({
    latestUserPrompt: 'Review this'
  })
  expect(read(mail, said('@/home/demo/secret.txt'), said('Fix login'))).toEqual({
    latestUserPrompt: 'Fix login'
  })
})

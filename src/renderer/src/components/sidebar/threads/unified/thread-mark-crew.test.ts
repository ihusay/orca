import { expect, it } from 'vitest'
import type { SidebarThread } from '../thread-record'
import { threadAgentStatus, threadCornerMark } from './thread-mark'

const crew = { running: 1, total: 2, failed: 0, needsYou: false }
const thread = (extra: Partial<SidebarThread>): SidebarThread =>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mark reads only these fields.
  ({
    currentAgentState: null,
    currentAgentEntry: null,
    latestEvent: null,
    paneEntry: { state: 'done' },
    unread: true,
    ...extra
  }) as SidebarThread

it('holds back a finish until the workers are done too', () => {
  expect(threadCornerMark(thread({ crew }))).toBe('monitoring')
  expect(threadCornerMark(thread({}))).toBe('unread')
  expect(threadAgentStatus(thread({ crew: { ...crew, needsYou: true } }))).toBe('waiting')
})

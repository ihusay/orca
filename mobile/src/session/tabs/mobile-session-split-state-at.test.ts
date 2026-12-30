import { expect, it } from 'vitest'
import type { MobileSessionTab } from './mobile-session-tabs'
import { mobileSessionSplitStateAt } from './mobile-session-tab-rows'

const chat = (id: string, updatedAt?: number): MobileSessionTab => ({
  type: 'agent-session',
  id,
  title: id,
  sessionId: id,
  agent: 'claude',
  isActive: false,
  ...(updatedAt === undefined ? {} : { chatStatus: { state: 'done', updatedAt } })
})

it('dates a finished split by its finished panes, not by a newer idle one', () => {
  const panes = [
    { tab: chat('old', 1000), dotState: 'done' as const },
    { tab: chat('idle', 9000), dotState: 'idle' as const }
  ]
  expect(mobileSessionSplitStateAt(panes, 'done')).toBe(1000)
  expect(mobileSessionSplitStateAt([{ tab: chat('unknown'), dotState: 'done' }], 'done')).toBe(0)
})

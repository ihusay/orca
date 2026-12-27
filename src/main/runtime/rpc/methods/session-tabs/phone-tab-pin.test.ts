import { expect, it } from 'vitest'
import { assertPhonePinnableTab, assertPhonePinOnly } from './phone-tab-pin'
import type { SessionTabTarget } from './session-tab-target'

it('lets a phone set a pin and nothing else', () => {
  const phone = { callerScope: undefined }
  expect(() => assertPhonePinOnly({ isPinned: true }, phone)).not.toThrow()
  expect(() => assertPhonePinOnly({ isPinned: false }, phone)).not.toThrow()
  expect(() => assertPhonePinOnly({}, phone)).toThrow('invalid_params')
  for (const extra of [
    { color: null },
    { customTitle: 'x' },
    { viewMode: 'chat' },
    { person: 1 }
  ]) {
    expect(() => assertPhonePinOnly({ isPinned: true, ...extra }, phone)).toThrow('invalid_params')
  }
})

it('pins only a terminal or chat tab the workspace lists', async () => {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the check only lists tabs and reads their type and ids.
  const target = {
    list: async () => ({
      tabs: [
        { type: 'terminal', id: 'pane-1', parentTabId: 'terminal-1' },
        { type: 'agent-session', id: 'chat-1' },
        { type: 'markdown', id: 'file-1' }
      ]
    })
  } as unknown as SessionTabTarget
  await expect(assertPhonePinnableTab(target, 'terminal-1')).resolves.toBeUndefined()
  await expect(assertPhonePinnableTab(target, 'chat-1')).resolves.toBeUndefined()
  await expect(assertPhonePinnableTab(target, 'file-1')).rejects.toThrow('invalid_params')
  await expect(assertPhonePinnableTab(target, 'gone')).rejects.toThrow('invalid_params')
})

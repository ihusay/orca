import {
  closeTestStores,
  createStore,
  testState,
  writeDataFile
} from '../../persistence-test-harness'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getDefaultPersistedState } from '#shared/orca-profiles/constants'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(plaintext, 'utf-8'),
    decryptString: (ciphertext: Buffer) => ciphertext.toString('utf-8')
  }
}))

vi.mock('../../../telemetry/client', () => ({ track: vi.fn() }))

beforeEach(() => {
  testState.dir = mkdtempSync(join(tmpdir(), 'orca-default-surface-'))
})

afterEach(async () => {
  await closeTestStores()
  rmSync(testState.dir, { recursive: true, force: true })
})

it.each([
  ['moves a saved Terminal default to Chat', {}, 'chat'],
  [
    'keeps Terminal chosen after the move',
    { agentDefaultSurfaceDefaultedToChat: true },
    'terminal'
  ],
  ['keeps Terminal a paired client chose', { agentDefaultSurfaceChosen: true }, 'terminal']
])('%s', async (_name, saved, expected) => {
  const defaults = getDefaultPersistedState(testState.dir)
  const { agentDefaultSurfaceDefaultedToChat: _marker, ...settings } = defaults.settings
  writeDataFile({
    ...defaults,
    settings: { ...settings, agentDefaultSurface: 'terminal', ...saved }
  })
  expect((await createStore()).getSettings()).toMatchObject({
    agentDefaultSurface: expected,
    agentDefaultSurfaceDefaultedToChat: true
  })
})

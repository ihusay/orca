// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { getDefaultWorkspaceSession } from '#shared/orca-profiles/constants'
import { setFrameDrawnServerWorkspaces } from '@/runtime/web-session-tabs-sync/frame-drawn/frame-drawn-server-workspace-set'
import { createWebWorkspaceSessionApi, storeWorkspaceSession } from './web-workspace-session-api'

vi.mock('../../runtime/client/web-runtime-session', () => ({
  requireActiveEnvironmentOrNull: () => ({ id: 'server' })
}))

const HOST = 'runtime:server'
const SHARED = 'repo::/shared'
const OWN = 'repo::/own'
const file = (worktreeId: string) => ({
  filePath: `${worktreeId}/a.txt`,
  relativePath: 'a.txt',
  worktreeId,
  language: 'plaintext'
})

afterEach(() => {
  setFrameDrawnServerWorkspaces('server', new Set())
  localStorage.clear()
  sessionStorage.clear()
})

it('does not save files the server lists, or one closed elsewhere would reopen on reload', async () => {
  setFrameDrawnServerWorkspaces('server', new Set([SHARED]))
  storeWorkspaceSession(
    {
      ...getDefaultWorkspaceSession(),
      openFilesByWorktree: { [SHARED]: [file(SHARED)], [OWN]: [file(OWN)] }
    },
    HOST
  )
  const stored = await createWebWorkspaceSessionApi().session?.get(HOST)
  expect(Object.keys(stored?.openFilesByWorktree ?? {})).toEqual([OWN])
})

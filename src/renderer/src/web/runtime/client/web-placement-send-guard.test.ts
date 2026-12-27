// A tab move waits in the call queue; sent after a reconnect it would change a layout nobody saw.
import { afterEach, beforeEach, expect, it } from 'vitest'
import { setFrameDrawnServerWorkspaces } from '@/runtime/web-session-tabs-sync/frame-drawn/frame-drawn-server-workspace-set'
import { noteWebControlConnection, noteWebLayoutStreamLost } from './web-control-connection-ref'
import { webPlacementSendGuard } from './web-placement-send-guard'

const move = { command: { type: 'moveTab', workspace: 'w', tabId: 't' } }
const guardFor = (method: string, params: unknown) =>
  webPlacementSendGuard('server', method, params)

beforeEach(() => noteWebControlConnection(true))
afterEach(() => {
  noteWebControlConnection(false)
  setFrameDrawnServerWorkspaces('server', new Set())
})

it('sends a move only on the connection it was made on', () => {
  const guard = guardFor('layout.apply', move)!
  expect(guard).not.toThrow()
  noteWebControlConnection(false)
  expect(guard).toThrow()
  expect(guardFor('layout.apply', move)).toThrow()
  noteWebControlConnection(true)
  expect(guard).toThrow()
  expect(guardFor('layout.apply', move)).not.toThrow()
})

it('refuses a waiting move when only the layout stream dropped', () => {
  const guard = guardFor('layout.apply', move)!
  noteWebLayoutStreamLost()
  expect(guard).toThrow()
})

it('lets a close or an open wait for the connection', () => {
  noteWebControlConnection(false)
  const close = { command: { type: 'closeTabs', workspace: 'w', tabIds: ['t'] } }
  expect(guardFor('layout.apply', close)).toBeUndefined()
})

it('drops an older kind of move once layout frames draw its workspace', () => {
  const guard = guardFor('session.tabs.move', { worktree: 'id:repo::/w' })!
  expect(guard).not.toThrow()
  setFrameDrawnServerWorkspaces('server', new Set(['repo::/w']))
  expect(guard).toThrow()
})

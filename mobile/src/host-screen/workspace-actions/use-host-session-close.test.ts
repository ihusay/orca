// Data loss: closing a session from the list must not stop a working agent, or close a pinned or a
// different session, without asking.
import { createElement } from 'react'
import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  createFakeRpcClient,
  rpcSuccess,
  type FakeRpcClient
} from '../../mobile-web-shell/test-support/bridge-host-test-fakes'
import { mountFixture } from '../../test-support/mount-fixture'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import { mobileNativeChatScopeKey } from '../../session/native-chat/conversation/mobile-native-chat-scope-key'
import { updateMobileNativeChatDraftInputs } from '../../session/native-chat/composer/drafts/mobile-native-chat-draft-inputs'
import * as drafts from '../../session/native-chat/composer/drafts/mobile-native-chat-draft-persistence'
import { mobileNativeChatHoldsUnsent } from '../../session/native-chat/composer/drafts/mobile-native-chat-unsent'
import { useHostSessionClose } from './use-host-session-close'

vi.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'ios' }
}))

vi.mock('@react-native-async-storage/async-storage', async () => {
  const { createInMemoryAsyncStorage } = await import('../../test-support/in-memory-async-storage')
  return { default: createInMemoryAsyncStorage() }
})

const LEAF = '11111111-1111-4111-8111-111111111111'
const agent = mountFixture<RuntimeWorktreeAgentRow>({
  paneKey: `tab-1:${LEAF}`,
  parentPaneKey: null,
  address: 'term-1',
  tab: { id: `tab-1::${LEAF}` },
  state: 'done',
  agentType: 'claude',
  conversationName: 'Fix login',
  prompt: ''
})
const row = mountFixture<Worktree>({ worktreeId: 'repo::/w', agents: [agent] })
const tab = {
  type: 'terminal',
  id: `tab-1::${LEAF}`,
  parentTabId: 'tab-1',
  leafId: LEAF,
  terminal: 'term-1',
  title: 'Claude'
}

let fake: FakeRpcClient
let close: ReturnType<typeof useHostSessionClose>
let renderer: ReactTestRenderer | undefined
let said: string[]
let connectedAt: number

beforeEach(() => {
  vi.useFakeTimers()
  connectedAt = 1
  fake = { ...createFakeRpcClient(), getLastConnectedAt: () => connectedAt }
  said = []
  const Screen = () => {
    close = useHostSessionClose({
      client: fake,
      hostId: 'host',
      hidden: false,
      hostCapabilities: [],
      fetchWorktrees: async () => {},
      showToast: (message) => said.push(message)
    })
    return null
  }
  act(() => {
    renderer = create(createElement(Screen))
  })
})
afterEach(() => {
  act(() => renderer?.unmount())
  vi.useRealTimers()
})

/** Answers the next request, which must be the tab list or the close. */
async function answer(method: string, result: unknown): Promise<void> {
  const request = fake.requests.shift()
  expect(request?.method).toBe(method)
  await act(async () => {
    request?.resolve(rpcSuccess('1', result))
    await vi.advanceTimersByTimeAsync(0)
  })
}
const list = async (...tabs: unknown[]) => {
  // The saved drafts are read first.
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  await answer('session.tabs.list', { tabs })
}
const listed = () => close.withoutClosingSessions(row).agents?.length

it('closes an idle session at once and takes it off the list', async () => {
  act(() => close.requestSessionClose(row, agent))
  await list(tab)
  expect(close.sessionCloseConfirm).toBeNull()
  expect(listed()).toBe(0)
  await answer('session.tabs.close', { closed: true })
  expect(said).toEqual([])
})

it('asks before stopping a working agent, and closes it only on yes', async () => {
  const working = { ...agent, state: 'working' as const, structuredHostOwned: true as const }
  act(() => close.requestSessionClose(row, working))
  await list(tab)
  expect(close.sessionCloseConfirm).toMatchObject({
    title: 'Fix login',
    session: { stops: 'working' }
  })
  expect(fake.requests).toEqual([])
  expect(listed()).toBe(1)

  act(() => close.confirmSessionClose())
  await list(tab)
  expect(fake.requests.map(({ method }) => method)).toEqual(['session.tabs.close'])
})

it('closes nothing when the user says no', async () => {
  const working = { ...agent, state: 'working' as const, structuredHostOwned: true as const }
  act(() => close.requestSessionClose(row, working))
  await list(tab)
  act(() => close.cancelSessionClose())
  expect(close.sessionCloseConfirm).toBeNull()
  expect(fake.requests).toEqual([])
  expect(listed()).toBe(1)
})

it('asks before closing an idle session that is pinned', async () => {
  act(() => close.requestSessionClose(row, agent))
  await list({ ...tab, isPinned: true })
  expect(close.sessionCloseConfirm).toMatchObject({ session: { pinned: true, stops: null } })
  expect(fake.requests).toEqual([])
})

it('asks when the computer refuses because the session was pinned after it was listed', async () => {
  act(() => close.requestSessionClose(row, agent))
  await list(tab)
  const request = fake.requests.shift()
  expect(request?.args).toMatchObject([
    'session.tabs.close',
    { refusePinned: true },
    { failWhenDisconnected: true }
  ])
  await act(async () => {
    request?.resolve({
      id: '1',
      ok: false,
      error: { code: 'runtime_error', message: 'terminal_tab_pinned' },
      _meta: { runtimeId: 'host' }
    })
    await vi.advanceTimersByTimeAsync(0)
  })
  await list(tab)
  expect(close.sessionCloseConfirm).toMatchObject({ session: { pinned: true } })
  expect(said).toEqual([])
  expect(listed()).toBe(1)
})

it('asks again when the session was pinned after the first question', async () => {
  const working = { ...agent, state: 'working' as const, structuredHostOwned: true as const }
  act(() => close.requestSessionClose(row, working))
  await list(tab)
  act(() => close.confirmSessionClose())
  await list({ ...tab, isPinned: true })
  expect(close.sessionCloseConfirm).toMatchObject({ session: { pinned: true } })
  expect(fake.requests).toEqual([])
})

it('closes nothing once another terminal took the session’s place', async () => {
  act(() => close.requestSessionClose(row, agent))
  await list({ ...tab, terminal: 'term-2' })
  expect(fake.requests).toEqual([])
  expect(said).toEqual(['This session has no open tab.'])
  expect(listed()).toBe(1)
})

it('asks before deleting a message this phone has not sent, and deletes it with the tab', async () => {
  const route = { hostId: 'host', worktreeId: 'repo::/w' }
  const scope = mobileNativeChatScopeKey(route.hostId, route.worktreeId, tab.id)!
  updateMobileNativeChatDraftInputs(scope, (held) => ({ ...held, pending: 1 }))
  act(() => close.requestSessionClose(row, agent))
  await list(tab)
  expect(close.sessionCloseConfirm).toMatchObject({ session: { unsent: true, stops: null } })
  expect(fake.requests).toEqual([])

  act(() => close.confirmSessionClose())
  await list(tab)
  expect(mobileNativeChatHoldsUnsent(route, tab.id)).toBe(true)
  await answer('session.tabs.close', { closed: true, retirementConfirmed: true })
  expect(mobileNativeChatHoldsUnsent(route, tab.id)).toBe(false)
})

it('keeps the unsent message while the tab may still be open', async () => {
  const route = { hostId: 'host', worktreeId: 'repo::/w' }
  const scope = mobileNativeChatScopeKey(route.hostId, route.worktreeId, tab.id)!
  updateMobileNativeChatDraftInputs(scope, (held) => ({ ...held, pending: 1 }))
  act(() => close.requestSessionClose(row, agent))
  await list(tab)
  act(() => close.confirmSessionClose())
  await list(tab)
  await answer('session.tabs.close', { closed: true })
  expect(mobileNativeChatHoldsUnsent(route, tab.id)).toBe(true)
  updateMobileNativeChatDraftInputs(scope, (held) => ({ ...held, pending: 0 }))
})

it('closes nothing once the phone had to reconnect', async () => {
  act(() => close.requestSessionClose(row, agent))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0)
  })
  expect(fake.requests[0]?.args[2]).toMatchObject({ failWhenDisconnected: true })
  connectedAt = 2
  await list(tab)
  expect(fake.requests).toEqual([])
  expect(said).toEqual(["Couldn't close the tab. Try again."])
  expect(listed()).toBe(1)
})

it('closes nothing when the saved drafts cannot be read', async () => {
  vi.spyOn(drafts, 'loadMobileNativeChatDrafts').mockResolvedValueOnce(false)
  await act(async () => {
    close.requestSessionClose(row, agent)
    await vi.advanceTimersByTimeAsync(0)
  })
  expect(fake.requests).toEqual([])
  expect(said).toEqual(["Couldn't close the tab. Try again."])
})

it('asks when a window refuses the close of a session pinned there', async () => {
  act(() => close.requestSessionClose(row, agent))
  await list(tab)
  await act(async () => {
    fake.requests.shift()?.resolve({
      id: '1',
      ok: false,
      error: { code: 'runtime_error', message: 'session_tab_close_pinned' },
      _meta: { runtimeId: 'host' }
    })
    await vi.advanceTimersByTimeAsync(0)
  })
  await list(tab)
  expect(close.sessionCloseConfirm).toMatchObject({ session: { pinned: true } })
})

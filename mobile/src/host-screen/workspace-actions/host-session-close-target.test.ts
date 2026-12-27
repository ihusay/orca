import { expect, it } from 'vitest'
import type { RuntimeWorktreeAgentRow } from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  createFakeRpcClient,
  rpcSuccess
} from '../../mobile-web-shell/test-support/bridge-host-test-fakes'
import type { Worktree } from '../../worktree/workspace-list/workspace-list-types'
import {
  closeListedSession,
  closingAsks,
  exceedsAgreed,
  findListedSession,
  type ListedSession
} from './host-session-close-target'

const LEAF = '11111111-1111-4111-8111-111111111111'
const OTHER_LEAF = '22222222-2222-4222-8222-222222222222'
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: closing reads only the row's worktree id.
const row = { worktreeId: 'repo::/w' } as Worktree
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: finding a session reads only these three fields.
const agent = {
  paneKey: `tab-1:${LEAF}`,
  address: 'term-1',
  tab: { id: `tab-1::${LEAF}` }
} as unknown as RuntimeWorktreeAgentRow
const terminalTab = {
  type: 'terminal',
  id: `tab-1::${LEAF}`,
  parentTabId: 'tab-1',
  leafId: LEAF,
  terminal: 'term-1',
  title: 'Claude'
}
const idle: ListedSession = {
  tabId: 'tab',
  chat: false,
  terminal: 'term-1',
  stops: null,
  pinned: false,
  onePane: false,
  unsent: false
}

async function find(tabs: unknown[], stops: 'working' | 'waiting' | null = null) {
  const client = createFakeRpcClient()
  const found = findListedSession(client, row, agent, stops, () => false)
  client.requests[0]!.resolve(rpcSuccess('1', { tabs }))
  return await found
}

async function close(session: ListedSession, agreedToPinned: boolean, result: unknown) {
  const client = createFakeRpcClient()
  const closed = closeListedSession(client, row, session, agreedToPinned, false)
  client.requests[0]!.resolve(rpcSuccess('1', result))
  return { outcome: await closed, params: client.requests[0]!.args[1] }
}

it('finds the session and what closing it would do', async () => {
  expect(await find([terminalTab], 'working')).toMatchObject({
    tabId: terminalTab.id,
    terminal: 'term-1',
    stops: 'working',
    pinned: false,
    onePane: false,
    unsent: false
  })
  const split = { ...terminalTab, id: `tab-1::${OTHER_LEAF}`, leafId: OTHER_LEAF }
  expect(await find([{ ...terminalTab, isPinned: true }, split])).toMatchObject({
    pinned: true,
    onePane: true
  })
})

it('never takes another session for the one on the row', async () => {
  expect(await find([])).toBe('gone')
  expect(await find([{ ...terminalTab, terminal: 'term-2' }])).toBe('gone')
  expect(await find([terminalTab, terminalTab])).toBe('gone')
})

it('asks before closing a pinned or busy session, or one holding an unsent message', () => {
  expect(closingAsks(idle)).toBe(false)
  expect(closingAsks({ ...idle, pinned: true })).toBe(true)
  expect(closingAsks({ ...idle, unsent: true })).toBe(true)
  expect(closingAsks({ ...idle, stops: 'working' })).toBe(true)
  expect(closingAsks({ ...idle, stops: 'waiting' })).toBe(true)
})

it('asks again when closing would now do more than was agreed', () => {
  const working: ListedSession = { ...idle, stops: 'working' }
  expect(exceedsAgreed(working, working)).toBe(false)
  expect(exceedsAgreed(idle, working)).toBe(false)
  expect(exceedsAgreed({ ...working, stops: 'waiting' }, working)).toBe(true)
  expect(exceedsAgreed({ ...working, pinned: true }, working)).toBe(true)
  expect(exceedsAgreed({ ...working, unsent: true }, working)).toBe(true)
  const pinnedPane: ListedSession = { ...idle, pinned: true, onePane: true }
  // The other panes went meanwhile, so this would now close the pinned tab itself.
  expect(exceedsAgreed({ ...pinnedPane, onePane: false }, pinnedPane)).toBe(true)
})

it('names the terminal it saw and refuses a pin nobody agreed to', async () => {
  const plain = await close(idle, false, { closed: true })
  expect(plain.params).toMatchObject({ tabId: 'tab', terminal: 'term-1', refusePinned: true })
  expect((await close(idle, true, { closed: true })).params).not.toHaveProperty('refusePinned')
  const { terminal: _terminal, ...pending } = idle
  expect((await close(pending, false, { closed: true })).params).toMatchObject({ noTerminal: true })
})

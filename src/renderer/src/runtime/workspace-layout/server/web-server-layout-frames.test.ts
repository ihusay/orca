// A paired web page and a server running the real layout commands. Data loss: a move made on an old
// layout must not reach the server, and a file open only here must neither vanish nor come back.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { PublishedWorkspaceLayout } from '#shared/workspace-layout/published-layout/workspace-layout-published'
import type { LayoutCommand } from '#shared/workspace-layout/workspace-layout-command-types'
import { ownedEditorFileId } from '#shared/workspace-session/workspace-session-pane-ownership'
import { useAppStore } from '@/store/index'
import { makeWorktree } from '@/store/slices/worktrees/worktree.test-fixture'
import { noteWebControlConnection } from '@/web/runtime/client/web-control-connection-ref'
import {
  dropTabThroughLayoutOwner,
  setGroupRatioThroughLayoutOwner
} from '../commands/tab-group-layout-owner-commands'
import { installServerLayoutFrames } from './server-layout-frames'
import { createFakeServerMain } from './testing/server-layout-editor-handover.test-fixture'
import {
  createFakeLayoutStreams,
  runtimeEnvironment,
  runtimeStatusEntry
} from './testing/server-layout-frames.test-fixture'

const WS = 'there::/srv'
const SERVER = 'server'
const fakes = vi.hoisted(
  (): {
    streams?: ReturnType<typeof createFakeLayoutStreams>
    server?: ReturnType<typeof createFakeServerMain>
    /** What becomes of a call: it arrives, or is lost on the way there or back. */
    lost?: (command: LayoutCommand) => 'call' | 'answer' | null
    tried: string[]
  } => ({ tried: [] })
)
vi.mock('../frames/runtime-layout-client', () => ({
  subscribeRuntimeLayout: (
    ...args: Parameters<ReturnType<typeof createFakeLayoutStreams>['subscribe']>
  ) => fakes.streams!.subscribe(...args)
}))
vi.mock('../../web-session-tabs-sync/frame-drawn/frame-drawn-server-workspaces', () => ({
  resyncMirroredServerWorkspace: async () => {}
}))
vi.mock('@/runtime/rpc/calls/runtime-rpc-call', async (original) => ({
  ...(await original<object>()),
  callRuntimeRpc: async (
    target: { kind: string },
    method: string,
    params: { command: LayoutCommand }
  ) => {
    if (target.kind !== 'environment' || method !== 'layout.apply') {
      return { ok: true, result: {} }
    }
    fakes.tried.push(params.command.type)
    const lost = fakes.lost?.(params.command) ?? null
    const reply = lost === 'call' ? null : await fakes.server!.reply(params.command)
    if (lost) {
      throw new Error('connection lost')
    }
    return reply
  }
}))

/** The mirror's close, the way the page sends it before frames draw the workspace. */
async function closeTabOnServer(request: { method: string; params?: { tabId?: string } }) {
  const tabId = request.params?.tabId
  if (request.method === 'session.tabs.close' && tabId) {
    await fakes.server!.reply({ type: 'closeTabs', workspace: WS, tabIds: [tabId] })
  }
  return { ok: true, result: {}, _meta: { runtimeId: 'r1' } }
}

const record = (name: string) => ({
  filePath: `/srv/${name}`,
  relativePath: name,
  worktreeId: WS,
  language: 'plaintext'
})

/** Files in one group each, or all in the first; a second group makes a split. */
function layoutOf(groups: string[][], ratio = 0.5): PublishedWorkspaceLayout {
  const names = groups.flat()
  const leaf = (index: number) => ({ type: 'leaf' as const, groupId: `group-${index}` })
  return {
    worktreeId: WS,
    groups: groups.map((tabIds, index) => ({ id: `group-${index}`, tabIds })),
    groupLayout:
      groups.length === 1
        ? leaf(0)
        : { type: 'split', direction: 'horizontal', first: leaf(0), second: leaf(1), ratio },
    tabs: names.map((name) => ({
      id: name,
      kind: 'editor',
      entityId: `/srv/${name}`,
      executionHostId: 'local',
      createdAt: 1,
      customTitle: null,
      color: null
    })),
    editorFiles: names.map(record),
    browserTabs: []
  }
}

const turn = () => vi.advanceTimersByTimeAsync(0)
const shown = () => useAppStore.getState().groupsByWorktree[WS]?.map((group) => group.tabOrder)
const ratio = () => {
  const layout = useAppStore.getState().layoutByWorktree[WS]
  return layout?.type === 'split' ? layout.ratio : undefined
}

let stop = (): void => {}
beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  stop()
  noteWebControlConnection(false)
  useAppStore.setState(useAppStore.getInitialState(), true)
  fakes.lost = undefined
  fakes.tried = []
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function openPage(first: PublishedWorkspaceLayout, prepare = (): void => {}) {
  const streams = createFakeLayoutStreams()
  const server = createFakeServerMain(streams, { [WS]: first })
  Object.assign(fakes, { streams, server })
  vi.stubGlobal('window', {
    __ORCA_WEB_CLIENT__: true,
    api: { session: {}, runtimeEnvironments: { call: closeTabOnServer } },
    location: { protocol: 'https:', pathname: '/' },
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true
  })
  useAppStore.setState({
    hydrationSucceeded: true,
    workspaceSessionReady: true,
    repos: [
      {
        id: 'there',
        path: '/srv',
        displayName: 'there',
        badgeColor: 'blue',
        addedAt: 0,
        executionHostId: `runtime:${SERVER}`
      }
    ],
    worktreesByRepo: {
      there: [makeWorktree({ id: WS, repoId: 'there', path: '/srv', hostId: `runtime:${SERVER}` })]
    },
    runtimeEnvironments: [runtimeEnvironment(SERVER, 'r1', 1)],
    runtimeEnvironmentCatalogHydrated: true,
    runtimeStatusByEnvironmentId: new Map([[SERVER, runtimeStatusEntry('r1', true)]]),
    activeWorktreeId: WS,
    activeWorkspaceExecutionHostId: `runtime:${SERVER}`
  })
  prepare()
  noteWebControlConnection(true)
  stop = installServerLayoutFrames(useAppStore)
  const stream = streams.openTo(SERVER)
  const connect = async () => {
    stream.onStatus({ state: 'live' })
    server.connect(stream)
    await turn()
  }
  await connect()
  return { server, stream, connect }
}

const moveFirstTabLast = () =>
  dropTabThroughLayoutOwner(WS, {
    kind: 'reorder',
    tabId: 'a.txt',
    groupId: 'group-0',
    tabOrder: ['b.txt', 'a.txt']
  })

it('draws the server’s tabs, and what another window changes there', async () => {
  const { server } = await openPage(layoutOf([['a.txt', 'b.txt']]))
  expect(shown()).toEqual([['a.txt', 'b.txt']])
  server.change(WS, layoutOf([['b.txt'], ['c.txt']]))
  await turn()
  expect(shown()).toEqual([['b.txt'], ['c.txt']])
})

it('keeps this window’s split width when the server’s layout changes', async () => {
  const { server } = await openPage(layoutOf([['a.txt'], ['b.txt']]))
  const drawn = useAppStore.getState().layoutByWorktree[WS]
  if (drawn?.type !== 'split') {
    throw new Error('expected a split layout')
  }
  expect(setGroupRatioThroughLayoutOwner(WS, drawn, '', 0.8)).toBe(true)
  await turn()
  expect(server.sent).toEqual([])
  server.change(WS, layoutOf([['a.txt', 'c.txt'], ['b.txt']], 0.3))
  await turn()
  expect(shown()).toEqual([['a.txt', 'c.txt'], ['b.txt']])
  expect(ratio()).toBe(0.8)
})

it('moves a tab on the server while connected', async () => {
  const { server } = await openPage(layoutOf([['a.txt', 'b.txt']]))
  expect(moveFirstTabLast()).toBe(true)
  await turn()
  expect(server.sent.map(({ type }) => type)).toEqual(['moveTab'])
  expect(shown()).toEqual([['b.txt', 'a.txt']])
})

it.each(['control connection', 'layout stream'])(
  'refuses a move while the %s is down, and takes it again afterwards',
  async (down) => {
    const { server, stream, connect } = await openPage(layoutOf([['a.txt', 'b.txt']]))
    if (down === 'layout stream') {
      stream.onStatus({ state: 'lost' })
    } else {
      noteWebControlConnection(false)
    }
    // The drag drew the tab at its new place already.
    useAppStore
      .getState()
      .reorderUnifiedTabs('group-0', ['b.txt', 'a.txt'], { layoutOwnerHandled: true })
    expect(shown()).toEqual([['b.txt', 'a.txt']])
    expect(moveFirstTabLast()).toBe(true)
    await turn()
    expect(shown()).toEqual([['a.txt', 'b.txt']])

    noteWebControlConnection(true)
    await connect()
    expect(server.sent).toEqual([])
    moveFirstTabLast()
    await turn()
    expect(shown()).toEqual([['b.txt', 'a.txt']])
  }
)

/** A file open in this browser alone, from before the server drew the workspace. */
function openOnlyHere(): void {
  const id = ownedEditorFileId('/srv/mine.txt', WS, SERVER)
  useAppStore.setState({
    openFiles: [
      { ...record('mine.txt'), id, mode: 'edit', isDirty: true, runtimeEnvironmentId: SERVER }
    ],
    editorDrafts: { [id]: 'typed' },
    unifiedTabsByWorktree: {
      [WS]: [
        {
          id: 'mine',
          entityId: id,
          worktreeId: WS,
          contentType: 'editor',
          groupId: 'group-0',
          label: 'mine.txt',
          customLabel: null,
          color: null,
          sortOrder: 0,
          createdAt: 1
        }
      ]
    },
    groupsByWorktree: {
      [WS]: [{ id: 'group-0', worktreeId: WS, tabOrder: ['mine'], activeTabId: 'mine' }]
    }
  })
}
const typed = () =>
  useAppStore.getState().editorDrafts[ownedEditorFileId('/srv/mine.txt', WS, SERVER)]

it('opens a file that was open only here on the server too, with its unsaved text', async () => {
  await openPage(layoutOf([['a.txt']]), openOnlyHere)
  await vi.advanceTimersByTimeAsync(100)
  expect(shown()?.flat().sort()).toEqual(['a.txt', 'mine'])
  expect(typed()).toBe('typed')
})

it.each(['call', 'answer'] as const)(
  'opens it once when the first %s is lost',
  async (lostPart) => {
    fakes.lost = () => (fakes.tried.length === 1 ? lostPart : null)
    await openPage(layoutOf([['a.txt']]), openOnlyHere)
    await vi.advanceTimersByTimeAsync(10_000)
    expect(shown()?.flat().sort()).toEqual(['a.txt', 'mine'])
    expect(typed()).toBe('typed')
  }
)

it('stops asking a silent server, keeps the file, and asks again on a new connection', async () => {
  fakes.lost = () => 'call'
  await openPage(layoutOf([['a.txt']]), openOnlyHere)
  await vi.advanceTimersByTimeAsync(60_000)
  // The first ask and three more.
  expect(fakes.tried).toHaveLength(4)
  expect(typed()).toBe('typed')

  fakes.lost = undefined
  noteWebControlConnection(false)
  noteWebControlConnection(true)
  await vi.advanceTimersByTimeAsync(100)
  expect(shown()?.flat().sort()).toEqual(['a.txt', 'mine'])
})

it('does not bring back a file closed here while the server’s answer was lost', async () => {
  fakes.lost = () => (fakes.tried.length === 1 ? 'answer' : null)
  const { server } = await openPage(layoutOf([['a.txt']]), openOnlyHere)
  useAppStore.setState({
    openFiles: [],
    editorDrafts: {},
    unifiedTabsByWorktree: { [WS]: [] },
    groupsByWorktree: { [WS]: [] }
  })
  // The close loads its modules, which fake timers do not wait for.
  await vi.waitFor(async () => {
    await vi.advanceTimersByTimeAsync(1_000)
    expect(shown()).toEqual([['a.txt']])
  })
  expect(server.sent.map(({ type }) => type)).toEqual(['openEditorTab', 'closeTabs'])
})

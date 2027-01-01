import { act, create, type ReactTestRenderer } from 'react-test-renderer'
import { beforeEach, expect, it, vi } from 'vitest'
import { publishBotLink } from '../bots/links/pending-bot-link'
import { publishQuickBot, readPendingQuickBot } from './pending-quick-bot'
import { QuickBotRouter } from './QuickBotRouter'

type Opened = { current: () => boolean; onWaiting?: (waiting: boolean) => void }

const app = vi.hoisted(() => ({
  pathname: '/',
  opened: [] as { current: () => boolean; onWaiting?: (waiting: boolean) => void }[]
}))

vi.mock('../../modules/orca-quick-actions/src', () => ({ OrcaQuickActions: null }))
vi.mock('expo-router', () => ({
  usePathname: () => app.pathname,
  // Like expo-router's, the screen changes in a later render, not in the call.
  useRouter: () => ({ dismissTo: () => {} })
}))
vi.mock('../account/computers/use-account-computers', () => ({
  shownNow: (hosts: unknown) => hosts
}))
vi.mock('../host-catalog/host-metadata-store', () => ({
  withoutOtherSignIns: async (hosts: unknown) => hosts
}))
vi.mock('../host-catalog/host-store', () => ({ loadHostCatalog: async () => [{ id: 'host-1' }] }))
vi.mock('../transport/connection/host-client-hooks', () => ({
  useHostClient: () => ({ state: 'connected' })
}))
vi.mock('../new-workspace/NewWorkspaceLoadingDrawer', () => ({
  NewWorkspaceLoadingDrawer: () => null
}))
vi.mock('../bots/chats/use-open-bot-home', () => {
  const open = (_place: unknown, _bot: unknown, options: Opened) => void app.opened.push(options)
  return { useOpenBotHome: () => open }
})

const target = {
  pairedHostId: 'host-1',
  executionHost: 'local' as const,
  botId: 'dora',
  name: 'Dora',
  folderWorkspaceId: 'folder-1'
}

let renderer: ReactTestRenderer
const show = async (pathname: string): Promise<void> => {
  app.pathname = pathname
  await act(async () => renderer.update(<QuickBotRouter />))
}

beforeEach(async () => {
  app.opened.length = 0
  app.pathname = '/'
  await act(async () => {
    renderer = create(<QuickBotRouter />)
  })
})

it('opens from another screen once Home is in front', async () => {
  await show('/settings')
  await act(async () => publishQuickBot(target))
  expect(app.opened).toHaveLength(0)
  await show('/')
  expect(app.opened).toHaveLength(1)
  expect(app.opened[0].current()).toBe(true)
  await act(async () => app.opened[0].onWaiting?.(false))
  expect(readPendingQuickBot()).toBeNull()
})

it('drops a tap that a bot link or leaving Home overtakes', async () => {
  await act(async () => publishQuickBot(target))
  await act(async () => publishBotLink({ kind: 'bot', botId: 'other' }))
  expect(app.opened[0].current()).toBe(false)
  expect(readPendingQuickBot()).toBeNull()

  await act(async () => publishQuickBot(target))
  await show('/settings')
  expect(app.opened[1].current()).toBe(false)
  expect(readPendingQuickBot()).toBeNull()
})

import { beforeEach, expect, it, vi } from 'vitest'

const requests = vi.hoisted(() => {
  const sent: { isPinned: boolean; answer: (taken: boolean) => void }[] = []
  return { generation: 1, sent, read: vi.fn(async () => {}) }
})

vi.mock('@/store/slices/runtime-status/runtime-status-connection-generation', () => ({
  getRuntimeEnvironmentConnectionGeneration: () => requests.generation
}))
vi.mock('../identity/host-tab-id-map', () => ({ mappedHostSessionTabId: () => null }))
vi.mock('./host-tab-pin-requests', () => ({
  requestHostTabPin: (_tab: unknown, isPinned: boolean) =>
    new Promise<boolean>((answer) => requests.sent.push({ isPinned, answer })),
  readHostTabPins: requests.read
}))

const tab = { environmentId: 'env', worktreeId: 'repo::/w', hostTabId: 'tab' }
const sentPins = (): boolean[] => requests.sent.map(({ isPinned }) => isPinned)

beforeEach(() => {
  vi.resetModules()
  requests.generation = 1
  requests.sent = []
  requests.read.mockClear()
})

it("keeps this window's pin while it is on its way, then the host's", async () => {
  const { mirroredTabPin, sendHostTabPin } = await import('./host-tab-pins')
  const draw = vi.fn()
  expect(mirroredTabPin(tab, false, false, false)).toBe(false)
  sendHostTabPin(tab, true, false, draw)
  expect(mirroredTabPin(tab, false, true, false)).toBe(true)
  await vi.waitFor(() => expect(sentPins()).toEqual([true]))
  requests.sent[0]!.answer(true)
  await vi.waitFor(() => expect(draw).toHaveBeenCalledExactlyOnceWith(true))
  expect(mirroredTabPin(tab, false, true, false)).toBe(false)
})

it('sends the latest pin last and draws only its outcome', async () => {
  const { mirroredTabPin, sendHostTabPin } = await import('./host-tab-pins')
  const [first, second, third] = [vi.fn(), vi.fn(), vi.fn()]
  mirroredTabPin(tab, false, false, false)
  sendHostTabPin(tab, true, false, first)
  await vi.waitFor(() => expect(sentPins()).toEqual([true]))
  sendHostTabPin(tab, false, true, second)
  sendHostTabPin(tab, true, false, third)
  requests.sent[0]!.answer(true)
  // The one in between was replaced before its turn, so it never goes out.
  await vi.waitFor(() => expect(sentPins()).toEqual([true, true]))
  requests.sent[1]!.answer(true)
  await vi.waitFor(() => expect(third).toHaveBeenCalledExactlyOnceWith(true))
  expect(first).not.toHaveBeenCalled()
  expect(second).not.toHaveBeenCalled()
})

it('goes back to the pin the host listed when it refuses one', async () => {
  const { mirroredTabPin, sendHostTabPin } = await import('./host-tab-pins')
  const draw = vi.fn()
  mirroredTabPin(tab, false, false, false)
  sendHostTabPin(tab, true, false, draw)
  await vi.waitFor(() => expect(sentPins()).toEqual([true]))
  requests.sent[0]!.answer(false)
  await vi.waitFor(() => expect(draw).toHaveBeenCalledExactlyOnceWith(false))
})

it('lets the host decide again after a reconnect', async () => {
  const { mirroredTabPin, sendHostTabPin } = await import('./host-tab-pins')
  mirroredTabPin(tab, false, false, false)
  sendHostTabPin(tab, true, false, vi.fn())
  requests.generation = 2
  expect(mirroredTabPin(tab, false, true, false)).toBe(false)
})

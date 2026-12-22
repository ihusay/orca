import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { listReviews } from './ultraplan-list'
import { parsePlanMarkdown } from './ultraplan-markdown'
import { UltraplanService } from './ultraplan-service'

const ALPHA = 'a'.repeat(32)
const BETA = 'b'.repeat(32)
const EMPTY = 'c'.repeat(32)
let root: string
let service: UltraplanService

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'))
  root = await mkdtemp(join(tmpdir(), 'orca-ultraplan-list-'))
  service = new UltraplanService(
    () => root,
    () => new URL('https://orca.example/')
  )
})

afterEach(async () => {
  vi.useRealTimers()
  await rm(root, { recursive: true, force: true })
})

async function publish(folder: string, markdown: string, revises?: string): Promise<string> {
  vi.advanceTimersByTime(60_000)
  const { title, blocks } = parsePlanMarkdown(markdown)
  return (await service.publish(folder, title ?? '', blocks, revises)).reviewId
}

function list(open: boolean) {
  return listReviews(
    service.store,
    (location) => service.urlFor(location),
    [
      { folder: ALPHA, sessionId: 'session-alpha', name: 'Storage work' },
      { folder: BETA, sessionId: 'session-beta' },
      { folder: EMPTY, sessionId: 'session-empty' }
    ],
    open
  )
}

it('lists every round newest first with its version, state and session', async () => {
  const first = await publish(ALPHA, '# Storage\n\nKeep SQLite.')
  await service.collect(first)
  const second = await publish(ALPHA, '# Storage\n\nKeep files.', first)
  const other = await publish(BETA, '# Backups\n\nNightly.')

  const reviews = await list(false)

  expect(reviews.map((review) => review.reviewId)).toEqual([other, second, first])
  expect(reviews[1]).toMatchObject({
    title: 'Storage',
    state: 'open',
    latest: true,
    version: 2,
    versions: 2,
    comments: 0,
    sessionId: 'session-alpha',
    sessionName: 'Storage work',
    url: `https://orca.example/ultraplan/${ALPHA}/${second}/`
  })
  expect(reviews[2]).toMatchObject({ state: 'collected', latest: false, version: 1 })
  expect(reviews[2].collectedAt).toBeDefined()
  expect(reviews[0]).toMatchObject({ version: 1, versions: 1, latest: true })
  expect(reviews[0]).not.toHaveProperty('sessionName')
})

it('keeps uncollected rounds when filtering to open ones, superseded or not', async () => {
  const first = await publish(ALPHA, '# Storage\n\nKeep SQLite.')
  const second = await publish(ALPHA, '# Storage\n\nKeep files.', first)
  const done = await publish(BETA, '# Backups\n\nNightly.')
  await service.collect(done)

  const reviews = await list(true)

  expect(reviews.map((review) => [review.reviewId, review.latest])).toEqual([
    [second, true],
    [first, false]
  ])
})

it('skips stray files and sessions without reviews', async () => {
  const review = await publish(BETA, '# Backups\n\nNightly.')
  await writeFile(join(root, BETA, 'ultraplan', `.${review}.abc.tmp`), 'partial')
  await writeFile(join(root, BETA, 'ultraplan', 'notes.html'), '<p>not a review</p>')

  expect((await list(false)).map((found) => found.reviewId)).toEqual([review])
})

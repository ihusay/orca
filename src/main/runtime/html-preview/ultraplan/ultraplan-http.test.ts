import { createServer, request, type IncomingMessage } from 'node:http'
import { mkdir, mkdtemp, readFile, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { HtmlPreviewRegistry } from '../html-preview-registry'
import { withHtmlPreviews } from '../html-preview-handler'
import { parsePlanMarkdown } from './ultraplan-markdown'

const FOLDER = 'f'.repeat(32)
let root: string
let registry: HtmlPreviewRegistry
let server: ReturnType<typeof createServer>
let port: number

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-ultraplan-'))
  registry = new HtmlPreviewRegistry(() => root)
  server = createServer(withHtmlPreviews(registry, (_req, res) => res.writeHead(418).end()))
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a test port')
  }
  port = address.port
  registry.setEndpoint(`ws://127.0.0.1:${port}`, `ws://127.0.0.1:${port}`)
})

afterEach(async () => {
  registry.clear()
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await rm(root, { recursive: true, force: true })
})

type Reply = { status: number; headers: IncomingMessage['headers']; body: string }

function call(
  path: string,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, method, headers }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        text += chunk
      })
      res.on('end', () =>
        resolve({ status: res.statusCode ?? 0, headers: res.headers, body: text })
      )
    })
    req.on('error', reject)
    req.end(body === undefined ? undefined : JSON.stringify(body))
  })
}

type Event = { event: string; data: unknown }

/** Collect SSE events until `until` matches or the stream ends. */
function events(
  path: string,
  until: (events: Event[]) => boolean,
  ready?: () => void
): Promise<Event[]> {
  return new Promise((resolve, reject) => {
    const seen: Event[] = []
    const req = request({ host: '127.0.0.1', port, path }, (res) => {
      let buffer = ''
      res.setEncoding('utf8')
      res.on('data', (chunk: string) => {
        buffer += chunk
        let index
        while ((index = buffer.indexOf('\n\n')) !== -1) {
          const frame = buffer.slice(0, index)
          buffer = buffer.slice(index + 2)
          const event = /^event: (.+)$/m.exec(frame)?.[1]
          const data = /^data: (.+)$/m.exec(frame)?.[1]
          if (event && data) {
            seen.push({ event, data: JSON.parse(data) })
            if (event === 'snapshot') {
              ready?.()
            }
          }
          if (until(seen)) {
            req.destroy()
            resolve(seen)
          }
        }
      })
      res.on('end', () => resolve(seen))
    })
    req.on('error', (error) => (seen.length ? resolve(seen) : reject(error)))
    req.end()
  })
}

async function publish(markdown = '# Plan\n\nUse SQLite for bodies.\n\n## Risks\n\nNone') {
  const { title, blocks } = parsePlanMarkdown(markdown)
  const result = await registry.ultraplan.publish(FOLDER, title ?? '', blocks)
  return { ...result, base: new URL(result.url).pathname }
}

function comment(id: string, extra: Record<string, unknown> = {}) {
  return { id, author: 'loveni', text: 'Just use files', ...extra }
}

it('serves the trusted reader at a persistent link with a strict policy', async () => {
  const review = await publish()
  expect(review.url).toBe(
    `http://127.0.0.1:${port}/preview/ultraplan/${FOLDER}/${review.reviewId}/`
  )
  const page = await call(review.base)
  expect(page.status).toBe(200)
  expect(page.headers['content-security-policy']).toMatch(/script-src 'self'/)
  expect(page.headers['content-security-policy']).not.toMatch(/sandbox/)
  expect(page.body).toContain('<script src="reader.js">')
  expect((await call(`${review.base}reader.js`)).body).toContain('EventSource')
  const redirect = await call(review.base.slice(0, -1))
  expect(redirect.status).toBe(308)
  expect(redirect.headers.location).toBe(`${review.reviewId}/`)
  const state = JSON.parse((await call(`${review.base}state`)).body)
  expect(state.document).toMatchObject({ title: 'Plan', state: 'open', revision: 0 })
})

it('stores comments in the HTML file once per id and anchors them to blocks', async () => {
  const review = await publish()
  const anchor = {
    startBlock: 'b1',
    startOffset: 4,
    endBlock: 'b1',
    endOffset: 10,
    quote: 'SQLite'
  }
  const first = await call(`${review.base}comments`, 'POST', comment('c0000001', { anchor }))
  expect(first.status).toBe(200)
  const again = await call(
    `${review.base}comments`,
    'POST',
    comment('c0000001', { text: 'changed' })
  )
  expect(JSON.parse(again.body)).toMatchObject({
    duplicate: true,
    comment: { text: 'Just use files' }
  })
  const html = await readFile(review.path, 'utf8')
  expect(html).toContain('Just use files')
  expect(html.match(/c0000001/g)).toHaveLength(1)
  const bad = await call(
    `${review.base}comments`,
    'POST',
    comment('c0000002', { anchor: { ...anchor, startBlock: 'zz' } })
  )
  expect(bad.status).toBe(400)
  const forged = await call(
    `${review.base}comments`,
    'POST',
    comment('forged01', { anchor: { ...anchor, quote: 'Ship the keys' } })
  )
  expect(forged.status).toBe(400)
  const nameless = await call(
    `${review.base}comments`,
    'POST',
    comment('c0000003', { author: '  ' })
  )
  expect(nameless.status).toBe(400)
  const foreign = await call(`${review.base}comments`, 'POST', comment('c0000004'), {
    origin: 'https://evil.example',
    host: `127.0.0.1:${port}`
  })
  expect(foreign.status).toBe(403)
})

it('streams a snapshot, then comments, then the collected state', async () => {
  const review = await publish()
  const snapshot = Promise.withResolvers<void>()
  const stream = events(
    `${review.base}events?client=viewer0001`,
    (seen) => seen.some((event) => event.event === 'collected'),
    snapshot.resolve
  )
  await snapshot.promise
  await call(`${review.base}comments`, 'POST', comment('c0000001'))
  const collected = await registry.ultraplan.collect(review.reviewId)
  const seen = await stream
  expect(seen.map((event) => event.event)).toEqual(['snapshot', 'comment', 'collected'])
  expect(collected).toMatchObject({ state: 'collected', revision: 2 })
  expect(collected.comments).toEqual([
    expect.objectContaining({ id: 'c0000001', author: 'loveni', text: 'Just use files' })
  ])
  // Collected reviews refuse writes, stay readable and return the same result again.
  expect((await call(`${review.base}comments`, 'POST', comment('c0000002'))).status).toBe(409)
  expect((await call(review.base)).status).toBe(200)
  expect(await registry.ultraplan.collect(review.reviewId)).toEqual(collected)
  const late = await events(`${review.base}events?client=viewer0002`, () => false)
  expect(late).toEqual([expect.objectContaining({ event: 'snapshot' })])
})

it('returns every acknowledged comment when collection races submissions', async () => {
  const review = await publish()
  const posts = Array.from({ length: 20 }, (_, index) =>
    call(`${review.base}comments`, 'POST', comment(`race${String(index).padStart(4, '0')}`))
  )
  const collecting = registry.ultraplan.collect(review.reviewId)
  const replies = await Promise.all(posts)
  const result = await collecting
  const accepted = replies
    .filter((reply) => reply.status === 200)
    .map((reply) => JSON.parse(reply.body).comment.id)
  expect(replies.every((reply) => reply.status === 200 || reply.status === 409)).toBe(true)
  expect(result.comments.map((item) => item.id).sort()).toEqual(accepted.sort())
})

it('gives Live Share to one presenter and relays its frames', async () => {
  const review = await publish()
  const snapshot = Promise.withResolvers<void>()
  const stream = events(
    `${review.base}events?client=viewer0001`,
    (seen) => seen.some((event) => event.event === 'live'),
    snapshot.resolve
  )
  await snapshot.promise
  const start = await call(`${review.base}live`, 'POST', {
    op: 'start',
    clientId: 'presenter1',
    name: 'A'
  })
  const { token } = JSON.parse(start.body)
  const busy = await call(`${review.base}live`, 'POST', {
    op: 'start',
    clientId: 'presenter2',
    name: 'B'
  })
  expect(busy.status).toBe(409)
  const frame = { blockId: 'b1', fraction: 0.5, selection: null }
  expect(
    (await call(`${review.base}live`, 'POST', { op: 'frame', token: 'nope', frame })).status
  ).toBe(409)
  expect((await call(`${review.base}live`, 'POST', { op: 'frame', token, frame })).status).toBe(200)
  const seen = await stream
  expect(seen.map((event) => event.event)).toEqual(['snapshot', 'presenter', 'live'])
  expect(seen[2].data).toMatchObject({ blockId: 'b1', fraction: 0.5, clientId: 'presenter1' })
  await registry.ultraplan.collect(review.reviewId)
  expect(
    registry.ultraplan.live.presenterOf({ folder: FOLDER, reviewId: review.reviewId })
  ).toBeNull()
})

it('returns 404 for malformed, deleted or symlinked reviews', async () => {
  const review = await publish()
  expect((await call('/preview/ultraplan/../x')).status).toBe(404)
  expect((await call(`/preview/ultraplan/${FOLDER}/${'z'.repeat(48)}/`)).status).toBe(404)
  expect((await call(`${review.base}../../${FOLDER}/`)).status).toBe(404)
  const elsewhere = join(root, 'elsewhere')
  await mkdir(join(elsewhere, 'ultraplan'), { recursive: true })
  await symlink(elsewhere, join(root, 'e'.repeat(32)))
  const linked = await call(`/preview/ultraplan/${'e'.repeat(32)}/${review.reviewId}/state`)
  expect(linked.status).toBe(404)
  await rm(join(root, FOLDER), { recursive: true })
  expect((await call(review.base)).status).toBe(404)
  expect((await call(`${review.base}comments`, 'POST', comment('c0000001'))).status).toBe(404)
  await expect(registry.ultraplan.collect(review.reviewId)).rejects.toThrow(/not found/)
})

it('refuses comments and plans that a later read would reject', async () => {
  const review = await publish()
  const control = {
    startBlock: 'b1',
    startOffset: 0,
    endBlock: 'b1',
    endOffset: 1,
    quote: '\u0001'
  }
  expect(
    (await call(`${review.base}comments`, 'POST', comment('ctrl0001', { anchor: control }))).status
  ).toBe(400)
  const { blocks } = parsePlanMarkdown(`# Big\n\n\`\`\`\n${'x'.repeat(70_000)}\n\`\`\``)
  await expect(registry.ultraplan.publish(FOLDER, 'Big', blocks)).rejects.toThrow(/longer than 64K/)
  expect((await call(`${review.base}state`)).status).toBe(200)
})

it('stops an open review from growing past what collection can rewrite', async () => {
  const big = Array.from({ length: 140 }, (_, i) => `## S${i}\n\n${'<&'.repeat(30_000)}`).join(
    '\n\n'
  )
  const { blocks } = parsePlanMarkdown(`# Full\n\n${big}`)
  await expect(registry.ultraplan.publish(FOLDER, 'Full', blocks)).rejects.toThrow(/full/)
})

it('keeps the presenter lease with its token and refuses cross-site writes', async () => {
  const review = await publish()
  const start = await call(`${review.base}live`, 'POST', {
    op: 'start',
    clientId: 'presenter1',
    name: 'A'
  })
  const { token } = JSON.parse(start.body)
  const takeover = await call(`${review.base}live`, 'POST', {
    op: 'start',
    clientId: 'presenter1',
    name: 'B'
  })
  expect(takeover.status).toBe(409)
  const resumed = await call(`${review.base}live`, 'POST', {
    op: 'start',
    clientId: 'presenter1',
    name: 'A',
    token
  })
  expect(resumed.status).toBe(200)
  const crossSite = await call(`${review.base}comments`, 'POST', comment('cross001'), {
    'sec-fetch-site': 'cross-site'
  })
  expect(crossSite.status).toBe(403)
  const opaque = await call(`${review.base}comments`, 'POST', comment('opaque01'), {
    origin: 'null'
  })
  expect(opaque.status).toBe(403)
  const sameSite = await call(`${review.base}comments`, 'POST', comment('same0001'), {
    'sec-fetch-site': 'same-origin',
    origin: 'null'
  })
  expect(sameSite.status).toBe(200)
})

it('lists only the rounds of one plan and links rounds within a session', async () => {
  const first = await publish('# Plan\n\nRound one')
  const unrelated = await publish('# Other\n\nSeparate plan')
  const { blocks } = parsePlanMarkdown('# Plan\n\nRound two')
  const second = await registry.ultraplan.publish(FOLDER, 'Plan', blocks, first.reviewId)
  expect(second).toMatchObject({ series: first.reviewId, previous: first.reviewId })
  const third = await registry.ultraplan.publish(FOLDER, 'Plan', blocks, second.reviewId)
  expect(third.series).toBe(first.reviewId)

  for (const round of [first, second, third]) {
    const reply = await call(`${new URL(round.url).pathname}versions`)
    const { versions: ids }: { versions: { reviewId: string }[] } = JSON.parse(reply.body)
    expect(ids.map((version) => version.reviewId)).toEqual([
      first.reviewId,
      second.reviewId,
      third.reviewId
    ])
  }
  const alone = JSON.parse((await call(`${unrelated.base}versions`)).body)
  expect(alone.versions.map((version: { reviewId: string }) => version.reviewId)).toEqual([
    unrelated.reviewId
  ])

  // A round can only revise a review in its own session.
  await expect(
    registry.ultraplan.publish('e'.repeat(32), 'Plan', blocks, first.reviewId)
  ).rejects.toMatchObject({ status: 404 })
})

it('lets only the cookie session that wrote a comment edit or delete it', async () => {
  const review = await publish()
  const shell = await call(review.base)
  const setCookie = String(shell.headers['set-cookie'])
  expect(setCookie).toMatch(/Path=\/preview\/ultraplan\/; Max-Age=\d+; HttpOnly; SameSite=Lax$/)
  const mine = { cookie: setCookie.split(';')[0] }
  const theirs = { cookie: String((await call(review.base)).headers['set-cookie']).split(';')[0] }
  expect(theirs.cookie).not.toBe(mine.cookie)

  const posted = JSON.parse(
    (await call(`${review.base}comments`, 'POST', comment('c0000001'), mine)).body
  )
  expect(posted.comment).toMatchObject({ id: 'c0000001', mine: true })
  expect(posted.comment.owner).toBeUndefined()
  const asMe = JSON.parse((await call(`${review.base}state`, 'GET', undefined, mine)).body)
  expect(asMe.document.comments[0]).toMatchObject({ mine: true })
  const asThem = JSON.parse((await call(`${review.base}state`, 'GET', undefined, theirs)).body)
  expect(asThem.document.comments[0].mine).toBeUndefined()
  for (const text of [JSON.stringify(asMe), JSON.stringify(asThem)]) {
    expect(text).not.toContain('owner')
  }
  expect((await call(`${review.base}plan.html`)).body).not.toContain('owner')

  const edit = { id: 'c0000001', text: 'Use files after all' }
  expect((await call(`${review.base}comment-edit`, 'POST', edit)).status).toBe(403)
  expect((await call(`${review.base}comment-edit`, 'POST', edit, theirs)).status).toBe(403)
  expect((await call(`${review.base}comment-delete`, 'POST', edit, theirs)).status).toBe(403)
  expect(
    (await call(`${review.base}comment-edit`, 'POST', { id: 'c0000001', text: ' ' }, mine)).status
  ).toBe(400)
  const snapshot = Promise.withResolvers<void>()
  const live = events(
    `${review.base}events?client=watcher01`,
    (seen) => seen.some((e) => e.event === 'comment-edit'),
    snapshot.resolve
  )
  await snapshot.promise
  const edited = await call(`${review.base}comment-edit`, 'POST', edit, mine)
  expect(edited.status).toBe(200)
  expect(JSON.parse(edited.body)).toMatchObject({
    revision: 2,
    comment: { text: 'Use files after all', mine: true }
  })
  const broadcast = (await live).find((e) => e.event === 'comment-edit')
  expect(broadcast?.data).toMatchObject({ revision: 2, comment: { text: 'Use files after all' } })
  expect(JSON.stringify(broadcast?.data)).not.toMatch(/owner|mine/)
  const file = await readFile(join(root, FOLDER, 'ultraplan', `${review.reviewId}.html`), 'utf8')
  expect(file).toMatch(/"owner":"[a-f0-9]{64}"/)
  expect(file).toContain('"editedAt"')

  const deleted = await call(`${review.base}comment-delete`, 'POST', { id: 'c0000001' }, mine)
  expect(JSON.parse(deleted.body)).toEqual({ revision: 3, id: 'c0000001' })
  expect(
    (await call(`${review.base}comment-delete`, 'POST', { id: 'c0000001' }, mine)).status
  ).toBe(404)
  const after = JSON.parse((await call(`${review.base}state`, 'GET', undefined, mine)).body)
  expect(after.document).toMatchObject({ revision: 3, comments: [] })

  await call(`${review.base}comments`, 'POST', comment('c0000002'), mine)
  const collected = await registry.ultraplan.collect(review.reviewId)
  expect(JSON.stringify(collected)).not.toContain('owner')
  const late = await call(`${review.base}comment-edit`, 'POST', { ...edit, id: 'c0000002' }, mine)
  expect(late.status).toBe(409)
})

it('takes comments only on the latest round and diffs rounds of one plan', async () => {
  const first = await publish('# Plan\n\n- Keep SQLite\n- Ship Friday')
  expect((await call(`${first.base}comments`, 'POST', comment('c1000001'))).status).toBe(200)
  const { blocks } = parsePlanMarkdown('# Plan\n\n- Keep files\n- Ship Friday\n- Add backups')
  const second = await registry.ultraplan.publish(FOLDER, 'Plan', blocks, first.reviewId)
  const secondBase = new URL(second.url).pathname

  const late = await call(`${first.base}comments`, 'POST', comment('c1000002'))
  expect(late.status).toBe(409)
  expect(JSON.parse(late.body).error).toMatch(/newer version/)
  expect((await call(`${first.base}comment-delete`, 'POST', { id: 'c1000001' })).status).toBe(409)
  expect((await call(`${secondBase}comments`, 'POST', comment('c1000003'))).status).toBe(200)

  const fromLatest = JSON.parse((await call(`${secondBase}diff?against=${first.reviewId}`)).body)
  const fromOldest = JSON.parse((await call(`${first.base}diff?against=${second.reviewId}`)).body)
  expect(fromOldest).toEqual(fromLatest)
  expect(fromLatest).toMatchObject({
    base: { reviewId: first.reviewId },
    head: { reviewId: second.reviewId },
    added: 2,
    removed: 1
  })
  expect(
    fromLatest.entries.map(
      (entry: { op: string; block: { spans: { text: string }[] } }) =>
        `${entry.op} ${entry.block.spans.map((span) => span.text).join('')}`
    )
  ).toEqual(['del Keep SQLite', 'add Keep files', 'same Ship Friday', 'add Add backups'])

  const other = await publish('# Other\n\nSeparate plan')
  expect((await call(`${secondBase}diff?against=${other.reviewId}`)).status).toBe(404)
  expect((await call(`${secondBase}diff?against=nope`)).status).toBe(400)
  expect((await call(`${secondBase}diff?against=${'a'.repeat(48)}`)).status).toBe(404)
})

it('keeps streams reconnectable when orcad stops, and never opens one for HEAD', async () => {
  const review = await publish()
  expect((await call(`${review.base}events?client=headclient1`, 'HEAD')).status).toBe(405)
  const text = new Promise<string>((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path: `${review.base}events?client=viewer0001` },
      (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => {
          body += chunk
          if (body.includes('event: snapshot')) {
            registry.ultraplan.clear()
          }
        })
        res.on('end', () => resolve(body))
      }
    )
    req.on('error', reject)
    req.end()
  })
  expect(await text).not.toContain('event: gone')
  expect((await call(`${review.base}state`)).status).toBe(200)
})

it('refuses a comment that waited behind a newer round', async () => {
  const review = await publish()
  const { blocks } = parsePlanMarkdown('Newer plan')
  const [, late] = await Promise.all([
    registry.ultraplan.publish(FOLDER, 'Newer', blocks, review.reviewId),
    call(`${review.base}comments`, 'POST', comment('c0000009'))
  ])
  const kept = await call(`${review.base}state`)
  const stored = JSON.parse(kept.body).document.comments.length
  expect([late.status, stored]).toEqual([409, 0])
  expect((await call(`${review.base}comments`, 'POST', comment('c0000010'))).status).toBe(409)
})

it('returns the stored comment to a retry that arrives after a newer round', async () => {
  const review = await publish()
  expect((await call(`${review.base}comments`, 'POST', comment('c0000011'))).status).toBe(200)
  const { blocks } = parsePlanMarkdown('Newer plan')
  await registry.ultraplan.publish(FOLDER, 'Newer', blocks, review.reviewId)
  const retry = await call(`${review.base}comments`, 'POST', comment('c0000011'))
  expect([retry.status, JSON.parse(retry.body).duplicate]).toEqual([200, true])
})

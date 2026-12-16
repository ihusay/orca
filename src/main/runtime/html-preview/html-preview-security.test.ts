import { createServer, request } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { HtmlPreviewRegistry } from './html-preview-registry'
import { withHtmlPreviews } from './html-preview-handler'

const registry = new HtmlPreviewRegistry()
const server = createServer(withHtmlPreviews(registry, (_req, res) => res.writeHead(418).end()))
let root: string
let port: number

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-html-preview-'))
  await writeFile(join(root, 'index.html'), '<link rel="stylesheet" href="style.css">')
  await writeFile(join(root, 'style.css'), 'body { background: url(logo.svg) }')
  await writeFile(join(root, 'logo.svg'), '<svg/>')
  await writeFile(join(root, 'notes.json'), '{}')
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Expected a test port')
  }
  port = address.port
  registry.setEndpoint(`ws://127.0.0.1:${port}`, 'wss://host.example/base?private=yes')
})

afterEach(async () => {
  vi.useRealTimers()
  registry.clear()
  server.closeAllConnections()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await rm(root, { recursive: true, force: true })
})

async function read(path: string, method = 'GET') {
  return new Promise<{
    status: number | undefined
    sandbox: string | string[] | undefined
    body: string
  }>((resolve, reject) => {
    request({ host: '127.0.0.1', port, path, method }, (res) => {
      let body = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        body += chunk
      })
      res.on('end', () =>
        resolve({ status: res.statusCode, sandbox: res.headers['content-security-policy'], body })
      )
    })
      .on('error', reject)
      .end()
  })
}

it('limits a file link to its live dependencies and serves it in an opaque origin', async () => {
  const link = await registry.host(root, join(root, 'index.html'))
  expect(link.url).toBe(`https://host.example/base/preview/${link.id}/index.html`)
  const path = `/base/preview/${link.id}/`
  const page = await read(`${path}index.html`)
  expect(page.status).toBe(200)
  expect(page.sandbox).toMatch(/sandbox allow-scripts;/)
  expect((await read(`${path}style.css`)).status).toBe(200)
  expect((await read(`${path}logo.svg`)).body).toBe('<svg/>')
  expect((await read(`${path}notes.json`)).status).toBe(404)
  await writeFile(join(root, 'index.html'), 'changed')
  expect((await read(`${path}index.html`)).body).toBe('changed')
  expect((await read(`${path}logo.svg`)).status).toBe(404)
  registry.revoke(link.id)
  expect((await read(`${path}index.html`)).status).toBe(404)
})

it('rejects paths and links that leave the folder, including after a folder swap', async () => {
  const site = join(root, 'site')
  await mkdir(site)
  await writeFile(join(site, 'index.html'), 'safe')
  await writeFile(join(site, 'auth.json'), '{}')
  await writeFile(join(site, '.private.json'), '{}')
  const { id } = await registry.host(root, site)
  const path = `/preview/${id}/`
  await symlink(root, join(site, 'images'), 'junction')
  for (const file of [
    '%2e%2e/notes.json',
    'images/notes.json',
    'auth.json',
    '.private.json',
    '%ZZ',
    '%5cnotes.json'
  ]) {
    expect((await read(`${path}${file}`)).status).toBe(404)
  }
  expect((await read(`${path}index.html`, 'POST')).status).toBe(405)
  await rm(site, { recursive: true })
  await symlink(root, site, 'junction')
  expect((await read(`${path}index.html`)).status).toBe(404)
})

it('renews on successful page loads only and refuses expired grants even before cleanup runs', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(0)
  const link = await registry.host(root, root)
  const path = `/preview/${link.id}/`
  vi.setSystemTime(3_500_000)
  expect((await read(`${path}index.html`)).status).toBe(200)
  vi.setSystemTime(4_000_000)
  expect((await read(`${path}notes.json`)).status).toBe(200)
  expect((await read(`${path}index.html`, 'HEAD')).status).toBe(200)
  vi.setSystemTime(7_100_000)
  expect((await read(`${path}index.html`)).status).toBe(404)
  expect(registry.list()).toEqual([])
})

async function head(path: string) {
  return new Promise<{ status: number | undefined; headers: Record<string, unknown> }>(
    (resolve, reject) => {
      request({ host: '127.0.0.1', port, path, method: 'HEAD' }, (res) =>
        resolve({ status: res.statusCode, headers: res.headers })
      )
        .on('error', reject)
        .end()
    }
  )
}

it('grants a download only to the exact file named by the link owner', async () => {
  await writeFile(join(root, 'orca.zip'), 'zip-bytes')
  await writeFile(join(root, 'other.zip'), 'other')
  await mkdir(join(root, 'sub'))
  await writeFile(join(root, 'sub', 'a b.zip'), 'nested')
  const plain = await registry.host(root, join(root, 'index.html'))
  expect((await read(`/preview/${plain.id}/orca.zip`)).status).toBe(404)
  expect((await read(`/preview/${plain.id}/index.html`)).sandbox).not.toMatch(/allow-downloads/)

  const link = await registry.host(root, join(root, 'index.html'), undefined, [
    'orca.zip',
    'sub/a b.zip'
  ])
  const path = `/preview/${link.id}/`
  const zip = await read(`${path}orca.zip`)
  expect(zip.status).toBe(200)
  expect(zip.body).toBe('zip-bytes')
  const meta = await head(`${path}orca.zip`)
  expect(meta.headers['content-disposition']).toBe(
    `attachment; filename="orca.zip"; filename*=UTF-8''orca.zip`
  )
  expect(meta.headers['content-type']).toBe('application/octet-stream')
  expect((await head(`${path}sub/a%20b.zip`)).headers['content-disposition']).toMatch(
    /filename\*=UTF-8''a%20b\.zip/
  )
  expect((await read(`${path}other.zip`)).status).toBe(404)
  expect((await read(`${path}ORCA.zip`)).status).toBe(404)
  expect((await read(`${path}index.html`)).sandbox).toMatch(/allow-scripts allow-downloads;/)
  registry.revoke(link.id)
  expect((await read(`${path}orca.zip`)).status).toBe(404)
})

it('refuses unsafe download grants and swapped symlinks', async () => {
  const site = join(root, 'site')
  await mkdir(site)
  await writeFile(join(site, 'index.html'), 'safe')
  await writeFile(join(site, 'ok.zip'), 'ok')
  await symlink(join(root, 'notes.json'), join(site, 'link.zip'))
  await expect(registry.host(root, site, undefined, ['site/../notes.json'])).rejects.toThrow()
  await expect(registry.host(root, site, undefined, ['notes.json'])).rejects.toThrow()
  await expect(registry.host(root, site, undefined, ['site/link.zip'])).rejects.toThrow()
  await expect(registry.host(root, site, undefined, ['site/index.html'])).rejects.toThrow()
  await expect(registry.host(root, site, undefined, ['site/.env'])).rejects.toThrow()
  const link = await registry.host(root, site, undefined, ['site/ok.zip'])
  const path = `/preview/${link.id}/`
  expect((await read(`${path}ok.zip`)).status).toBe(200)
  await rm(join(site, 'ok.zip'))
  await symlink(join(root, 'notes.json'), join(site, 'ok.zip'))
  expect((await read(`${path}ok.zip`)).status).toBe(404)
})

it('serves a direct download link with no page or sibling files', async () => {
  await writeFile(join(root, 'orca.zip'), 'zip-bytes')
  await writeFile(join(root, 'other.zip'), 'other')
  const link = await registry.hostDownload(root, join(root, 'orca.zip'))
  expect(link.url).toBe(`https://host.example/base/preview/${link.id}/orca.zip`)
  const path = `/preview/${link.id}/`
  expect((await read(`${path}orca.zip`)).body).toBe('zip-bytes')
  expect((await head(`${path}orca.zip`)).headers['content-disposition']).toMatch(/^attachment;/)
  for (const file of ['index.html', 'style.css', 'logo.svg', 'notes.json', 'other.zip']) {
    expect((await read(`${path}${file}`)).status).toBe(404)
  }
  registry.revoke(link.id)
  expect((await read(`${path}orca.zip`)).status).toBe(404)
})

it('refuses direct downloads of pages, symlinks, dotfiles and files outside the workspace', async () => {
  const outside = await mkdtemp(join(tmpdir(), 'orca-outside-'))
  await writeFile(join(outside, 'x.zip'), 'x')
  await symlink(join(root, 'notes.json'), join(root, 'link.zip'))
  await writeFile(join(root, '.hidden.zip'), 'h')
  for (const file of ['index.html', 'link.zip', '.hidden.zip', 'missing.zip', '']) {
    await expect(registry.hostDownload(root, join(root, file))).rejects.toThrow()
  }
  await expect(registry.hostDownload(root, join(outside, 'x.zip'))).rejects.toThrow()
  await rm(outside, { recursive: true, force: true })
})

async function post(path: string, body: unknown) {
  return new Promise<{ status: number | undefined; body: string }>((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, method: 'POST', headers: { 'Content-Type': 'text/plain' } },
      (res) => {
        let text = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => (text += chunk))
        res.on('end', () => resolve({ status: res.statusCode, body: text }))
      }
    )
    req.on('error', reject)
    req.end(typeof body === 'string' ? body : JSON.stringify(body))
  })
}

const note = (id: string, comment = 'fix this') => ({
  id,
  text: 'Hello',
  comment,
  anchor: { start: 0, exact: 'Hello', before: '', after: ' world' }
})

it('injects the comment tool and saves comments only beside served pages when cite is on', async () => {
  const { readFile: read2, readdir } = await import('node:fs/promises')
  await writeFile(join(root, 'index.html'), '<body>Hello world</body>')
  const off = await registry.host(root, join(root, 'index.html'))
  expect((await read(`/preview/${off.id}/index.html`)).body).not.toMatch(/__ORCA_CITE__/)
  expect((await post(`/preview/${off.id}/__cite`, { op: 'save', page: 'index.html' })).status).toBe(
    404
  )

  const link = await registry.host(root, join(root, 'index.html'), undefined, undefined, true)
  const base = `/preview/${link.id}/`
  const page = await read(`${base}index.html`)
  expect(page.body).toMatch(
    /window\.__ORCA_CITE__=\{"endpoint":"\/preview\/[a-f0-9]+\/__cite","page":"index.html"\}/
  )
  expect(page.body.indexOf('__ORCA_CITE__')).toBeLessThan(page.body.indexOf('</body>'))
  const length = (await head(`${base}index.html`)).headers['content-length']
  expect(length).toBeUndefined()

  const saved = await post(`${base}__cite`, {
    op: 'save',
    page: 'index.html',
    comment: note('a1')
  })
  expect(saved.status).toBe(200)
  const file = JSON.parse(await read2(join(root, 'index.html.comment.json'), 'utf8'))
  expect(file.page).toBe('index.html')
  expect(file.comments).toHaveLength(1)
  expect(file.comments[0]).toMatchObject({ id: 'a1', comment: 'fix this', text: 'Hello' })
  await post(`${base}__cite`, { op: 'save', page: 'index.html', comment: note('a1', 'edited') })
  expect(
    JSON.parse(await read2(join(root, 'index.html.comment.json'), 'utf8')).comments
  ).toHaveLength(1)
  const listed = await read(`${base}__cite?page=index.html`)
  expect(JSON.parse(listed.body).comments[0].comment).toBe('edited')
  await post(`${base}__cite`, { op: 'delete', page: 'index.html', id: 'a1' })
  expect(JSON.parse(await read2(join(root, 'index.html.comment.json'), 'utf8')).comments).toEqual(
    []
  )

  for (const bad of [
    { op: 'save', page: '../x.html', comment: note('b') },
    { op: 'save', page: 'notes.json', comment: note('b') },
    { op: 'save', page: 'other.html', comment: note('b') },
    { op: 'save', page: '.hidden.html', comment: note('b') },
    { op: 'save', page: 'index.html', comment: { ...note('b'), id: '../b' } },
    { op: 'save', page: 'index.html', comment: { ...note('b'), comment: 'x'.repeat(9000) } },
    { op: 'wipe', page: 'index.html' }
  ]) {
    expect((await post(`${base}__cite`, bad)).status).toBe(400)
  }
  expect((await post(`${base}__cite`, 'x'.repeat(70_000))).status).toBe(400)
  expect((await readdir(root)).filter((name) => name.endsWith('.json')).sort()).toEqual([
    'index.html.comment.json',
    'notes.json'
  ])
  registry.revoke(link.id)
  expect((await post(`${base}__cite`, { op: 'save', page: 'index.html' })).status).toBe(405)
})

it('never writes comments through a symlinked sidecar or folder', async () => {
  const site = join(root, 'site')
  await mkdir(site)
  await writeFile(join(site, 'index.html'), '<p>Hello world</p>')
  await symlink(join(root, 'notes.json'), join(site, 'index.html.comment.json'))
  const link = await registry.host(root, site, undefined, undefined, true)
  const body = { op: 'save', page: 'index.html', comment: note('c1') }
  expect((await post(`/preview/${link.id}/__cite`, body)).status).toBe(400)
  const { readFile: read2 } = await import('node:fs/promises')
  expect(await read2(join(root, 'notes.json'), 'utf8')).toBe('{}')
})

it('streams a named script download of any size', async () => {
  await writeFile(join(root, 'bundle.js'), 'x'.repeat(11 * 1024 * 1024))
  const link = await registry.hostDownload(root, join(root, 'bundle.js'))
  const reply = await read(new URL(link.url).pathname)
  expect([reply.status, reply.body.length]).toEqual([200, 11 * 1024 * 1024])
})

it('comments only on pages that exist, and never replaces a file it does not understand', async () => {
  const link = await registry.host(root, root, undefined, undefined, true)
  const save = (page: string) =>
    new Promise<number | undefined>((resolve, reject) => {
      const comment = {
        id: 'c1',
        text: 'x',
        comment: 'y',
        anchor: { start: 0, exact: 'x', before: '', after: '' }
      }
      const req = request(
        { host: '127.0.0.1', port, path: `/base/preview/${link.id}/__cite`, method: 'POST' },
        (res) => {
          res.resume()
          res.on('end', () => resolve(res.statusCode))
        }
      )
      req.on('error', reject)
      req.end(JSON.stringify({ op: 'save', page, comment }))
    })
  expect(await save('missing.html')).toBe(400)
  expect(existsSync(join(root, 'missing.html.comment.json'))).toBe(false)
  const sidecar = join(root, 'index.html.comment.json')
  for (const other of [
    '{"notes":["keep"]}',
    '{"version":1,"comments":[],"notes":["keep"]}',
    '{"version":1,"page":"index.html","comments":[],"notes":["keep"]}',
    '{"version":1,"page":"index.html","comments":[{"id":"a","text":"x","comment":"","anchor":{"start":0,"exact":"x","before":"","after":"","notes":"keep"},"createdAt":"","updatedAt":""}]}'
  ]) {
    await writeFile(sidecar, other)
    expect(await save('index.html')).toBe(400)
    expect(await readFile(sidecar, 'utf8')).toBe(other)
  }
  await rm(sidecar)
  expect(await save('index.html')).toBe(200)
})

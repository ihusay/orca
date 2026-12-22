// The reader uses Orca's Geist font from the web client build, found by its content-hashed name.
import type { ServerResponse } from 'node:http'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

const GEIST_FILE = /^Geist-Variable-[\w-]+\.woff2$/

export function fontLoader(webClientRoot: string | undefined): () => Promise<Buffer | null> {
  let font: Promise<Buffer | null> | undefined
  return () => (font ??= loadFont(webClientRoot))
}

async function loadFont(webClientRoot: string | undefined): Promise<Buffer | null> {
  if (!webClientRoot) {
    return null
  }
  try {
    const assets = join(webClientRoot, 'assets')
    const name = (await readdir(assets)).find((file) => GEIST_FILE.test(file))
    return name ? await readFile(join(assets, name)) : null
  } catch {
    return null
  }
}

/** Without the font the reader falls back to system fonts. */
export async function sendFont(
  response: ServerResponse,
  font: () => Promise<Buffer | null>,
  head: boolean
): Promise<void> {
  const bytes = await font()
  if (!bytes) {
    response.writeHead(404).end()
    return
  }
  response.setHeader('Content-Type', 'font/woff2')
  response.setHeader('Content-Length', bytes.length)
  response.setHeader('Cache-Control', 'public, max-age=86400')
  response.writeHead(200)
  response.end(head ? undefined : bytes)
}

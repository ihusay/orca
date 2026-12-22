// Durable review state lives only in each review's HTML file; this serializes every read-modify-write.
import { randomBytes } from 'node:crypto'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readdir, realpath, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ULTRAPLAN_MAX_TITLE,
  ULTRAPLAN_REVIEW_ID,
  ULTRAPLAN_SESSION_FOLDER,
  ULTRAPLAN_SUBDIRECTORY,
  type UltraplanBlock,
  type UltraplanDocument
} from '#shared/file-preview/ultraplan-contract'
import { hasErrorCode } from '#shared/errors/errno-code'
import { cleanText, parseDocumentHtml, validateDocument } from './ultraplan-document'
import { renderDocumentHtml } from './ultraplan-document-html'

const MAX_FILE_BYTES = 16 * 1024 * 1024
// Open reviews stop growing early so collection can always rewrite the file within the read limit.
const OPEN_FILE_BYTES = MAX_FILE_BYTES - 64 * 1024
const MAX_KNOWN_ROUNDS = 4096

export type UltraplanLocation = { folder: string; reviewId: string }

/** Where a review stands in its plan. Never changes after publishing. */
export type UltraplanRound = { reviewId: string; series: string; createdAt: string }

export class UltraplanError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

// Only a file that was read in full can be damaged; a disk error stays a disk error.
function parseReview(html: string): UltraplanDocument {
  try {
    return parseDocumentHtml(html)
  } catch {
    throw new UltraplanError(500, 'This review file is damaged.')
  }
}

export class UltraplanStore {
  private readonly queues = new Map<string, Promise<unknown>>()
  private readonly rounds = new Map<string, UltraplanRound>()

  /** `scratchRoot` resolves lazily so orcad can pick its profile directory after startup. */
  constructor(private readonly scratchRoot: () => string) {}

  isLocation(folder: string, reviewId: string): boolean {
    return ULTRAPLAN_SESSION_FOLDER.test(folder) && ULTRAPLAN_REVIEW_ID.test(reviewId)
  }

  private directory(folder: string): string {
    return join(this.scratchRoot(), folder, ULTRAPLAN_SUBDIRECTORY)
  }

  private filePath({ folder, reviewId }: UltraplanLocation): string {
    return join(this.directory(folder), `${reviewId}.html`)
  }

  /** The review directory, refused when any segment was swapped for a symlink. */
  async canonicalDirectory(folder: string): Promise<string> {
    const directory = this.directory(folder)
    let resolved: string
    try {
      resolved = await realpath(directory)
    } catch (error) {
      if (hasErrorCode(error, 'ENOENT')) {
        throw new UltraplanError(404, 'This review no longer exists.')
      }
      throw error
    }
    const root = await realpath(this.scratchRoot())
    if (resolved !== join(root, folder, ULTRAPLAN_SUBDIRECTORY)) {
      throw new UltraplanError(404, 'This review no longer exists.')
    }
    return resolved
  }

  async read(location: UltraplanLocation): Promise<UltraplanDocument> {
    if (!this.isLocation(location.folder, location.reviewId)) {
      throw new UltraplanError(404, 'This review no longer exists.')
    }
    const directory = await this.canonicalDirectory(location.folder)
    const target = join(directory, `${location.reviewId}.html`)
    let handle
    try {
      // O_NOFOLLOW refuses a symlink planted at the review's own name; Windows has no such flag.
      if (constants.O_NOFOLLOW === undefined && (await lstat(target)).isSymbolicLink()) {
        throw new UltraplanError(404, 'This review no longer exists.')
      }
      handle = await open(target, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    } catch (error) {
      if (hasErrorCode(error, 'ENOENT') || hasErrorCode(error, 'ELOOP')) {
        throw new UltraplanError(404, 'This review no longer exists.')
      }
      throw error
    }
    try {
      const stats = await handle.stat()
      if (!stats.isFile() || stats.size > MAX_FILE_BYTES) {
        throw new UltraplanError(404, 'This review no longer exists.')
      }
      const document = parseReview(await handle.readFile('utf8'))
      if (document.reviewId !== location.reviewId) {
        throw new UltraplanError(404, 'This review no longer exists.')
      }
      return document
    } finally {
      await handle.close()
    }
  }

  async exists(location: UltraplanLocation): Promise<boolean> {
    try {
      const directory = await this.canonicalDirectory(location.folder)
      return (await lstat(join(directory, `${location.reviewId}.html`))).isFile()
    } catch (error) {
      if (error instanceof UltraplanError || hasErrorCode(error, 'ENOENT')) {
        return false
      }
      // A passing disk error is not a deleted review.
      throw error
    }
  }

  /** The review's place in its plan, read from disk once. */
  async roundOf(location: UltraplanLocation): Promise<UltraplanRound> {
    const key = `${location.folder}/${location.reviewId}`
    const known = this.rounds.get(key)
    if (known) {
      return known
    }
    const { reviewId, series = reviewId, createdAt } = await this.read(location)
    const round = { reviewId, series, createdAt }
    this.rounds.set(key, round)
    if (this.rounds.size > MAX_KNOWN_ROUNDS) {
      this.rounds.delete(this.rounds.keys().next().value!)
    }
    return round
  }

  /** Review ids saved in a session folder; none when the folder has no reviews or was swapped. */
  async reviewIds(folder: string): Promise<string[]> {
    if (!ULTRAPLAN_SESSION_FOLDER.test(folder)) {
      return []
    }
    const names = await this.canonicalDirectory(folder).then(
      (directory) => readdir(directory),
      (): string[] => []
    )
    return names
      .filter((name) => name.endsWith('.html'))
      .map((name) => name.slice(0, -'.html'.length))
      .filter((reviewId) => ULTRAPLAN_REVIEW_ID.test(reviewId))
  }

  /** Flush a same-directory temporary file, then atomically replace the review. Never recreates folders. */
  private async write(location: UltraplanLocation, document: UltraplanDocument): Promise<void> {
    const html = Buffer.from(renderDocumentHtml(document), 'utf8')
    if (html.length > (document.state === 'open' ? OPEN_FILE_BYTES : MAX_FILE_BYTES)) {
      throw new UltraplanError(413, 'This review is full. Ask the author to collect it.')
    }
    const directory = await this.canonicalDirectory(location.folder)
    const target = join(directory, `${location.reviewId}.html`)
    const temp = join(directory, `.${location.reviewId}.${randomBytes(6).toString('hex')}.tmp`)
    let handle
    try {
      handle = await open(temp, 'wx', 0o600)
    } catch (error) {
      // The session folder was deleted after the check; never recreate it.
      if (hasErrorCode(error, 'ENOENT')) {
        throw new UltraplanError(404, 'This review no longer exists.')
      }
      throw error
    }
    try {
      await handle.writeFile(html)
      await handle.sync()
      await handle.close()
      await rename(temp, target)
    } catch (error) {
      await handle.close().catch(() => undefined)
      await rm(temp, { force: true })
      throw error
    }
    try {
      const dir = await open(directory, 'r')
      try {
        await dir.sync()
      } finally {
        await dir.close()
      }
    } catch {
      // Some platforms cannot fsync a directory; the rename itself is still atomic.
    }
  }

  /** Serialize work on one review; comment writes, collection and live state changes share it. */
  serialized<T>(location: UltraplanLocation, task: () => Promise<T>): Promise<T> {
    return this.queued(`${location.folder}/${location.reviewId}`, task)
  }

  /** Serialize publishing a new round with comment writes, which only the newest round takes. */
  serializedRounds<T>(folder: string, task: () => Promise<T>): Promise<T> {
    return this.queued(`${folder}/`, task)
  }

  private queued<T>(key: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(key) ?? Promise.resolve()).then(task, task)
    const settled = next.catch(() => undefined)
    this.queues.set(key, settled)
    void settled.then(() => {
      if (this.queues.get(key) === settled) {
        this.queues.delete(key)
      }
    })
    return next
  }

  /** Create `<root>/<folder>/ultraplan` one level at a time, refusing any existing symlink. */
  private async ensureDirectory(folder: string): Promise<void> {
    await mkdir(this.scratchRoot(), { recursive: true, mode: 0o700 })
    const root = await realpath(this.scratchRoot())
    let current = root
    for (const part of [folder, ULTRAPLAN_SUBDIRECTORY]) {
      current = join(current, part)
      try {
        await mkdir(current, { mode: 0o700 })
      } catch (error) {
        if (!hasErrorCode(error, 'EEXIST')) {
          throw error
        }
      }
      const stats = await lstat(current)
      if (stats.isSymbolicLink() || !stats.isDirectory()) {
        throw new Error('The session scratch folder cannot be a symlink.')
      }
    }
  }

  async publish(
    folder: string,
    title: string,
    blocks: UltraplanBlock[],
    lineage?: { series: string; previous: string; after: string }
  ): Promise<{ location: UltraplanLocation; document: UltraplanDocument; path: string }> {
    if (!ULTRAPLAN_SESSION_FOLDER.test(folder)) {
      throw new Error('Invalid session scratch folder')
    }
    const cleanTitle = cleanText(title).replace(/\s+/g, ' ').trim().slice(0, ULTRAPLAN_MAX_TITLE)
    const location = { folder, reviewId: randomBytes(24).toString('hex') }
    // Publish exactly what later reads accept, so a returned link always loads.
    const document = validateDocument({
      version: 1,
      reviewId: location.reviewId,
      title: cleanTitle || 'Plan review',
      state: 'open',
      revision: 0,
      // Rounds are ordered by this, so a new one is always later than the one it revises.
      createdAt: new Date(
        Math.max(Date.now(), lineage ? Date.parse(lineage.after) + 1 : 0)
      ).toISOString(),
      ...(lineage && { series: lineage.series, previous: lineage.previous }),
      blocks,
      comments: []
    })
    await this.ensureDirectory(folder)
    await this.write(location, document)
    return { location, document, path: this.filePath(location) }
  }

  /**
   * Run `change` on the current review under its lock. A returned document is written, then passed to
   * `onCommitted` while the lock is still held so live events go out in revision order.
   */
  commit(
    location: UltraplanLocation,
    change: (document: UltraplanDocument) => UltraplanDocument | undefined,
    onCommitted: (document: UltraplanDocument) => void
  ): Promise<UltraplanDocument> {
    return this.serialized(location, async () => {
      const document = await this.read(location)
      const next = change(document)
      if (!next) {
        return document
      }
      await this.write(location, next)
      onCommitted(next)
      return next
    })
  }

  /** Close the review and return its committed state; a repeat returns the same result. */
  collect(
    location: UltraplanLocation,
    onCollected: (document: UltraplanDocument) => void
  ): Promise<UltraplanDocument> {
    return this.serialized(location, async () => {
      const document = await this.read(location)
      if (document.state === 'collected') {
        onCollected(document)
        return document
      }
      const next: UltraplanDocument = {
        ...document,
        state: 'collected',
        revision: document.revision + 1,
        collectedAt: new Date().toISOString()
      }
      await this.write(location, next)
      onCollected(next)
      return next
    })
  }

  /** Find a review by id across session folders, for a collector that did not name its session. */
  async locate(reviewId: string, folder?: string): Promise<UltraplanLocation> {
    if (!ULTRAPLAN_REVIEW_ID.test(reviewId)) {
      throw new UltraplanError(400, 'Invalid review id.')
    }
    if (folder !== undefined) {
      const location = { folder, reviewId }
      if (this.isLocation(folder, reviewId) && (await this.exists(location))) {
        return location
      }
      throw new UltraplanError(404, `Review ${reviewId} was not found in this session.`)
    }
    let folders: string[] = []
    try {
      folders = await readdir(this.scratchRoot())
    } catch {
      folders = []
    }
    for (const name of folders) {
      const location = { folder: name, reviewId }
      if (ULTRAPLAN_SESSION_FOLDER.test(name) && (await this.exists(location).catch(() => false))) {
        return location
      }
    }
    throw new UltraplanError(404, `Review ${reviewId} was not found.`)
  }
}

import { createHash, timingSafeEqual } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { hasErrorCode } from '#shared/errors/errno-code'

export const STATUS_API_KEY_ENV = 'ORCA_STATUS_API_KEY'
export const STATUS_API_KEY_CONFIG_DIR = 'config'
export const STATUS_API_KEY_FILENAME = 'status-api-key'

export type StatusApiKeySource = {
  userDataPath: string
  env?: NodeJS.ProcessEnv
}

type CachedFileKeys = {
  mtimeMs: number
  size: number
  digests: Buffer[]
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest()
}

function parseEnvKeys(raw: string | undefined): string[] {
  if (!raw) {
    return []
  }
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function parseFileKeys(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
}

/**
 * Reloads `<userDataPath>/config/status-api-key` on mtime change so keys rotate without restarting
 * orcad. The legacy `<userDataPath>/status-api-key` counts only while the first file is absent.
 */
export class StatusApiKeyVerifier {
  private readonly keyFilePaths: readonly string[]
  private readonly env: NodeJS.ProcessEnv
  private readonly cachedFiles = new Map<string, CachedFileKeys>()

  constructor({ userDataPath, env = process.env }: StatusApiKeySource) {
    this.keyFilePaths = [
      join(userDataPath, STATUS_API_KEY_CONFIG_DIR, STATUS_API_KEY_FILENAME),
      join(userDataPath, STATUS_API_KEY_FILENAME)
    ]
    this.env = env
  }

  private async configuredDigests(): Promise<Buffer[]> {
    const digests: Buffer[] = []
    for (const key of parseEnvKeys(this.env[STATUS_API_KEY_ENV])) {
      digests.push(sha256(key))
    }
    for (const keyFilePath of this.keyFilePaths) {
      try {
        const stats = await stat(keyFilePath)
        const cached = this.cachedFiles.get(keyFilePath)
        if (cached && cached.mtimeMs === stats.mtimeMs && cached.size === stats.size) {
          digests.push(...cached.digests)
        } else {
          const fileDigests = parseFileKeys(await readFile(keyFilePath, 'utf8')).map(sha256)
          this.cachedFiles.set(keyFilePath, {
            mtimeMs: stats.mtimeMs,
            size: stats.size,
            digests: fileDigests
          })
          digests.push(...fileDigests)
        }
        break
      } catch (error) {
        this.cachedFiles.delete(keyFilePath)
        // An unreadable current file must not bring a replaced legacy key back.
        if (!hasErrorCode(error, 'ENOENT')) {
          break
        }
      }
    }
    return digests
  }

  async isEnabled(): Promise<boolean> {
    return (await this.configuredDigests()).length > 0
  }

  async verify(candidate: string | null): Promise<boolean> {
    if (!candidate) {
      return false
    }
    const digests = await this.configuredDigests()
    if (digests.length === 0) {
      return false
    }
    const provided = sha256(candidate)
    let matched = false
    for (const expected of digests) {
      if (timingSafeEqual(provided, expected)) {
        matched = true
      }
    }
    return matched
  }
}

export function extractStatusApiKeyFromHeaders(
  headers: Readonly<Record<string, string | string[] | undefined>>
): string | null {
  const auth = headers.authorization
  const authValue = Array.isArray(auth) ? auth[0] : auth
  if (typeof authValue === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(authValue.trim())
    if (match?.[1]?.trim()) {
      return match[1].trim()
    }
  }
  const apiKey = headers['x-api-key']
  const apiKeyValue = Array.isArray(apiKey) ? apiKey[0] : apiKey
  if (typeof apiKeyValue === 'string' && apiKeyValue.trim().length > 0) {
    return apiKeyValue.trim()
  }
  return null
}

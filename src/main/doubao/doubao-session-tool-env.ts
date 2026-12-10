// Writes each doubao chat's tool environment where Orca's CLI looks it up (doubao-session-files).
import { randomBytes } from 'node:crypto'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { SHARED_TOOL_PROCESS_SESSION_ID_PATTERN } from '../../shared/agent-session/lifecycle/launch/agent-session-caller-env'
import { doubaoOrcaSessionsDir } from '../../shared/doubao/doubao-session-files'
import { inSessionFileTurn } from '../hermes/hermes-session-file-queue'
import type { PublishSharedToolProcessSessionEnv } from '../runtime/agent-session/environment/shared-tool-process-session-env'

const SESSION_ID_RE = new RegExp(`^${SHARED_TOOL_PROCESS_SESSION_ID_PATTERN}$`)

/** Each file's latest publication: a reopened chat's file outlives the earlier child's withdrawal. */
const owners = new Map<string, symbol>()

export const publishDoubaoSessionToolEnv: PublishSharedToolProcessSessionEnv = async ({
  env,
  providerSessionId,
  values,
  live
}) => {
  if (!SESSION_ID_RE.test(providerSessionId)) {
    throw new Error('doubao named its session with characters Orca does not write to a file name')
  }
  const dir = doubaoOrcaSessionsDir(env)
  const file = join(dir, `${providerSessionId}.json`)
  const publication = Symbol(providerSessionId)
  await inSessionFileTurn(file, async () => {
    if (!live()) {
      return
    }
    await mkdir(dir, { recursive: true, mode: 0o700 })
    // Renamed into place so a tool spawned meanwhile never reads half a file.
    const staged = `${file}.${randomBytes(6).toString('hex')}.tmp`
    await writeFile(staged, JSON.stringify(values), { mode: 0o600 })
    await rename(staged, file)
    owners.set(file, publication)
  })
  return () =>
    inSessionFileTurn(file, async () => {
      if (owners.get(file) === publication) {
        owners.delete(file)
        await rm(file, { force: true })
      }
    })
}

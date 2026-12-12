import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { publishDoubaoSessionToolEnv } from '../../main/doubao/doubao-session-tool-env'
import { adoptSessionToolCaller } from './session-tool-caller'

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-doubao-'))
  const login = join(root, 'doubao_cli', 'doubao-cli-pc-login', 'account')
  await mkdir(login, { recursive: true })
  await writeFile(
    join(login, 'db_storage.json'),
    JSON.stringify({ values: { 'acp:conversation:222': JSON.stringify('session-b') } })
  )
})

afterEach(() => rm(root, { recursive: true, force: true }))

/** The environment a tool of doubao's shared service sees when chat A started that service. */
function toolEnv(conversationId: string): NodeJS.ProcessEnv {
  return {
    XDG_DATA_HOME: root,
    MCP_VM_CONVERSATION_ID: conversationId,
    ORCA_AGENT_SESSION_ID: 'chat-a',
    ORCA_AGENT_SESSION_TOOL_TOKEN: 'token-a'
  }
}

const publishChatB = () =>
  publishDoubaoSessionToolEnv({
    env: { XDG_DATA_HOME: root },
    providerSessionId: 'session-b',
    values: { ORCA_AGENT_SESSION_TOOL_TOKEN: 'token-b' },
    live: () => true,
    mustReach: false
  })

describe('a doubao tool command', () => {
  it('runs as its own chat, never as the one whose environment it inherited', async () => {
    await publishChatB()
    const env = toolEnv('222')
    const trade = vi.fn(async () => ({ env: { ORCA_AGENT_SESSION_ID: 'chat-b' } }))

    await adoptSessionToolCaller(env, trade)

    expect(trade).toHaveBeenCalledWith('token-b')
    expect(env.ORCA_AGENT_SESSION_ID).toBe('chat-b')
  })

  it('runs nothing for a conversation Orca has no open chat for', async () => {
    await publishChatB()
    const trade = vi.fn()

    await expect(adoptSessionToolCaller(toolEnv('333'), trade)).rejects.toMatchObject({
      code: 'session_tool_caller_missing'
    })
    expect(trade).not.toHaveBeenCalled()
  })

  it('runs nothing when two sign-ins name different sessions for the conversation', async () => {
    await publishChatB()
    const other = join(root, 'doubao_cli', 'doubao-cli-pc-login', 'other')
    await mkdir(other)
    await writeFile(
      join(other, 'db_storage.json'),
      JSON.stringify({ values: { 'acp:conversation:222': JSON.stringify('session-c') } })
    )
    const trade = vi.fn()

    await expect(adoptSessionToolCaller(toolEnv('222'), trade)).rejects.toMatchObject({
      code: 'session_tool_caller_missing'
    })
    expect(trade).not.toHaveBeenCalled()
  })

  it('runs nothing in a doubao process that names no conversation', async () => {
    const env = { XDG_DATA_HOME: root, ORCA_SHARED_TOOL_PROCESS_PROVIDER: 'doubao' }

    await expect(adoptSessionToolCaller(env, vi.fn())).rejects.toMatchObject({
      code: 'session_tool_caller_missing'
    })
  })

  it('runs nothing once its chat closed', async () => {
    const withdraw = await publishChatB()
    await withdraw()

    await expect(adoptSessionToolCaller(toolEnv('222'), vi.fn())).rejects.toMatchObject({
      code: 'session_tool_caller_missing'
    })
  })
})

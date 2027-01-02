import { afterEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createServer, type Server } from 'node:http'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  RuntimeWorktreeAgentRow,
  RuntimeWorktreePsResult,
  RuntimeWorktreePsSummary
} from '#shared/worktree/catalog/runtime-worktree-contracts'
import {
  AGENT_STATUS_API_PATH,
  AGENT_STATUS_STREAM_PATH,
  withAgentStatusApi,
  type AgentStatusApiRuntime
} from './agent-status-api-handler'
import { projectAgentStatusApiResponse } from './agent-status-api-projection'
import { attachRuntimeWorktreeAgentRows } from '../workspaces/process-listing/runtime-worktree-agent-rows'
import type { AgentDispatches } from './agent-status-api-workers'
import type { AgentStatusUpdateSubscriber } from './agent-status-api-stream'
import { STATUS_API_KEY_CONFIG_DIR, STATUS_API_KEY_FILENAME } from './agent-status-api-keys'

const tempDirs: string[] = []
const servers: Server[] = []

afterEach(async () => {
  while (servers.length > 0) {
    const server = servers.pop()!
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

function makeAgentRow(overrides: Partial<RuntimeWorktreeAgentRow>): RuntimeWorktreeAgentRow {
  return {
    paneKey: 'structured-agent-session-1:leaf-1',
    orcaSessionId: 'session-1',
    parentPaneKey: null,
    state: 'working',
    agentType: 'claude',
    prompt: '  fix   the   bug  ',
    taskTitle: null,
    displayName: null,
    conversationName: 'Fix Auth Bug',
    lastAssistantMessage: 'Working on it',
    toolName: 'Bash',
    toolInput: null,
    interrupted: false,
    stateStartedAt: 1_000_000,
    updatedAt: 1_005_000,
    structuredHostOwned: true,
    ...overrides
  }
}

function makeWorktree(agents: RuntimeWorktreeAgentRow[]): RuntimeWorktreePsResult {
  const worktree = {
    worktreeId: 'repo::/work',
    repoId: 'repo',
    repo: 'dora',
    path: '/work',
    branch: 'refs/heads/main',
    isArchived: false,
    isMainWorktree: true,
    hasHostSidebarActivity: true,
    parentWorktreeId: null,
    childWorktreeIds: [],
    displayName: 'Dora',
    workspaceStatus: 'in-progress',
    sortOrder: 1,
    linkedIssue: null,
    linkedPR: null,
    linkedLinearIssue: null,
    linkedGitLabMR: null,
    linkedGitLabIssue: null,
    comment: '',
    isPinned: false,
    isActive: false,
    unread: false,
    liveTerminalCount: 0,
    hasAttachedPty: false,
    lastOutputAt: null,
    preview: '',
    status: 'working',
    agents
  } satisfies RuntimeWorktreePsSummary
  return { worktrees: [worktree], totalCount: 1, truncated: false }
}

async function startServer(options: {
  userDataPath: string
  env?: NodeJS.ProcessEnv
  ps: RuntimeWorktreePsResult | (() => RuntimeWorktreePsResult)
  now?: () => number
  dispatches?: AgentStatusApiRuntime['agentDispatches']
  subscribeUpdates?: AgentStatusUpdateSubscriber
  onWorktreeRowsChanged?: AgentStatusApiRuntime['onWorktreeRowsChanged']
  sseDebounceMs?: number
  sseHeartbeatMs?: number
  sseReconcileMs?: number
}): Promise<{ baseUrl: string }> {
  const runtime: AgentStatusApiRuntime = {
    getWorktreePs: async (_limit, _includeAgents, _includeArchived, _worktreeId, psOptions) => {
      // Headless orcad only populates row.activity when hostReadMarks is requested.
      expect(psOptions?.hostReadMarks).toBe(true)
      expect(psOptions?.agentInventory).toBe(true)
      return typeof options.ps === 'function' ? options.ps() : options.ps
    },
    agentDispatches: options.dispatches ?? (() => undefined),
    onWorktreeRowsChanged: options.onWorktreeRowsChanged ?? (() => () => {})
  }
  const handler = withAgentStatusApi(
    {
      runtime,
      userDataPath: options.userDataPath,
      env: options.env ?? {},
      now: options.now ?? (() => 1_010_000),
      host: 'test-host',
      subscribeUpdates: options.subscribeUpdates,
      sseDebounceMs: options.sseDebounceMs,
      sseHeartbeatMs: options.sseHeartbeatMs,
      sseReconcileMs: options.sseReconcileMs
    },
    (_req, res) => {
      res.writeHead(418).end('fallback')
    }
  )
  const server = createServer(handler)
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port')
  }
  return { baseUrl: `http://127.0.0.1:${address.port}` }
}

describe('agent-status-api-handler security and filtering', () => {
  it('hands malformed request targets to the fallback instead of throwing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-status-api-'))
    tempDirs.push(dir)
    const { baseUrl } = await startServer({ userDataPath: dir, ps: makeWorktree([]) })
    const port = Number(new URL(baseUrl).port)
    for (const target of ['//', '//foo:99999/', '//:bad', 'http://[invalid']) {
      const reply = await new Promise<string>((resolve, reject) => {
        const socket = connect(port, '127.0.0.1', () =>
          socket.write(`GET ${target} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)
        )
        let text = ''
        socket.on('data', (chunk) => (text += String(chunk)))
        socket.on('end', () => resolve(text))
        socket.on('error', reject)
      })
      expect(reply).toMatch(/^HTTP\/1\.1 418/)
    }
  })

  it('ignores the legacy key file once the current one exists', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-status-api-'))
    tempDirs.push(dir)
    writeFileSync(join(dir, STATUS_API_KEY_FILENAME), 'old-key')
    const { baseUrl } = await startServer({ userDataPath: dir, ps: makeWorktree([]) })
    const status = async (key: string) =>
      (await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`, { headers: { 'X-API-Key': key } })).status
    expect(await status('old-key')).toBe(200)
    mkdirSync(join(dir, STATUS_API_KEY_CONFIG_DIR))
    writeFileSync(join(dir, STATUS_API_KEY_CONFIG_DIR, STATUS_API_KEY_FILENAME), 'new-key')
    expect([await status('new-key'), await status('old-key')]).toEqual([200, 401])
  })

  it('returns 404 when no API key is configured and passes non-matching routes to fallback', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-status-api-'))
    tempDirs.push(dir)
    const { baseUrl } = await startServer({ userDataPath: dir, ps: makeWorktree([]) })

    const apiRes = await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`)
    expect(apiRes.status).toBe(404)

    const fallbackRes = await fetch(`${baseUrl}/other`)
    expect(fallbackRes.status).toBe(418)
  })

  it('enforces API key headers, rejects query keys, and reloads key files live', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-status-api-'))
    tempDirs.push(dir)
    const configDir = join(dir, STATUS_API_KEY_CONFIG_DIR)
    mkdirSync(configDir, { recursive: true })
    const keyFile = join(configDir, STATUS_API_KEY_FILENAME)
    writeFileSync(keyFile, '# comment\nsecret-key-alpha\n', 'utf8')

    const ps = makeWorktree([
      makeAgentRow({
        paneKey: 'structured-agent-session-wait:leaf',
        state: 'waiting',
        conversationName: 'Need Reply',
        stateStartedAt: 1_001_000,
        updatedAt: 1_002_000
      }),
      makeAgentRow({
        paneKey: 'structured-agent-session-work:leaf',
        state: 'working',
        conversationName: 'Active Task',
        stateStartedAt: 1_003_000,
        updatedAt: 1_006_000
      }),
      makeAgentRow({
        paneKey: 'structured-agent-session-mon:leaf',
        state: 'working',
        workingMode: 'monitoring',
        conversationName: 'Background Build',
        mainAgent: { state: 'done', outcome: 'success', stateStartedAt: 1_000_000 },
        stateStartedAt: 1_000_000,
        updatedAt: 1_004_000
      }),
      makeAgentRow({
        paneKey: 'structured-agent-session-fail:leaf',
        state: 'done',
        conversationName: 'Failed Run',
        mainAgent: { state: 'done', outcome: 'failure', stateStartedAt: 1_000_500 },
        stateStartedAt: 1_000_500,
        updatedAt: 1_000_500
      }),
      makeAgentRow({
        paneKey: 'structured-agent-session-unread:leaf',
        state: 'done',
        conversationName: 'Unread Done',
        activity: {
          listed: true,
          status: 'done',
          unread: true,
          clearable: true,
          sortAt: 1_000_200,
          title: 'Unread Done'
        },
        stateStartedAt: 1_000_200,
        updatedAt: 1_000_200
      }),
      makeAgentRow({
        paneKey: 'structured-agent-session-read:leaf',
        state: 'done',
        conversationName: 'Old Read Done',
        activity: {
          listed: true,
          status: 'done',
          unread: false,
          clearable: true,
          sortAt: 900_000,
          title: 'Old Read Done'
        },
        stateStartedAt: 900_000,
        updatedAt: 900_000
      }),
      makeAgentRow({
        paneKey: 'structured-agent-session-cleared:leaf',
        state: 'done',
        conversationName: 'Cleared Done',
        activity: { listed: false },
        stateStartedAt: 850_000,
        updatedAt: 850_000
      })
    ])

    const { baseUrl } = await startServer({ userDataPath: dir, ps })

    expect((await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`)).status).toBe(401)
    expect(
      (
        await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}?key=secret-key-alpha`, {
          headers: { Authorization: 'Bearer secret-key-alpha' }
        })
      ).status
    ).toBe(400)
    expect(
      (
        await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`, {
          headers: { Authorization: 'Bearer wrong-key' }
        })
      ).status
    ).toBe(401)

    const okRes = await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`, {
      headers: { Authorization: 'Bearer secret-key-alpha' }
    })
    expect(okRes.status).toBe(200)
    const snapshotSchema = z.object({
      version: z.number(),
      host: z.string(),
      agents: z.array(
        z.object({
          status: z.string(),
          sessionName: z.string(),
          lastInputSummary: z.string().nullable()
        })
      )
    })
    const body = snapshotSchema.parse(await okRes.json())
    expect(body.version).toBe(1)
    expect(body.host).toBe('test-host')
    expect(body.agents.map((a) => [a.status, a.sessionName])).toEqual([
      ['waiting', 'Need Reply'],
      ['failed', 'Failed Run'],
      ['working', 'Active Task'],
      ['monitoring', 'Background Build'],
      ['done_unread', 'Unread Done']
    ])
    expect(body.agents[0]?.lastInputSummary).toBe('fix the bug')

    // Explicit states filter includes done_read when requested.
    const allRes = await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}?states=done_read`, {
      headers: { 'X-API-Key': 'secret-key-alpha' }
    })
    expect(allRes.status).toBe(200)
    const allBody = z
      .object({ agents: z.array(z.object({ sessionName: z.string() })) })
      .parse(await allRes.json())
    expect(allBody.agents.map((a) => a.sessionName)).toEqual(['Old Read Done', 'Cleared Done'])

    // Live rotation of the key file takes effect immediately without restart.
    writeFileSync(keyFile, 'rotated-key-beta-123456\n', 'utf8')
    expect(
      (
        await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`, {
          headers: { Authorization: 'Bearer secret-key-alpha' }
        })
      ).status
    ).toBe(401)
    expect(
      (
        await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}`, {
          headers: { Authorization: 'Bearer rotated-key-beta-123456' }
        })
      ).status
    ).toBe(200)
  })

  it('streams initial and updated snapshots over SSE and closes when key is revoked', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-status-sse-'))
    tempDirs.push(dir)
    const keyFile = join(dir, STATUS_API_KEY_FILENAME)
    writeFileSync(keyFile, 'stream-secret-key\n', 'utf8')

    let currentPs = makeWorktree([
      makeAgentRow({
        paneKey: 'structured-agent-session-1:leaf',
        state: 'working',
        conversationName: 'Task Alpha',
        stateStartedAt: 1_000_000,
        updatedAt: 1_001_000
      })
    ])
    const listeners = new Set<() => void>()
    const notifyUpdate = (): void => {
      for (const listener of listeners) {
        listener()
      }
    }

    const { baseUrl } = await startServer({
      userDataPath: dir,
      ps: () => currentPs,
      subscribeUpdates: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      sseDebounceMs: 10,
      sseHeartbeatMs: 60_000,
      sseReconcileMs: 60_000
    })

    const controller = new AbortController()
    const res = await fetch(`${baseUrl}${AGENT_STATUS_STREAM_PATH}`, {
      headers: {
        Authorization: 'Bearer stream-secret-key',
        Accept: 'text/event-stream'
      },
      signal: controller.signal
    })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toContain('text/event-stream')
    expect(res.headers.get('x-accel-buffering')).toBe('no')

    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''

    const readNextEvent = async (): Promise<{ event: string; data: string }> => {
      while (true) {
        const boundary = buffer.indexOf('\n\n')
        if (boundary !== -1) {
          const block = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          let eventName = 'message'
          const dataLines: string[] = []
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim()
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim())
            }
          }
          if (dataLines.length > 0) {
            return { event: eventName, data: dataLines.join('\n') }
          }
          continue
        }
        const { value, done } = await reader.read()
        if (done) {
          throw new Error('SSE stream ended unexpectedly')
        }
        buffer += decoder.decode(value, { stream: true })
      }
    }

    const sseAgentsSchema = z.object({
      agents: z.array(z.object({ status: z.string(), sessionName: z.string() }))
    })
    const first = await readNextEvent()
    expect(first.event).toBe('snapshot')
    const firstPayload = sseAgentsSchema.parse(JSON.parse(first.data))
    expect(firstPayload.agents).toEqual([
      expect.objectContaining({ status: 'working', sessionName: 'Task Alpha' })
    ])

    // Mutate state and fire update notification -> client receives live SSE update.
    currentPs = makeWorktree([
      makeAgentRow({
        paneKey: 'structured-agent-session-1:leaf',
        state: 'waiting',
        conversationName: 'Task Alpha',
        stateStartedAt: 1_005_000,
        updatedAt: 1_005_000
      })
    ])
    notifyUpdate()

    const second = await readNextEvent()
    expect(second.event).toBe('snapshot')
    const secondPayload = sseAgentsSchema.parse(JSON.parse(second.data))
    expect(secondPayload.agents[0]?.status).toBe('waiting')

    // Revoking key closes active stream with unauthorized error on next event.
    writeFileSync(keyFile, 'brand-new-key\n', 'utf8')
    notifyUpdate()
    const revoked = await readNextEvent()
    expect(revoked.event).toBe('error')
    expect(JSON.parse(revoked.data)).toEqual({ error: 'unauthorized' })

    controller.abort()
  })

  it('sends an agent the state of its workers, with an approval that only the dispatch knows of', async () => {
    const userDataPath = mkdtempSync(join(tmpdir(), 'agent-status-workers-'))
    tempDirs.push(userDataPath)
    const dispatches: AgentDispatches = {
      worker: { attention: { categories: ['approval'], requiresAction: true } }
    }
    let answered = false
    const { baseUrl } = await startServer({
      userDataPath,
      env: { ORCA_STATUS_API_KEY: 'test-status-key-0123456789abcdef' },
      dispatches: () => (answered ? {} : dispatches),
      ps: makeWorktree([
        makeAgentRow({ paneKey: 'owner', state: 'done' }),
        makeAgentRow({ paneKey: 'worker', parentPaneKey: 'owner', state: 'done' })
      ])
    })
    const owner = async () => {
      const response = await fetch(`${baseUrl}${AGENT_STATUS_API_PATH}?states=waiting,done_read`, {
        headers: { Authorization: 'Bearer test-status-key-0123456789abcdef' }
      })
      const { agents } = z
        .object({ agents: z.array(z.object({ id: z.string() }).passthrough()) })
        .parse(await response.json())
      return agents.find(({ id }) => id === 'owner')
    }
    expect(await owner()).toMatchObject({
      status: 'waiting',
      workers: { running: 1, total: 1, failed: 0 }
    })
    answered = true
    expect(await owner()).toMatchObject({ status: 'done_read', workers: null })
  })

  it('marks agents another agent dispatched, also when only the terminal of that agent is known', () => {
    const worktree = makeWorktree([]).worktrees[0]!
    const dispatches = {
      'by-pane': { parentPaneKey: 'own', dispatchStatus: 'dispatched' as const },
      'by-handle': { parentTerminalHandle: 'term-1' },
      'by-gone-handle': { parentTerminalHandle: 'term-2' }
    }
    attachRuntimeWorktreeAgentRows({
      summaries: new Map([['w', worktree]]),
      rowSources: new Map(
        ['own', 'by-pane', 'by-handle', 'by-gone-handle'].map((paneKey) => [
          paneKey,
          {
            paneKey,
            tabId: paneKey,
            ...(paneKey === 'own' ? { terminalHandle: 'term-1' } : {}),
            worktreeId: 'repo::/work',
            status: {
              agentType: 'claude',
              state: 'working',
              connectionId: null,
              receivedAt: 1_005_000,
              stateStartedAt: 1_000_000,
              prompt: '',
              paneKey
            },
            connectionId: null,
            state: 'working' as const,
            agentType: 'claude' as const,
            prompt: '',
            lastAssistantMessage: null,
            toolName: null,
            toolInput: null,
            interrupted: false,
            stateStartedAt: 1_000_000,
            updatedAt: 1_005_000
          }
        ])
      ),
      terminalTitleEvidenceByRow: new Map(),
      orchestrationByPaneKey: dispatches,
      getSummary: () => worktree
    })
    const { agents } = projectAgentStatusApiResponse(
      { ...makeWorktree([]), worktrees: [worktree] },
      { now: 1_006_000, dispatches }
    )
    expect(Object.fromEntries(agents.map(({ id, isWorker }) => [id, isWorker]))).toEqual({
      own: false,
      'by-pane': true,
      'by-handle': true,
      // Its coordinator isn't listed, so nobody else shows its work.
      'by-gone-handle': false
    })
  })

  it('streams a row change that no hook reports, without waiting for the reconcile', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'orca-status-rows-'))
    tempDirs.push(dir)
    writeFileSync(join(dir, STATUS_API_KEY_FILENAME), 'rows-key\n', 'utf8')
    let title = 'Old title'
    const listeners = new Set<() => void>()
    const { baseUrl } = await startServer({
      userDataPath: dir,
      ps: () => makeWorktree([makeAgentRow({ conversationName: title })]),
      onWorktreeRowsChanged: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      },
      sseDebounceMs: 10,
      sseHeartbeatMs: 60_000,
      sseReconcileMs: 60_000
    })
    const controller = new AbortController()
    const res = await fetch(`${baseUrl}${AGENT_STATUS_STREAM_PATH}`, {
      headers: { Authorization: 'Bearer rows-key' },
      signal: controller.signal
    })
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let received = ''
    const readUntil = async (text: string): Promise<void> => {
      while (!received.includes(text)) {
        const { value, done } = await reader.read()
        if (done) {
          throw new Error('SSE stream ended unexpectedly')
        }
        received += decoder.decode(value, { stream: true })
      }
    }
    await readUntil('Old title')
    title = 'New title'
    listeners.forEach((listener) => listener())
    await readUntil('New title')

    controller.abort()
    await expect.poll(() => listeners.size).toBe(0)
  })
})

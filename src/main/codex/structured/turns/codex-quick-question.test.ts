import { expect, it, vi } from 'vitest'
import { CodexAppServerRequestError } from '../../app-server/codex-app-server-request-error'
import { codexQuickQuestion } from './codex-quick-question'

// Left running, a dropped question still spends the account's usage, and a wrong turn or a missing
// in-progress flag makes Codex refuse every question asked while the chat works.
it('samples the newest turn even while it runs, and cancels that sample when the caller leaves', async () => {
  const caller = new AbortController()
  const request = vi.fn(
    async (
      method: string,
      _params: unknown,
      options?: { onRequestId?: (id: number) => void }
    ): Promise<unknown> => {
      if (method === 'thread/turns/list') {
        return { data: [{ id: 'turn-2', status: 'inProgress' }] }
      }
      if (method === 'thread/sample') {
        options?.onRequestId?.(7)
        caller.abort()
        throw new Error('sample canceled')
      }
      return {}
    }
  )
  const ask = codexQuickQuestion(() => ({ threadId: 'thread-1', connection: { request } }))

  await expect(
    ask({ sessionId: 'chat', question: 'Why?', history: [], signal: caller.signal })
  ).rejects.toThrow('sample canceled')
  expect(request.mock.calls[1]?.[1]).toMatchObject({
    threadId: 'thread-1',
    expectedTurnId: 'turn-2',
    allowInProgressTurn: true
  })
  expect(request.mock.calls.at(-1)?.slice(0, 2)).toEqual(['thread/sample/cancel', { requestId: 7 }])
})

// A queued message or a goal starts its turn at any moment, and Codex samples only the newest one.
it('asks again about the new turn when one starts between its two requests', async () => {
  const turns = ['turn-1', 'turn-2']
  const sampled: unknown[] = []
  const request = vi.fn(async (method: string, params: unknown): Promise<unknown> => {
    if (method === 'thread/turns/list') {
      return { data: [{ id: turns.shift() }] }
    }
    sampled.push(params)
    if (sampled.length === 1) {
      throw new CodexAppServerRequestError(
        method,
        -32600,
        'codex app-server thread/sample failed: sample source turn must be the latest turn'
      )
    }
    return { text: 'Because.' }
  })
  const ask = codexQuickQuestion(() => ({ threadId: 'thread-1', connection: { request } }))

  await expect(ask({ sessionId: 'chat', question: 'Why?', history: [] })).resolves.toBe('Because.')
  expect(sampled).toMatchObject([{ expectedTurnId: 'turn-1' }, { expectedTurnId: 'turn-2' }])
})

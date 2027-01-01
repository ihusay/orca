import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, it, vi } from 'vitest'
import { WebSocketServer, type WebSocket } from 'ws'
import type { CloudDictationSession } from './cloud-dictation-session'
import { createOpenAiLiveTranscriber } from './openai-live-stream'
import { OpenAiTranscriptionSession } from '../openai-transcription-client'
import { isCloudVoiceBlockedByTeam } from '../voice-team-policy'
import { stopWhenTeamBlocks } from './stop-when-team-blocks'
import type { LiveStreamHandlers } from './live-transcriber'
import { StreamingCloudSession } from './streaming-cloud-session'

vi.mock('../voice-team-policy', () => {
  const isCloudVoiceBlockedByTeam = vi.fn(() => false)
  return {
    isCloudVoiceBlockedByTeam,
    assertTeamAllowsCloudVoice: () => {
      if (isCloudVoiceBlockedByTeam()) {
        throw new Error('blocked')
      }
    }
  }
})

const RATE = 24_000
const servers: WebSocketServer[] = []

afterEach(() => {
  vi.mocked(isCloudVoiceBlockedByTeam).mockReturnValue(false)
  for (const server of servers.splice(0)) {
    server.clients.forEach((client) => client.terminate())
    server.close()
  }
})

type Connection = { samples: number[]; commits: number[]; socket: WebSocket }

/** Speaks OpenAI's live protocol; each connection records the audio positions it was asked to commit. */
function portOf(server: { address: () => AddressInfo | string | null }): number {
  const address = server.address()
  if (address === null || typeof address === 'string') {
    throw new Error('The server has no port')
  }
  return address.port
}

async function startServer(
  onCommit: (connection: Connection, number: number, commit: number) => void
): Promise<{ url: string; connections: Connection[] }> {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  servers.push(server)
  await once(server, 'listening')
  const connections: Connection[] = []
  server.on('connection', (socket) => {
    const connection: Connection = { samples: [], commits: [], socket }
    const number = connections.push(connection) - 1
    socket.on('message', (data) => {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the client under test writes these events.
      const event = JSON.parse(String(data)) as { type: string; audio?: string }
      if (event.type === 'session.update') {
        socket.send('{"type":"session.updated"}')
      } else if (event.type === 'input_audio_buffer.append') {
        const pcm = Buffer.from(event.audio ?? '', 'base64')
        for (let at = 0; at < pcm.length; at += 2) {
          connection.samples.push(pcm.readInt16LE(at))
        }
      } else if (event.type === 'input_audio_buffer.commit') {
        connection.commits.push(connection.samples.length)
        const commit = connection.commits.length - 1
        socket.send(
          JSON.stringify({ type: 'input_audio_buffer.committed', item_id: `${number}-${commit}` })
        )
        onCommit(connection, number, commit)
      }
    })
  })
  return { url: `ws://127.0.0.1:${portOf(server)}`, connections }
}

function complete({ socket }: Connection, itemId: string, transcript: string): void {
  socket.send(
    JSON.stringify({
      type: 'conversation.item.input_audio_transcription.completed',
      item_id: itemId,
      transcript
    })
  )
}

function createSession(
  url: string,
  recording: Partial<CloudDictationSession>,
  uploadsAlike = true
) {
  const partials: string[] = []
  const session = new StreamingCloudSession({
    live: createOpenAiLiveTranscriber({
      resolveTarget: async () => ({ url, model: 'test', apiKey: 'test-key', label: 'Test' }),
      uploadsAlike
    }),
    recording: {
      feedAudio: () => false,
      finish: async () => '',
      cancel: () => undefined,
      ...recording
    },
    onPartial: (text) => partials.push(text),
    onFatal: (message) => partials.push(`fatal: ${message}`)
  })
  return { session, partials }
}

const speech = (seconds: number): Float32Array => new Float32Array(seconds * RATE).fill(0.3)
const silence = (seconds: number): Float32Array => new Float32Array(seconds * RATE)

// Two waits below may each take ten seconds on a slow machine.
it('resends exactly the unfinished segments after a drop, in order', async () => {
  const { url, connections } = await startServer((connection, number, commit) => {
    if (number === 0 && commit === 0) {
      complete(connection, '0-0', 'first.')
    } else if (number === 0) {
      connection.socket.terminate()
    } else if (commit === 1) {
      // Finals may arrive out of order.
      complete(connection, '1-1', 'third.')
      complete(connection, '1-0', 'second.')
    }
  })
  const { session, partials } = createSession(url, {})
  session.feedAudio(speech(30), RATE)
  session.feedAudio(silence(2), RATE)
  await vi.waitFor(() => expect(partials).toEqual(['first.']))
  const firstCommit = connections[0].commits[0]
  session.feedAudio(speech(30), RATE)
  session.feedAudio(silence(2), RATE)
  // Apart, so a slow machine shows which step it was.
  await vi.waitFor(() => expect(connections[0].commits).toHaveLength(2), 10_000)
  await vi.waitFor(() => expect(connections).toHaveLength(2), 10_000)
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('first. second. third.')
  expect(connections[1].samples).toHaveLength(65 * RATE - firstCommit)
}, 30_000)

it.each([
  'null',
  '[]',
  '{"type":"error","error":{"message":5}}',
  '{"type":"conversation.item.input_audio_transcription.completed","item_id":"0-0","transcript":{}}',
  '{"type":"conversation.item.input_audio_transcription.completed","item_id":"0-0","transcript":null}',
  '{"type":"conversation.item.input_audio_transcription.completed","item_id":"0-0"}'
])('uses the recording when the server sends %s', async (event) => {
  const { url } = await startServer(({ socket }) => socket.send(event))
  const { session } = createSession(url, { finish: async () => 'whole recording' })
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('whole recording')
})

it('takes an empty final text as nothing said', async () => {
  const { url } = await startServer((connection) => complete(connection, '0-0', ''))
  const { session } = createSession(url, { finish: async () => 'whole recording' })
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('')
})

it('stops retrying when only a later segment ever succeeds', () => {
  vi.useFakeTimers()
  const streams: LiveStreamHandlers[] = []
  const session = new StreamingCloudSession({
    live: {
      sampleRate: RATE,
      open: (handlers) => {
        streams.push(handlers)
        return { sendAudio: () => undefined, endSegment: () => undefined, close: () => undefined }
      }
    },
    recording: { feedAudio: () => false, finish: async () => '', cancel: () => undefined },
    onPartial: () => undefined,
    onFatal: () => undefined
  })
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const handlers = streams.at(-1)
    handlers?.onOpen()
    handlers?.onSegment({ index: 1, text: 'later', final: true })
    handlers?.onEnd({ action: 'retry', message: 'first failed' })
    vi.advanceTimersByTime(10_000)
  }
  expect(streams).toHaveLength(4)
  session.cancel()
  vi.useRealTimers()
})

it('transcribes the whole recording when live text has gaps', async () => {
  const silent = await startServer((connection) =>
    connection.socket.send('{"type":"error","error":{"code":"rate_limit_exceeded"}}')
  )
  const { session } = createSession(silent.url, { finish: async () => 'whole recording' })
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('whole recording')
})

it('uses the recording when the server cuts segments on its own', async () => {
  const { url } = await startServer((connection) => {
    for (const item of ['a', 'b', 'c']) {
      complete(connection, item, item)
    }
  })
  const { session } = createSession(url, { finish: async () => 'whole recording' })
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('whole recording')
})

it('keeps the recording when a compatible server refuses only the live connection', async () => {
  const server = createServer((_request, response) => response.end())
  server.on('upgrade', (_request, socket) =>
    socket.end('HTTP/1.1 401 Unauthorized\r\nContent-Length: 0\r\n\r\n')
  )
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const url = `ws://127.0.0.1:${portOf(server)}`
  const { session, partials } = createSession(url, { finish: async () => 'whole recording' }, false)
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('whole recording')
  expect(partials).toEqual([])
  server.close()
})

it('uploads the recording for real once live text is lost', async () => {
  const { url } = await startServer(({ socket }) =>
    socket.send('{"type":"error","error":{"code":"rate_limit_exceeded"}}')
  )
  const api = createServer((request, response) => {
    request.resume()
    request.on('end', () => response.end('{"text":"uploaded"}'))
  })
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  const recording = new OpenAiTranscriptionSession(() => ({
    url: `http://127.0.0.1:${portOf(api)}`,
    model: 'test',
    apiKey: '',
    label: 'Test'
  }))
  const { session } = createSession(url, {
    feedAudio: (samples, rate) => recording.feedAudio(samples, rate),
    finish: (waitedMs) => recording.finish(waitedMs)
  })
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('uploaded')
  api.close()
})

it('uses the recording when the server ended a segment before it was asked to', async () => {
  const { url, connections } = await startServer(() => undefined)
  const { session } = createSession(url, { finish: async () => 'whole recording' })
  session.feedAudio(speech(1), RATE)
  await vi.waitFor(() => expect(connections[0]?.samples.length).toBeGreaterThan(0))
  complete(connections[0], 'early', 'first.')
  await once(connections[0].socket, 'close')
  session.feedAudio(speech(1), RATE)
  expect(await session.finish()).toBe('whole recording')
})

it('stops for good when the team blocks cloud voice, even if it allows it again', async () => {
  const { url } = await startServer(() => undefined)
  const finish = vi.fn(async () => 'whole recording')
  const { session: unguarded, partials } = createSession(url, { finish }, false)
  const session = stopWhenTeamBlocks(unguarded, (message) => partials.push(`fatal: ${message}`))
  session.feedAudio(speech(1), RATE)
  vi.mocked(isCloudVoiceBlockedByTeam).mockReturnValue(true)
  session.feedAudio(speech(1), RATE)
  expect(partials).toEqual(['fatal: blocked'])
  vi.mocked(isCloudVoiceBlockedByTeam).mockReturnValue(false)
  await expect(session.finish()).rejects.toThrow('blocked')
  expect(finish).not.toHaveBeenCalled()
})

it('reconnects without a hint a compatible server rejects', async () => {
  const server = new WebSocketServer({ port: 0, host: '127.0.0.1' })
  servers.push(server)
  await once(server, 'listening')
  const sent: string[] = []
  server.on('connection', (socket) =>
    socket.once('message', (data) => {
      sent.push(String(data))
      socket.send(
        String(data).includes('keywords')
          ? '{"type":"error","error":{"param":"session.audio.input.transcription.keywords"}}'
          : '{"type":"session.updated"}'
      )
    })
  )
  const session = new StreamingCloudSession({
    live: createOpenAiLiveTranscriber({
      resolveTarget: async () => ({
        url: `ws://127.0.0.1:${portOf(server)}`,
        model: 'test',
        apiKey: '',
        label: 'Test'
      }),
      uploadsAlike: false,
      vocabulary: ['Orca']
    }),
    recording: { feedAudio: () => false, finish: async () => '', cancel: () => undefined },
    onPartial: () => undefined,
    onFatal: () => undefined
  })
  await vi.waitFor(() => expect(sent).toHaveLength(2), 3_000)
  expect(sent[1]).not.toContain('keywords')
  session.cancel()
})

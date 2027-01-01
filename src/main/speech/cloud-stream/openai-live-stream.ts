import WebSocket, { type RawData } from 'ws'
import { z } from 'zod'
import { createRoutedWebSocketAgentSelector } from '../../network/websocket-proxy-route'
import { usableOpenAiKeywords } from '../openai-transcription-keywords'
import { sanitizeOpenAiTranscriptionErrorMessage } from '../openai-transcription-client'
import {
  SpeechServerChangedError,
  type liveTranscriptionTarget
} from '../cloud-transcription-target'
import { assertTeamAllowsCloudVoice, isCloudVoiceBlockedByTeam } from '../voice-team-policy'
import { CLOUD_VOICE_BLOCKED_BY_TEAM_ERROR } from '#shared/speech/dictation/host-dictation-error-messages'
import { errorMessage } from '#shared/errors/error-message'
import { lazyZodSchema } from '#shared/schema/lazy-zod-schema'
import type {
  LiveStream,
  LiveStreamEnd,
  LiveStreamHandlers,
  LiveTranscriber
} from './live-transcriber'

const SAMPLE_RATE = 24_000
// OpenAI refuses to commit less than 100 ms of audio.
const MIN_COMMIT_SAMPLES = SAMPLE_RATE / 10
const HANDSHAKE_TIMEOUT_MS = 10_000
const SESSION_TIMEOUT_MS = 10_000
const QUIET_MS = 5_000
const MAX_MESSAGE_BYTES = 1024 * 1024

export type OpenAiLiveOptions = {
  resolveTarget: () => Promise<ReturnType<typeof liveTranscriptionTarget>>
  /** What the live connection refuses, the upload refuses too. Not so on a compatible server, which may not stream at all. */
  uploadsAlike: boolean
  language?: string
  vocabulary?: readonly string[]
}

const serverEventSchema = lazyZodSchema(() =>
  z.object({
    type: z.string(),
    item_id: z.string().nullish(),
    delta: z.string().nullish(),
    transcript: z.string().nullish(),
    error: z
      .object({
        code: z.string().nullish(),
        message: z.string().nullish(),
        param: z.string().nullish()
      })
      .nullish()
  })
)

type ServerEvent = z.infer<typeof serverEventSchema>

type Hints = { languages?: string[]; keywords?: string[] }

const liveAgentFor = createRoutedWebSocketAgentSelector()

export function createOpenAiLiveTranscriber(options: OpenAiLiveOptions): LiveTranscriber {
  const keywords = usableOpenAiKeywords(options.vocabulary ?? [])
  // Shared by every connection, so one the model rejects stays dropped.
  const hints: Hints = {
    ...(options.language ? { languages: [options.language] } : {}),
    ...(keywords.length > 0 ? { keywords } : {})
  }
  const started = { once: false }
  return {
    sampleRate: SAMPLE_RATE,
    open: (handlers) => openOpenAiLiveStream(options, hints, started, handlers)
  }
}

function sessionUpdate(model: string, hints: Hints): string {
  return JSON.stringify({
    type: 'session.update',
    session: {
      type: 'transcription',
      audio: {
        input: {
          format: { type: 'audio/pcm', rate: SAMPLE_RATE },
          transcription: { model, ...hints },
          // The model has no server-side pause detection.
          turn_detection: null
        }
      }
    }
  })
}

function endForError(error: NonNullable<ServerEvent['error']>, apiKey: string): LiveStreamEnd {
  const message = sanitizeOpenAiTranscriptionErrorMessage(error.message ?? '', apiKey)
  switch (error.code) {
    case 'invalid_api_key':
      return { action: 'fatal', message }
    case 'session_expired':
    case 'server_error':
      return { action: 'retry', message }
    case undefined:
    case null:
    default:
      return { action: 'give-up', message }
  }
}

function openOpenAiLiveStream(
  options: OpenAiLiveOptions,
  hints: Hints,
  /** Whether any connection of this dictation got a live session. */
  started: { once: boolean },
  handlers: LiveStreamHandlers
): LiveStream {
  let socket: WebSocket | null = null
  let done = false
  let apiKey = ''
  let label = 'OpenAI'
  let uncommittedSamples = 0
  let commits = 0
  let quietTimer: ReturnType<typeof setTimeout> | undefined
  let sessionTimer: ReturnType<typeof setTimeout> | undefined
  // Items first appear in spoken order even when their final texts do not.
  const indexByItem = new Map<string, number>()
  const textByItem = new Map<string, string>()

  const shutDown = (): void => {
    done = true
    clearTimeout(quietTimer)
    clearTimeout(sessionTimer)
    socket?.terminate()
  }
  const endAsIs = (reason: LiveStreamEnd): void => {
    if (!done) {
      shutDown()
      handlers.onEnd(reason)
    }
  }
  const end = (reason: LiveStreamEnd): void => {
    if (!done) {
      const mayStillUpload =
        !options.uploadsAlike &&
        (reason.action === 'fatal' || (reason.action === 'retry' && !started.once))
      endAsIs(mayStillUpload ? { ...reason, action: 'give-up' } : reason)
    }
  }
  const send = (payload: string): void => {
    if (!done && socket?.readyState === WebSocket.OPEN) {
      socket.send(payload)
    }
  }
  const endForTeam = (): void =>
    endAsIs({ action: 'fatal', message: CLOUD_VOICE_BLOCKED_BY_TEAM_ERROR })
  /** `over`: the server closed this segment, which only a commit may do. */
  const report = (itemId: string, text: string, final: boolean, over = final): void => {
    const index = indexByItem.get(itemId) ?? indexByItem.size
    if (over ? index >= commits : index > commits) {
      // It cuts segments itself, so counting them can't tell when the last words are in.
      end({ action: 'give-up', message: `${label} splits the audio on its own` })
      return
    }
    indexByItem.set(itemId, index)
    textByItem.set(itemId, text)
    handlers.onSegment({ index, text: text.trim(), final })
  }

  const onError = (error: NonNullable<ServerEvent['error']>): void => {
    // A hint this model rejects must not cost the dictation its live text.
    const rejected = /\.transcription\.(languages|keywords)\b/.exec(error.param ?? '')?.[1]
    if ((rejected === 'languages' || rejected === 'keywords') && hints[rejected]) {
      delete hints[rejected]
      endAsIs({ action: 'retry', message: `${label} rejected ${rejected}` })
      return
    }
    end(endForError(error, apiKey))
  }

  const onMessage = (data: RawData): void => {
    if (done) {
      return
    }
    let json: unknown
    try {
      json = JSON.parse(data.toString())
    } catch {
      return
    }
    // Any server can be set here, and an error thrown in this listener would stop the whole host.
    const parsed = serverEventSchema.safeParse(json)
    if (!parsed.success) {
      end({ action: 'give-up', message: `${label} sent an event Orca can't read` })
      return
    }
    const event = parsed.data
    const itemId = event.item_id
    switch (event.type) {
      case 'session.updated':
        clearTimeout(sessionTimer)
        started.once = true
        handlers.onStarted()
        break
      case 'input_audio_buffer.committed':
        if (itemId) {
          report(itemId, textByItem.get(itemId) ?? '', false, true)
        }
        break
      case 'conversation.item.input_audio_transcription.delta':
        if (itemId) {
          report(itemId, (textByItem.get(itemId) ?? '') + (event.delta ?? ''), false)
        }
        break
      // Sent by gateways whose vendor revises earlier words, which a delta can't say.
      case 'conversation.item.input_audio_transcription.snapshot':
        if (itemId && typeof event.transcript === 'string') {
          report(itemId, event.transcript, false)
        }
        break
      case 'conversation.item.input_audio_transcription.completed':
        // An empty text means nothing was said; a missing one means the words are lost.
        if (itemId && typeof event.transcript === 'string') {
          report(itemId, event.transcript, true)
        } else {
          end({ action: 'give-up', message: `${label} ended a segment without its text` })
        }
        break
      case 'conversation.item.input_audio_transcription.failed':
        end({
          action: 'retry',
          message: sanitizeOpenAiTranscriptionErrorMessage(event.error?.message ?? '', apiKey)
        })
        break
      case 'error':
        onError(event.error ?? {})
        break
    }
  }

  const connect = async (): Promise<void> => {
    const target = await options.resolveTarget()
    apiKey = target.apiKey
    label = target.label
    if (done) {
      return
    }
    assertTeamAllowsCloudVoice()
    const { url, model } = target
    const ws = new WebSocket(url, {
      agent: liveAgentFor(url),
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      perMessageDeflate: false,
      handshakeTimeout: HANDSHAKE_TIMEOUT_MS,
      maxPayload: MAX_MESSAGE_BYTES
    })
    socket = ws
    // A dropped network leaves the socket looking open; only an unanswered ping shows it.
    const watchQuiet = (pinged = false): void => {
      clearTimeout(quietTimer)
      if (done) {
        return
      }
      quietTimer = setTimeout(() => {
        if (pinged) {
          end({ action: 'retry', message: `The connection to ${label} was lost` })
          return
        }
        ws.ping()
        watchQuiet(true)
      }, QUIET_MS)
      quietTimer.unref?.()
    }
    ws.on('open', () => {
      if (done) {
        return
      }
      // Before the vocabulary goes out, not only before the audio.
      if (isCloudVoiceBlockedByTeam()) {
        endForTeam()
        return
      }
      sessionTimer = setTimeout(
        () => end({ action: 'retry', message: `${label} did not start the live session` }),
        SESSION_TIMEOUT_MS
      )
      sessionTimer.unref?.()
      watchQuiet()
      // Applied before any audio that follows it, so nothing waits for the reply.
      send(sessionUpdate(model, hints))
      handlers.onOpen()
    })
    ws.on('pong', () => watchQuiet())
    ws.on('message', (data) => {
      watchQuiet()
      onMessage(data)
    })
    ws.on('unexpected-response', (_request, response) => {
      const status = response.statusCode ?? 0
      response.resume()
      end({
        action: status === 401 ? 'fatal' : status >= 500 ? 'retry' : 'give-up',
        message: `${label} live transcription refused the connection (${status})`
      })
    })
    ws.on('error', (error) =>
      end({
        action: 'retry',
        message: sanitizeOpenAiTranscriptionErrorMessage(error.message, apiKey)
      })
    )
    ws.on('close', () => end({ action: 'retry', message: `${label} closed the connection` }))
  }
  // A missing key or a team policy refuses here; the upload after stop reports it too.
  connect().catch((error: unknown) => {
    if (isCloudVoiceBlockedByTeam()) {
      endForTeam()
    } else {
      // The upload would refuse a changed server too, whoever runs it.
      const finish = error instanceof SpeechServerChangedError ? endAsIs : end
      finish({ action: 'fatal', message: errorMessage(error) })
    }
  })

  return {
    sendAudio: (pcm16) => {
      uncommittedSamples += pcm16.length
      send(
        JSON.stringify({
          type: 'input_audio_buffer.append',
          audio: Buffer.from(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength).toString('base64')
        })
      )
    },
    endSegment: () => {
      if (uncommittedSamples < MIN_COMMIT_SAMPLES) {
        const silence = Buffer.alloc((MIN_COMMIT_SAMPLES - uncommittedSamples) * 2)
        send(
          JSON.stringify({ type: 'input_audio_buffer.append', audio: silence.toString('base64') })
        )
      }
      uncommittedSamples = 0
      commits += 1
      send('{"type":"input_audio_buffer.commit"}')
    },
    close: shutDown
  }
}

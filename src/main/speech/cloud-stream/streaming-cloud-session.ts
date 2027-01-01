import { StreamingSincResampler } from '#shared/speech/dictation/streaming-sinc-resampler'
import type { CloudDictationSession } from './cloud-dictation-session'
import { LiveAudioBacklog } from './live-audio-backlog'
import { LiveTranscript } from './live-transcript'
import type { LiveStream, LiveStreamEnd, LiveTranscriber } from './live-transcriber'
import { SpeechSegmenter } from './speech-segmenter'

const PARTIAL_INTERVAL_MS = 100
const RECONNECT_DELAYS_MS = [500, 2_000, 5_000]
// A gateway may correct the last segment with a second model before it sends the final text.
const LIVE_FINISH_TIMEOUT_MS = 8_000
// A server that hasn't even answered by then may not stream at all.
const UNSTARTED_FINISH_TIMEOUT_MS = 3_000

export type StreamingCloudSessionOptions = {
  live: LiveTranscriber
  /** Keeps the whole recording, to stand in for live text with gaps. */
  recording: CloudDictationSession
  /** Everything heard so far. Never called after `finish()` settles or `cancel()`. */
  onPartial: (text: string) => void
  /** The provider will refuse this dictation whatever happens, so it should stop now. */
  onFatal: (message: string) => void
}

/** Text while speaking over a live connection, and one final text at the end. */
export class StreamingCloudSession implements CloudDictationSession {
  private readonly audio = new LiveAudioBacklog()
  private readonly transcript = new LiveTranscript()
  private readonly segmenter: SpeechSegmenter
  private readonly segmentEnds: number[] = []
  private resampler: { rate: number; stream: StreamingSincResampler } | null = null
  private stream: LiveStream | null = null
  private streamOpen = false
  private everStarted = false
  private sentTo = 0
  private sentSegmentEnds = 0
  private failures = 0
  private liveLost = false
  private recordingFull = false
  private finishing = false
  private canceled = false
  private closed = false
  private shownText = ''
  private partialTimer: ReturnType<typeof setTimeout> | undefined
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined
  private readonly liveDone = Promise.withResolvers<boolean>()

  constructor(private readonly options: StreamingCloudSessionOptions) {
    this.segmenter = new SpeechSegmenter(options.live.sampleRate)
    this.connect()
  }

  feedAudio(samples: Float32Array, sampleRate: number): boolean {
    if (this.closed || this.finishing || this.recordingFull) {
      return false
    }
    this.recordingFull = this.options.recording.feedAudio(samples, sampleRate)
    if (!this.liveLost) {
      if (this.resampler?.rate !== sampleRate) {
        const stream = new StreamingSincResampler(sampleRate, this.options.live.sampleRate)
        this.resampler = { rate: sampleRate, stream }
      }
      const resampled = this.resampler.stream.process(samples)
      this.audio.append(resampled)
      this.segmentEnds.push(...this.segmenter.feed(resampled))
      this.sendAudio()
    }
    return this.recordingFull
  }

  async finish(): Promise<string> {
    if (this.canceled) {
      throw new Error('dictation_canceled')
    }
    this.finishing = true
    if (!this.liveLost) {
      if (this.audio.end > (this.segmentEnds.at(-1) ?? 0)) {
        this.segmentEnds.push(this.audio.end)
      }
      this.sendAudio()
      this.settleLive()
    }
    try {
      const text = await this.finalText()
      if (this.canceled) {
        throw new Error('dictation_canceled')
      }
      return text
    } finally {
      this.close()
    }
  }

  cancel(): void {
    this.canceled = true
    this.options.recording.cancel()
    this.close()
  }

  private async finalText(): Promise<string> {
    const startedAt = performance.now()
    const waitedLong = Promise.withResolvers<false>()
    const timer = setTimeout(
      () => waitedLong.resolve(false),
      this.everStarted ? LIVE_FINISH_TIMEOUT_MS : UNSTARTED_FINISH_TIMEOUT_MS
    )
    const liveComplete = await Promise.race([this.liveDone.promise, waitedLong.promise])
    clearTimeout(timer)
    if (liveComplete) {
      return this.transcript.text()
    }
    this.closeLive()
    return await this.options.recording.finish(performance.now() - startedAt)
  }

  private connect(): void {
    this.transcript.restart()
    this.sentSegmentEnds = this.transcript.settled
    this.sentTo = this.segmentEnds[this.sentSegmentEnds - 1] ?? 0
    // A late event from an earlier connection must not count against this one.
    const isCurrent = (): boolean => this.stream === stream && !this.closed
    const stream: LiveStream = this.options.live.open({
      onOpen: () => {
        if (isCurrent()) {
          this.streamOpen = true
          this.sendAudio()
        }
      },
      onStarted: () => {
        this.everStarted = true
      },
      onSegment: (segment) => {
        if (!isCurrent()) {
          return
        }
        const before = this.transcript.settled
        this.transcript.accept(segment)
        // Only what a reconnect won't send again counts, or one failing segment would retry forever.
        if (this.transcript.settled > before) {
          this.failures = 0
        }
        this.audio.dropBefore(this.segmentEnds[this.transcript.settled - 1] ?? 0)
        this.settleLive()
        this.schedulePartial()
      },
      onEnd: (end) => {
        if (isCurrent()) {
          this.onStreamEnd(end)
        }
      }
    })
    this.stream = stream
  }

  private onStreamEnd({ action, message }: LiveStreamEnd): void {
    this.stream = null
    this.streamOpen = false
    const delay = RECONNECT_DELAYS_MS[this.failures]
    if (action === 'retry' && delay !== undefined) {
      this.failures += 1
      this.reconnectTimer = setTimeout(() => this.connect(), delay)
      this.reconnectTimer.unref?.()
      return
    }
    console.warn('[speech] Live transcription stopped:', message)
    this.liveLost = true
    this.audio.dropBefore(this.audio.end)
    this.liveDone.resolve(false)
    // After stop, the recording's own upload reports the same refusal.
    if (action === 'fatal' && !this.finishing) {
      this.cancel()
      this.options.onFatal(message)
    }
  }

  private sendAudio(): void {
    const { stream } = this
    if (!stream || !this.streamOpen) {
      return
    }
    for (;;) {
      const segmentEnd = this.segmentEnds[this.sentSegmentEnds]
      const to = segmentEnd ?? this.audio.end
      for (const pcm16 of this.audio.read(this.sentTo, to)) {
        stream.sendAudio(pcm16)
      }
      this.sentTo = to
      if (segmentEnd === undefined) {
        return
      }
      this.sentSegmentEnds += 1
      stream.endSegment()
    }
  }

  private settleLive(): void {
    if (this.finishing && this.transcript.settled >= this.segmentEnds.length) {
      this.liveDone.resolve(true)
    }
  }

  private schedulePartial(): void {
    this.partialTimer ??= setTimeout(() => {
      this.partialTimer = undefined
      const text = this.transcript.text()
      if (text !== this.shownText) {
        this.shownText = text
        this.options.onPartial(text)
      }
    }, PARTIAL_INTERVAL_MS)
  }

  private close(): void {
    this.closed = true
    this.closeLive()
    this.liveDone.resolve(false)
  }

  private closeLive(): void {
    clearTimeout(this.partialTimer)
    clearTimeout(this.reconnectTimer)
    this.stream?.close()
    this.stream = null
    this.liveLost = true
    this.audio.dropBefore(this.audio.end)
  }
}

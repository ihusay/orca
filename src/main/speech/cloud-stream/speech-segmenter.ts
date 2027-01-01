import {
  analyzeDictationAudioChunk,
  createDictationMeterAnalyzerState,
  DICTATION_METER_WINDOW_MS
} from '#shared/speech/dictation/dictation-audio-meter'

const PAUSE_MS = 700
// Shorter segments cost accuracy: the model hears each one without what came before it.
const MIN_SEGMENT_MS = 30_000
const MAX_SEGMENT_MS = 60_000

/** Finds where to end each segment of a continuous stream: at a pause after speech, or at the length cap. */
export class SpeechSegmenter {
  private readonly window: Float32Array
  private readonly samplesPerMs: number
  private filled = 0
  private position = 0
  private segmentStartMs = 0
  private meter = createDictationMeterAnalyzerState()

  constructor(sampleRate: number) {
    this.samplesPerMs = sampleRate / 1000
    this.window = new Float32Array(this.samplesPerMs * DICTATION_METER_WINDOW_MS)
  }

  /** Returns the stream positions, in samples, where segments end inside these samples. */
  feed(samples: Float32Array): number[] {
    const ends: number[] = []
    for (let offset = 0; offset < samples.length;) {
      const taken = samples.subarray(offset, offset + this.window.length - this.filled)
      this.window.set(taken, this.filled)
      this.filled += taken.length
      offset += taken.length
      if (this.filled === this.window.length) {
        this.filled = 0
        this.position += this.window.length
        if (this.endsHere()) {
          ends.push(this.position)
        }
      }
    }
    return ends
  }

  private endsHere(): boolean {
    const now = this.position / this.samplesPerMs
    this.meter = analyzeDictationAudioChunk(this.window, now, this.meter)
    const length = now - this.segmentStartMs
    const spoke = this.meter.lastSpeechAt > this.segmentStartMs
    const paused = spoke && now - this.meter.lastSpeechAt >= PAUSE_MS
    if (length < MAX_SEGMENT_MS && !(paused && length >= MIN_SEGMENT_MS)) {
      return false
    }
    this.segmentStartMs = now
    return true
  }
}

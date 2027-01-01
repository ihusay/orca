import { appendDictationText } from '#shared/speech/dictation/dictation-transcript-spacing'
import type { LiveSegment } from './live-transcriber'

/**
 * One dictation's segments across however many connections it took. Segment numbers here count from
 * the start of the dictation; a connection's own start at `connectionBase`.
 */
export class LiveTranscript {
  private readonly segments: { text: string; final: boolean; resending?: boolean }[] = []
  private connectionBase = 0
  private settledCount = 0

  /** Every segment before this one has its final text. */
  get settled(): number {
    return this.settledCount
  }

  /** A new connection hears everything from the first unsettled segment again. */
  restart(): void {
    this.connectionBase = this.settledCount
    for (const segment of this.segments.slice(this.settledCount)) {
      segment.final = false
      segment.resending = true
    }
  }

  accept({ index, text, final }: LiveSegment): void {
    const number = this.connectionBase + index
    while (this.segments.length <= number) {
      this.segments.push({ text: '', final: false })
    }
    const segment = this.segments[number]
    if (segment.final && !final) {
      return
    }
    // While a resend catches up, the words already shown stay.
    if (final || !segment.resending || text.length >= segment.text.length) {
      segment.text = text
      segment.resending = false
    }
    segment.final ||= final
    while (this.segments[this.settledCount]?.final) {
      this.settledCount += 1
    }
  }

  text(): string {
    return this.segments.reduce((all, { text }) => appendDictationText(all, text), '')
  }
}

/** Live audio kept until its text is final, so a new connection can hear it again. */
export class LiveAudioBacklog {
  private chunks: { start: number; pcm16: Int16Array }[] = []
  private endPosition = 0

  get end(): number {
    return this.endPosition
  }

  append(samples: Float32Array): void {
    const pcm16 = new Int16Array(samples.length)
    for (let index = 0; index < samples.length; index += 1) {
      pcm16[index] = Math.round(Math.max(-1, Math.min(1, samples[index] ?? 0)) * 0x7fff)
    }
    this.chunks.push({ start: this.endPosition, pcm16 })
    this.endPosition += pcm16.length
  }

  dropBefore(position: number): void {
    const kept = this.chunks.findIndex(({ start, pcm16 }) => start + pcm16.length > position)
    this.chunks.splice(0, kept === -1 ? this.chunks.length : kept)
  }

  *read(from: number, to: number): Generator<Int16Array> {
    for (const { start, pcm16 } of this.chunks) {
      if (start < to && start + pcm16.length > from) {
        yield pcm16.subarray(Math.max(0, from - start), to - start)
      }
    }
  }
}

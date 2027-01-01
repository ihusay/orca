/** One cloud dictation as the speech service sees it, whether or not text arrives while speaking. */
export type CloudDictationSession = {
  /** Returns true on the chunk that reaches the length cap. */
  feedAudio: (samples: Float32Array, sampleRate: number) => boolean
  /** `waitedMs`: how much of the time clients allow for the final text is already gone. */
  finish: (waitedMs?: number) => Promise<string>
  cancel: () => void
}

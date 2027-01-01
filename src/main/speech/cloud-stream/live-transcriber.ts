/** One sentence or pause-bounded stretch of speech; `text` is always all of it so far, never a delta. */
export type LiveSegment = {
  /** Counts up from 0 per connection, in spoken order. */
  index: number
  text: string
  final: boolean
}

export type LiveStreamEnd = {
  message: string
  /** `retry`: reconnect. `give-up`: no more live text, the recording still transcribes. `fatal`: nothing will. */
  action: 'retry' | 'give-up' | 'fatal'
}

export type LiveStreamHandlers = {
  /** Audio can be sent from now on. */
  onOpen: () => void
  /** The provider accepted the session, so text will come. */
  onStarted: () => void
  onSegment: (segment: LiveSegment) => void
  /** Called at most once, and never after `close()`. */
  onEnd: (end: LiveStreamEnd) => void
}

/** One connection to a provider. Everything provider-specific stays behind this. */
export type LiveStream = {
  sendAudio: (pcm16: Int16Array) => void
  /** Ends the current segment, so its final text can arrive. */
  endSegment: () => void
  close: () => void
}

export type LiveTranscriber = {
  sampleRate: number
  open: (handlers: LiveStreamHandlers) => LiveStream
}

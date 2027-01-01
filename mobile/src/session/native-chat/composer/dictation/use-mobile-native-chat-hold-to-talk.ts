import { useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { GestureResponderEvent, ViewProps } from 'react-native'
import { MobileDictationLiveContext } from '../../../../dictation/mobile-dictation-live-context'
import { triggerEdgeBump } from '../../../../platform/haptics/haptics'
import { focusMobileNativeChatTextDestination } from '../drafts/mobile-native-chat-draft-inputs'
import {
  HOLD_TO_TALK_DELAY_MS,
  movedHoldPress,
  releasedHoldPress,
  type HoldAim,
  type HoldPress
} from './mobile-native-chat-hold-press'

const SHORT_HINT_MS = 1800
// A release can beat the render that shows its own dictation starting, but not by longer than this.
const LATE_START_MS = 1000

/** Where a hold is: what letting go now does, its words still landing, or a slip just told apart. */
export type HoldToTalkPhase = HoldAim | 'finishing' | 'short'

/**
 * Hold the idle pill to talk: letting go sends the words, sliding up first drops them.
 * Anything that ends the recording another way leaves its words in the draft to be checked.
 */
export function useMobileNativeChatHoldToTalk(input: {
  enabled: boolean
  draftScopeKey: string | null | undefined
  value: string
  micActive: boolean
  micStarting: boolean
  micProcessing: boolean
  onMicPressIn: (() => void) | undefined
  onMicPressOut: (() => void) | undefined
  focusField: () => void
  send: () => void
}) {
  const live = useContext(MobileDictationLiveContext)
  const { enabled, draftScopeKey, value } = input
  const listening = input.micActive || input.micStarting
  const micLive = listening || input.micProcessing
  const [phase, setPhase] = useState<HoldToTalkPhase | null>(null)
  const latest = useRef({ ...input, listening, cancel: live?.cancel })
  useLayoutEffect(() => {
    latest.current = { ...input, listening, cancel: live?.cancel }
  })
  const press = useRef<HoldPress | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Set by a release that sends; the dictation it ended puts its words in the draft first.
  const sendsWords = useRef(false)
  const releasedBeforeStart = useRef(0)
  const [landed, setLanded] = useState<string | null>(null)

  useLayoutEffect(() => {
    if (!micLive) {
      setPhase((now) => (now === 'short' ? now : null))
      return
    }
    // Another dictation, or a retry of this one: only its own release may send.
    sendsWords.current = false
    if (Date.now() - releasedBeforeStart.current < LATE_START_MS) {
      releasedBeforeStart.current = 0
      latest.current.cancel?.()
    }
  }, [micLive])
  useLayoutEffect(
    () => () => {
      // The chat changed or closed under the finger, so its release will never come here.
      clearTimeout(timer.current)
      if (press.current?.talkingSince != null && latest.current.listening) {
        latest.current.cancel?.()
      }
      press.current = null
      sendsWords.current = false
      setLanded(null)
      setPhase(null)
    },
    [draftScopeKey]
  )
  useEffect(() => {
    if (landed === null || micLive || value === '') {
      return
    }
    setLanded(null)
    if (value === landed) {
      latest.current.send()
    }
  }, [landed, micLive, value])
  useEffect(() => {
    if (phase === 'short') {
      const hide = setTimeout(() => setPhase(null), SHORT_HINT_MS)
      return () => clearTimeout(hide)
    }
  }, [phase])

  const responder = useMemo<ViewProps>(() => {
    const talk = () => {
      const { enabled: still, draftScopeKey: scope, onMicPressIn } = latest.current
      if (!press.current || !still || !scope) {
        press.current = null
        return
      }
      press.current = { ...press.current, talkingSince: Date.now() }
      setPhase('send')
      focusMobileNativeChatTextDestination(scope)
      onMicPressIn?.()
    }
    const end = (how: HoldAim | 'short') => {
      const now = latest.current
      const finishes = now.listening && how === 'send'
      // A cancel keeps its phase until the mic is off, so the pill does not open for a moment.
      setPhase(how === 'short' ? how : finishes ? 'finishing' : now.listening ? 'cancel' : null)
      if (!now.listening) {
        releasedBeforeStart.current = Date.now()
      } else if (finishes) {
        sendsWords.current = true
        now.onMicPressOut?.()
      } else {
        now.cancel?.()
      }
    }
    return {
      onStartShouldSetResponder: () => latest.current.enabled,
      onResponderTerminationRequest: () => press.current?.talkingSince == null,
      onResponderGrant: ({ nativeEvent: { pageX, pageY } }) => {
        clearTimeout(timer.current)
        press.current = { start: { pageX, pageY }, talkingSince: null, aim: 'send' }
        releasedBeforeStart.current = 0
        setLanded(null)
        timer.current = setTimeout(talk, HOLD_TO_TALK_DELAY_MS)
      },
      onResponderMove: ({ nativeEvent }) => {
        const before = press.current
        if (!before) {
          return
        }
        const next = movedHoldPress(before, nativeEvent)
        press.current = next
        if (!next) {
          clearTimeout(timer.current)
        } else if (next.aim !== before.aim) {
          triggerEdgeBump()
          setPhase(next.aim)
        }
      },
      onResponderRelease: (event: GestureResponderEvent) => {
        clearTimeout(timer.current)
        const held = press.current
        press.current = null
        if (!held) {
          return
        }
        // The page would follow with mouse events, whose press takes the focus back from the field.
        event.preventDefault?.()
        const how = releasedHoldPress(held, Date.now())
        if (how === 'tap') {
          latest.current.focusField()
        } else {
          end(how)
        }
      },
      onResponderTerminate: () => {
        clearTimeout(timer.current)
        const held = press.current
        press.current = null
        if (held?.talkingSince != null) {
          end('cancel')
        }
      }
    }
  }, [])

  const underway = micLive && phase !== null

  return {
    responder,
    offered: enabled,
    /** The pill takes the finger itself, so the field under it never opens the system's paste menu. */
    takesTouches: enabled || underway,
    /** A hold's own dictation: its words and sound cover the composer, which stays a pill. */
    underway,
    phase: underway || phase === 'short' ? phase : null,
    /** The composer's dictation landed in its draft, which now reads `draft`. */
    noteInserted: (draft: string) => {
      if (sendsWords.current) {
        sendsWords.current = false
        setLanded(draft)
      }
    }
  }
}

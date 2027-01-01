import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from 'react'
import type { GestureResponderEvent, NativeTouchEvent, ViewProps } from 'react-native'
import {
  MobileDictationLiveContext,
  type MobileDictationPressIn
} from '../../../../dictation/mobile-dictation-live-context'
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

/** Where a hold is: what letting go now does, its words still landing, or a slip just told apart. */
export type HoldToTalkPhase = HoldAim | 'finishing' | 'short'

// `keep` leaves the words in the draft.
type HoldEnd = HoldAim | 'short' | 'keep'

const touchOf = (
  { changedTouches }: NativeTouchEvent,
  finger: NativeTouchEvent['identifier']
): NativeTouchEvent | undefined => changedTouches.find(({ identifier }) => identifier === finger)

/** A finger taken away sends nothing, but still drops what it was about to drop. */
function lostHoldPress(press: HoldPress): HoldEnd {
  const how = releasedHoldPress(press, Date.now())
  return how === 'short' || how === 'cancel' ? how : 'keep'
}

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
  onMicPressIn: MobileDictationPressIn | undefined
  onMicPressOut: (() => void) | undefined
  focusField: () => void
  send: () => void
}) {
  const live = useContext(MobileDictationLiveContext)
  const { draftScopeKey, value } = input
  // Without the live dictation there is nothing to cancel it with.
  const enabled = input.enabled && live !== null
  const listening = input.micActive || input.micStarting
  const micLive = listening || input.micProcessing
  const [phase, setPhase] = useState<HoldToTalkPhase | null>(null)
  const latest = useRef({ ...input, enabled, listening, cancel: live?.cancel })
  useLayoutEffect(() => {
    latest.current = { ...input, enabled, listening, cancel: live?.cancel }
  })
  const press = useRef<HoldPress | null>(null)
  // The one that began the press; others may land on the pill meanwhile.
  const finger = useRef<NativeTouchEvent['identifier']>(0)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  // Set by a release that sends; the dictation it ended puts its words in the draft first.
  const sendsWords = useRef(false)
  // The dictation this hold asked for, until it is over; any other on this screen is not ours to end.
  // `live` once a render has shown it: a release can come first.
  const own = useRef<{ live: boolean } | null>(null)
  const [landed, setLanded] = useState<string | null>(null)

  const end = useCallback((how: HoldEnd) => {
    const { listening: shown, onMicPressOut, cancel } = latest.current
    if (own.current === null) {
      return
    }
    sendsWords.current = how === 'send'
    if (how === 'send' || how === 'keep') {
      setPhase(how === 'send' ? 'finishing' : null)
      onMicPressOut?.()
      return
    }
    // A cancel keeps its phase until the mic is off, so the pill does not open for a moment.
    setPhase(how === 'cancel' && !shown ? null : how)
    if (!shown) {
      own.current = null
    }
    cancel?.()
  }, [])

  useLayoutEffect(() => {
    // Another dictation, or a retry of this one: only its own release may send.
    const other = micLive && own.current === null
    if (other) {
      sendsWords.current = false
    } else if (micLive && own.current) {
      own.current.live = true
    }
    if (listening && !other) {
      return
    }
    if (own.current?.live) {
      const talking = press.current?.talkingSince != null
      press.current = null
      if (!micLive) {
        own.current = null
        if (talking) {
          // Over, or another screen came in front of it: then it must not go on without the finger.
          latest.current.onMicPressOut?.()
        }
      }
    }
    const stays = (now: HoldToTalkPhase | null) =>
      !other && (now === 'short' || (micLive && now === 'finishing'))
    // It ended under the finger, which has nothing left to let go of.
    // oxlint-disable-next-line react-doctor/no-adjust-state-on-prop-change -- Why: the microphone is an external system; its end settles the press in refs and this phase together.
    setPhase((now) => (stays(now) ? now : null))
  }, [listening, micLive])
  useLayoutEffect(
    () => () => {
      // The chat changed or closed under the finger, so its release will never come here.
      clearTimeout(timer.current)
      if (press.current?.talkingSince != null) {
        end(lostHoldPress(press.current))
      }
      press.current = null
      own.current = null
      sendsWords.current = false
      setLanded(null)
      setPhase(null)
    },
    [draftScopeKey, end]
  )
  useEffect(() => {
    if (landed === null || micLive || value === '') {
      return
    }
    // oxlint-disable-next-line react-doctor/no-adjust-state-on-prop-change -- Why: the words land once, and this same effect sends them.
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
      focusMobileNativeChatTextDestination(scope)
      const start = { live: false }
      const started = onMicPressIn?.()
      if (started === false) {
        press.current = null
        return
      }
      own.current = start
      void started?.then((running) => {
        // It failed before a render could show it.
        if (!running && own.current === start && !start.live) {
          own.current = null
          press.current = null
          sendsWords.current = false
          setPhase((now) => (now === 'short' ? now : null))
        }
      })
      press.current = { ...press.current, talkingSince: Date.now() }
      setPhase('send')
    }
    const lift = (event: GestureResponderEvent) => {
      clearTimeout(timer.current)
      const held = press.current
      press.current = null
      if (!held) {
        return
      }
      // The page would follow with mouse events, whose press takes the focus back from the field.
      event.preventDefault?.()
      // The last stretch of a quick slide may come only with the lift.
      const touch = touchOf(event.nativeEvent, finger.current)
      const last = touch ? movedHoldPress(held, touch) : held
      const how = last && releasedHoldPress(last, Date.now())
      if (how === 'tap') {
        latest.current.focusField()
      } else if (how) {
        end(how)
      }
    }
    return {
      onStartShouldSetResponder: () => latest.current.enabled,
      onResponderTerminationRequest: () => press.current?.talkingSince == null,
      onResponderGrant: ({ nativeEvent: { pageX, pageY, identifier } }) => {
        clearTimeout(timer.current)
        finger.current = identifier
        press.current = { start: { pageX, pageY }, talkingSince: null, aim: 'send' }
        setLanded(null)
        timer.current = setTimeout(talk, HOLD_TO_TALK_DELAY_MS)
      },
      onResponderMove: ({ nativeEvent }) => {
        const before = press.current
        const touch = touchOf(nativeEvent, finger.current)
        if (!before || !touch) {
          return
        }
        const next = movedHoldPress(before, touch)
        press.current = next
        if (!next) {
          clearTimeout(timer.current)
        } else if (next.aim !== before.aim) {
          triggerEdgeBump()
          setPhase(next.aim)
        }
      },
      // The holding finger may lift while another stays on the pill, which puts off the release.
      onResponderEnd: (event: GestureResponderEvent) => {
        const { nativeEvent } = event
        // A cancelled touch ends here too, before its terminate.
        const lifted = 'type' in nativeEvent && nativeEvent.type === 'touchend'
        if (lifted && touchOf(nativeEvent, finger.current)) {
          lift(event)
        }
      },
      onResponderRelease: lift,
      // The system took the touch, as a call does: what was said waits in the draft.
      onResponderTerminate: () => {
        clearTimeout(timer.current)
        const held = press.current
        press.current = null
        if (held?.talkingSince != null) {
          end(lostHoldPress(held))
        }
      }
    }
  }, [end])

  const underway = micLive && phase !== null && phase !== 'short'

  return {
    responder,
    offered: enabled,
    /** The pill takes the finger itself, so the field under it never opens the system's paste menu. */
    takesTouches: enabled || underway,
    /** A hold's own dictation: its words and sound cover the composer, which stays a pill. */
    underway,
    phase: underway || phase === 'short' ? phase : null,
    /** The composer's dictation landed in its draft, which now reads `draft`. */
    noteInserted: (draft: string, partial: boolean) => {
      // What a failure left of the words is for the user to check.
      if (sendsWords.current && !partial) {
        setLanded(draft)
      }
      sendsWords.current = false
    }
  }
}

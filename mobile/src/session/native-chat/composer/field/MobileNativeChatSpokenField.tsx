import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import { StyleSheet, View, type HostInstance, type TextInputInstance } from 'react-native'
import { MessageBox } from '../../../../components/composer-input/MessageBox'
import { COMPOSER_CONTROL_SIZE } from '../../../../components/composer-input/composer-input-styles'
import { MobileDictationHostContext } from '../../../../dictation/mobile-dictation-host-context'
import {
  insertDictationText,
  readMobileDictationAnchor
} from '../../../../dictation/mobile-dictation-text-insertion'
import { useMobileTranslation } from '../../../../i18n/use-mobile-translation'
import { heldPressStyle } from '../../../../platform/held-press-long-press'
import { spacing } from '../../../../theme/mobile-theme'
import { MobileQueuedMessageComposerContext } from '../../input/queued-messages/mobile-queued-message-composer-context'
import { MobileNativeChatComposerMic } from '../dictation/MobileNativeChatComposerMic'
import {
  MobileNativeChatDictationLeading,
  useMobileNativeChatDictationFailed
} from '../dictation/MobileNativeChatDictationLeading'
import { MobileNativeChatHoldToTalkLayer } from '../dictation/MobileNativeChatHoldToTalkLayer'
import { MobileNativeChatHoldToTalkPanel } from '../dictation/MobileNativeChatHoldToTalkPanel'
import { useMobileNativeChatComposerDictation } from '../dictation/use-mobile-native-chat-composer-dictation'
import { useMobileNativeChatHoldToTalk } from '../dictation/use-mobile-native-chat-hold-to-talk'
import { useMobileComposerFocus } from '../drafts/mobile-native-chat-draft-inputs'
import { MobileNativeChatComposerFieldCopy } from './MobileNativeChatComposerFieldCopy'

/** A sheet's own text in the chat composer's pill: tap to type, hold to talk, and letting go submits it. */
export function MobileNativeChatSpokenField({
  scope: fieldScope,
  value,
  onChange,
  insert,
  onSubmit,
  label,
  holdLabel,
  holdHint,
  holdDisabled = false,
  autoFocus,
  action,
  onHoldChange,
  testID
}: {
  /** Where its dictation goes; no chat draft is stored under it. */
  scope: string
  value: string
  onChange: (text: string) => void
  /** Puts spoken words in; false once what they were for has closed, which keeps them on the clipboard. */
  insert: (edit: (text: string) => string) => boolean
  onSubmit: () => void
  label: string
  /** The placeholder while it can be held. */
  holdLabel: string
  /** What letting go does. */
  holdHint: string
  holdDisabled?: boolean
  autoFocus?: boolean
  /** Stands after the mic while nothing is being said. */
  action?: ReactNode
  /** The finger is talking, so the sheet under it must stay where it is. */
  onHoldChange: (held: boolean) => void
  testID: string
}): React.JSX.Element {
  const t = useMobileTranslation()
  const mic = useContext(MobileQueuedMessageComposerContext)
  const hasMic = mic?.onMicPress !== undefined
  const scope = hasMic ? fieldScope : null
  const fieldRef = useRef<TextInputInstance>(null)
  const boxRef = useRef<HostInstance>(null)
  const cancelRef = useRef<HostInstance>(null)
  const { focused, fieldFocusProps } = useMobileComposerFocus(scope)
  const [caret, setCaret] = useState<{ start: number; end: number } | null>(null)
  const latest = useRef(insert)
  useLayoutEffect(() => {
    latest.current = insert
  })
  const insertDictation = useCallback((edit: (draft: string) => string) => latest.current(edit), [])
  const dictation = useMobileNativeChatComposerDictation({
    draftScopeKey: scope,
    value,
    insertDictation,
    // No draft is stored under this scope, so words that land off screen come here or are refused.
    captureAway: (anchor) => ({
      insert: (text) => insertDictation((draft) => insertDictationText(draft, text, anchor).text)
    }),
    placeCaret: useCallback((at: number) => setCaret({ start: at, end: at }), []),
    onInserted: (draft, partial) => hold.noteInserted(draft, partial)
  })
  // The mic's state is the whole screen's, so only what is said into this field shows here.
  const target = useContext(MobileDictationHostContext)?.owner?.target
  const isElsewhere = target?.field !== 'chat' || target.scope !== scope
  const micBusy =
    mic?.micActive === true || mic?.micStarting === true || mic?.micProcessing === true
  const micFailed = useMobileNativeChatDictationFailed()
  const taken = target != null && isElsewhere && (micBusy || micFailed)
  const micActive = !taken && mic?.micActive === true
  const micStarting = !taken && mic?.micStarting === true
  const micProcessing = !taken && mic?.micProcessing === true
  const micLive = micBusy && !taken
  const failed = micFailed && !taken
  const hold = useMobileNativeChatHoldToTalk({
    enabled: hasMic && value === '' && !focused && !micBusy && !micFailed && !holdDisabled,
    draftScopeKey: scope,
    value,
    micActive,
    micStarting,
    micProcessing,
    onMicPressIn: mic?.onMicPressIn,
    onMicPressOut: mic?.onMicPressOut,
    focusField: () => fieldRef.current?.focus(),
    send: onSubmit
  })
  const { underway } = hold
  useEffect(() => {
    if (underway) {
      onHoldChange(true)
      return () => onHoldChange(false)
    }
  }, [onHoldChange, underway])
  const showsBar = hasMic && !underway && (micLive || failed)
  const preview = underway ? null : dictation.preview
  return (
    <View ref={boxRef} style={styles.place} testID={testID}>
      <MessageBox
        inputRef={fieldRef}
        inline={(hasMic || action !== undefined) && !showsBar}
        {...fieldFocusProps}
        autoFocus={autoFocus}
        value={value}
        selection={caret ?? undefined}
        onSelectionChange={(event) => {
          setCaret(null)
          dictation.readSelection(readMobileDictationAnchor(event, value))
        }}
        onChangeText={(next) => {
          setCaret(null)
          onChange(next)
        }}
        placeholder={
          hold.phase === 'short'
            ? t('dictation.hold.short', 'Too short. Hold to talk')
            : hold.offered
              ? holdLabel
              : label
        }
        accessibilityLabel={label}
        hideText={preview !== null}
        overlay={
          preview
            ? (fieldHeight) => (
                <MobileNativeChatComposerFieldCopy
                  value={value}
                  skillToken={null}
                  dictationPreview={preview}
                  fieldHeight={fieldHeight}
                  scrollTop={0}
                />
              )
            : undefined
        }
        leading={
          showsBar ? (
            <MobileNativeChatDictationLeading
              {...{ micActive, micStarting, micProcessing, cancelRef }}
            >
              {null}
            </MobileNativeChatDictationLeading>
          ) : undefined
        }
        trailing={
          (mic?.onMicPress && !taken) || action ? (
            <>
              {mic?.onMicPress && !taken ? (
                <MobileNativeChatComposerMic
                  onMicPress={mic.onMicPress}
                  dictationMode={mic.dictationMode}
                  onMicPressIn={mic.onMicPressIn}
                  onMicPressOut={mic.onMicPressOut}
                  {...{ micActive, micStarting, micProcessing, cancelRef }}
                  targetScope={scope}
                  disabled={false}
                />
              ) : null}
              {micLive || failed ? null : action}
            </>
          ) : undefined
        }
      />
      {/* Always mounted: a touch ends on the view it began on, so that view must outlive the hold. */}
      <View
        style={styles.hold}
        pointerEvents={hold.takesTouches ? 'auto' : 'none'}
        {...hold.responder}
      />
      {underway && hold.phase ? (
        <MobileNativeChatHoldToTalkLayer anchorRef={boxRef} overSheet>
          <MobileNativeChatHoldToTalkPanel
            phase={hold.phase}
            text={dictation.preview?.text ?? ''}
            hint={holdHint}
          />
        </MobileNativeChatHoldToTalkLayer>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  place: { marginTop: spacing.md },
  // All of the pill but its mic.
  hold: {
    ...heldPressStyle,
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    right: COMPOSER_CONTROL_SIZE + spacing.sm,
    userSelect: 'none'
  }
})

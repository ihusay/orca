import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { StyleSheet, View, type HostInstance, type TextInputInstance } from 'react-native'
import { MessageBox } from '../../../../components/composer-input/MessageBox'
import { COMPOSER_CONTROL_SIZE } from '../../../../components/composer-input/composer-input-styles'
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
import { MobileNativeChatComposerFieldCopy } from '../field/MobileNativeChatComposerFieldCopy'

/** A quote's comment, in the chat composer's pill: tap to type, hold to talk, and letting go saves it. */
export function MobileNativeChatQuoteComment({
  quoteId,
  value,
  onChange,
  onSave,
  isOpen,
  onHoldChange
}: {
  quoteId: string
  value: string
  onChange: (comment: string) => void
  onSave: () => void
  /** False once the sheet is on its way out, which may take the comment with it. */
  isOpen: () => boolean
  /** The finger is talking, so the sheet under it must stay where it is. */
  onHoldChange: (held: boolean) => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const mic = useContext(MobileQueuedMessageComposerContext)
  const hasMic = mic?.onMicPress !== undefined
  const scope = hasMic ? `quote:${quoteId}` : null
  const fieldRef = useRef<TextInputInstance>(null)
  const boxRef = useRef<HostInstance>(null)
  const cancelRef = useRef<HostInstance>(null)
  const { focused, fieldFocusProps } = useMobileComposerFocus(scope)
  const [caret, setCaret] = useState<{ start: number; end: number } | null>(null)
  const latest = useRef({ value, onChange, isOpen })
  const open = useRef(false)
  useLayoutEffect(() => {
    latest.current = { value, onChange, isOpen }
  })
  useLayoutEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])
  const insertDictation = useCallback((insert: (draft: string) => string) => {
    // Words for a comment closed meanwhile are refused, which keeps them on the clipboard.
    if (!open.current || !latest.current.isOpen()) {
      return false
    }
    latest.current.onChange(insert(latest.current.value))
    return true
  }, [])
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
  const micActive = mic?.micActive === true
  const micStarting = mic?.micStarting === true
  const micProcessing = mic?.micProcessing === true
  const micLive = micActive || micStarting || micProcessing
  const failed = useMobileNativeChatDictationFailed()
  const hold = useMobileNativeChatHoldToTalk({
    enabled: hasMic && value === '' && !focused && !micLive && !failed,
    draftScopeKey: scope,
    value,
    micActive,
    micStarting,
    micProcessing,
    onMicPressIn: mic?.onMicPressIn,
    onMicPressOut: mic?.onMicPressOut,
    focusField: () => fieldRef.current?.focus(),
    send: onSave
  })
  const { underway } = hold
  useEffect(() => {
    if (underway) {
      onHoldChange(true)
      return () => onHoldChange(false)
    }
  }, [onHoldChange, underway])
  const label = t('chat.selectionQuote.placeholder', 'Add a comment (optional)')
  const showsBar = hasMic && !underway && (micLive || failed)
  const preview = underway ? null : dictation.preview
  return (
    <View ref={boxRef} style={styles.place} testID="quote-comment">
      <MessageBox
        inputRef={fieldRef}
        inline={hasMic && !showsBar}
        {...fieldFocusProps}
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
              ? t('chat.selectionQuote.holdPlaceholder', 'Comment, or hold to talk')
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
          mic?.onMicPress ? (
            <MobileNativeChatComposerMic
              onMicPress={mic.onMicPress}
              dictationMode={mic.dictationMode}
              onMicPressIn={mic.onMicPressIn}
              onMicPressOut={mic.onMicPressOut}
              {...{ micActive, micStarting, micProcessing, cancelRef }}
              targetScope={scope}
              disabled={false}
            />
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
            hint={t('chat.selectionQuote.releaseToSave', 'Release to save, slide up to cancel')}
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

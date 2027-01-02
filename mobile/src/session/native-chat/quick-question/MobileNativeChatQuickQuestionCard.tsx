import { useContext, useRef, useState } from 'react'
import {
  Keyboard,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type ScrollViewInstance
} from 'react-native'
import { ChevronDown, ChevronUp, MessageCircleQuestion, X } from 'lucide-react-native'
import { AGENT_SESSION_QUICK_QUESTION_MAX_CHARS } from '#shared/agent-session/requests/agent-session-quick-question'
import {
  isQuickQuestionTooLong,
  type NativeChatQuickQuestionEntry
} from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import { BottomDrawer } from '../../../components/bottom-drawer/BottomDrawer'
import {
  MobileSourceCopyButton,
  paddedIconButton
} from '../../../components/code-presentation/MobileSourceCopyButton'
import { ComposerSendButton } from '../../../components/composer-input/ComposerSendButton'
import { WaitSpinner } from '../../../components/feedback/WaitSpinner'
import { NavBarButton } from '../../../components/nav-bar/NavBarButton'
import { SheetHeader } from '../../../components/nav-bar/SheetHeader'
import { MobileDictationHostContext } from '../../../dictation/mobile-dictation-host-context'
import { MobileDictationLiveContext } from '../../../dictation/mobile-dictation-live-context'
import { intlLocaleFor } from '../../../i18n/ui-intl-locale'
import { useMobileTranslation, useMobileUiLocale } from '../../../i18n/use-mobile-translation'
import { pressedStyle } from '../../../theme/mobile-theme'
import { useThemedStyles } from '../../../theme/themed-styles'
import { useMobileColors } from '../../../theme/use-mobile-color-scheme'
import { MobileNativeChatSpokenField } from '../composer/field/MobileNativeChatSpokenField'
import { quoteTabStylesSheet } from '../composer/quotes/MobileNativeChatQuoteTab'
import { MobileNativeChatStopButton } from '../input/MobileNativeChatStopButton'
import { MobileQueuedMessageComposerContext } from '../input/queued-messages/mobile-queued-message-composer-context'
import { queuedMessageStylesSheet } from '../input/queued-messages/mobile-native-chat-queued-message-styles'
import { useMobileNativeChatLowerGeometry } from '../lower-region/mobile-native-chat-lower-region-context'
import {
  useNativeChatFontScale,
  useNativeChatProseText
} from '../preferences/native-chat-text-settings'
import { MobileNativeChatMarkdown } from '../transcript/message-content/MobileNativeChatMarkdown'
import { quickQuestionStylesSheet as stylesSheet } from './mobile-native-chat-quick-question-styles'
import {
  askMobileQuickQuestion,
  cancelMobileQuickQuestion,
  closeMobileQuickQuestion,
  expandMobileQuickQuestion,
  minimizeMobileQuickQuestion,
  writeMobileQuickQuestion,
  type MobileQuickQuestionCard
} from './mobile-native-chat-quick-question-store'
import { useMobileQuickQuestionSpeaking } from './use-mobile-quick-question-speaking'
import type { MobileStructuredQuickQuestion } from './use-mobile-structured-quick-question'

// Leaves room over the keyboard for the sheet's header, its actions and its box.
const LIST_SHARE = 0.45

type SheetProps = {
  card: MobileQuickQuestionCard
  /** Null while the chat's host can't be asked. */
  quickQuestion: MobileStructuredQuickQuestion | null
  agentLabel: string
  /** The chat's own reply is running, and keeps running. */
  isWorking: boolean
  /** Returns why it can't open one now. Absent where this chat can't open a side chat. */
  onSideChat: (() => string | null) | undefined
  /** Moving there asks the failed question, rather than leaving it in the box. */
  asksInSideChat: boolean
}

/** `/btw`: a sheet of temporary answers with a box of its own; put away, it waits as a strip over the
 *  message box. Mounted with no card too, so a closed one slides away. */
export function MobileNativeChatQuickQuestionCard({
  card,
  onExpand,
  ...sheet
}: Omit<SheetProps, 'card'> & {
  card: MobileQuickQuestionCard | null
  /** The strip is about to open over the message box. */
  onExpand: () => void
}): React.JSX.Element {
  const [held, setHeld] = useState(false)
  const dictation = useContext(MobileDictationHostContext)
  const isSpeaking = useMobileQuickQuestionSpeaking()
  // Put away, it can't keep recording: the message box under it would look like where the words go.
  const minimize = () => {
    if (card) {
      const speaking = isSpeaking(card.id)
      if (speaking) {
        dictation?.stop()
      }
      minimizeMobileQuickQuestion(card.id, speaking)
    }
  }
  const close = () => {
    if (card) {
      closeMobileQuickQuestion(card.id)
    }
  }
  return (
    <>
      {card && !card.shown ? <QuickQuestionStrip {...{ card, onExpand }} onClose={close} /> : null}
      <BottomDrawer visible={card?.shown === true} onClose={minimize} dismissible={!held}>
        {card ? (
          <QuickQuestionSheet
            key={card.id}
            {...{ card, minimize, close }}
            {...sheet}
            onHoldChange={setHeld}
          />
        ) : null}
      </BottomDrawer>
    </>
  )
}

function QuickQuestionStrip({
  card,
  onExpand,
  onClose
}: {
  card: MobileQuickQuestionCard
  onExpand: () => void
  onClose: () => void
}): React.JSX.Element {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const boxStyles = useThemedStyles(queuedMessageStylesSheet)
  const tabStyles = useThemedStyles(quoteTabStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const state = card.entries.at(-1)?.state
  const status =
    state === 'asking'
      ? t('components.native-chat.quickQuestion.answering', 'Answering…')
      : card.text.trim() || !state
        ? t('components.native-chat.quickQuestion.unsent', 'Not sent yet')
        : state === 'failed'
          ? t('components.native-chat.quickQuestion.noAnswer', 'No answer')
          : t('components.native-chat.quickQuestion.ready', 'Answer ready')
  const title = t('components.native-chat.quickQuestion.title', 'Quick question')
  return (
    <View
      style={[boxStyles.box, boxStyles.composerTab, styles.strip]}
      testID="native-chat-quick-question-strip"
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${title}, ${status}`}
        style={({ pressed }) => [tabStyles.line, styles.stripLine, pressed && pressedStyle]}
        onPress={() => {
          onExpand()
          expandMobileQuickQuestion(card.id)
        }}
      >
        <MessageCircleQuestion size={14} color={colors.textMuted} strokeWidth={2} />
        <Text style={tabStyles.text} numberOfLines={1}>
          <Text style={styles.stripTitle}>{title}</Text>
          {` · ${status}`}
        </Text>
        <ChevronUp size={16} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('components.native-chat.quickQuestion.close', 'Close and discard')}
        style={({ pressed }) => [paddedIconButton, pressed && pressedStyle]}
        onPress={onClose}
      >
        <X size={16} color={colors.textMuted} strokeWidth={2} />
      </Pressable>
    </View>
  )
}

function QuickQuestionSheet({
  card,
  quickQuestion,
  agentLabel,
  isWorking,
  onSideChat,
  asksInSideChat,
  minimize,
  close,
  onHoldChange
}: SheetProps & {
  minimize: () => void
  close: () => void
  onHoldChange: (held: boolean) => void
}): React.JSX.Element {
  const { id, entries, text } = card
  const styles = useThemedStyles(stylesSheet)
  const t = useMobileTranslation()
  const intlLocale = intlLocaleFor(useMobileUiLocale())
  const scroller = useRef<ScrollViewInstance>(null)
  const window = useWindowDimensions()
  const { allocationHeight } = useMobileNativeChatLowerGeometry()
  const mic = useContext(MobileQueuedMessageComposerContext)
  const hasMic = mic?.onMicPress !== undefined
  const failed = useContext(MobileDictationLiveContext)?.failureReason != null
  const target = useContext(MobileDictationHostContext)?.owner?.target
  const speaking =
    target?.field === 'chat' &&
    target.scope === id &&
    (failed || mic?.micActive === true || mic?.micStarting === true || mic?.micProcessing === true)
  // Said under the answers it was for.
  const [refused, setRefused] = useState<{ entries: unknown; reason: string } | null>(null)
  const visibleHeight = allocationHeight ? Math.min(window.height, allocationHeight) : window.height
  const latest = entries.at(-1)
  const answering = latest?.state === 'asking'
  const tooLong = isQuickQuestionTooLong(text)
  const notice = tooLong
    ? t(
        'components.native-chat.quickQuestion.tooLong',
        'This is too long for a quick question. Shorten it to {{limit}} characters or fewer.',
        { limit: AGENT_SESSION_QUICK_QUESTION_MAX_CHARS.toLocaleString(intlLocale) }
      )
    : answering && text.trim()
      ? t('components.native-chat.quickQuestion.busy', 'You can send this after the answer')
      : null
  const ask = (question: string): boolean => {
    if (!question.trim() || !askMobileQuickQuestion(id, quickQuestion, question.trim())) {
      return false
    }
    // The answer needs the room.
    Keyboard.dismiss()
    return true
  }
  const submit = () => {
    if (ask(text)) {
      writeMobileQuickQuestion(id, () => '')
    }
  }
  const sideChat = () => {
    const reason = onSideChat?.() ?? null
    setRefused(reason === null ? null : { entries, reason })
  }
  // A new question or its answer starts in view; a long answer reads from its top.
  const showLatest = ({ nativeEvent: { layout } }: LayoutChangeEvent): void => {
    requestAnimationFrame(() => scroller.current?.scrollTo({ y: layout.y, animated: false }))
  }
  const action = (label: string, onPress: () => void, disabled = false): React.JSX.Element => (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      style={({ pressed }) => [
        styles.action,
        pressed && styles.pressed,
        disabled && styles.disabled
      ]}
      onPress={onPress}
    >
      <Text style={styles.actionLabel}>{label}</Text>
    </Pressable>
  )
  // A failed question is asked there; words not sent yet wait there instead, as does everything else.
  const sideChatAction = onSideChat
    ? action(
        asksInSideChat
          ? t('components.native-chat.quickQuestion.askInSideChat', 'Ask in side chat')
          : t('components.native-chat.quickQuestion.openAsSideChat', 'Open as side chat'),
        sideChat,
        // The words being spoken would miss the move.
        speaking
      )
    : null
  return (
    <View testID="native-chat-quick-question">
      <SheetHeader
        title={t('components.native-chat.quickQuestion.title', 'Quick question')}
        subtitle={t('components.native-chat.quickQuestion.noTools', 'Temporary · no tools')}
        leadingButton={
          <NavBarButton
            icon={X}
            accessibilityLabel={t(
              'components.native-chat.quickQuestion.close',
              'Close and discard'
            )}
            onPress={close}
          />
        }
        trailingButtons={
          <NavBarButton
            icon={ChevronDown}
            accessibilityLabel={t('components.native-chat.quickQuestion.minimize', 'Minimize')}
            onPress={minimize}
          />
        }
      />
      {entries.length > 0 ? (
        <ScrollView
          ref={scroller}
          style={[styles.list, { maxHeight: Math.round(visibleHeight * LIST_SHARE) }]}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
        >
          {entries.map((entry) => (
            <View
              key={entry.id}
              style={styles.entry}
              accessibilityLiveRegion="polite"
              onLayout={entry === latest ? showLatest : undefined}
            >
              <View style={styles.bubble}>
                <Text style={styles.question} selectable>
                  {entry.question}
                </Text>
              </View>
              <QuickQuestionAnswer entry={entry} agentLabel={agentLabel} isWorking={isWorking} />
            </View>
          ))}
        </ScrollView>
      ) : null}
      {latest && !answering ? (
        <View style={styles.actions}>
          {latest.state === 'failed' ? (
            <>
              {action(t('components.native-chat.quickQuestion.retry', 'Try again'), () =>
                ask(latest.question)
              )}
              {sideChatAction}
            </>
          ) : (
            <>
              <MobileSourceCopyButton
                text={latest.state === 'answered' ? latest.answer : ''}
                accessibilityLabel={t('components.native-chat.quickQuestion.copy', 'Copy answer')}
                padded
              />
              {sideChatAction}
            </>
          )}
        </View>
      ) : null}
      {refused?.entries === entries ? <Text style={styles.notice}>{refused.reason}</Text> : null}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      <MobileNativeChatSpokenField
        scope={id}
        value={text}
        onChange={(next) => writeMobileQuickQuestion(id, () => next)}
        // By the card, not this sheet: words still landing after it is put away are kept in it.
        insert={(edit) => writeMobileQuickQuestion(id, edit)}
        onSubmit={submit}
        label={t('components.native-chat.quickQuestion.placeholder', 'Ask a quick question')}
        holdLabel={t(
          'components.native-chat.quickQuestion.holdPlaceholder',
          'Quick question, or hold to talk'
        )}
        holdHint={t(
          'components.native-chat.quickQuestion.releaseToSend',
          'Quick question: release to send, slide up to cancel'
        )}
        holdDisabled={answering}
        autoFocus={card.writes}
        onHoldChange={onHoldChange}
        action={
          answering ? (
            <MobileNativeChatStopButton
              held={false}
              label={t('components.native-chat.quickQuestion.stop', 'Stop this answer')}
              onStop={() => cancelMobileQuickQuestion(id)}
            />
          ) : text.trim() || !hasMic ? (
            <ComposerSendButton
              label={t('components.native-chat.quickQuestion.send', 'Ask quick question')}
              canSend={text.trim() !== '' && !tooLong}
              onPress={submit}
            />
          ) : undefined
        }
        testID="quick-question-field"
      />
    </View>
  )
}

function QuickQuestionAnswer({
  entry,
  agentLabel,
  isWorking
}: {
  entry: NativeChatQuickQuestionEntry
  agentLabel: string
  isWorking: boolean
}): React.JSX.Element {
  const styles = useThemedStyles(stylesSheet)
  const colors = useMobileColors()
  const t = useMobileTranslation()
  const prose = useNativeChatProseText(useNativeChatFontScale())
  if (entry.state === 'answered') {
    return <MobileNativeChatMarkdown content={entry.answer} rangeSelectable {...prose} />
  }
  if (entry.state === 'asking') {
    return (
      <View style={styles.status}>
        <WaitSpinner color={colors.textMuted} />
        <Text style={styles.statusText}>
          {isWorking
            ? t(
                'components.native-chat.quickQuestion.answeringBesideReply',
                'Answering… the main reply keeps running'
              )
            : t('components.native-chat.quickQuestion.answering', 'Answering…')}
        </Text>
      </View>
    )
  }
  return (
    <>
      <Text style={styles.statusText}>
        {t(
          'components.native-chat.quickQuestion.failed',
          "{{agent}} couldn't answer. Your main chat isn't affected.",
          { agent: agentLabel }
        )}
      </Text>
      {entry.message ? <Text style={styles.detail}>{entry.message}</Text> : null}
    </>
  )
}

import { useId, useLayoutEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { NativeChatComposerTabStrip } from '../composer/controls/NativeChatComposerTabStrip'
import { NativeChatMarkdown } from '../markdown/NativeChatMarkdown'
import { NativeChatCopyButton } from '../messages/actions/NativeChatCopyButton'
import type { NativeChatQuickQuestionEntry } from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import { NativeChatQuickQuestionField } from './NativeChatQuickQuestionField'
import type { NativeChatQuickQuestion } from './use-native-chat-quick-question'

/** `/btw`'s card on the composer's top edge: temporary answers that never join the chat. */
export function NativeChatQuickQuestionCard(props: {
  quickQuestion: NativeChatQuickQuestion
  agentLabel: string
  /** The chat's own reply is running, and keeps running. */
  isWorking: boolean
  focusComposer: () => void
  onError: (message: string) => void
}): React.JSX.Element {
  const { quickQuestion, agentLabel, isWorking, focusComposer, onError } = props
  const { entries } = quickQuestion
  const t = useTranslate()
  const titleId = useId()
  const scroller = useRef<HTMLDivElement>(null)
  const [moving, setMoving] = useState(false)
  const latest = entries.at(-1)
  const latestKey = latest ? `${latest.id}:${latest.state}` : ''
  // A new question or its answer starts in view; a long answer reads from its top.
  useLayoutEffect(() => {
    const body = scroller.current
    const row = body?.lastElementChild
    if (body && row instanceof HTMLElement) {
      body.scrollTop = row.offsetTop - body.offsetTop
    }
  }, [latestKey])

  const close = (): void => {
    quickQuestion.close()
    focusComposer()
  }
  const move = (): void => {
    setMoving(true)
    void quickQuestion.moveToSideChat().then((result) => {
      setMoving(false)
      if (result) {
        onError(result.refused)
      }
    })
  }
  const sideChatButton = (label: string): React.JSX.Element => (
    <Button
      type="button"
      variant="ghost"
      size="xs"
      disabled={moving || quickQuestion.sideChatNotReadyReason !== null}
      title={quickQuestion.sideChatNotReadyReason ?? undefined}
      onClick={move}
    >
      {label}
    </Button>
  )

  return (
    <NativeChatComposerTabStrip layout="stack" data-native-chat-quick-question="">
      <section
        aria-labelledby={titleId}
        // A click on an answer stays in the card, so what is typed next goes to its box.
        tabIndex={-1}
        className="outline-none"
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.defaultPrevented || isImeOwnedKeyboardEvent(event)) {
            return
          }
          event.preventDefault()
          event.stopPropagation()
          close()
        }}
      >
        <div className="flex min-h-8 items-center gap-2 pr-1 pl-3">
          <span id={titleId} className="shrink-0 font-medium text-foreground">
            {t('components.native-chat.quickQuestion.title', 'Quick question')}
          </span>
          <span className="min-w-0 flex-1 truncate">
            {t('components.native-chat.quickQuestion.noTools', 'Temporary · no tools')}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={t('components.native-chat.quickQuestion.close', 'Close and discard')}
            title={t('components.native-chat.quickQuestion.close', 'Close and discard')}
            onClick={close}
          >
            <X />
          </Button>
        </div>
        {entries.length > 0 ? (
          <div
            ref={scroller}
            aria-live="polite"
            className="flex max-h-[min(40vh,22rem)] flex-col gap-3 overflow-y-auto overscroll-contain px-3 pt-1 pb-2 scrollbar-sleek"
          >
            {entries.map((entry) => (
              <div key={entry.id} className="flex min-w-0 flex-col gap-2">
                <p className="max-w-[85%] self-end rounded-xl bg-foreground/6 px-3 py-1.5 text-sm break-words whitespace-pre-wrap text-foreground">
                  {entry.question}
                </p>
                <QuickQuestionAnswer entry={entry} agentLabel={agentLabel} isWorking={isWorking} />
              </div>
            ))}
          </div>
        ) : null}
        {latest?.state === 'failed' ? (
          <div className="flex min-h-8 flex-wrap items-center gap-1 px-1">
            <Button type="button" variant="ghost" size="xs" onClick={quickQuestion.retry}>
              {t('components.native-chat.quickQuestion.retry', 'Try again')}
            </Button>
            {sideChatButton(
              // Otherwise the question waits in the new chat's box.
              quickQuestion.asksInSideChat
                ? t('components.native-chat.quickQuestion.askInSideChat', 'Ask in side chat')
                : t('components.native-chat.quickQuestion.openAsSideChat', 'Open as side chat')
            )}
          </div>
        ) : latest?.state === 'answered' ? (
          <div className="flex min-h-8 flex-wrap items-center gap-1 px-1">
            <NativeChatCopyButton
              text={latest.answer}
              label={t('components.native-chat.quickQuestion.copy', 'Copy answer')}
            />
            {sideChatButton(
              t('components.native-chat.quickQuestion.openAsSideChat', 'Open as side chat')
            )}
          </div>
        ) : null}
        <NativeChatQuickQuestionField quickQuestion={quickQuestion} />
      </section>
    </NativeChatComposerTabStrip>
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
  const t = useTranslate()
  if (entry.state === 'answered') {
    return (
      <NativeChatMarkdown
        content={entry.answer}
        variant="document"
        linkifyFilePaths
        className="text-sm text-foreground"
      />
    )
  }
  if (entry.state === 'asking') {
    return (
      <p className="flex items-center gap-2 text-sm">
        <LoadingSpinner className="size-3.5 shrink-0" />
        {isWorking
          ? t(
              'components.native-chat.quickQuestion.answeringBesideReply',
              'Answering… the main reply keeps running'
            )
          : t('components.native-chat.quickQuestion.answering', 'Answering…')}
      </p>
    )
  }
  return (
    <p className="break-words text-sm">
      {t(
        'components.native-chat.quickQuestion.failed',
        "{{agent}} couldn't answer. Your main chat isn't affected.",
        { agent: agentLabel }
      )}
      {entry.message ? <span className="block text-xs">{entry.message}</span> : null}
    </p>
  )
}

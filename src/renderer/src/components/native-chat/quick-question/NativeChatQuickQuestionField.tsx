import { useLayoutEffect, useRef } from 'react'
import { ArrowUp, Square } from 'lucide-react'
import {
  nativeChatEnterAction,
  nativeChatSendShortcut
} from '#shared/native-chat/input/composer/native-chat-send-shortcut'
import { AGENT_SESSION_QUICK_QUESTION_MAX_CHARS } from '#shared/agent-session/requests/agent-session-quick-question'
import { isQuickQuestionTooLong } from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { isMacPlatform } from '@/lib/keyboard/native-chat-shortcut'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { focusAtEnd } from '@/lib/text-input/focus/editable-target'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { ImeTextarea } from '@/lib/text-input/ime/ime-text-field'
import { NativeChatComposerPrimaryButton } from '../composer/controls/NativeChatComposerPrimaryButton'
import type { NativeChatQuickQuestion } from './use-native-chat-quick-question'

/** The card's own box: what is written here goes only to the quick question. */
export function NativeChatQuickQuestionField({
  quickQuestion
}: {
  quickQuestion: NativeChatQuickQuestion
}): React.JSX.Element {
  const { text, setText, wantsFocus, tookFocus, submit } = quickQuestion
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const sendShortcut = useAppStoreKey('settings', nativeChatSendShortcut)
  const field = useRef<HTMLTextAreaElement>(null)
  const answering = quickQuestion.entries.at(-1)?.state === 'asking'
  useLayoutEffect(() => {
    if (wantsFocus) {
      focusAtEnd(field.current)
      tookFocus()
    }
  }, [tookFocus, wantsFocus])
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
  return (
    <>
      {notice ? <p className="px-3 pb-1 text-xs">{notice}</p> : null}
      <div
        className="mx-2 mb-2 flex cursor-text items-end gap-1 rounded-lg border border-border bg-background py-1 pr-1 pl-2.5 focus-within:border-ring"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            event.preventDefault()
            focusAtEnd(field.current)
          }
        }}
      >
        <ImeTextarea
          ref={field}
          rows={1}
          dir="auto"
          value={text}
          aria-label={t('components.native-chat.quickQuestion.placeholder', 'Ask a quick question')}
          placeholder={t(
            'components.native-chat.quickQuestion.placeholder',
            'Ask a quick question'
          )}
          className="scrollbar-sleek max-h-[6lh] min-h-[1lh] min-w-0 flex-1 resize-none self-center overflow-y-auto bg-transparent text-sm text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground"
          onChange={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (isImeOwnedKeyboardEvent(event)) {
              return
            }
            const action = nativeChatEnterAction(event, sendShortcut, isMacPlatform())
            if (action === null || action === 'newline') {
              return
            }
            event.preventDefault()
            if (!event.repeat && !answering) {
              submit()
            }
          }}
        />
        {answering ? (
          <NativeChatComposerPrimaryButton
            size="compact"
            aria-label={t('components.native-chat.quickQuestion.stop', 'Stop this answer')}
            title={t('components.native-chat.quickQuestion.stop', 'Stop this answer')}
            onClick={quickQuestion.cancel}
          >
            <Square className="size-3 fill-current" />
          </NativeChatComposerPrimaryButton>
        ) : (
          <NativeChatComposerPrimaryButton
            size="compact"
            aria-label={t('components.native-chat.quickQuestion.send', 'Ask quick question')}
            title={t('components.native-chat.quickQuestion.send', 'Ask quick question')}
            disabled={!text.trim() || tooLong}
            onClick={submit}
          >
            <ArrowUp />
          </NativeChatComposerPrimaryButton>
        )}
      </div>
    </>
  )
}

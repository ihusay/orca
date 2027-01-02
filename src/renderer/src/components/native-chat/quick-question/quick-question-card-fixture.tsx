import type { NativeChatQuickQuestionEntry } from '#shared/native-chat/input/quick-question/native-chat-quick-question-entries'
import type { NativeChatQuickQuestion } from './use-native-chat-quick-question'
import { NativeChatQuickQuestionCard } from './NativeChatQuickQuestionCard'

// Dev-only: an open `/btw` card for the dock fixtures.
const answer = `\`returnTo\` is read **before** the session exists, so it is lost on the first redirect.

- \`src/auth/login.ts\` drops it on sign-in
- 中文路径也会受影响，因为它没有编码

\`\`\`ts
const returnTo = url.searchParams.get('returnTo') ?? '/'
\`\`\``
const first: NativeChatQuickQuestionEntry = {
  id: 1,
  question: 'Why does returnTo get dropped after sign-in?',
  state: 'answered',
  answer
}
const ENTRIES = {
  asking: [{ id: 1, question: first.question, state: 'asking', abort: new AbortController() }],
  answered: [first],
  followUp: [
    first,
    {
      id: 2,
      question: 'Is the fix safe for 中文 paths?',
      state: 'answered',
      answer: 'Yes, once it is encoded.'
    }
  ],
  failed: [
    {
      id: 1,
      question: first.question,
      state: 'failed',
      message: 'The model is overloaded.'
    }
  ]
} satisfies Record<string, NativeChatQuickQuestionEntry[]>

export type QuickQuestionFixtureState = keyof typeof ENTRIES | 'empty'

export function QuickQuestionFixtureCard({ state }: { state: QuickQuestionFixtureState }) {
  const quickQuestion: NativeChatQuickQuestion = {
    isOpen: true,
    entries: state === 'empty' ? [] : ENTRIES[state],
    text: state === 'followUp' ? 'And what happens to existing 链接?' : '',
    setText: () => {},
    wantsFocus: false,
    tookFocus: () => {},
    open: () => {},
    ask: () => {},
    submit: () => {},
    retry: () => {},
    cancel: () => {},
    close: () => {},
    sideChatNotReadyReason: null,
    asksInSideChat: state === 'failed',
    moveToSideChat: async () => null
  }
  return (
    <NativeChatQuickQuestionCard
      quickQuestion={quickQuestion}
      agentLabel="Claude"
      isWorking
      focusComposer={() => {}}
      onError={() => {}}
    />
  )
}

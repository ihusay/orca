import { structuredAgentSessionBlocksTooLarge } from '../../../rpc-contract/structured-agent-session/structured-agent-session-message-params'
import {
  AGENT_SESSION_QUICK_QUESTION_MAX_CHARS,
  AGENT_SESSION_QUICK_QUESTION_MAX_EXCHANGES,
  type AgentSessionQuickQuestionExchange,
  type AgentSessionQuickQuestionResult
} from '../../../agent-session/requests/agent-session-quick-question'

type QuickQuestionOutcome =
  | { state: 'answered'; answer: string }
  | { state: 'failed'; message?: string }

export type NativeChatQuickQuestionEntry = { id: number; question: string } & (
  | { state: 'asking'; abort: AbortController }
  | QuickQuestionOutcome
)

export type NativeChatQuickQuestionEntries = readonly NativeChatQuickQuestionEntry[]

export const NO_QUICK_QUESTIONS: NativeChatQuickQuestionEntries = []
let lastEntryId = 0

export function answeredQuickQuestions(entries: NativeChatQuickQuestionEntries) {
  return entries.filter((entry) => entry.state === 'answered')
}

/** Too long to send: it stays in the card's box, which says so. */
export function isQuickQuestionTooLong(question: string): boolean {
  return question.trim().length > AGENT_SESSION_QUICK_QUESTION_MAX_CHARS
}

/** Asks one more in the card and writes its answer there; false while another is being answered, or
 *  when it is too long.
 *  A question that failed is dropped for the new one. */
export function askQuickQuestion(
  card: {
    read: () => NativeChatQuickQuestionEntries
    write: (entries: NativeChatQuickQuestionEntries) => void
  },
  question: string,
  request: (
    history: AgentSessionQuickQuestionExchange[],
    signal: AbortSignal
  ) => Promise<AgentSessionQuickQuestionResult>
): boolean {
  const open = card.read()
  if (isQuickQuestionTooLong(question) || open.some((entry) => entry.state === 'asking')) {
    return false
  }
  const answered = answeredQuickQuestions(open)
  const id = ++lastEntryId
  const abort = new AbortController()
  card.write([...answered, { id, question, state: 'asking', abort }])
  const settle = (outcome: QuickQuestionOutcome): void => {
    // A card closed or cancelled meanwhile no longer holds this question.
    const current = card.read()
    if (current.some((entry) => entry.id === id)) {
      card.write(current.map((entry) => (entry.id === id ? { id, question, ...outcome } : entry)))
    }
  }
  const failed = (message: string | undefined): QuickQuestionOutcome => ({
    state: 'failed',
    ...(message ? { message } : {})
  })
  void request(
    answered.slice(-AGENT_SESSION_QUICK_QUESTION_MAX_EXCHANGES).map((entry) => ({
      question: entry.question,
      answer: entry.answer.slice(0, AGENT_SESSION_QUICK_QUESTION_MAX_CHARS)
    })),
    abort.signal
  ).then(
    (result) =>
      settle(
        result.status === 'answered'
          ? { state: 'answered', answer: result.answer }
          : failed(result.status === 'failed' ? result.message : undefined)
      ),
    (error: unknown) => settle(failed(error instanceof Error ? error.message : undefined))
  )
  return true
}

export function abortQuickQuestions(entries: NativeChatQuickQuestionEntries): void {
  for (const entry of entries) {
    if (entry.state === 'asking') {
      entry.abort.abort()
    }
  }
}

/** What the card moves to a saved side chat: its answers, then a question that failed here, which is
 *  asked there. Without one, with words not yet asked, or when it is too large to send, the text
 *  waits in the new chat's box. */
export function quickQuestionsForSideChat(
  intro: string,
  entries: NativeChatQuickQuestionEntries,
  unasked: string
): { text: string; asks: boolean } {
  const last = entries.at(-1)
  const failed = last?.state === 'failed' ? last.question : ''
  const quoted = answeredQuickQuestions(entries).map((entry) =>
    `**${entry.question}**\n\n${entry.answer.trim()}`
      .split('\n')
      .map((line) => (line ? `> ${line}` : '>'))
      .join('\n')
  )
  const carried = quoted.length > 0 ? `${intro}\n\n${quoted.join('\n\n')}\n\n` : ''
  const waiting = unasked.trim()
  const text = carried + [failed, waiting].filter(Boolean).join('\n\n')
  return {
    text,
    asks:
      failed !== '' &&
      waiting === '' &&
      !structuredAgentSessionBlocksTooLarge([{ type: 'text', text }])
  }
}

/** Whether the move asks there, for a button that is drawn often: most cards settle it without
 *  building the text. */
export function quickQuestionIsAskedInSideChat(
  intro: string,
  entries: NativeChatQuickQuestionEntries,
  unasked: string
): boolean {
  return (
    entries.at(-1)?.state === 'failed' &&
    unasked.trim() === '' &&
    quickQuestionsForSideChat(intro, entries, unasked).asks
  )
}

/** Words moved into the quick question's box go after what it holds. */
export function addToQuickQuestion(held: string, words: string): string {
  return held.trim() && words ? `${held.trimEnd()}\n\n${words}` : held.trim() ? held : words
}

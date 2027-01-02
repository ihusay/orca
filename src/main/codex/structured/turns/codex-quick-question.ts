import type { AgentSessionQuickQuestionExchange } from '#shared/agent-session/requests/agent-session-quick-question'
import type { StructuredAgentSessionQuickQuestion } from '../../../native-chat/agent-session-wire/providers/structured-agent-session-adapter'
import { readRecord } from '../../app-server/codex-item-field-readers'
import {
  CodexAppServerTimeoutError,
  isCodexAppServerRequestError,
  isCodexMethodRefusal
} from '../../app-server/codex-app-server-request-error'
import type { CodexSession } from '../session-lifecycle/codex-structured-session-state'

// Codex bounds a sample at 30 s itself; this only covers a reply that never comes.
const SAMPLE_TIMEOUT_MS = 45_000
// A queued message or a goal can start a turn just as the question is asked.
const MAX_ATTEMPTS = 3

const TOO_OLD = 'This Codex version is too old for this quick question. Update Codex first.'
const TOOK_TOO_LONG = 'Codex took too long to answer. Try again, or ask it in a side chat.'

// A sample taken mid-turn otherwise carries on with the chat's task instead of answering.
const SIDE_QUESTION = `This is a quick side question about this conversation, asked while the main work continues elsewhere.
Answer it directly and briefly, in the question's language, from what you already know here. Tools are unavailable for this answer: do not call any, and say so if it can't be answered without looking something up.
Do not continue, redo or start any other work.`

/** Earlier questions travel in the prompt, since each sample is a fresh copy of the chat. */
function quickQuestionPrompt(
  question: string,
  history: readonly AgentSessionQuickQuestionExchange[]
): string {
  const earlier = history.map(
    (exchange) => `Side question: ${exchange.question}\nYour answer: ${exchange.answer}`
  )
  return [
    SIDE_QUESTION,
    ...(earlier.length > 0 ? [`Earlier side questions:\n\n${earlier.join('\n\n')}`] : []),
    `Side question: ${question}`
  ].join('\n\n')
}

type QuickQuestionSession = Pick<CodexSession, 'threadId'> & {
  connection: Pick<CodexSession['connection'], 'request'>
}

/** The thread's newest turn, running or not: a sample must name it. Null before the first message. */
async function latestTurnId({
  connection,
  threadId
}: QuickQuestionSession): Promise<string | null> {
  const page = await connection
    .request('thread/turns/list', {
      threadId,
      limit: 1,
      sortDirection: 'desc',
      itemsView: 'notLoaded'
    })
    .catch((error: unknown) => {
      if (isCodexAppServerRequestError(error) && /before first user message/.test(error.message)) {
        return null
      }
      throw error
    })
  const { data } = readRecord(page)
  const { id } = readRecord(Array.isArray(data) ? data[0] : undefined)
  return typeof id === 'string' ? id : null
}

/** Why there is no answer, in words for the card. */
function quickQuestionFailure(error: unknown): unknown {
  if (error instanceof CodexAppServerTimeoutError) {
    return new Error(TOOK_TOO_LONG)
  }
  // Codex before 0.164 has no samples; later ones at first refused a running turn and long prompts.
  if (isCodexMethodRefusal(error)) {
    return new Error(TOO_OLD)
  }
  if (!isCodexAppServerRequestError(error)) {
    return error
  }
  if (/source must be idle|latest finished turn|prompt of at most/.test(error.message)) {
    return new Error(TOO_OLD)
  }
  if (/sample timed out/.test(error.message)) {
    return new Error(TOOK_TOO_LONG)
  }
  if (/sample output exceeds limit/.test(error.message)) {
    return new Error('The answer was too long for a quick question. Ask it in a side chat instead.')
  }
  return new Error(error.providerDiagnostic?.text ?? error.message)
}

/** A turn that began after the newest one was read: Codex refuses before it asks the model. */
function namedAnEarlierTurn(error: unknown): boolean {
  return isCodexAppServerRequestError(error) && /must be the latest turn/.test(error.message)
}

/** `/btw` as one `thread/sample`: Codex answers on a private copy of the thread, takes the reply before
 *  any tool call in it could run, and adds nothing to the thread, even mid-turn. */
export function codexQuickQuestion(
  session: (sessionId: string) => QuickQuestionSession
): StructuredAgentSessionQuickQuestion {
  return async ({ sessionId, question, history, signal }) => {
    const live = session(sessionId)
    const prompt = quickQuestionPrompt(question, history)
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await sampleNewestTurn(live, prompt, signal)
      } catch (error) {
        if (attempt === MAX_ATTEMPTS || signal?.aborted || !namedAnEarlierTurn(error)) {
          throw quickQuestionFailure(error)
        }
      }
    }
  }
}

async function sampleNewestTurn(
  live: QuickQuestionSession,
  prompt: string,
  signal: AbortSignal | undefined
): Promise<string> {
  const expectedTurnId = await latestTurnId(live)
  signal?.throwIfAborted()
  if (!expectedTurnId) {
    throw new Error('Codex can answer quick questions once this chat has its first message.')
  }
  let cancel = (): void => {}
  try {
    const { text } = readRecord(
      await live.connection.request(
        'thread/sample',
        {
          threadId: live.threadId,
          expectedTurnId,
          allowInProgressTurn: true,
          prompt,
          // The chat's own effort can think past Codex's 30 s.
          effort: 'low',
          threadSource: 'quick_question',
          turnTrigger: 'quick_question'
        },
        {
          timeoutMs: SAMPLE_TIMEOUT_MS,
          onRequestId: (requestId) => {
            cancel = () =>
              void live.connection.request('thread/sample/cancel', { requestId }).catch(() => {})
            // The id can come after the caller left.
            if (signal?.aborted) {
              cancel()
            } else {
              signal?.addEventListener('abort', cancel, { once: true })
            }
          }
        }
      )
    )
    if (typeof text === 'string') {
      return text
    }
  } catch (error) {
    if (error instanceof CodexAppServerTimeoutError) {
      cancel()
    }
    throw error
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
  throw new Error(
    'Codex gave no answer here; it may have needed its tools. Ask it in a side chat instead.'
  )
}

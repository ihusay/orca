import { z } from 'zod'
import {
  AGENT_SESSION_QUICK_QUESTION_MAX_CHARS,
  AGENT_SESSION_QUICK_QUESTION_MAX_EXCHANGES
} from '../../agent-session/requests/agent-session-quick-question'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { SessionId } from './structured-agent-session-identifiers'

const Text = lazyZodSchema(() => z.string().min(1).max(AGENT_SESSION_QUICK_QUESTION_MAX_CHARS))

export const QuickQuestionParams = lazyZodSchema(() =>
  z.strictObject({
    sessionId: SessionId,
    question: Text,
    /** The card's earlier answers; the host keeps none. */
    history: z
      .array(z.strictObject({ question: Text, answer: Text }))
      .max(AGENT_SESSION_QUICK_QUESTION_MAX_EXCHANGES)
  })
)

// `/btw`: one question answered beside the chat from its context, and written to nothing.

export type AgentSessionQuickQuestionExchange = { question: string; answer: string }

export type AgentSessionQuickQuestionResult =
  | { status: 'answered'; answer: string }
  /** `message` is the agent's or the host's own words, when it gave any. */
  | { status: 'failed'; message?: string }
  | { status: 'unsupported' }

export const AGENT_SESSION_QUICK_QUESTION_MAX_EXCHANGES = 50
export const AGENT_SESSION_QUICK_QUESTION_MAX_CHARS = 100_000
/** The agent's own time to answer, once it runs. */
export const AGENT_SESSION_QUICK_QUESTION_ANSWER_TIMEOUT_MS = 120_000
/** An agent at rest starts first, as it does for a rewind. */
export const AGENT_SESSION_QUICK_QUESTION_CALL_TIMEOUT_MS = 330_000

// `/side` asks in a fork beside the chat. `/btw` is answered here where the agent can, else it is `/side`.
// Shared by desktop and phone.

import type { SlashCommandSuggestion } from './native-chat-slash-commands'
import {
  afterLineBreak,
  hasValidQuoteIndent,
  isWhitespaceAt,
  matchExactTokenAt,
  matchSideChatCommand,
  matchSideCommandTokenAt,
  nextLineEnd,
  scanQuoteContinuation,
  skipLeadingWhitespace
} from './native-chat-side-chat-quote-scan'
import type { StructuredAgentSessionAttachment } from '../../../agent-session/requests/structured-agent-session-send-mutation'
import type { QueuedMessageCard } from '../../../agent-session/view/structured-agent-session-queued-cards'
import { mayHoldAgentReferences } from '../../../agent-session/identity/orca-session-address'

export const NATIVE_CHAT_SIDE_CHAT_COMMANDS = ['side', 'btw'] as const

export function isNativeChatSideChatCommand(
  name: string | null
): name is (typeof NATIVE_CHAT_SIDE_CHAT_COMMANDS)[number] {
  return NATIVE_CHAT_SIDE_CHAT_COMMANDS.some((command) => command === name)
}

const LINE_BREAK = /\r\n|[\r\n\u2028\u2029]/g

/** `/side [question]` or `/btw [question]` alone, or after leading quote blocks and a blank line. */
export function parseNativeChatSideChatDraft(draft: string): { question: string } | null {
  const matched = matchSideChatCommand(draft)
  if (!matched) {
    return null
  }
  const rawQuestion = draft.slice(matched.tokenEnd).trim()
  if (matched.quoteStart === -1) {
    return { question: rawQuestion }
  }
  const quote = draft
    .slice(matched.quoteStart, matched.quoteEnd)
    .replace(LINE_BREAK, '\n')
    .trimEnd()
  const question = rawQuestion.replace(LINE_BREAK, '\n')
  return { question: question ? `${quote}\n\n${question}` : quote }
}

/** The `/side` or `/btw` command token of a side-chat draft (including after quotes), or null. */
export function nativeChatSideChatCommandToken(draft: string): string | null {
  return matchSideChatCommand(draft)?.token ?? null
}

/** Whether the draft's command is `/btw`, which a quick question answers; `/side` always opens a chat. */
export function isNativeChatQuickQuestionDraft(draft: string): boolean {
  return nativeChatSideChatCommandToken(draft)?.toLowerCase() === '/btw'
}

/** What a just typed or picked `/btw ` moves to the quick question's own box, leading quotes included;
 *  null while the token is still being written. */
export function nativeChatQuickQuestionMove(draft: string): string | null {
  const command = matchSideChatCommand(draft)
  return command && command.tokenEnd < draft.length && isNativeChatQuickQuestionDraft(draft)
    ? (parseNativeChatSideChatDraft(draft)?.question ?? '')
    : null
}

/** The leading slash token (after optional whitespace) or quote-prefixed `/side`/`/btw` token and its offset. */
export function nativeChatCommandTokenPosition(
  draft: string
): { token: string; tokenStart: number } | null {
  const { index } = skipLeadingWhitespace(draft)
  if (index >= draft.length) {
    return null
  }
  if (draft.charCodeAt(index) === 47) {
    let end = index + 1
    while (end < draft.length && !isWhitespaceAt(draft, end)) {
      end++
    }
    return { token: draft.slice(index, end), tokenStart: index }
  }
  const matched = matchSideChatCommand(draft)
  return matched ? { token: matched.token, tokenStart: matched.tokenStart } : null
}

/** True when `offset` starts the draft's command token (leading after optional whitespace, or below quotes). */
export function isNativeChatCommandPosition(draft: string, offset: number): boolean {
  if (offset < 0 || offset > draft.length) {
    return false
  }
  const { index, lineStart } = skipLeadingWhitespace(draft)
  if (offset <= index) {
    return offset === index
  }
  if (matchSideChatCommand(draft)?.tokenStart === offset) {
    return true
  }
  if (draft.charCodeAt(index) !== 62 || !hasValidQuoteIndent(draft, lineStart, index)) {
    return false
  }
  const firstQuoteEnd = nextLineEnd(draft, index + 1)
  const scan = scanQuoteContinuation(
    draft,
    afterLineBreak(draft, firstQuoteEnd),
    lineStart,
    firstQuoteEnd,
    false
  )
  return scan.cmdStart === offset && matchSideCommandTokenAt(draft, scan.cmdStart) !== -1
}

/** True while a picked skill token still occupies the command position (leading, or below quotes across separator edits). */
export function isNativeChatPickedSkillDraft(
  skillOrigin: string | null | undefined,
  draft: string,
  hasSkillAt?: (offset: number, token: string) => boolean
): boolean {
  if (!skillOrigin) {
    return false
  }
  const { index, lineStart } = skipLeadingWhitespace(draft)
  if (index >= draft.length) {
    return false
  }
  if (matchExactTokenAt(draft, index, skillOrigin)) {
    return !hasSkillAt || hasSkillAt(index, skillOrigin)
  }
  if (
    !skillOrigin.startsWith('/') ||
    !isNativeChatSideChatCommand(skillOrigin.slice(1).toLowerCase())
  ) {
    return false
  }
  const command = matchSideChatCommand(draft)
  if (command) {
    return (
      command.token === skillOrigin && (!hasSkillAt || hasSkillAt(command.tokenStart, skillOrigin))
    )
  }
  if (draft.charCodeAt(index) !== 62 || !hasValidQuoteIndent(draft, lineStart, index)) {
    return false
  }
  let line = afterLineBreak(draft, nextLineEnd(draft, index + 1))
  while (line < draft.length) {
    let cursor = line
    let spaces = 0
    while (cursor < draft.length && spaces < 3 && draft.charCodeAt(cursor) === 32) {
      spaces++
      cursor++
    }
    if (
      cursor < draft.length &&
      draft.charCodeAt(cursor) !== 62 &&
      matchExactTokenAt(draft, cursor, skillOrigin) &&
      (!hasSkillAt || hasSkillAt(cursor, skillOrigin))
    ) {
      return true
    }
    line = afterLineBreak(draft, nextLineEnd(draft, cursor))
  }
  return false
}

/** Orca's rows replace the agent's own `side` and `btw`; while unavailable they say why. */
export function withNativeChatSideChatCommands(
  commands: readonly SlashCommandSuggestion[],
  copy: {
    side: string
    btw: string
    argumentHint: string
    unavailableReason: string | null
    /** `/btw` is answered here, so a side chat that can't start yet doesn't hold it. */
    btwAnswersHere?: boolean
  }
): SlashCommandSuggestion[] {
  const rows = NATIVE_CHAT_SIDE_CHAT_COMMANDS.map((name): SlashCommandSuggestion => ({
    name,
    description:
      name === 'btw' && copy.btwAnswersHere ? copy.btw : (copy.unavailableReason ?? copy[name]),
    argumentHint: copy.argumentHint,
    orcaOwned: true
  }))
  // Ahead of the agent's own, as Orca's built-ins are, so a long catalog never pushes them out.
  return [...rows, ...commands.filter(({ name }) => !isNativeChatSideChatCommand(name))]
}

export type NativeChatSideChatQuestion = {
  text: string
  attachments: readonly StructuredAgentSessionAttachment[]
}

/** Only move messages the side chat can send and the original composer can restore in full. */
export function queuedMessageSideChatQuestion(
  card: QueuedMessageCard
): NativeChatSideChatQuestion | null {
  // The side chat runs this chat's agent, so a card meant for another agent stays in the queue.
  const otherAgent = card.targetsOtherAgent === true || card.switchesTo !== undefined
  if (
    otherAgent ||
    // Until the host reports the card, its target agent and picked skills are unknown.
    card.hold === 'sending' ||
    card.orca !== undefined ||
    card.notEditable ||
    card.pickedSkills ||
    card.from ||
    card.command ||
    card.automationRun ||
    mayHoldAgentReferences(card.text)
  ) {
    return null
  }
  const attachments: StructuredAgentSessionAttachment[] = []
  for (const image of card.images ?? []) {
    if (!image.path) {
      return null
    }
    attachments.push({ path: image.path, previewUri: '' })
  }
  return card.text.trim() || attachments.length ? { text: card.text, attachments } : null
}

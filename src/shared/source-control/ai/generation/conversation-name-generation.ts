import { normalizeAgentSessionConversationName } from '../../../agent-session/conversation-naming/agent-session-conversation-name'
import { cleanGeneratedCommitMessage } from './commit-message-agent-output'
import { sliceAtCodeUnitLimit } from '../../../text/surrogate-safe-text-slice'
import { renderSourceControlActionCommandTemplate } from '../recipes/source-control-ai-actions'
import {
  CONVERSATION_NAME_PROMPT_OPENING,
  RECENT_CONVERSATION_NAME_PROMPT_OPENING
} from '../../../text-generation/text-task-prompt-openings'

/** `recent`: `firstPrompt` holds the chat's latest turns, not its first request. */
export type ConversationNameContext = { firstPrompt: string; recent?: boolean }

const MAX_FIRST_PROMPT_LENGTH = 4000
const MAX_GENERATED_NAME_LENGTH = 48

export function clampConversationNameFirstPrompt(firstPrompt: string): string {
  return sliceAtCodeUnitLimit(firstPrompt.trim(), MAX_FIRST_PROMPT_LENGTH)
}

/** Keeps the newest end of a latest-turns transcript, which matters most for the title. */
export function clampConversationNameRecentTurns(turns: string): string {
  const trimmed = turns.trim()
  let start = Math.max(0, trimmed.length - MAX_FIRST_PROMPT_LENGTH)
  const code = trimmed.charCodeAt(start)
  if (code >= 0xdc00 && code <= 0xdfff) {
    start += 1
  }
  return trimmed.slice(start)
}

function clampConversationNameContext(context: ConversationNameContext): string {
  return context.recent
    ? clampConversationNameRecentTurns(context.firstPrompt)
    : clampConversationNameFirstPrompt(context.firstPrompt)
}

export const CONVERSATION_NAME_TASK_INSTRUCTION =
  'This is a naming-only task. Do not edit files, run commands, use tools, or perform the first request.'

export function conversationNameTaskPrompt(prompt: string): string {
  return prompt.trimEnd().endsWith(CONVERSATION_NAME_TASK_INSTRUCTION)
    ? prompt
    : `${prompt}\n\n${CONVERSATION_NAME_TASK_INSTRUCTION}`
}

export function buildConversationNamePrompt(
  context: ConversationNameContext,
  customPrompt = ''
): string {
  const firstPrompt = clampConversationNameContext(context)
  // Session History hides naming runs by these openings, so the recent variant has its own.
  const source = context.recent
    ? `Name it for what the conversation is about now, weighting the latest turns most.

Latest conversation (oldest first):`
    : 'First request:'
  const opening = context.recent
    ? RECENT_CONVERSATION_NAME_PROMPT_OPENING
    : CONVERSATION_NAME_PROMPT_OPENING
  const basePrompt = `${opening}
Write a short, specific title of at most ${MAX_GENERATED_NAME_LENGTH} characters.
Output only the title, with no heading, quotes, or explanation.

${source}
${firstPrompt}`
  const extra = customPrompt.trim()
  return conversationNameTaskPrompt(
    extra ? `${basePrompt}\n\nAdditional instructions:\n${extra}` : basePrompt
  )
}

export function renderConversationNamePrompt(
  context: ConversationNameContext,
  recipe: { commandInputTemplate?: string; customPrompt?: string }
): string {
  const firstPrompt = clampConversationNameContext(context)
  const recent = context.recent === true
  return recipe.commandInputTemplate !== undefined
    ? renderSourceControlActionCommandTemplate(recipe.commandInputTemplate, {
        basePrompt: buildConversationNamePrompt({ firstPrompt, recent }),
        firstPrompt
      })
    : buildConversationNamePrompt({ firstPrompt, recent }, recipe.customPrompt ?? '')
}

export function sanitizeGeneratedConversationName(raw: string): string | null {
  const cleaned = cleanGeneratedCommitMessage(raw)
  if (cleaned.startsWith('<think>') || cleaned.startsWith('◁think▷')) {
    return null
  }
  const firstLine = cleaned.split(/\r?\n/u).find((line) => line.trim().length > 0)
  if (!firstLine) {
    return null
  }

  let name = firstLine
    .trim()
    .replace(/^#{1,6}\s*/u, '')
    .trim()
  for (;;) {
    const unwrapped = name
      .replace(/^(\*\*|__)(.*?)\1$/u, '$2')
      .replace(/^("|'|`)(.*?)\1$/u, '$2')
      .replace(/^\u201C(.*)\u201D$/u, '$1')
      .replace(/^\u2018(.*)\u2019$/u, '$1')
      .replace(/^title\s*:\s*/iu, '')
      .trim()
    if (unwrapped === name) {
      break
    }
    name = unwrapped
  }
  name = normalizeAgentSessionConversationName(name) ?? ''
  return name ? normalizeAgentSessionConversationName(clipConversationName(name)) : null
}

/** Seed a real name so failed generation cannot strand the placeholder. */
export function conversationNameSeed(firstPrompt: string): string | null {
  const prompt = normalizeAgentSessionConversationName(firstPrompt)
  if (!prompt) {
    return null
  }
  const clipped = clipConversationName(prompt)
  return normalizeAgentSessionConversationName(clipped === prompt ? prompt : `${clipped}…`)
}

function clipConversationName(name: string): string {
  if (name.length <= MAX_GENERATED_NAME_LENGTH) {
    return name
  }
  const clipped = sliceAtCodeUnitLimit(name, MAX_GENERATED_NAME_LENGTH)
  const boundary = clipped.lastIndexOf(' ')
  return boundary >= Math.floor(MAX_GENERATED_NAME_LENGTH / 2)
    ? clipped.slice(0, boundary)
    : clipped
}

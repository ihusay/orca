import { parseAgentSessionInteractionCommand } from '#shared/agent-session/options/permissions/agent-session-interaction-mode'
import { isStructuredAgentSessionHostCommand } from '#shared/agent-session/view/structured-agent-session-composer'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { getNativeChatAgentProfile } from '#shared/native-chat/input/commands/native-chat-agent-profiles'
import {
  classifyNativeChatSend,
  isSlashCommandDraft,
  type SlashCommandSuggestion
} from '#shared/native-chat/input/commands/native-chat-slash-commands'
import type { MobileNativeChatStructuredComposer } from '../commands/mobile-native-chat-structured-composer'
import { classifyMobileNativeChatSend } from '../delivery/mobile-native-chat-send-classification'
import {
  readMobileNativeChatPickedSkills,
  readMobileNativeChatSkillOrigin
} from '../drafts/mobile-native-chat-draft-store'

/** Where a draft takes the waiting quotes: between `lead` and `body`. */
export type MobileNativeChatQuotePlace = { lead: string; body: string }

export type MobileNativeChatQuotePlaceInput = {
  value: string
  agent: string | null
  structured: MobileNativeChatStructuredComposer | null
  /** The commands this composer lists. */
  commands: readonly SlashCommandSuggestion[]
  snapshot: readonly SessionOptionDescriptor[] | undefined
  draftKey: string
  attachmentCount: number
}

/** Null for a command, which leaves the quotes for the next message. As on desktop, words that only
 *  start like one, such as a path, are a message in a structured chat; a terminal would type them
 *  as a command. */
export function mobileNativeChatQuotePlace({
  value,
  agent,
  structured,
  commands,
  snapshot,
  draftKey,
  attachmentCount
}: MobileNativeChatQuotePlaceInput): MobileNativeChatQuotePlace | null {
  const message = { lead: '', body: value }
  if (!isSlashCommandDraft(value)) {
    return message
  }
  // Until the agent is known, nothing tells its commands from words.
  if (!agent) {
    return null
  }
  const skillOrigin = readMobileNativeChatSkillOrigin(draftKey)
  if (!structured) {
    const sent = classifyMobileNativeChatSend(agent, value, skillOrigin)
    return sent === 'chat' || (sent === 'unknown-token' && attachmentCount > 0) ? message : null
  }
  const mode = parseAgentSessionInteractionCommand(agent, value)
  if (
    mode &&
    (skillOrigin?.toLowerCase() === mode.token ||
      // As the send reads it: a rewound message brings back its skill files, not which one led it.
      readMobileNativeChatPickedSkills(draftKey).some(
        ({ name }) => `/${name}`.toLowerCase() === mode.token
      ))
  ) {
    return null
  }
  const skillPrefix = getNativeChatAgentProfile(agent)?.skillPrefix ?? null
  const isListedCommand = (text: string) =>
    classifyNativeChatSend(text, commands, skillOrigin, skillPrefix) === 'command'
  // The send switches the mode, then sends the prompt, so the quotes belong to the prompt, unless
  // that is itself a command.
  if (mode?.prompt && snapshot?.some(({ id }) => id === 'interactionMode')) {
    return isListedCommand(mode.prompt) ? null : { lead: `${mode.token}\n`, body: mode.prompt }
  }
  const { conversationCommands, reported } = structured.catalog
  return isListedCommand(value) ||
    isStructuredAgentSessionHostCommand(
      value,
      structured.threadGoal?.changes === 'host',
      agent,
      snapshot ?? [],
      structured.mcpPanel != null,
      { conversationCommands, sessionCommands: reported }
    )
    ? null
    : message
}

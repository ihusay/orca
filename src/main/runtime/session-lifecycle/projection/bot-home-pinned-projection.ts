import type {
  RuntimeMobileSessionTabsResult,
  RuntimeMobileSessionTabsSnapshot
} from '#shared/remote-runtime/session-graph/runtime-session-contracts'
import { botHomeSessionId, withBotHomePins } from '../../session-tabs/chat/bot-home-snapshot'
import type { BotHomeOf } from '#shared/bots/chats/bot-home-of'
import { projectRuntimeMobileSessionTabs } from './runtime-mobile-session-projection'
import type { RuntimeMobileSessionProjectionHost } from './runtime-mobile-session-projection-contract'

/** The client payload, with a bot's Home pinned and every other chat's pin spelled out; derived here, never persisted.
 *  `home` is the agent's Home the list is in: a teammate's own workspace pins their Home there. */
export function projectTabsWithBotHomePins(
  store: Parameters<typeof botHomeSessionId>[0],
  snapshot: RuntimeMobileSessionTabsSnapshot,
  host: RuntimeMobileSessionProjectionHost,
  pins: { home: string; of: BotHomeOf }
): RuntimeMobileSessionTabsResult {
  const result = projectRuntimeMobileSessionTabs(snapshot, host)
  const homeSessionId = botHomeSessionId(store, pins.home, pins.of)
  return withHostPins(homeSessionId ? withBotHomePins(result, homeSessionId) : result)
}

/** Spells out every terminal and chat pin in its own field: older web clients take a false `isPinned`
 *  as an order to drop a chat pin they alone hold. */
function withHostPins(result: RuntimeMobileSessionTabsResult): RuntimeMobileSessionTabsResult {
  return {
    ...result,
    tabs: result.tabs.map((tab) =>
      tab.type === 'terminal' || tab.type === 'agent-session'
        ? { ...tab, hostPinned: tab.isPinned === true }
        : tab
    )
  }
}

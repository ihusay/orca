import type { QuickAction } from '../../modules/orca-quick-actions/src'
import type { HomeBotRow } from '../home/bots/home-bot-row-views'
import { formatQuickBotLink, MAX_QUICK_BOT_LINK } from './quick-bot-link'

// iOS shows four entries at most, its own included.
const MAX_ACTIONS = 3
// The bridge's limit; one long computer name must not lose the whole menu.
const MAX_LABEL = 200

export function recentBotQuickActions(
  rows: readonly HomeBotRow[],
  title: (name: string) => string
): QuickAction[] {
  return rows
    .flatMap((row) => (row.kind === 'bot' ? [row] : []))
    .sort((a, b) => b.activityAt - a.activityAt)
    .map((row) => ({
      title: title(row.bot.name).slice(0, MAX_LABEL),
      subtitle: row.hostLabel.slice(0, MAX_LABEL),
      url: formatQuickBotLink({
        pairedHostId: row.pairedHostId,
        executionHost: row.executionHost,
        botId: row.bot.id,
        name: row.bot.name,
        folderWorkspaceId: row.bot.folderWorkspaceId
      })
    }))
    .filter((item) => item.url.length <= MAX_QUICK_BOT_LINK)
    .slice(0, MAX_ACTIONS)
}

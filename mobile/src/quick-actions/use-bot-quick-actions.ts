import { useEffect } from 'react'
import type { HomeBotRow } from '../home/bots/home-bot-row-views'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { publishQuickActions } from './publish-quick-actions'
import { recentBotQuickActions } from './recent-bot-quick-actions'

/** Keeps the app icon's menu on the most recently active bots, once the list is complete. With no computer it says nothing:
 *  that is also an unread list, and Home clears the menu itself once none is paired. */
export function useBotQuickActions(rows: readonly HomeBotRow[], ready: boolean): void {
  const t = useMobileTranslation()
  const items = JSON.stringify(
    recentBotQuickActions(rows, (name) => t('bots.quickAction.ask', 'Ask {{name}}', { name }))
  )
  useEffect(() => {
    if (ready) {
      void publishQuickActions(JSON.parse(items)).catch(() => {})
    }
  }, [items, ready])
}

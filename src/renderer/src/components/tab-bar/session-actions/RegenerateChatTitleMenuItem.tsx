import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import { structuredAgentSessionTargetForTab } from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { regenerateStructuredAgentSessionTitleFromLatest } from '@/runtime/native-chat/naming/structured-agent-session-name-regeneration'

async function regenerateChatTitle(worktreeId: string, sessionId: string): Promise<void> {
  const state = useAppStore.getState()
  const tab = state.unifiedTabsByWorktree[worktreeId]?.find(
    (candidate) => candidate.contentType === 'agent-session' && candidate.entityId === sessionId
  )
  const target = structuredAgentSessionTargetForTab(state, {
    worktreeId,
    executionHostId: tab?.executionHostId
  })
  const accepted = target
    ? await regenerateStructuredAgentSessionTitleFromLatest(target, sessionId)
    : false
  if (!accepted) {
    toast.error(
      translate(
        'components.tab.bar.regenerateTitle.failed',
        "Couldn't regenerate this chat's title"
      )
    )
  }
}

/** Renames a chat from its latest conversation with the chat-naming model. */
export function RegenerateChatTitleMenuItem({
  worktreeId,
  sessionId
}: {
  worktreeId: string
  sessionId: string
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <ContextMenuItem onSelect={() => void regenerateChatTitle(worktreeId, sessionId)}>
      <RefreshCw className="size-3.5" />
      {t('components.tab.bar.regenerateTitle.label', 'Regenerate Title')}
    </ContextMenuItem>
  )
}

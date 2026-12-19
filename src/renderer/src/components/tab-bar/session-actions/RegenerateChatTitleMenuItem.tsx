import { useMemo } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { ContextMenuItem } from '@/components/ui/context-menu'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { workspaceOwnerKeys } from '@/lib/workspace/ownership/worktree-runtime-owner-state'
import { useTranslate } from '@/i18n/use-translate'
import { translate } from '@/i18n/i18n'
import {
  structuredAgentSessionOwnerForTab,
  structuredAgentSessionTargetForHost
} from '@/runtime/native-chat/session-ownership/structured-agent-session-owner'
import { useStructuredAgentSessionHostCapabilityState } from '@/runtime/native-chat/host-capabilities/structured-agent-session-host-capability'
import { regenerateStructuredAgentSessionTitleFromLatest } from '@/runtime/native-chat/naming/structured-agent-session-name-regeneration'
import type { ExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { STRUCTURED_AGENT_SESSION_REGENERATE_TITLE_RUNTIME_CAPABILITY } from '../../../../../shared/agent-session/capabilities/structured-agent-session-surface-capabilities'

async function regenerateChatTitle(target: RuntimeClientTarget, sessionId: string): Promise<void> {
  const outcome = await regenerateStructuredAgentSessionTitleFromLatest(target, sessionId)
  if (outcome && 'name' in outcome) {
    return
  }
  toast.error(
    translate('components.tab.bar.regenerateTitle.failed', "Couldn't regenerate this chat's title"),
    outcome ? { description: outcome.error } : undefined
  )
}

/** Renames a chat from its latest conversation, on the host that owns this tab's chat. */
export function RegenerateChatTitleMenuItem({
  worktreeId,
  executionHostId,
  sessionId
}: {
  worktreeId: string
  /** The host stamped on this tab, so a twin of the chat on another host is never the one renamed. */
  executionHostId: ExecutionHostId | undefined
  sessionId: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const owner = useAppStoreFields(workspaceOwnerKeys, (state) =>
    structuredAgentSessionOwnerForTab(state, {
      worktreeId,
      executionHostId
    })
  )
  const target = useMemo(() => structuredAgentSessionTargetForHost(owner), [owner])
  const support = useStructuredAgentSessionHostCapabilityState(
    target,
    STRUCTURED_AGENT_SESSION_REGENERATE_TITLE_RUNTIME_CAPABILITY
  )
  // A host that predates it would refuse the request; it is offered once that host updates.
  if (!target || support === 'unsupported') {
    return null
  }
  return (
    <ContextMenuItem
      disabled={support !== 'supported'}
      onSelect={() => void regenerateChatTitle(target, sessionId)}
    >
      <RefreshCw className="size-3.5" />
      {t('components.tab.bar.regenerateTitle.label', 'Regenerate Title')}
    </ContextMenuItem>
  )
}

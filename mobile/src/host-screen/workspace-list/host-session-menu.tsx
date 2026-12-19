import { useEffect, useState } from 'react'
import { SESSION_TABS_PHONE_PIN_RUNTIME_CAPABILITY } from '#shared/remote-runtime/protocol/session-tabs-runtime-capabilities'
import { BottomDrawer } from '../../components/bottom-drawer/BottomDrawer'
import { mobileAgentHostKey } from '../../agents/mobile-agent-host-context'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { ActionSheetContent } from '../../components/sheets/ActionSheetModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { SessionRenameContent } from '../../session/title/SessionRenameContent'
import type { SessionTitleSubject } from '../../session/title/session-title-subject'
import { useSessionTitleOwner } from '../../session/title/use-session-title-owner'
import {
  canSetSessionRead,
  sessionRowKey,
  sessionRowLines,
  useSessionDotState
} from '../../worktree/row-presentation/simple-session-row-state'
import { getWorktreeRowIdentity } from '../../worktree/row-presentation/worktree-host-row-identity'
import type { HostScreenController } from '../use-host-screen-controller'
import type { HostSessionTarget } from '../workspace-actions/use-host-session-menu'
import { sessionMenuActions } from './host-session-menu-actions'

/** A session's long-press menu on its computer's page, and the rename sheet it turns into. */
export function HostSessionMenu({ controller }: { controller: HostScreenController }) {
  const { sessionMenu } = controller
  // Kept while the sheet slides away, so its rows and words hold still.
  const [shown, setShown] = useState(sessionMenu.target)
  const [renaming, setRenaming] = useState(false)
  if (sessionMenu.target && sessionMenu.target !== shown) {
    setShown(sessionMenu.target)
    setRenaming(false)
  }
  return (
    <BottomDrawer visible={sessionMenu.target !== null} onClose={sessionMenu.close}>
      {shown ? (
        <SessionMenuContent
          controller={controller}
          target={shown}
          renaming={renaming}
          onRename={() => setRenaming(true)}
        />
      ) : null}
    </BottomDrawer>
  )
}

function liveTarget(
  { displayWorktrees, sessionMarks }: HostScreenController,
  target: HostSessionTarget
): Pick<HostSessionTarget, 'row' | 'agent'> | null {
  const identity = getWorktreeRowIdentity(target.row)
  const listed = displayWorktrees.find((row) => getWorktreeRowIdentity(row) === identity)
  const row = listed && sessionMarks.withPendingMarks(listed)
  // Another session in the same pane, or this chat reopened in a new tab, is not the one it opened for.
  const agent = row?.agents?.find(
    (candidate) =>
      sessionRowKey(candidate) === sessionRowKey(target.agent) &&
      candidate.tab?.id === target.agent.tab?.id
  )
  return row && agent ? { row, agent } : null
}

function SessionMenuContent({
  controller,
  target,
  renaming,
  onRename
}: {
  controller: HostScreenController
  target: HostSessionTarget
  renaming: boolean
  onRename: () => void
}) {
  const { client, connState, hostCapabilities, sessionMarks, sessionMenu } = controller
  // As the list has it now: it may have closed, or been pinned elsewhere, under the open menu.
  const live = liveTarget(controller, target)
  const gone = live === null && !renaming
  const dotState = useSessionDotState((live ?? target).agent) ?? 'idle'
  const { close: closeMenu } = sessionMenu
  useEffect(() => {
    if (gone) {
      closeMenu()
    }
  }, [gone, closeMenu])
  const t = useMobileTranslation()
  const subject: SessionTitleSubject = {
    hostId: target.hostId,
    executionHost: target.row.hostId,
    worktreeId: target.row.worktreeId,
    agent: target.agent
  }
  const owner = useSessionTitleOwner({
    client,
    connState,
    hostCapabilities,
    statusPending: controller.statusPending,
    subject
  })
  const agentHost = mobileAgentHostKey(controller.hostId, target.row.hostId)
  // A rename starts from the name it was opened on.
  const { title } = sessionRowLines(renaming ? target.agent : (live ?? target).agent, agentHost)
  if (renaming) {
    return (
      <SessionRenameContent
        subject={subject}
        title={title}
        open={sessionMenu.target !== null}
        owner={owner}
        writes={sessionMenu.titleWrites}
        hostName={controller.hostDisplay.title}
        onClose={sessionMenu.close}
      />
    )
  }
  const { row, agent } = live ?? target
  const actions = sessionMenuActions({
    t,
    row,
    agent,
    pins: owner.takes(SESSION_TABS_PHONE_PIN_RUNTIME_CAPABILITY),
    renames: owner.renames,
    regenerates: owner.regenerates,
    // What the row's swipes offer, for someone who opened this from "More actions".
    reads: target.swipes === true && owner.live && canSetSessionRead(agent, dotState),
    closes: target.swipes === true && owner.live && row.botHome !== true,
    onPin: (pinned) => {
      sessionMenu.close()
      sessionMarks.setSessionPinned(row, agent, pinned)
    },
    onRename,
    onRegenerate: () => {
      sessionMenu.close()
      if (owner.client) {
        void sessionMenu.titleWrites.regenerate(owner.client, subject)
      }
    },
    onRead: (read) => {
      sessionMenu.close()
      sessionMarks.setSessionRead(row, agent, read)
    },
    onClose: () => {
      sessionMenu.close()
      controller.sessionClose.requestSessionClose(row, agent)
    }
  })
  return (
    <ActionSheetContent
      title={title}
      message={
        actions.length > 0
          ? undefined
          : owner.reading
            ? t('common.loading', 'Loading…')
            : t('hostScreen.sessionMenu.unavailable', "This session can't be changed from here.")
      }
      headerIcon={<MobileAgentIcon agentId={agent.agentType ?? ''} hostId={agentHost} size={17} />}
      actions={actions}
    />
  )
}

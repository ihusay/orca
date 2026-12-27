import { useEffect, useState } from 'react'
import {
  AGENT_SESSION_PHONE_REGENERATE_TITLE_RUNTIME_CAPABILITY,
  AGENT_SESSION_PHONE_RENAME_RUNTIME_CAPABILITY,
  AGENT_SESSION_RENAME_EXPECTED_NAME_RUNTIME_CAPABILITY
} from '#shared/agent-session/capabilities/structured-agent-session-surface-capabilities'
import { SESSION_TABS_PHONE_PIN_RUNTIME_CAPABILITY } from '#shared/remote-runtime/protocol/session-tabs-runtime-capabilities'
import { normalizeAgentSessionConversationName } from '#shared/agent-session/conversation-naming/agent-session-conversation-name'
import { chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { BottomDrawer } from '../../components/bottom-drawer/BottomDrawer'
import { MobileAgentIcon } from '../../components/icons/MobileAgentIcon'
import { useDraftRenameSheet } from '../../components/rename/use-draft-rename-sheet'
import { ActionSheetContent } from '../../components/sheets/ActionSheetModal'
import { TextInputSheetContent } from '../../components/sheets/TextInputModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { useWorkspaceServer } from '../../worktree/execution-hosts/workspace-server'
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
  const { routeHost, server } = useWorkspaceServer({
    client,
    connState,
    desktopCapabilities: hostCapabilities,
    executionHost: target.row.hostId
  })
  // A server's session is renamed by that server, and offered what that server takes from a phone.
  const owner =
    routeHost === undefined
      ? { client, live: connState === 'connected', capabilities: hostCapabilities }
      : {
          client: server?.client ?? null,
          live: server?.state === 'connected',
          capabilities: server?.gates.hostCapabilities ?? []
        }
  const readingOwner =
    owner.live && (routeHost ? server?.gates.statusPending === true : controller.statusPending)
  const sessionId = chatPaneKeySessionId(target.agent.paneKey)
  const ownerTakes = (capability: string) => owner.live && owner.capabilities.includes(capability)
  // The computer in between must let a phone's call through too.
  const takes = (capability: string) =>
    ownerTakes(capability) && (routeHost === undefined || hostCapabilities.includes(capability))
  // A rename starts from the name it was opened on.
  const { title } = sessionRowLines(renaming ? target.agent : (live ?? target).agent)
  const ownerClient = owner.client
  const renames =
    ownerClient !== null &&
    (sessionId
      ? takes(AGENT_SESSION_PHONE_RENAME_RUNTIME_CAPABILITY)
      : owner.live && target.agent.address !== undefined)
  if (renaming) {
    return (
      <SessionRenameContent
        controller={controller}
        target={target}
        sessionId={sessionId}
        title={title}
        ownerClient={ownerClient}
        saveBlocked={!renames}
        hostName={server?.name?.trim() || controller.hostDisplay.title}
        supportsExpectedName={ownerTakes(AGENT_SESSION_RENAME_EXPECTED_NAME_RUNTIME_CAPABILITY)}
      />
    )
  }
  const { row, agent } = live ?? target
  const actions = sessionMenuActions({
    t,
    row,
    agent,
    pins: takes(SESSION_TABS_PHONE_PIN_RUNTIME_CAPABILITY),
    renames,
    regenerates:
      sessionId !== null && takes(AGENT_SESSION_PHONE_REGENERATE_TITLE_RUNTIME_CAPABILITY),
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
      if (ownerClient && sessionId) {
        void sessionMenu.regenerateTitle(ownerClient, target.row, sessionId)
      }
    },
    onRead: (read) => {
      sessionMenu.close()
      sessionMarks.setSessionRead(row, agent, read)
    },
    onClose: () => controller.sessionClose.requestSessionClose(row, agent)
  })
  return (
    <ActionSheetContent
      title={title}
      message={
        actions.length > 0
          ? undefined
          : readingOwner
            ? t('common.loading', 'Loading…')
            : t('hostScreen.sessionMenu.unavailable', "This session can't be changed from here.")
      }
      headerIcon={<MobileAgentIcon agentId={agent.agentType ?? ''} size={17} />}
      actions={actions}
    />
  )
}

function SessionRenameContent({
  controller,
  target,
  sessionId,
  title,
  ownerClient,
  saveBlocked,
  hostName,
  supportsExpectedName
}: {
  controller: HostScreenController
  target: HostSessionTarget
  /** Null for a terminal. */
  sessionId: string | null
  title: string
  ownerClient: HostScreenController['client']
  /** Its route or the hosts' support went away while the sheet was open: the text is kept, Save is off. */
  saveBlocked: boolean
  hostName: string
  supportsExpectedName: boolean
}) {
  const t = useMobileTranslation()
  const { sessionMenu } = controller
  const { rename, renameBlocked } = sessionMenu
  const hostId = target.hostId ?? ''
  // The chat page's own slots, so a name left unsaved there is offered here too.
  const draftKey = sessionId
    ? `chat-rename:${hostId}:${sessionId}`
    : `terminal-rename:${hostId}:${target.agent.address}`
  const sheet = useDraftRenameSheet({
    draftKey: sessionMenu.target ? draftKey : null,
    currentName: title,
    blockedOffline: saveBlocked || (sessionId ? renameBlocked.chat : renameBlocked.terminal),
    hostName,
    failureMessage: (reason) =>
      sessionId
        ? t('session.sheets.renameChatFailed', "Couldn't rename the chat. {{reason}}", { reason })
        : t('session.sheets.renameTerminalFailed', "Couldn't rename the terminal. {{reason}}", {
            reason
          }),
    rename: (value, onPhase) => {
      const name = sessionId ? normalizeAgentSessionConversationName(value.trim()) : value.trim()
      if (name === null) {
        throw new Error(t('session.useCloseActions.chatNameEmpty', "A chat name can't be empty"))
      }
      return rename(target, name, { ownerClient, supportsExpectedName, onPhase })
    },
    onRenamed: sessionMenu.close
  })
  return (
    <TextInputSheetContent
      title={
        sessionId
          ? t('session.sheets.renameChat', 'Rename chat')
          : t('session.sheets.renameTerminal', 'Rename terminal')
      }
      placeholder={
        sessionId
          ? t('session.sheets.chatName', 'Chat name')
          : t('session.sheets.terminalName', 'Terminal name')
      }
      {...sheet.sheetProps}
      onSubmit={(value) => void sheet.submit(value)}
      onCancel={sessionMenu.close}
    />
  )
}

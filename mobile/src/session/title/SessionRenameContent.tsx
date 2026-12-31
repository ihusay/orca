import { normalizeAgentSessionConversationName } from '#shared/agent-session/conversation-naming/agent-session-conversation-name'
import { useDraftRenameSheet } from '../../components/rename/use-draft-rename-sheet'
import { TextInputSheetContent } from '../../components/sheets/TextInputModal'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import type { SessionTitleSubject } from './session-title-subject'
import type { SessionTitleOwner } from './use-session-title-owner'
import type { SessionTitleWrites } from './use-session-title-writes'

/** The rename sheet of a session picked in a list. */
export function SessionRenameContent({
  subject,
  title,
  open,
  owner,
  writes,
  hostName,
  onClose
}: {
  subject: SessionTitleSubject
  title: string
  /** False while the sheet slides away. */
  open: boolean
  owner: SessionTitleOwner
  writes: Pick<SessionTitleWrites, 'rename' | 'renameBlocked'>
  hostName: string
  onClose: () => void
}) {
  const t = useMobileTranslation()
  const { sessionId } = owner
  const hostId = subject.hostId ?? ''
  // The chat page's own slots, so a name left unsaved there is offered here too.
  const draftKey = sessionId
    ? `chat-rename:${hostId}:${sessionId}`
    : `terminal-rename:${hostId}:${subject.agent.address}`
  const { renameBlocked } = writes
  const sheet = useDraftRenameSheet({
    draftKey: open ? draftKey : null,
    currentName: title,
    // Its route or the hosts' support can go away while the sheet is open: the text is kept, Save is off.
    blockedOffline: !owner.renames || (sessionId ? renameBlocked.chat : renameBlocked.terminal),
    hostName: owner.serverName ?? hostName,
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
      return writes.rename(subject, name, {
        ownerClient: owner.client,
        supportsExpectedName: owner.supportsExpectedName,
        onPhase
      })
    },
    onRenamed: onClose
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
      onCancel={onClose}
    />
  )
}

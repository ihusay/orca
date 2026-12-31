import { useEffect } from 'react'
import { markdownPreviewLine } from '../../components/markdown/parsing/markdown-preview-line'
import {
  ActionSheetContent,
  type ActionSheetAction
} from '../../components/sheets/ActionSheetModal'
import { useHostDisplay, type HostDisplaySource } from '../../host-descriptors/use-host-display'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { SessionRenameContent } from '../../session/title/SessionRenameContent'
import { sessionTitleActions } from '../../session/title/session-title-actions'
import type { SessionTitleSubject } from '../../session/title/session-title-subject'
import { useSessionTitleOwner } from '../../session/title/use-session-title-owner'
import type { ConnectionState } from '../../transport/connection/connection-state'
import { useHostStatusGates } from '../../transport/connection/host-status-gates'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import type { AgentListInput, AgentListRow } from '../agent-list-rows'
import { currentAgentRow, isOpenChatThread } from './open-chat-thread'
import type { ThreadTitleWrites } from './ThreadTitleWriter'

/** An open chat thread's long-press menu, and the rename sheet it turns into. */
export function ThreadSheetContent({
  row: heldRow,
  renaming,
  open,
  host,
  client,
  connState,
  agentList,
  writes,
  actions,
  onRename,
  onClose
}: {
  row: AgentListRow
  /** The row as it was when Rename was pressed; null while the menu shows. */
  renaming: AgentListRow | null
  /** False while the sheet slides away. */
  open: boolean
  host: HostDisplaySource | null
  client: RpcClient | null
  connState: ConnectionState
  agentList: AgentListInput
  writes: ThreadTitleWrites | undefined
  /** The menu's rows, around the title's own. */
  actions: (row: AgentListRow, titleActions: ActionSheetAction[]) => ActionSheetAction[]
  onRename: (row: AgentListRow) => void
  onClose: () => void
}) {
  const t = useMobileTranslation()
  const hostName = useHostDisplay(host).title
  // As the list has it now: it may have closed or been put aside elsewhere, under the open menu.
  const current = currentAgentRow(agentList, heldRow)
  const live = current && isOpenChatThread(current) ? current : null
  const gone = open && live === null && renaming === null
  useEffect(() => {
    if (gone) {
      onClose()
    }
  }, [gone, onClose])
  // A rename keeps the row it was opened on, and its text, whatever happens to the thread meanwhile.
  const row = renaming ?? live ?? heldRow
  const { hostId, entry } = row
  const { hostCapabilities, statusPending } = useHostStatusGates({ hostId, client, connState })
  const subject: SessionTitleSubject = {
    hostId,
    executionHost: entry.executionHost?.id,
    worktreeId: entry.worktreeId,
    agent: entry.agent
  }
  const owner = useSessionTitleOwner({
    client,
    connState,
    hostCapabilities,
    statusPending,
    subject
  })
  if (renaming && writes) {
    return (
      <SessionRenameContent
        subject={subject}
        // Its own words, Markdown marks and all: saving must not drop them.
        title={row.title.replace(/\s+/g, ' ').trim()}
        open={open}
        owner={owner}
        writes={writes}
        hostName={hostName}
        onClose={onClose}
      />
    )
  }
  // Their places are held while the computer says what it takes, so no row moves under a finger.
  const offers = owner.reading ? { renames: true, regenerates: true } : owner
  const titleActions = sessionTitleActions(t, offers, {
    rename: () => onRename(row),
    regenerate: () => {
      if (owner.client) {
        void writes?.regenerate(owner.client, subject)
      }
    }
  }).map((action) => ({ ...action, disabled: owner.reading || !writes }))
  return (
    <ActionSheetContent
      title={markdownPreviewLine(row.title) || row.title}
      titleLines={3}
      message={entry.workspaceName}
      actions={actions(row, titleActions)}
      onClose={onClose}
    />
  )
}

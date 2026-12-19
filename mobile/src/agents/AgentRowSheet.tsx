import { useCallback, useEffect, useRef, useState } from 'react'
import { KeyedBottomDrawer } from '../components/bottom-drawer/keyed-bottom-drawer'
import { markdownPreviewLine } from '../components/markdown/parsing/markdown-preview-line'
import { ActionSheetContent, type ActionSheetAction } from '../components/sheets/ActionSheetModal'
import type { HostDisplaySource } from '../host-descriptors/use-host-display'
import type { MobileHomeData } from '../home/use-mobile-home-data'
import type { AgentListRow } from './agent-list-rows'
import { isOpenChatThread } from './threads/open-chat-thread'
import { ThreadSheetContent } from './threads/ThreadSheetContent'
import { ThreadTitleWriter, type ThreadTitleWrites } from './threads/ThreadTitleWriter'

export type HeldAgentRow = Readonly<{
  row: AgentListRow
  asThread: boolean
  /** Kept from the hold, so a computer unpaired since still has its name. */
  host: HostDisplaySource | null
}>

type Renaming = Readonly<{ held: HeldAgentRow; row: AgentListRow }>

const sheetKey = ({ row, asThread }: HeldAgentRow) => `${asThread ? 'thread' : 'row'}:${row.key}`

/** A held row's menu, and the rename sheet an open chat thread's turns into: one Modal for all of them, since
 *  iOS can't put one away and raise the next in the same beat. */
export function AgentRowSheet({
  held,
  data,
  actions,
  showToast,
  onClose
}: {
  held: HeldAgentRow | null
  data: Pick<MobileHomeData, 'agentList' | 'allClients' | 'hostStates' | 'refetchWrittenAgents'>
  actions: (
    row: AgentListRow,
    asThread: boolean,
    titleActions?: readonly ActionSheetAction[]
  ) => ActionSheetAction[]
  showToast: (message: string) => void
  onClose: (held: HeldAgentRow) => void
}) {
  const [renaming, setRenaming] = useState<Renaming | null>(null)
  const [writers, setWriters] = useState<Readonly<Record<string, ThreadTitleWrites>>>({})
  const [writing, setWriting] = useState<readonly string[]>([])
  const [shownHostIds, setShownHostIds] = useState<readonly string[]>([])
  const heldHostId = held && titled(held) ? held.row.hostId : null
  // Kept while its sheet slides away, even for a row of another computer.
  if (heldHostId && !shownHostIds.includes(heldHostId)) {
    setShownHostIds([...shownHostIds, heldHostId])
  }
  const pendingPress = useRef<(() => void) | null>(null)
  useEffect(() => {
    // Held again before its sheet had gone: what was pressed there is off.
    if (held) {
      pendingPress.current = null
    }
  }, [held])
  const onWrites = useCallback((hostId: string, writes: ThreadTitleWrites | null) => {
    setWriters(({ [hostId]: _previous, ...others }) =>
      writes ? { ...others, [hostId]: writes } : others
    )
  }, [])
  const onWriting = useCallback((hostId: string, started: boolean) => {
    setWriting((current) => {
      const at = current.indexOf(hostId)
      return started ? [...current, hostId] : current.filter((_, index) => index !== at)
    })
  }, [])
  const connection = (hostId: string) => ({
    client: data.allClients.find((entry) => entry.hostId === hostId)?.client ?? null,
    connState: data.hostStates[hostId] ?? ('disconnected' as const)
  })
  // An unpaired computer never answers: what still waits on it is let go.
  const isPaired = (hostId: string) => data.agentList.hosts.some((host) => host.id === hostId)
  // Each lets its content leave first, so nothing it opens meets this Modal.
  const sequenced = (listed: ActionSheetAction[]) =>
    listed.map((action) =>
      action.closeBeforePress
        ? {
            ...action,
            onPress: () => {
              pendingPress.current = action.onPress
            }
          }
        : action
    )
  return (
    <>
      {/* A rename waiting on its computer outlives the sheet, whichever row is held next. */}
      {[...new Set([...shownHostIds, ...writing.filter(isPaired)])].map((hostId) => (
        <ThreadTitleWriter
          key={hostId}
          hostId={hostId}
          {...connection(hostId)}
          refetchWrittenAgents={data.refetchWrittenAgents}
          showToast={showToast}
          onWrites={onWrites}
          onWriting={onWriting}
        />
      ))}
      <KeyedBottomDrawer
        sheet={held}
        sheetKey={sheetKey}
        onClose={onClose}
        onAfterClose={() => {
          const press = pendingPress.current
          pendingPress.current = null
          setShownHostIds(heldHostId ? [heldHostId] : [])
          setRenaming(null)
          // This runs before the effect above, so a row held in the same beat is checked for here too.
          if (!held) {
            press?.()
          }
        }}
      >
        {(presented) => {
          const { row, asThread } = presented
          const close = () => onClose(presented)
          if (titled(presented)) {
            return (
              <ThreadSheetContent
                row={row}
                renaming={renaming?.held === presented ? renaming.row : null}
                open={held === presented}
                host={presented.host}
                {...connection(row.hostId)}
                agentList={data.agentList}
                writes={writers[row.hostId]}
                actions={(current, titleActions) => sequenced(actions(current, true, titleActions))}
                onRename={(current) => setRenaming({ held: presented, row: current })}
                onClose={close}
              />
            )
          }
          return (
            <ActionSheetContent
              // Without its Markdown marks, as a thread's row has it.
              title={asThread ? markdownPreviewLine(row.title) || row.title : row.title}
              titleLines={asThread ? 3 : undefined}
              message={row.entry.workspaceName}
              actions={sequenced(actions(row, asThread))}
              onClose={close}
            />
          )
        }}
      </KeyedBottomDrawer>
    </>
  )
}

function titled({ row, asThread }: HeldAgentRow): boolean {
  return asThread && isOpenChatThread(row)
}

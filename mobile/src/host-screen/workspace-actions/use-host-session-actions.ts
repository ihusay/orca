import { useTransientToast } from '../../components/feedback/TransientToast'
import type { RpcClient } from '../../transport/rpc/rpc-client-contract'
import { useHostSessionClose } from './use-host-session-close'
import { useHostSessionMarks } from './use-host-session-marks'
import { useHostSessionMenu } from './use-host-session-menu'

/** What a session on its computer's page can be told: close, pin, read, rename, a new title. */
export function useHostSessionActions({
  catalog,
  hostName,
  hidden,
  ...host
}: {
  client: RpcClient | null
  hostId: string | undefined
  hostCapabilities: readonly string[]
  hostName: string
  hidden: boolean
  catalog: {
    fetchWorktrees: (options?: { servers?: boolean }) => Promise<void>
    readWorktreesNow: (servers: boolean) => Promise<boolean>
  }
}) {
  const { message: sessionToast, showToast } = useTransientToast()
  const { fetchWorktrees, readWorktreesNow } = catalog
  const sessionClose = useHostSessionClose({ ...host, hidden, fetchWorktrees, showToast })
  const sessionMenu = useHostSessionMenu({
    ...host,
    hidden,
    fetchWorktrees,
    readWorktreesNow,
    showToast
  })
  const sessionMarks = useHostSessionMarks({ ...host, hostName, readWorktreesNow, showToast })
  return { sessionClose, sessionMarks, sessionMenu, sessionToast }
}

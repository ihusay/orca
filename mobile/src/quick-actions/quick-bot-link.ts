import {
  normalizeExecutionHostId,
  type ExecutionHostId
} from '#shared/execution-host/execution-host'

/** The bot a Home Screen quick action opens, with everything needed to open it before any read. */
export type QuickBotTarget = {
  pairedHostId: string
  executionHost: ExecutionHostId
  botId: string
  name: string
  folderWorkspaceId: string
}

const PREFIX = 'orca://quick-bot?'
// The bridge refuses a longer url, and any app or web page can send one.
export const MAX_QUICK_BOT_LINK = 2048

export function formatQuickBotLink(target: QuickBotTarget): string {
  return PREFIX + new URLSearchParams(target).toString()
}

export function parseQuickBotLink(url: string): QuickBotTarget | null {
  if (!url.startsWith(PREFIX) || url.length > MAX_QUICK_BOT_LINK) {
    return null
  }
  const params = new URLSearchParams(url.slice(PREFIX.length))
  const pairedHostId = params.get('pairedHostId')
  const executionHost = normalizeExecutionHostId(params.get('executionHost'))
  const botId = params.get('botId')
  const name = params.get('name')
  const folderWorkspaceId = params.get('folderWorkspaceId')
  return pairedHostId && executionHost && botId && name && folderWorkspaceId
    ? {
        pairedHostId,
        executionHost,
        botId,
        name,
        folderWorkspaceId
      }
    : null
}

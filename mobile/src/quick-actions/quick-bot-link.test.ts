import { describe, expect, it } from 'vitest'
import { formatQuickBotLink, parseQuickBotLink, type QuickBotTarget } from './quick-bot-link'

const target: QuickBotTarget = {
  pairedHostId: 'host-1',
  executionHost: 'local',
  botId: 'dora',
  name: '哆啦 & co',
  folderWorkspaceId: 'folder-1'
}

describe('quick bot link', () => {
  it('carries the bot through the link', () => {
    expect(parseQuickBotLink(formatQuickBotLink(target))).toEqual(target)
  })

  it('ignores other links and incomplete ones', () => {
    expect(parseQuickBotLink('orca://bot/dora')).toBeNull()
    expect(parseQuickBotLink('orca://quick-bot?botId=dora')).toBeNull()
    expect(parseQuickBotLink(formatQuickBotLink(target).replace('=local', '=elsewhere'))).toBeNull()
  })
})

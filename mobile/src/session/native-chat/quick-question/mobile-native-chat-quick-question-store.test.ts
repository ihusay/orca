import { expect, it } from 'vitest'
import { moveMobileNativeChatTabDraft } from '../composer/drafts/mobile-native-chat-draft-move'
import { readMobileNativeChatDraftText } from '../composer/drafts/mobile-native-chat-draft-store'
import {
  closeMobileQuickQuestion,
  openMobileQuickQuestion,
  writeMobileQuickQuestion
} from './mobile-native-chat-quick-question-store'

// Words meant for a temporary question must never end up where the main chat would send them.
it('keeps spoken words with their card when its tab is reopened, and refuses them once it closed', () => {
  const { id } = openMobileQuickQuestion('host\0tree\0old', { writes: true })
  moveMobileNativeChatTabDraft('host\0tree\0old', 'host\0tree\0new')

  expect(writeMobileQuickQuestion(id, (text) => `${text}spoken`)).toBe(true)
  const reopened = openMobileQuickQuestion('host\0tree\0new', { writes: false })
  expect(reopened).toMatchObject({ id, text: 'spoken' })
  expect(readMobileNativeChatDraftText('host\0tree\0new')).toBe('')

  closeMobileQuickQuestion(id)
  expect(writeMobileQuickQuestion(id, () => 'late')).toBe(false)
  expect(openMobileQuickQuestion('host\0tree\0new', { writes: false }).text).toBe('')
})

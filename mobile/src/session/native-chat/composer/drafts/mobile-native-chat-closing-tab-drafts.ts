// What a tab closed from outside its session page holds unsent.
import { mobileNativeChatScopeKey } from '../../conversation/mobile-native-chat-scope-key'
import {
  giveUpSavedMobileNativeChatDraft,
  loadMobileNativeChatDrafts
} from './mobile-native-chat-draft-persistence'
import { closeMobileNativeChatTabDraft } from './mobile-native-chat-draft-store'
import { mobileNativeChatHoldsUnsent } from './mobile-native-chat-unsent'

/** Reads the workspace's saved drafts, for `unsentInTab`. Throws when they cannot be read: a close must not guess. */
export async function loadUnsentInWorkspace(
  hostId: string | undefined,
  worktreeId: string
): Promise<void> {
  if (hostId !== undefined && !(await loadMobileNativeChatDrafts(hostId, worktreeId))) {
    throw new Error('drafts_unread')
  }
}

/** Whether closing the tab would delete something unsent. */
export function unsentInTab(
  hostId: string | undefined,
  worktreeId: string,
  tabId: string
): boolean {
  return hostId !== undefined && mobileNativeChatHoldsUnsent({ hostId, worktreeId }, tabId)
}

/** The user agreed to lose it. Until the tab is known `gone`, it waits for a list without the tab. */
export function deleteUnsentInTab(
  hostId: string | undefined,
  worktreeId: string,
  tabId: string,
  gone: boolean
): void {
  const scope = hostId === undefined ? null : mobileNativeChatScopeKey(hostId, worktreeId, tabId)
  if (scope && (gone || giveUpSavedMobileNativeChatDraft(scope, true))) {
    closeMobileNativeChatTabDraft(scope)
  }
}

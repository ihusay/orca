import { SESSION_TAB_CLOSE_PINNED_ERROR } from '#shared/workspace-layout/client-views/session-tab-close'
import { bindDeferredRpcOperation, defineRpcOperation } from '../../transport/rpc/rpc-operation'
import { rpcResultVariant } from '../../transport/rpc/rpc-operation-result-reader'
import { sessionCreatedTerminalTabSchema } from '../../terminal/session/mobile-session-terminal-reply-schema'
import { sessionTabCloseReplySchema } from './mobile-session-tab-write-reply-schema'
import { sessionWriteUnreadReplySchema } from '../../transport/rpc/rpc-uninterpreted-reply-schemas'

// Require a readable tab/id before adopting a create into the strip; preserve host refusal text for the user. Review-only creates instead need a handle to send to.
export const sessionTabCreateTerminal = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'session.tabs-create-terminal',
    method: 'session.tabs.createTerminal',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('created-terminal-tab', sessionCreatedTerminalTabSchema)
  })
)

export const sessionTabClose = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'session.tabs-close',
    method: 'session.tabs.close',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('session-tab-closed', sessionTabCloseReplySchema)
  })
)

/** Main, a window and older hosts each name a pinned tab's refusal their own way. */
export function isPinnedCloseRefusal({
  code,
  message
}: {
  code: string
  message: string
}): boolean {
  const refusal = code === 'runtime_error' ? message : code
  return [SESSION_TAB_CLOSE_PINNED_ERROR, 'terminal_tab_pinned', 'tab_pinned'].includes(refusal)
}

/** What a phone may change of a tab: whether it is pinned. */
export const sessionTabPin = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'session.tabs-pin',
    method: 'session.tabs.setTabProps',
    acceptance: 'require-result-or-throw-message',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('session-tab-pinned', sessionWriteUnreadReplySchema)
  })
)

export const sessionTabActivate = bindDeferredRpcOperation(
  defineRpcOperation({
    name: 'session.tabs-activate',
    method: 'session.tabs.activate',
    acceptance: 'success-result-or-skip',
    barrier: 'after-caller-barrier',
    read: rpcResultVariant('session-tab-activated', sessionWriteUnreadReplySchema)
  })
)

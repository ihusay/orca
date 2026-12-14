// @vitest-environment happy-dom
// A terminal chat types its message at the agent, so quotes thrown away here are lost for good.
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION,
  RUNTIME_PROTOCOL_VERSION
} from '#shared/remote-runtime/protocol/protocol-version'
import { toRemoteRuntimePtyId } from '#shared/remote-runtime/remote-runtime-pty-id'
import {
  readNativeChatComposerDraft,
  updateNativeChatComposerDraft
} from '@/store/native-chat/drafts/native-chat-composer-draft-store'
import { clearNativeChatComposerDraftsForTests } from '@/store/native-chat/drafts/native-chat-draft-reset'
import { useNativeChatPtyComposerSend } from '../composer/submit/use-native-chat-pty-composer-send'
import { NativeChatAnnotationProvider, useNativeChatAnnotations } from './native-chat-annotations'

const SCOPE = 'terminal-quotes'
const DRAFT = 'please explain'
const reply = (result: unknown) => ({ ok: true, result, _meta: { runtimeId: 'server' } })

function openChat(inputLine: string | null) {
  updateNativeChatComposerDraft(SCOPE, { text: DRAFT, images: [] }, 'immediate')
  const typed: string[] = []
  const status = {
    runtimeId: 'server',
    runtimeProtocolVersion: RUNTIME_PROTOCOL_VERSION,
    minCompatibleRuntimeClientVersion: MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION
  }
  vi.stubGlobal('api', {
    runtimeEnvironments: {
      getStatus: async () => reply(status),
      call: async ({ method, params }: { method: string; params?: { text?: string } }) => {
        if (method === 'terminal.send') {
          typed.push(params?.text ?? '')
        }
        return reply(method === 'terminal.submitInput' ? { input: '\r' } : status)
      }
    }
  })
  const { result } = renderHook(
    () => ({
      annotations: useNativeChatAnnotations(SCOPE)!,
      send: useNativeChatPtyComposerSend({
        agent: 'codex',
        draft: DRAFT,
        draftScopeKey: SCOPE,
        imageAttachments: [],
        disabled: false,
        isDispatchingSessionOption: false,
        launchDraftResolved: true,
        readTerminalDraft: () => inputLine,
        resolveTarget: () => ({ ptyId: toRemoteRuntimePtyId('terminal', 'server') }),
        classifySend: () => 'chat',
        onCommandSent: () => {},
        sessionOptionsSurface: null,
        terminalTabId: 'tab',
        trackPendingSend: () => {},
        setDraft: () => {},
        setCaret: () => {},
        clearSkillOrigin: () => {},
        clearImageAttachments: () => {},
        setNotice: () => {}
      })
    }),
    {
      wrapper: (props: { children: ReactNode }) =>
        createElement(NativeChatAnnotationProvider, {
          scopeKey: SCOPE,
          conversation: 'terminal',
          ...props
        })
    }
  )
  act(() =>
    result.current.annotations.save({
      id: 'a',
      messageId: 'reply-1',
      text: 'other passage',
      comment: 'why?',
      anchor: { start: 0, exact: 'other passage', before: '', after: '', repeated: false }
    })
  )
  return {
    typed,
    waiting: () => result.current.annotations.items.length,
    send: async () => {
      let sent: boolean | undefined
      await act(async () => {
        sent = result.current.send()
        await vi.advanceTimersByTimeAsync(5_000)
      })
      return sent
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers()
  clearNativeChatComposerDraftsForTests()
})
afterEach(() => {
  cleanup()
  clearNativeChatComposerDraftsForTests()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// A terminal takes a line break inside a paste as \r.
const MESSAGE = '> other passage\r\rwhy?\r\rplease explain'

it('types the quotes above the message', async () => {
  const chat = openChat(null)
  expect(await chat.send()).toBe(true)
  expect(chat.typed.filter((text) => text.includes(MESSAGE))).toHaveLength(1)
  expect(chat.waiting()).toBe(0)
})

it('returns the quotes and the words as one draft when the terminal cannot take the message', async () => {
  // Orca can't clear an input line this tall, so it types nothing.
  const chat = openChat('line\n'.repeat(5_000))
  expect(await chat.send()).toBe(false)
  expect(chat.typed).toEqual([])
  expect(readNativeChatComposerDraft(SCOPE).text).toBe('> other passage\n\nwhy?\n\nplease explain')
  expect(chat.waiting()).toBe(0)
})

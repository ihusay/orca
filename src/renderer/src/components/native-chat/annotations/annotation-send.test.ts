// @vitest-environment happy-dom
// Quotes wait beside the draft and leave with the next message. They must go out once, stay behind
// for a command, and come back as text when the message is refused.
import { act, cleanup, renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { hydrateNativeChatComposerDrafts } from '@/store/native-chat/drafts/native-chat-composer-draft-load'
import {
  createMemoryNativeChatComposerDraftStorage,
  setNativeChatComposerDraftStorageForTests
} from '@/store/native-chat/drafts/native-chat-composer-draft-storage'
import {
  readNativeChatComposerDraft,
  updateNativeChatComposerDraft
} from '@/store/native-chat/drafts/native-chat-composer-draft-store'
import { clearNativeChatComposerDraftsForTests } from '@/store/native-chat/drafts/native-chat-draft-reset'
import { useNativeChatDraft } from '../drafts/use-native-chat-draft'
import { nativeChatComposerSendState } from '../composer/submit/native-chat-composer-send-state'
import type { NativeChatStructuredComposerTransport } from '../composer/submit/native-chat-structured-composer-transport'
import { useNativeChatStructuredComposerSend } from '../composer/submit/use-native-chat-structured-composer-send'
import { NativeChatAnnotationProvider, useNativeChatAnnotations } from './native-chat-annotations'

const SCOPE = 'agent-session:quotes'
const quote = (id: string, text: string, comment = '') => ({
  id,
  messageId: 'reply-1',
  text,
  comment,
  anchor: { start: 0, exact: text, before: '', after: '', repeated: false }
})
const button = new DOMRect()

function openChat(accepts: () => boolean) {
  const sent: string[] = []
  const transport: NativeChatStructuredComposerTransport = {
    capturePresentation: () => () => true,
    send: (text) => {
      sent.push(text)
      return accepts()
    },
    dispatchCommand: async () => ({ handled: false, accepted: false, error: null }),
    optionsSurface: {
      getSnapshot: () => [],
      setOption: vi.fn(),
      invokeAction: vi.fn(),
      subscribe: () => () => {}
    },
    optionSnapshot: [],
    onError: vi.fn(),
    runtime: 'local',
    sessionId: 'quotes',
    runtimeEnvironmentId: null
  }
  const { result } = renderHook(
    () => {
      const draft = useNativeChatDraft(SCOPE, () => false)
      const send = useNativeChatStructuredComposerSend({
        agent: 'codex',
        draftScopeKey: SCOPE,
        imageAttachments: [],
        structuredTransport: transport,
        isComposing: () => false,
        classifySend: (text) => (text.startsWith('/review') ? 'command' : 'chat'),
        clearSkillOrigin: vi.fn(),
        setDraft: draft.setDraft,
        setCaret: vi.fn()
      })
      return { annotations: useNativeChatAnnotations(SCOPE)!, send }
    },
    {
      wrapper: (props: { children: ReactNode }) =>
        createElement(NativeChatAnnotationProvider, {
          scopeKey: SCOPE,
          conversation: 'quotes',
          ...props
        })
    }
  )
  return {
    sent,
    annotations: () => result.current.annotations,
    save: (item: ReturnType<typeof quote>) => act(() => result.current.annotations.save(item)),
    send: async (text: string) => {
      updateNativeChatComposerDraft(SCOPE, { text, images: [] }, 'immediate')
      let accepted: boolean | undefined
      await act(async () => {
        accepted = await result.current.send(text)
      })
      return accepted
    }
  }
}

beforeEach(async () => {
  clearNativeChatComposerDraftsForTests()
  setNativeChatComposerDraftStorageForTests(createMemoryNativeChatComposerDraftStorage())
  await hydrateNativeChatComposerDrafts()
})
afterEach(() => {
  cleanup()
  clearNativeChatComposerDraftsForTests()
})

const QUOTED = '> [1] first line\n> second line\n\nwhy?\n\n> [2] other passage'

it('sends every quote with its comment above the message, once', async () => {
  const chat = openChat(() => true)
  chat.save(quote('a', 'first line\nsecond line', 'draft comment'))
  chat.save(quote('b', 'other passage'))
  chat.save(quote('a', 'first line\nsecond line', 'why?'))

  expect(await chat.send('please explain')).toBe(true)
  expect(await chat.send('next')).toBe(true)
  expect(chat.sent).toEqual([`${QUOTED}\n\nplease explain`, 'next'])
  expect(readNativeChatComposerDraft(SCOPE).text).toBe('')
})

it.each([
  ['refused', () => false],
  [
    'cut off',
    () => {
      throw new Error('lost')
    }
  ]
])('returns the quotes and the words as a draft when the message is %s', async (_how, accepts) => {
  const chat = openChat(accepts)
  chat.save(quote('a', 'first line\nsecond line', 'why?'))
  chat.save(quote('b', 'other passage'))

  expect(await chat.send('please explain')).toBe(false)
  expect(chat.annotations().items).toEqual([])
  expect(readNativeChatComposerDraft(SCOPE).text).toBe(`${QUOTED}\n\nplease explain`)
})

it('sends quotes with no words of your own', async () => {
  const chat = openChat(() => true)
  chat.save(quote('a', 'other passage', 'why?'))
  expect(await chat.send('')).toBe(true)
  expect(chat.sent).toEqual(['> other passage\n\nwhy?'])
})

it('keeps the quotes for the next message when a command is sent', async () => {
  const chat = openChat(() => true)
  chat.save(quote('a', 'other passage'))

  await chat.send('/review')
  expect(chat.sent).toEqual(['/review'])
  expect(chat.annotations().items).toHaveLength(1)
})

it('holds Send while a comment is unsaved, and offers it for quotes alone', async () => {
  const chat = openChat(() => true)
  const item = quote('a', 'other passage')
  act(() => chat.annotations().setEditor({ item, comment: 'half', origin: 'cite', button }))
  expect(await chat.send('hello')).toBe(false)
  expect(chat.sent).toEqual([])

  const state = (annotations: { hasAnnotations?: boolean; annotationDirty?: boolean }) =>
    nativeChatComposerSendState({
      agent: 'codex',
      draft: '',
      messageDelivery: false,
      imageAttachments: [],
      pastedTextSaving: false,
      disabled: false,
      structuredTransport: undefined,
      editSession: undefined,
      isWorking: false,
      canStop: false,
      ...annotations
    }).sendButtonDisabled
  expect(state({})).toBe(true)
  expect(state({ hasAnnotations: true })).toBe(false)
  expect(state({ hasAnnotations: true, annotationDirty: true })).toBe(true)
})

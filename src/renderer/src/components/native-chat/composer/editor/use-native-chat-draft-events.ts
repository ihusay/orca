import { useCallback } from 'react'
import type { NativeChatComposerInput } from './native-chat-composer-input'

const EDITOR_INPUT = { fromEditor: true } as const

export function useNativeChatDraftEvents({
  setDraft,
  setCaret,
  setActiveSuggestion,
  handleDraftOrCaretChange,
  onTyped,
  flushDraftAppends,
  flushPendingAttachments,
  draft
}: {
  draft: string
  setDraft: (text: string, options: typeof EDITOR_INPUT) => void
  setCaret: (caret: number) => void
  setActiveSuggestion: (index: number) => void
  handleDraftOrCaretChange: (text: string, caret: number) => void
  onTyped?: (text: string) => void
  flushDraftAppends: () => void
  flushPendingAttachments: () => void
}) {
  const onDraftChange = useCallback(
    (value: string, element: NativeChatComposerInput) => {
      const caret = element.selectionStart ?? value.length
      setDraft(value, EDITOR_INPUT)
      setCaret(caret)
      handleDraftOrCaretChange(value, caret)
      setActiveSuggestion(0)
      onTyped?.(value)
    },
    [setDraft, setCaret, handleDraftOrCaretChange, setActiveSuggestion, onTyped]
  )
  return {
    onDraftChange,
    onTextareaSelect: (element: NativeChatComposerInput) => {
      const caret = element.selectionStart ?? element.value.length
      setCaret(caret)
      handleDraftOrCaretChange(element.value, caret)
      setActiveSuggestion(0)
    },
    onImeSettled: (element: NativeChatComposerInput) => {
      if (element.value !== draft) {
        onDraftChange(element.value, element)
      } else {
        onTyped?.(element.value)
      }
      flushDraftAppends()
      flushPendingAttachments()
    }
  }
}

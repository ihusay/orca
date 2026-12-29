import { createContext, useContext, useMemo, type ReactNode } from 'react'
import {
  formatResponseQuotes,
  type ResponseQuote
} from '#shared/native-chat/input/quotes/response-quotes'
import { withIndependentNativeChatComposerDraft } from '@/store/native-chat/drafts/native-chat-composer-draft-addition'
import type { NativeChatComposerDraft } from '@/store/native-chat/drafts/native-chat-composer-draft-storage'
import { useNativeChatViewGuard } from '../pane/ownership/native-chat-view-memory'

export type ResponseAnnotation = ResponseQuote

type Items = readonly ResponseAnnotation[]
type Editor = {
  item: ResponseAnnotation
  comment: string
  origin: 'cite' | 'source' | 'composer'
  button: DOMRect
}
type Draft = { items: Items; editor: Editor | null }
const emptyDrafts: ReadonlyMap<string, Draft> = new Map()
const empty: Items = []
const initial: Draft = { items: empty, editor: null }

function isDirty(editor: Editor | null): boolean {
  return editor !== null && editor.comment !== editor.item.comment
}

type AnnotationContext = {
  scopeKey: string
  key: string
  items: Items
  editing: boolean
  dirty: boolean
  isDirty: () => boolean
  setEditor: (editor: Editor | null) => void
  save: (item: ResponseAnnotation) => void
  read: () => Items
  remove: (id: string) => void
  expand: (body: string) => ReturnType<typeof expandResponseAnnotations> | null
}

const Context = createContext<AnnotationContext | null>(null)
// Only the editor needs to re-render for each keystroke, not every message in the transcript.
const EditorContext = createContext<Editor | null>(null)

export function NativeChatAnnotationProvider({
  scopeKey,
  conversation,
  children
}: {
  scopeKey?: string
  conversation: string
  children: ReactNode
}): React.JSX.Element {
  const key = JSON.stringify([scopeKey, conversation])
  const [drafts, setDrafts, readDrafts] = useNativeChatViewGuard('annotations', emptyDrafts)
  const { items, editor } = drafts.get(key) ?? initial
  const dirty = isDirty(editor)
  const editing = editor !== null
  const value = useMemo(() => {
    if (!scopeKey) {
      return null
    }
    const read = (): Draft => readDrafts().get(key) ?? initial
    const write = (change: (draft: Draft) => Draft): void => {
      setDrafts((current) => {
        const draft = change(current.get(key) ?? initial)
        const next = new Map(current)
        if (draft.items.length || draft.editor) {
          next.set(key, draft)
        } else {
          next.delete(key)
        }
        return next.size ? next : emptyDrafts
      })
    }
    return {
      key,
      scopeKey,
      items,
      editing,
      dirty,
      isDirty: () => isDirty(read().editor),
      setEditor: (editor: Editor | null) => write(({ items }) => ({ items, editor })),
      save: (item: ResponseAnnotation) =>
        write(({ items }) => ({
          items: items.some((old) => old.id === item.id)
            ? items.map((old) => (old.id === item.id ? item : old))
            : [...items, item],
          editor: null
        })),
      read: () => read().items,
      remove: (id: string) =>
        write(({ items, editor }) => ({ items: items.filter((item) => item.id !== id), editor })),
      expand: (body: string) => {
        const items = read().items
        if (!items.length) {
          return null
        }
        write(() => initial)
        return expandResponseAnnotations(items, body)
      }
    }
  }, [dirty, editing, items, key, readDrafts, scopeKey, setDrafts])
  return (
    <Context value={value}>
      <EditorContext value={value ? editor : null}>{children}</EditorContext>
    </Context>
  )
}

export function useAnnotationEditor(): Editor | null {
  return useContext(EditorContext)
}

export function useNativeChatAnnotations(scopeKey?: string): AnnotationContext | null {
  const context = useContext(Context)
  return scopeKey === undefined || scopeKey === context?.scopeKey ? context : null
}

// Flatten before dispatch so a refusal, Edit or Rewind can only return the quoted text.
function expandResponseAnnotations(items: Items, body: string) {
  const quotes = formatResponseQuotes(items)
  return {
    text: body ? `${quotes}\n\n${body}` : quotes,
    // Keep mentions and attachments if the message returns to the composer.
    asDraft: (draft: NativeChatComposerDraft) =>
      withIndependentNativeChatComposerDraft({ text: quotes, images: [] }, draft)
  }
}

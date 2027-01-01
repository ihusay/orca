import { useLayoutEffect } from 'react'
import { Extension } from '@tiptap/core'
import type { Editor } from '@tiptap/react'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { dictationSeparators } from '#shared/speech/dictation/dictation-transcript-spacing'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { mountedEditorView } from './native-chat-mounted-editor-view'
import { promptLeafText } from './native-chat-prompt-document'

const PREVIEW_ATTRIBUTE = 'data-dictation-preview-text'
type Preview = { text: string; drawn: DecorationSet }

const key = new PluginKey<Preview>('nativeChatDictationPreview')

function drawPreview(state: EditorState, text: string): DecorationSet {
  if (!text) {
    return DecorationSet.empty
  }
  const { $from, $to, to } = state.selection
  const { leading, trailing } = dictationSeparators(
    $from.parent.textBetween(0, $from.parentOffset, '\n', promptLeafText),
    text,
    $to.parent.textBetween($to.parentOffset, $to.parent.content.size, '\n', promptLeafText)
  )
  const shown = `${leading}${text}${trailing}`
  return DecorationSet.create(state.doc, [
    Decoration.widget(
      to,
      ({ dom }) => {
        const span = dom.ownerDocument.createElement('span')
        span.setAttribute(PREVIEW_ATTRIBUTE, '')
        // The pill announces dictation; words that may still change would be read over and over.
        span.setAttribute('aria-hidden', 'true')
        span.className = 'text-muted-foreground'
        span.textContent = shown
        return span
      },
      // After the caret, so typing and IME composition never touch the widget.
      { side: 1, key: shown, ignoreSelection: true }
    )
  ])
}

/** Draws dictated words where they will land; they are never part of the draft, its undo history or its sync. */
export const NativeChatDictationPreview = Extension.create({
  name: 'nativeChatDictationPreview',
  addProseMirrorPlugins() {
    return [
      new Plugin<Preview>({
        key,
        state: {
          init: () => ({ text: '', drawn: DecorationSet.empty }),
          apply: (tr, previous, _before, state) => {
            const text: string = tr.getMeta(key) ?? previous.text
            // A redraw beside an IME's text breaks its composition, so the drawn words only move along.
            return tr.getMeta('composition') !== undefined && text === previous.text
              ? { text, drawn: previous.drawn.map(tr.mapping, tr.doc) }
              : { text, drawn: drawPreview(state, text) }
          }
        },
        props: {
          decorations: (state) => key.getState(state)?.drawn,
          // Hides the placeholder, which a preview in an empty draft would overlap.
          attributes: (state): Record<string, string> =>
            key.getState(state)?.text ? { 'data-dictation-preview': '' } : {}
        }
      })
    ]
  }
})

function showPreview(view: EditorView, text: string): void {
  const shown = key.getState(view.state)?.text
  if (!shown && !text) {
    return
  }
  view.dispatch(
    view.state.tr.setMeta(key, text).setMeta('addToHistory', false).setMeta('preventUpdate', true)
  )
  const words = view.dom.querySelector(`[${PREVIEW_ATTRIBUTE}]`)
  if (words) {
    const hidden = words.getBoundingClientRect().bottom - view.dom.getBoundingClientRect().bottom
    if (hidden > 0) {
      view.dom.scrollTop += hidden
    }
  }
}

/** Keeps the editor's preview in step with the dictation going to this draft. */
export function useNativeChatDictationPreview(editor: Editor, scopeKey: string | undefined): void {
  const text = useAppStoreKey('dictationPreview', (preview) =>
    preview && preview.scopeKey === scopeKey ? preview.text : ''
  )
  useLayoutEffect(() => {
    const view = mountedEditorView(editor)
    if (!view) {
      return
    }
    if (!view.composing) {
      showPreview(view, text)
      return
    }
    // Redrawing beside an IME's text can break its composition; catch up once it ends.
    const { dom } = view
    let timer: number | undefined
    const settle = (): void => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (view.isDestroyed) {
          return
        }
        // ProseMirror finishes a composition a moment after the browser does.
        if (view.composing) {
          settle()
        } else {
          showPreview(view, text)
        }
      }, 20)
    }
    dom.addEventListener('compositionend', settle)
    return () => {
      dom.removeEventListener('compositionend', settle)
      window.clearTimeout(timer)
    }
  }, [editor, scopeKey, text])
}

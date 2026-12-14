import { useMemo, type RefObject } from 'react'
import { Popover, PopoverAnchor } from '@/components/ui/popover'
import { annotationForSelection } from '../annotations/annotation-range'
import { AnnotationEditor, AnnotationPanel } from '../annotations/AnnotationEditor'
import {
  useAnnotationEditor,
  useNativeChatAnnotations
} from '../annotations/native-chat-annotations'
import { copySelectedTextFromUserInput } from '@/lib/clipboard/copy-selected-text-from-user-input'
import { useAppStore } from '../../../store/index'
import type { NativeChatComposerHandle } from '@/store/native-chat/mounted-composers/native-chat-composer-handle'
import {
  formatNativeChatQuote,
  readNativeChatQuotableSelection
} from '../../../../../shared/native-chat/input/quotes/native-chat-quote-selection'
import { readNativeChatTranscriptSelection } from './native-chat-transcript-selection'
import { SelectionAddToChatPopover } from './SelectionAddToChatPopover'

function copyTranscriptSelectionOnSelect(root: HTMLElement): void {
  if (!useAppStore.getState().settings?.terminalClipboardOnSelect) {
    return
  }
  // Swallowed like the terminal's copy on select: a failed copy leaves the selection to retry.
  void copySelectedTextFromUserInput({
    text: readNativeChatTranscriptSelection(root),
    writeClipboardText: window.api.ui.writeClipboardText
  }).catch(() => {})
}

/** A box a selection is quoted into: chat's composer, or an item's comment box. */
export type NativeChatQuoteTarget = Pick<NativeChatComposerHandle, 'acceptsText' | 'appendText'>

/** The quote target of a box built on chat's composer. */
export function composerQuoteTarget(
  composer: RefObject<NativeChatComposerHandle | null>
): NativeChatQuoteTarget {
  return {
    acceptsText: () => composer.current?.acceptsText() === true,
    appendText: (text, options) => composer.current?.appendText(text, options)
  }
}

export function NativeChatSelectionQuote({
  rootRef,
  composerRef,
  enabled
}: {
  rootRef: RefObject<HTMLElement | null>
  composerRef: RefObject<NativeChatQuoteTarget | null>
  enabled: boolean
}): React.JSX.Element {
  const draft = useNativeChatAnnotations()
  const editor = useAnnotationEditor()
  const button = editor?.button
  const anchor = useMemo(
    () => ({ current: button ? { getBoundingClientRect: () => button } : null }),
    [button]
  )
  if (editor && draft) {
    const adding = editor.origin === 'cite'
    const cancel = (): void => draft.setEditor(null)
    return (
      <Popover key={editor.item.id} open={enabled} onOpenChange={(open) => !open && cancel()}>
        <PopoverAnchor virtualRef={anchor} />
        <AnnotationPanel align={editor.origin === 'source' ? 'end' : 'start'} dirty={draft.dirty}>
          <AnnotationEditor
            adding={adding}
            dirty={draft.dirty}
            item={{ ...editor.item, comment: editor.comment }}
            scopeKey={draft.scopeKey}
            onChange={(comment) => draft.setEditor({ ...editor, comment })}
            onCancel={cancel}
            onSave={(item) => {
              if (adding && !composerRef.current?.acceptsText()) {
                return false
              }
              draft.save(item)
              return true
            }}
          />
        </AnnotationPanel>
      </Popover>
    )
  }
  return (
    <SelectionAddToChatPopover
      key={draft?.key}
      prepareCitation={(selection) => {
        const item = draft && annotationForSelection(selection)
        if (!draft || !item) {
          return undefined
        }
        return (button) => draft.setEditor({ item, comment: '', origin: 'cite', button })
      }}
      rootRef={rootRef}
      enabled={enabled}
      readQuotable={(root) =>
        composerRef.current?.acceptsText() ? readNativeChatQuotableSelection(root) : null
      }
      onSelectionSettled={copyTranscriptSelectionOnSelect}
      onAdd={(text) => composerRef.current?.appendText(formatNativeChatQuote(text))}
    />
  )
}

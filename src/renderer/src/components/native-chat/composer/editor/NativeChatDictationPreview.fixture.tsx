import { useRef } from 'react'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import type { NativeChatComposerInput } from './native-chat-composer-input'
import { NativeChatPromptEditor } from './NativeChatPromptEditor'

const SCOPE = 'fixture:dictation-preview'
const LONG = '先看一下流式识别的结果，边说边上屏，说完以后再统一修正一次。'.repeat(8)

function Composer({ draft, caret }: { draft: string; caret?: number }): React.JSX.Element {
  const inputRef = useRef<NativeChatComposerInput>(null)
  return (
    <div className="native-chat-appearance p-4">
      <div
        ref={() => {
          if (caret !== undefined) {
            inputRef.current?.setSelectionRange(caret, caret)
          }
        }}
        className="rounded-xl border border-chat-composer-border bg-chat-composer-surface p-1.5 shadow-xs"
      >
        <NativeChatPromptEditor
          scopeKey={SCOPE}
          inputRef={inputRef}
          initialValue={draft}
          disabled={false}
          placeholder="Ask anything, @ or /"
          onChange={() => {}}
          onSelect={() => {}}
          className="min-h-12 max-h-[calc(10lh+0.5rem)] w-full overflow-y-auto scrollbar-sleek bg-transparent px-2 py-1 text-sm text-chat-foreground-strong outline-none"
        />
      </div>
    </div>
  )
}

function preview(text: string, draft = '', caret?: number) {
  return defineFixture({
    width: 420,
    store: { dictationPreview: { scopeKey: SCOPE, text } },
    render: () => <Composer draft={draft} caret={caret} />
  })
}

/** The words take the placeholder's place in an empty draft. */
export const empty = preview('边说边上屏，说完统一修正')
/** The words sit at the caret, spaced as they will be once they land. */
export const midDraft = preview('returnTo gets dropped', 'Check where before the redirect.', 11)
/** A long dictation keeps its newest words in view. */
export const long = preview(LONG)

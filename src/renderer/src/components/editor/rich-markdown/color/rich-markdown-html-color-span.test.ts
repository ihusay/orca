import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { encodeRawMarkdownHtmlForRichEditor } from '../raw-source/raw-markdown-html'
import { createRichMarkdownEditorCodec } from '../document/rich-markdown-source-transport'
import { createRichMarkdownExtensions } from '../schema/rich-markdown-extensions'
import { getMarkdownRichModeUnsupportedReason } from '../../markdown/render-mode/markdown-rich-mode'
import { matchHtmlColorSpan } from './rich-markdown-html-color-span'

function createEditor(source: string): Editor {
  const codec = createRichMarkdownEditorCodec()
  return new Editor({
    element: null,
    extensions: createRichMarkdownExtensions({ codec }),
    content: encodeRawMarkdownHtmlForRichEditor(source, codec),
    contentType: 'markdown'
  })
}

function coloredTexts(editor: Editor): { text: string; color: string }[] {
  const found: { text: string; color: string }[] = []
  editor.state.doc.descendants((node) => {
    const mark = node.marks.find((m) => m.type.name === 'textStyle' && m.attrs.color)
    const color = mark?.attrs.color
    if (node.isText && typeof color === 'string' && color.length > 0) {
      found.push({ text: node.text ?? '', color })
    }
  })
  return found
}

function withEditor<T>(source: string, run: (editor: Editor) => T): T {
  const editor = createEditor(source)
  try {
    return run(editor)
  } finally {
    editor.destroy()
  }
}

describe('matchHtmlColorSpan', () => {
  it('accepts plain color literals on one line', () => {
    expect(matchHtmlColorSpan('<span style="color:#dc2626">a</span>', 0)?.color).toBe('#dc2626')
    expect(matchHtmlColorSpan("<span style='color: red;'>a</span>", 0)?.color).toBe('red')
    expect(matchHtmlColorSpan('<span style="color:rgb(1, 2, 3)">a</span>', 0)?.color).toBe(
      'rgb(1, 2, 3)'
    )
  })

  it('rejects other styles, nesting, line breaks and code', () => {
    expect(matchHtmlColorSpan('<span style="background:red">a</span>', 0)).toBeNull()
    expect(matchHtmlColorSpan('<span style="color:red;position:fixed">a</span>', 0)).toBeNull()
    expect(matchHtmlColorSpan('<span style="color:url(x)">a</span>', 0)).toBeNull()
    expect(matchHtmlColorSpan('<span style="color:red">a <span>b</span></span>', 0)).toBeNull()
    expect(matchHtmlColorSpan('<span style="color:red">a\nb</span>', 0)).toBeNull()
    expect(matchHtmlColorSpan('<span style="color:red">`a`</span>', 0)).toBeNull()
    expect(matchHtmlColorSpan('<span style="color:red">unclosed', 0)).toBeNull()
  })
})

describe('colored span as a text-style mark', () => {
  const source = '<span style="color:#dc2626">+8bp</span>（413bp）\n'

  it('parses the span into a colored mark and serializes it back', () => {
    withEditor(source, (editor) => {
      expect(coloredTexts(editor)).toEqual([{ text: '+8bp', color: '#dc2626' }])
      expect(editor.getMarkdown().trim()).toBe(source.trim())
    })
  })

  it('keeps text inside the span editable', () => {
    withEditor(source, (editor) => {
      editor.view.dispatch(editor.state.tr.insertText('X', 2))
      expect(editor.getMarkdown().trim()).toBe('<span style="color:#dc2626">+X8bp</span>（413bp）')
    })
  })

  it('combines with other marks', () => {
    withEditor('<span style="color:red">a **b** c</span>\n', (editor) => {
      expect(
        coloredTexts(editor)
          .map((t) => t.text)
          .join('')
      ).toBe('a b c')
      expect(editor.getMarkdown().trim()).toBe('<span style="color:red">a **b** c</span>')
    })
  })

  it('applies a color through the Color extension command', () => {
    withEditor('hello\n', (editor) => {
      editor.commands.selectAll()
      editor.commands.setColor('#16a34a')
      expect(editor.getMarkdown().trim()).toBe('<span style="color:#16a34a">hello</span>')
    })
  })

  it('saves the tag as written until its color changes', () => {
    withEditor("<span style='color: red;'>a</span>\n", (editor) => {
      expect(coloredTexts(editor)).toEqual([{ text: 'a', color: 'red' }])
      expect(editor.getMarkdown().trim()).toBe("<span style='color: red;'>a</span>")
      editor.commands.selectAll()
      editor.commands.setColor('blue')
      expect(editor.getMarkdown().trim()).toBe('<span style="color:blue">a</span>')
    })
  })

  it.each([
    '<span style="color: red">a</span>',
    '<span style="color:red;">a</span>',
    "<span style='color:red'>a</span>",
    '<span  style="color:red" >a</span>',
    '<SPAN style="color:red">a</SPAN>',
    '<span style="color:RGB(1, 2, 3)">a</span>',
    '<span style="color:red">a</span><span style="color:red">b</span>',
    '<span style="color:red">a</span><span style="color:blue">b</span>',
    '<span style="color:red">![x](y.png)</span>',
    '<span style="color:red">$x^2$</span>',
    '<span style="color:red">a <b>b</b></span>',
    '<span style="color:red">[[doc]]</span>',
    '<span style="color:red"> </span>'
  ])('keeps the file in the rich editor and unchanged for %s', (raw) => {
    expect(getMarkdownRichModeUnsupportedReason(`${raw}\n`)).toBeNull()
    withEditor(`${raw}\n`, (editor) => {
      expect(editor.getMarkdown().trim()).toBe(raw)
    })
  })

  it('leaves unpaired and multi-line spans as raw HTML', () => {
    for (const raw of [
      '<span style="color:red">open\n',
      '<span style="color:red">a\nb</span>\n',
      '<span class="x">a</span>\n'
    ]) {
      withEditor(raw, (editor) => {
        expect(coloredTexts(editor)).toEqual([])
        expect(editor.getMarkdown().trim()).toBe(raw.trim())
      })
    }
  })
})

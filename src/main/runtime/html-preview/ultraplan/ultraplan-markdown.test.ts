import { describe, expect, it } from 'vitest'
import { parsePlanMarkdown } from './ultraplan-markdown'
import { parseInline } from './ultraplan-inline'
import { parseDocumentHtml, validateBlocks } from './ultraplan-document'
import { renderDocumentHtml } from './ultraplan-document-html'
import { ULTRAPLAN_READER_SCRIPT } from './ultraplan-reader-script'
import { ULTRAPLAN_READER_STYLE } from './ultraplan-reader-style'

describe('parseInline', () => {
  it('keeps marks, code and safe links', () => {
    expect(parseInline('Use **SQLite `WAL`** or *files*, see [docs](https://x.dev/a)')).toEqual([
      { text: 'Use ' },
      { text: 'SQLite ', b: true },
      { text: 'WAL', b: true, code: true },
      { text: ' or ' },
      { text: 'files', i: true },
      { text: ', see ' },
      { text: 'docs', href: 'https://x.dev/a' }
    ])
  })

  it('drops unsafe link targets and keeps raw HTML as text', () => {
    expect(parseInline('[x](javascript:alert(1)) <b>hi</b>')).toEqual([{ text: 'x) <b>hi</b>' }])
  })

  it('leaves snake_case words alone', () => {
    expect(parseInline('a snake_case_name here')).toEqual([{ text: 'a snake_case_name here' }])
  })
})

describe('parsePlanMarkdown', () => {
  it('splits a plan into blocks and takes the first H1 as title', () => {
    const { title, blocks } = parsePlanMarkdown(
      [
        '# Storage rewrite',
        '',
        '## Background',
        'Line one',
        'line two',
        '',
        '- first',
        '  - nested',
        '1. ordered',
        '',
        '> quoted',
        '',
        '```ts',
        'const a = `x`',
        '```',
        '',
        '| A | B |',
        '|---|---|',
        '| 1 | 2 |',
        '',
        '---'
      ].join('\n')
    )
    expect(title).toBe('Storage rewrite')
    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'item',
      'item',
      'item',
      'quote',
      'code',
      'table',
      'rule'
    ])
    expect(blocks[1]).toMatchObject({ spans: [{ text: 'Line one line two' }] })
    expect(blocks[3]).toMatchObject({ depth: 1, ordered: false })
    expect(blocks[4]).toMatchObject({ ordered: true, marker: '1.' })
    expect(blocks[6]).toMatchObject({ lang: 'ts', text: 'const a = `x`' })
    expect(new Set(blocks.map((block) => block.id)).size).toBe(blocks.length)
  })
})

describe('nested content', () => {
  it('keeps a code fence inside a nested list as code', () => {
    const { blocks } = parsePlanMarkdown(
      '- step\n  - nested\n    ```sh\n    rm a\n      # note\n    ```\n  - next\n- last'
    )
    expect(blocks.map((block) => block.type)).toEqual(['item', 'item', 'code', 'item', 'item'])
    expect(blocks[2]).toMatchObject({ lang: 'sh', text: 'rm a\n  # note' })
    expect([blocks[3], blocks[4]]).toMatchObject([{ depth: 1 }, { depth: 0 }])
  })

  it('ends a code fence that opens on the list item line', () => {
    const { blocks } = parsePlanMarkdown('- a\n  - ```sh\n    x\n    ```\n\n## Next')
    expect(blocks.map((block) => block.type)).toEqual(['item', 'code', 'heading'])
    expect(blocks[1]).toMatchObject({ lang: 'sh', text: 'x' })
  })

  it('reads a fence far deeper than the list item as text', () => {
    const { blocks } = parsePlanMarkdown('- a\n\n      ```\n\n## Next')
    expect(blocks.map((block) => block.type)).toEqual(['item', 'paragraph', 'heading'])
  })

  it('leaves double underscores inside a word alone', () => {
    const { blocks } = parsePlanMarkdown('Set MY__VAR__NAME and __bold__')
    expect(blocks[0]).toMatchObject({
      spans: [{ text: 'Set MY__VAR__NAME and ' }, { text: 'bold', b: true }]
    })
  })
})

describe('review file', () => {
  it('round-trips and keeps hostile text inert', () => {
    const hostile = '</script><script>alert(1)</script><!-- \u2028'
    const blocks = validateBlocks([{ type: 'paragraph', text: hostile }])
    const document = {
      version: 1 as const,
      reviewId: 'a'.repeat(48),
      title: hostile,
      state: 'open' as const,
      revision: 0,
      createdAt: new Date(0).toISOString(),
      blocks,
      comments: []
    }
    const html = renderDocumentHtml(document)
    expect(html.match(/<script/gi)).toHaveLength(1)
    expect(parseDocumentHtml(html)).toEqual(document)
  })

  it('rejects unknown block types and duplicate ids', () => {
    expect(() => validateBlocks([{ type: 'html', text: 'x' }])).toThrow(/unknown type/)
    expect(() =>
      validateBlocks([
        { id: 'a', type: 'paragraph', text: 'x' },
        { id: 'a', type: 'paragraph', text: 'y' }
      ])
    ).toThrow(/unique id/)
  })
})

describe('reader assets', () => {
  it('parse as JavaScript and stay ASCII for the orcad bundle', () => {
    expect(() => new Function(ULTRAPLAN_READER_SCRIPT)).not.toThrow()
    // oxlint-disable-next-line no-control-regex
    expect(/^[\x00-\x7f]*$/.test(ULTRAPLAN_READER_SCRIPT + ULTRAPLAN_READER_STYLE)).toBe(true)
  })
})

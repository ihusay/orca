import { describe, expect, it } from 'vitest'
import { diffBlocks } from './ultraplan-diff'
import { parsePlanMarkdown } from './ultraplan-markdown'

function blocks(markdown: string) {
  return parsePlanMarkdown(markdown).blocks
}

function summary(base: string, head: string) {
  return diffBlocks(blocks(base), blocks(head)).map((entry) =>
    entry.op === 'code'
      ? `code ${entry.lines.map((line) => `${line.op}:${line.text}`).join('|')}`
      : `${entry.op} ${entry.block.type === 'code' || entry.block.type === 'rule' || entry.block.type === 'table' ? entry.block.type : entry.block.spans.map((span) => span.text).join('')}`
  )
}

describe('diffBlocks', () => {
  it('treats each block as one line, with removals before additions', () => {
    expect(
      summary(
        '# 计划\n\n## 原则\n\n- 一份数据一个主人\n- 家长确认才算分\n- 不发布就看不到',
        '# 计划\n\n## 原则\n\n- 一份数据一个主人\n- 家长确认后才算分\n- 不发布就看不到\n- 原件不动'
      )
    ).toEqual([
      'same 原则',
      'same 一份数据一个主人',
      'del 家长确认才算分',
      'add 家长确认后才算分',
      'same 不发布就看不到',
      'add 原件不动'
    ])
  })

  it('counts formatting-only edits as changed lines', () => {
    expect(summary('Use SQLite', 'Use **SQLite**')).toEqual(['del Use SQLite', 'add Use SQLite'])
  })

  it('diffs one changed code block line by line', () => {
    expect(
      summary('```ts\nconst a = 1\nconst b = 2\n```', '```ts\nconst a = 1\nconst b = 3\n```')
    ).toEqual(['code same:const a = 1|del:const b = 2|add:const b = 3'])
  })

  it('pairs code blocks inside a larger change', () => {
    expect(
      summary(
        '1. Old step\n\n```sql\ncreate table t (\n  a int\n);\n```',
        '1. New step\n2. Extra step\n\n```sql\ncreate table t (\n  a int,\n  b text\n);\n```'
      )
    ).toEqual([
      'del Old step',
      'add New step',
      'add Extra step',
      'code same:create table t (|del:  a int|add:  a int,|add:  b text|same:);'
    ])
  })

  it('reports nothing changed for identical rounds even when block ids differ', () => {
    const base = blocks('# Plan\n\nOne')
    const head = blocks('# Plan\n\nOne').map((block) => ({ ...block, id: `x${block.id}` }))
    expect(diffBlocks(base, head).every((entry) => entry.op === 'same')).toBe(true)
  })
})

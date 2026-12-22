// Inline Markdown for plans: bold, italic, strike, code spans and http(s) links. Raw HTML stays text.
import type { UltraplanSpan } from '#shared/file-preview/ultraplan-contract'

type Marks = Omit<UltraplanSpan, 'text'>

export function safeHref(url: string): string | undefined {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined
  } catch {
    return undefined
  }
}

function sameMarks(a: Marks, b: Marks): boolean {
  return a.b === b.b && a.i === b.i && a.s === b.s && a.code === b.code && a.href === b.href
}

function push(out: UltraplanSpan[], text: string, marks: Marks): void {
  if (!text) {
    return
  }
  const last = out.at(-1)
  if (last && sameMarks(last, marks)) {
    last.text += text
    return
  }
  out.push({ text, ...marks })
}

const ESCAPABLE = /[\\`*_{}[\]()#+\-.!|~<>]/

function closing(source: string, delimiter: string, from: number): number {
  let index = source.indexOf(delimiter, from)
  while (index !== -1 && source[index - 1] === '\\') {
    index = source.indexOf(delimiter, index + 1)
  }
  return index
}

export function parseInline(source: string, marks: Marks = {}): UltraplanSpan[] {
  const out: UltraplanSpan[] = []
  let buffer = ''
  const flush = () => {
    push(out, buffer, marks)
    buffer = ''
  }
  const nest = (inner: string, extra: Marks) => {
    flush()
    for (const { text, ...spanMarks } of parseInline(inner, { ...marks, ...extra })) {
      push(out, text, spanMarks)
    }
  }
  let i = 0
  while (i < source.length) {
    const char = source[i]
    if (char === '\\' && i + 1 < source.length && ESCAPABLE.test(source[i + 1])) {
      buffer += source[i + 1]
      i += 2
      continue
    }
    if (char === '`') {
      let run = 1
      while (source[i + run] === '`') {
        run++
      }
      const fence = '`'.repeat(run)
      const end = source.indexOf(fence, i + run)
      if (end !== -1 && source[end + run] !== '`') {
        let inner = source.slice(i + run, end)
        if (inner.length > 2 && inner.startsWith(' ') && inner.endsWith(' ')) {
          inner = inner.slice(1, -1)
        }
        flush()
        push(out, inner, { ...marks, code: true })
        i = end + run
        continue
      }
      buffer += fence
      i += run
      continue
    }
    if (char === '[' && !marks.href) {
      const match = /^\[([^\]\n]+)\]\(\s*<?([^\s)>]+)>?(?:\s+"[^"]*")?\s*\)/.exec(source.slice(i))
      if (match) {
        const href = safeHref(match[2])
        nest(match[1], href ? { href } : {})
        i += match[0].length
        continue
      }
    }
    if (source.startsWith('**', i) || source.startsWith('__', i)) {
      const delimiter = source.slice(i, i + 2)
      const end = closing(source, delimiter, i + 2)
      // As with a single `_`, underscores inside a word such as MY__VAR__NAME are literal.
      const inWord =
        char === '_' && (/\w/.test(source[i - 1] ?? '') || /\w/.test(source[end + 2] ?? ''))
      if (end > i + 2 && !inWord && !/\s/.test(source[i + 2])) {
        nest(source.slice(i + 2, end), { b: true })
        i = end + 2
        continue
      }
    }
    if (source.startsWith('~~', i)) {
      const end = closing(source, '~~', i + 2)
      if (end > i + 2) {
        nest(source.slice(i + 2, end), { s: true })
        i = end + 2
        continue
      }
    }
    if (
      (char === '*' || (char === '_' && !/\w/.test(source[i - 1] ?? ''))) &&
      source[i + 1] !== undefined &&
      !/\s/.test(source[i + 1]) &&
      source[i + 1] !== char
    ) {
      let end = closing(source, char, i + 1)
      while (
        end !== -1 &&
        (source[end + 1] === char ||
          /\s/.test(source[end - 1]) ||
          (char === '_' && /\w/.test(source[end + 1] ?? '')))
      ) {
        end = closing(source, char, end + 1)
      }
      if (end > i + 1) {
        nest(source.slice(i + 1, end), { i: true })
        i = end + 1
        continue
      }
    }
    buffer += char
    i++
  }
  flush()
  return out
}

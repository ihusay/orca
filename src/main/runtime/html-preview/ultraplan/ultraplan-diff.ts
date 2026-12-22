// Line diff between two rounds of one plan: each block is one line, and code blocks diff by line.
import { diffArrays, diffLines } from 'diff'
import {
  ULTRAPLAN_REVIEW_ID,
  type UltraplanBlock,
  type UltraplanDocument
} from '../../../../shared/file-preview/ultraplan-contract'
import { seriesOf } from './ultraplan-versions'
import { UltraplanError, type UltraplanLocation, type UltraplanStore } from './ultraplan-store'

export type UltraplanDiffOp = 'same' | 'add' | 'del'

export type UltraplanDiffEntry =
  | { op: UltraplanDiffOp; block: UltraplanBlock }
  | { op: 'code'; block: UltraplanBlock; lines: { op: UltraplanDiffOp; text: string }[] }

export type UltraplanDiffSide = { reviewId: string; title: string; createdAt: string }

export type UltraplanDiff = {
  base: UltraplanDiffSide
  head: UltraplanDiffSide
  added: number
  removed: number
  entries: UltraplanDiffEntry[]
}

/** A block's content without its id, so equal text in two rounds compares equal. */
function blockKey(block: UltraplanBlock): string {
  const { id: _id, ...content } = block
  return JSON.stringify(content)
}

function codeLines(base: string, head: string): { op: UltraplanDiffOp; text: string }[] {
  const lines: { op: UltraplanDiffOp; text: string }[] = []
  for (const part of diffLines(base, head)) {
    const op: UltraplanDiffOp = part.added ? 'add' : part.removed ? 'del' : 'same'
    const text = part.value.endsWith('\n') ? part.value.slice(0, -1) : part.value
    for (const line of text.split('\n')) {
      lines.push({ op, text: line })
    }
  }
  return lines
}

/** Removed then added blocks of one change; their code blocks pair in order and diff by line. */
function changeEntries(removed: UltraplanBlock[], added: UltraplanBlock[]): UltraplanDiffEntry[] {
  const oldCode = removed.filter((block) => block.type === 'code')
  const newCode = added.filter((block) => block.type === 'code')
  const pairs = Math.min(oldCode.length, newCode.length)
  const paired = new Map<UltraplanBlock, UltraplanBlock>()
  for (let i = 0; i < pairs; i++) {
    paired.set(newCode[i], oldCode[i])
  }
  const skipped = new Set<UltraplanBlock>(oldCode.slice(0, pairs))
  const entries: UltraplanDiffEntry[] = removed
    .filter((block) => !skipped.has(block))
    .map((block) => ({ op: 'del', block }))
  for (const block of added) {
    const old = paired.get(block)
    if (old?.type === 'code' && block.type === 'code') {
      entries.push({ op: 'code', block, lines: codeLines(old.text, block.text) })
    } else {
      entries.push({ op: 'add', block })
    }
  }
  return entries
}

/** Diff the blocks of `base` (older) into `head` (newer), git style: removals before additions. */
export function diffBlocks(base: UltraplanBlock[], head: UltraplanBlock[]): UltraplanDiffEntry[] {
  const parts = diffArrays(base.map(blockKey), head.map(blockKey))
  const entries: UltraplanDiffEntry[] = []
  let b = 0
  let h = 0
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    const count = part.count ?? part.value.length
    if (!part.added && !part.removed) {
      for (let k = 0; k < count; k++) {
        entries.push({ op: 'same', block: head[h++] })
        b++
      }
      continue
    }
    const removed = part.removed ? base.slice(b, (b += count)) : []
    const next = parts[i + 1]
    let added: UltraplanBlock[] = []
    if (part.added) {
      added = head.slice(h, (h += count))
    } else if (next?.added) {
      const nextCount = next.count ?? next.value.length
      added = head.slice(h, (h += nextCount))
      i++
    }
    entries.push(...changeEntries(removed, added))
  }
  return entries
}

function side(document: UltraplanDocument): UltraplanDiffSide {
  return { reviewId: document.reviewId, title: document.title, createdAt: document.createdAt }
}

function isOlder(a: UltraplanDocument, b: UltraplanDocument): boolean {
  return (
    a.createdAt.localeCompare(b.createdAt) < 0 ||
    (a.createdAt === b.createdAt && a.reviewId < b.reviewId)
  )
}

/** Compare two rounds of the same plan, older to newer, whichever one the reader is viewing. */
export function diffRounds(one: UltraplanDocument, other: UltraplanDocument): UltraplanDiff {
  if (seriesOf(one) !== seriesOf(other)) {
    throw new UltraplanError(404, 'That version is not part of this plan.')
  }
  const [base, head] = isOlder(other, one) ? [other, one] : [one, other]
  const entries = diffBlocks(base.blocks, head.blocks)
  let added = 0
  let removed = 0
  const count = (op: UltraplanDiffOp): void => {
    if (op === 'add') {
      added++
    } else if (op === 'del') {
      removed++
    }
  }
  for (const entry of entries) {
    if (entry.op === 'code') {
      entry.lines.forEach((line) => count(line.op))
    } else {
      count(entry.op)
    }
  }
  return { base: side(base), head: side(head), added, removed, entries }
}

/** Serve GET `diff?against=<review id>` for a round in the same session folder. */
export async function diffAgainst(
  store: UltraplanStore,
  location: UltraplanLocation,
  against: string
): Promise<UltraplanDiff> {
  if (!ULTRAPLAN_REVIEW_ID.test(against) || !store.isLocation(location.folder, against)) {
    throw new UltraplanError(400, 'Invalid version to compare.')
  }
  const [current, other] = await Promise.all([
    store.read(location),
    store.read({ folder: location.folder, reviewId: against })
  ])
  return diffRounds(current, other)
}

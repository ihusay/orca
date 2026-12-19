import { describe, expect, it } from 'vitest'
import { slotExceptionsFor, titleRowSlot, type SlotLineSignal } from './worktree-card-slot-signal'
import {
  fromLineageSlotRecord,
  mergeRecord,
  toLineageSlotRecord
} from './worktree-card-slot-summary'

const limited: SlotLineSignal = { kind: 'failed', at: 1, limited: true }
const failed: SlotLineSignal = { kind: 'failed', at: 1, limited: false }
const idle: SlotLineSignal = { kind: 'idle', at: 1 }

const failure = (lines: SlotLineSignal[]) => slotExceptionsFor(lines)[0]

describe('a usage limit on a workspace card', () => {
  it('shows only when every failure is one', () => {
    expect(failure([limited, idle])).toEqual({ kind: 'failed', limited: true })
    expect(failure([limited, failed])).toEqual({ kind: 'failed', limited: false })
  })

  it('gives way to a real failure in the card or a collapsed child', () => {
    const merge = (lines: SlotLineSignal[], child: SlotLineSignal[]) => {
      const slot = titleRowSlot({
        offline: false,
        lines,
        collapsedLineage: slotExceptionsFor(child),
        workspaceUnread: null,
        ownLinesShown: false,
        lastActivityAt: null
      })
      return slot.kind === 'status' ? slot.exceptions[0] : null
    }
    expect(merge([limited], [limited])).toEqual({ kind: 'failed', limited: true })
    expect(merge([limited], [failed])).toEqual({ kind: 'failed', limited: false })
    expect(merge([failed], [limited])).toEqual({ kind: 'failed', limited: false })
  })

  it('survives the rollup of several children', () => {
    const rollUp = (...children: SlotLineSignal[][]) => {
      const record = toLineageSlotRecord([])
      for (const child of children) {
        mergeRecord(record, toLineageSlotRecord(slotExceptionsFor(child)))
      }
      return fromLineageSlotRecord(record)[0]
    }
    expect(rollUp([idle], [limited])).toEqual({ kind: 'failed', limited: true })
    expect(rollUp([limited], [failed])).toEqual({ kind: 'failed', limited: false })
  })
})

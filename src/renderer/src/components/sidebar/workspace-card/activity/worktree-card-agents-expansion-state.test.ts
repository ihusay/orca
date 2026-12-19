// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
import { act } from 'react'
import { beforeEach, expect, it } from 'vitest'
import {
  clearWorktreeAgentExpansionStateForTests,
  syncSelectedWorktreeAutoExpand,
  useWorktreeAgentExpansionState
} from './worktree-card-agents-expansion-state'

beforeEach(clearWorktreeAgentExpansionStateForTests)

const card = (id: string) => renderHook(() => useWorktreeAgentExpansionState(id, 'local')).result
const select = (id: string | null) => act(() => syncSelectedWorktreeAutoExpand(id, 'local'))

it('unfolds the selected workspace and folds it again on leaving', () => {
  const a = card('a')
  select('a')
  expect(a.current.compactRootListExpanded).toBe(true)
  select('b')
  expect(a.current.compactRootListExpanded).toBe(false)
})

it('leaves a list the person toggled as they left it', () => {
  const [a, b] = [card('a'), card('b')]
  select('a')
  act(() => a.current.toggleCompactRootList())
  select('a')
  expect(a.current.compactRootListExpanded).toBe(false)

  act(() => b.current.toggleCompactRootList())
  select('b')
  select(null)
  expect(b.current.compactRootListExpanded).toBe(true)
})

import { expect, it, vi } from 'vitest'
import {
  AUTO_REPO_COLORS,
  DEFAULT_REPO_BADGE_COLOR
} from '#shared/repository/appearance/repo-badge-color'
import { resolveWorktreePillColor } from './WorktreePill'

vi.mock('react-native', () => ({
  StyleSheet: { create: (styles: unknown) => styles, hairlineWidth: 1 },
  Platform: { OS: 'ios', select: (options: { ios?: unknown }) => options.ios },
  Text: 'Text',
  View: 'View'
}))

it('uses the color picked for the project', () => {
  expect(resolveWorktreePillColor('#EF4444', 'orca')).toBe('#ef4444')
})

it('gives a project without one a steady color of its own, never the neutral gray', () => {
  const seeds = ['orca', 'dora', 'helios', 'pharos', '豆包', '']
  for (const seed of seeds) {
    const color = resolveWorktreePillColor(undefined, seed)
    expect(AUTO_REPO_COLORS).toContain(color)
    expect(resolveWorktreePillColor(DEFAULT_REPO_BADGE_COLOR, seed)).toBe(color)
  }
  expect(
    new Set(seeds.map((seed) => resolveWorktreePillColor(undefined, seed))).size
  ).toBeGreaterThan(1)
})

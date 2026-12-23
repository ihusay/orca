// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { usageFill } from './usage-health-tone'
import { DetailMetric } from './usage-roster-metrics'

afterEach(cleanup)

function renderFill(usedPercent: number, blocked = false): string {
  const { container } = render(
    <DetailMetric
      section={{
        label: 'wk',
        window: { usedPercent, windowMinutes: 10_080, resetsAt: null, resetDescription: null }
      }}
      label="wk"
      display="remaining"
      read={() => ''}
      blocked={blocked}
    />
  )
  return container.querySelector('[data-usage-bar] > span')?.className ?? ''
}

it.each([
  [59, 'bg-muted-foreground/40'],
  [60, 'bg-yellow-600'],
  [79, 'bg-yellow-600'],
  [80, 'bg-red-500']
])('colors a roster bar at %i%% used by consumption', (usedPercent, expected) => {
  expect(renderFill(usedPercent)).toContain(expected)
})

it('keeps a window blocked by a spent limit grey', () => {
  expect(renderFill(85, true)).toContain('bg-muted-foreground/40')
})

it('keeps healthy usage green in provider details', () => {
  expect(usageFill(59, 'remaining', 'health')?.className).toContain('bg-emerald-600')
})

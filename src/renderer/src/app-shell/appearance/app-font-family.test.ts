import { describe, expect, it } from 'vitest'
import { buildAppFontFamily, buildCustomAppFontFamily } from './app-font-family'

describe('buildAppFontFamily', () => {
  it('leaves a keyword bare and lists each fallback the setting does not name', () => {
    expect(buildAppFontFamily('')).toBe(
      '"Microsoft YaHei", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    )
    expect(buildAppFontFamily('Geist')).toBe(
      '"Microsoft YaHei", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    )
    expect(buildAppFontFamily('segoe ui')).toBe(
      '"segoe ui", "Microsoft YaHei", "PingFang SC", -apple-system, BlinkMacSystemFont, sans-serif'
    )
    expect(buildAppFontFamily('system-ui')).toBe(
      'system-ui, "Microsoft YaHei", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    )
    expect(buildCustomAppFontFamily('Geist')).toBe(
      '"Geist", "Microsoft YaHei", "PingFang SC", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    )
  })
})

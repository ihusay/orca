import { DEFAULT_APP_FONT_FAMILY } from '../../../../shared/app-lifecycle/appearance/app-font-family'
import { fontFamilyListBuilder } from '../../../../shared/styles/font-family-list'

const APP_FONT_FALLBACKS = [
  'Microsoft YaHei',
  'PingFang SC',
  '-apple-system',
  'BlinkMacSystemFont',
  'Segoe UI',
  'sans-serif'
] as const

export const buildCustomAppFontFamily = fontFamilyListBuilder(APP_FONT_FALLBACKS)

// Existing profiles store the bundled face name even when no custom font was chosen.
export function buildAppFontFamily(fontFamily: string | null | undefined): string {
  const family = fontFamily?.trim() ?? ''
  return !family || family.toLowerCase() === DEFAULT_APP_FONT_FAMILY.toLowerCase()
    ? buildCustomAppFontFamily('')
    : buildCustomAppFontFamily(family)
}

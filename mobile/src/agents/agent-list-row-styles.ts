import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet } from '../theme/themed-styles'

export const stylesSheet = themedStyleSheet((colors) => ({
  text: { flex: 1, minWidth: 0, paddingTop: 9, paddingBottom: 10, paddingRight: 14, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  statusLone: { alignSelf: 'center', marginTop: 0 },
  // Opaque so swipe actions stay hidden behind the row; the press wash layers over it.
  row: { backgroundColor: colors.sheetGroup },
  title: { ...type.rowTitle, flex: 1, minWidth: 0, fontWeight: '500', color: colors.textPrimary },
  titleUnread: { fontWeight: '600' },
  time: { ...type.meta, flexShrink: 0, color: colors.textMuted },
  preview: { ...type.rowSubtitle, color: colors.textSecondary },
  stateNeedsYou: { color: colors.agentQuestionText, fontWeight: '600' },
  stateFailed: { color: colors.statusRed, fontWeight: '600' },
  stateLimited: { color: colors.agentQuestionText, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  place: { ...type.meta, flexShrink: 1, minWidth: 0, color: colors.textMuted },
  trailing: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    gap: 8,
    marginLeft: 'auto'
  },
  workers: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  workersLabel: { ...type.meta, fontWeight: '500', color: colors.textSecondary }
}))

import { radii, spacing, typography } from '../../../theme/mobile-theme'
import { themedStyleSheet } from '../../../theme/themed-styles'

const TOUCH_TARGET = 44

export const quickQuestionStylesSheet = themedStyleSheet((colors) => ({
  strip: { flexDirection: 'row', alignItems: 'center' },
  stripLine: { flex: 1 },
  stripTitle: { color: colors.textPrimary, fontWeight: '600' },
  pressed: { backgroundColor: colors.translucentFill },
  disabled: { opacity: 0.5 },
  list: { flexGrow: 0 },
  listContent: {
    gap: spacing.lg,
    paddingVertical: spacing.sm
  },
  entry: { gap: spacing.sm },
  bubble: {
    alignSelf: 'flex-end',
    maxWidth: '85%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.surface,
    backgroundColor: colors.translucentFill
  },
  question: { color: colors.textPrimary, fontSize: typography.bodySize },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  statusText: {
    flexShrink: 1,
    color: colors.textSecondary,
    fontSize: typography.bodySize
  },
  detail: { color: colors.textMuted, fontSize: typography.metaSize },
  actions: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    // The icon and label line up with the answer's text.
    marginHorizontal: -spacing.sm
  },
  action: {
    minHeight: TOUCH_TARGET,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: radii.control
  },
  actionLabel: { color: colors.textPrimary, fontSize: typography.bodySize, fontWeight: '500' },
  notice: {
    color: colors.textMuted,
    fontSize: typography.metaSize
  }
}))

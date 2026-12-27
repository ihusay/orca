import { memo } from 'react'
import { Pressable, Text, View } from 'react-native'
import type { AgentChildRowModel } from '#shared/agent-status/presentation/agent-child-row-model'
import { agentStatusGlyph } from '../../agents/agent-row-glyph'
import { AgentSpinner } from '../../agents/presentation/AgentSpinner'
import { LIST_LEADING_SLOT } from '../../components/list/ListRow'
import { LINEAGE_STEP, LineageRail } from '../../home/list-style/LineageRail'
import { useSharedNow } from '../../hooks/use-now'
import { useMobileTranslation } from '../../i18n/use-mobile-translation'
import { spacing, type } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { agentStateLabel } from '../../worktree/agent-lineage/agent-row-display'
import { mobileAgentChildRowText } from '../../worktree/agent-lineage/mobile-agent-child-row-text'
import { areStructurallyEqual } from '../../worktree/catalog/structural-equality'
import type { HostRowGround } from './host-workspace-header'

/** A sub-agent inside a session's conversation: it has no pane, so a tap opens that session. */
export const HostEmbeddedAgentRow = memo(function HostEmbeddedAgentRow(props: {
  childRow: AgentChildRowModel
  depth: number
  last: boolean
  passing: readonly number[]
  active: boolean
  ground: HostRowGround
  dimmed?: boolean
  disabled?: boolean
  onPress: () => void
}) {
  const { childRow, depth } = props
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const { lead, trail } = mobileAgentChildRowText(childRow, useSharedNow(30_000), t)
  return (
    <View style={{ backgroundColor: props.active ? colors.bgPanel : colors[props.ground] }}>
      {props.passing.map((line) => (
        <LineageRail key={line} depth={line} fades={false} />
      ))}
      <LineageRail depth={depth} fades={props.last} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={[lead, trail, agentStateLabel(childRow.displayState, t)]
          .filter(Boolean)
          .join(', ')}
        disabled={props.disabled}
        onPress={props.onPress}
        style={({ pressed }) => [
          styles.row,
          { paddingLeft: spacing.lg + depth * LINEAGE_STEP },
          props.dimmed && styles.dimmed,
          pressed && styles.pressed
        ]}
      >
        <View style={styles.lane}>
          <AgentSpinner status={agentStatusGlyph(childRow.displayState)} />
        </View>
        <Text style={styles.text} numberOfLines={1}>
          {lead}
          {trail ? <Text style={styles.trail}>{` · ${trail}`}</Text> : null}
        </Text>
      </Pressable>
    </View>
  )
}, areStructurallyEqual)

const stylesSheet = themedStyleSheet((colors) => ({
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingRight: spacing.lg
  },
  pressed: { backgroundColor: colors.translucentFill },
  dimmed: { opacity: 0.6 },
  lane: { width: LIST_LEADING_SLOT, alignItems: 'center' },
  text: { ...type.rowSubtitle, flex: 1, minWidth: 0, color: colors.textPrimary },
  trail: { color: colors.textMuted }
}))

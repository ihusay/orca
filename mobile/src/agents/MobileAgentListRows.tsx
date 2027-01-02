import { agentTurnHitUsageLimit } from '#shared/agent-status/lifecycle/agent-turn-usage-limit'
import { stylesSheet } from './agent-list-row-styles'
import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { MobileForkMarkedName } from '../session/fork/MobileForkMarkedName'
import { mobileForkAccessibleName } from '../session/fork/mobile-fork-marked-name'
import { Fragment, memo, useCallback, useState, type ReactNode } from 'react'
import { Alert, Platform, Pressable, Text, View } from 'react-native'
import { mobileAgentHostKey } from './mobile-agent-host-context'
import { useMobileAgentTypeLabel } from './use-mobile-tui-agent-label'
import { unreadTone } from '#shared/agent-status/presentation/unread-tone'
import { AgentAgedPressable, AgentRelativeTime } from './presentation/AgentRelativeTime'
import { AgentSpinner } from './presentation/AgentSpinner'
import { agentRowSwipeActions, type AgentListRowHandlers } from './agent-row-swipe-actions'
import { agentStatusGlyph } from './agent-row-glyph'
import { agentRowSlot, agentRowSlotWord } from './agent-row-slot'
import { spokenPullRequest } from '../source-control/review/pull-request/checks/pr-checks-presentation'
import { UnreadDot, unreadToneColor } from './presentation/UnreadDot'
import { MobileAgentIcon } from '../components/icons/MobileAgentIcon'
import { MobileBotAvatar } from '../bots/avatars/MobileBotAvatar'
import { mobileBotAvatarSource } from '../bots/host-bot-row-facts'
import { hostBotsKey } from '../bots/core/host-bots-read'
import { RowBoundary } from '../components/feedback/RowBoundary'
import { LitRow } from '../components/list/LitRow'
import { PressWash } from '../components/list/PressWash'
import { SwipeFullActions } from '../components/list/SwipeFullActions'
import { SwipeRowActions } from '../components/list/SwipeRowActions'
import { HOME_ROW_TEXT_INSET, homeListStylesSheet } from '../home/home-list-styles'
import { useIsBeside } from '../navigation/open-beside'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { triggerMediumImpact } from '../platform/haptics/haptics'
import { spacing } from '../theme/mobile-theme'
import { useThemedStyles } from '../theme/themed-styles'
import { useTitleLine } from '../theme/use-title-line'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import type { HostProfile } from '../host-catalog/host-profile'
import { useHostDisplay } from '../host-descriptors/use-host-display'
import { agentStateLabel } from '../worktree/agent-lineage/agent-row-display'
import {
  isDisclosureOpen,
  toggleDisclosure
} from '../worktree/agent-lineage/agent-child-disclosure'
import { agentWorkersDisclosureKey } from './agent-list-window'
import { areStructurallyEqual } from '../worktree/catalog/structural-equality'
import type { AgentListSection } from './agent-list-model'
import { agentRowShownAt, agentStatusGroup, type AgentListRow } from './agent-list-rows'
import { ThreadPlaceGlyph } from './threads/ThreadPlaceGlyph'
import { spokenThreadMark, threadMark } from './threads/thread-mark'
import { threadSwipeActions } from './threads/thread-row-actions'
import {
  MobileAgentSimpleRowContent,
  simpleSessionLines,
  type FeedRowLead
} from './MobileAgentSimpleRowContent'
import { workerCountLabel, workerFailedLabel } from './worker-count-label'
import { finishWaitsForCrew } from '#shared/agent-status/presentation/worker-crew'
import { agentListPreview } from './agent-list-row-text'
import { markdownPreviewLine } from '../components/markdown/parsing/markdown-preview-line'

export const WORKER_INDENT = 22
const TOGGLE_HIT_SLOP = { top: 10, bottom: 10, left: 12, right: 12 } as const

const workersKey = (row: AgentListRow) => agentWorkersDisclosureKey(row.key)
type ShownRow = { row: AgentListRow; key: string; workersOpen?: boolean; top?: boolean }

export type { AgentListRowHandlers } from './agent-row-swipe-actions'

/** One inset group of agent rows, with each coordinator's workers: Feed's Active strip. */
export function MobileAgentListRows(props: {
  handlers: AgentListRowHandlers
  rows: readonly AgentListRow[]
  footer: AgentListSection['footer']
  nameDesktop: boolean
  hosts: readonly HostProfile[]
  /** Stored rows draw no state, so their dots fade in when the live read lands (Feed's Active). */
  staleStateEmpty?: boolean
  /** Each top-level row's drawn height, by row key; workers shown under it are not included. */
  onRowLayout?: (key: string, height: number) => void
}) {
  const { onRowLayout } = props
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  // Disclosures live in a module cache so they survive remounts; this only redraws after a toggle.
  const [, setRevision] = useState(0)
  const toggle = useCallback((key: string) => {
    toggleDisclosure(key)
    setRevision((revision) => revision + 1)
  }, [])
  const hostById = new Map(props.hosts.map((host) => [host.id, host]))
  const withWorkers = (rows: readonly AgentListRow[], prefix: string) =>
    rows.flatMap((row): ShownRow[] => {
      const key = `${prefix}${row.key}`
      const workersOpen = row.workers.length > 0 ? isDisclosureOpen(workersKey(row)) : undefined
      const workers = workersOpen
        ? row.workers.map((worker) => ({ row: worker, key: `${key}>${worker.key}` }))
        : []
      return [{ row, key, workersOpen, top: true }, ...workers]
    })
  const renderRows = (items: readonly ShownRow[], separateFirst: boolean) =>
    items.map((item, index) => (
      <Fragment key={item.key}>
        {index > 0 || separateFirst ? (
          <View
            style={[
              homeListStyles.separator,
              { marginLeft: HOME_ROW_TEXT_INSET + item.row.depth * WORKER_INDENT }
            ]}
          />
        ) : null}
        <View
          onLayout={
            onRowLayout && item.top
              ? (event) => onRowLayout(item.row.key, event.nativeEvent.layout.height)
              : undefined
          }
        >
          <MobileAgentListRow
            row={item.row}
            host={hostById.get(item.row.hostId) ?? null}
            footer={props.footer}
            nameDesktop={props.nameDesktop}
            workersOpen={item.workersOpen}
            onToggleWorkers={toggle}
            handlers={props.handlers}
            staleStateEmpty={props.staleStateEmpty}
          />
        </View>
      </Fragment>
    ))
  return <View style={homeListStyles.group}>{renderRows(withWorkers(props.rows, ''), false)}</View>
}

type AgentListRowProps = {
  handlers: AgentListRowHandlers
  row: AgentListRow
  host: HostProfile | null
  footer: AgentListSection['footer']
  nameDesktop: boolean
  /** Undefined when the row has no workers to show. */
  workersOpen?: boolean
  onToggleWorkers: (key: string) => void
  staleStateEmpty?: boolean
  /** Matches the enclosing FlatList keyExtractor so off-screen working indicators pause. */
  visibilityKey?: string
  /** The one-line rows Sessions shares with Workspaces. */
  simple?: boolean
  /** On Feed a Simple row says which project it works in, led by this name. */
  feedLead?: FeedRowLead
  /** On Threads, what the heading above already names. */
  headed?: Readonly<{ project: boolean; computer: boolean }>
  repoColor?: string
}

// Each refresh rebuilds every row; compare by value so only changed rows redraw. No clock: only the ages tick.
export const MobileAgentListRow = memo(function MobileAgentListRow(props: AgentListRowProps) {
  return (
    <RowBoundary of={[props.row]}>
      <AgentListRowContent {...props} />
    </RowBoundary>
  )
}, areStructurallyEqual)

function AgentListRowContent(props: AgentListRowProps) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const homeListStyles = useThemedStyles(homeListStylesSheet)
  const styles = useThemedStyles(stylesSheet)
  const titleLine = useTitleLine()
  const { row } = props
  const { agent } = row.entry
  const desktop = useHostDisplay(props.host).title
  const { title } = row
  const group = row.stale ? null : agentStatusGroup(row.dotState)
  const preview = agentListPreview(agent, group, title)
  const needsYou = group === 'needs-you'
  const needsYouWord = t('agents.sections.needsYou', 'Needs you')
  // A waiting agent's icon already says it needs you, so the line shows its ask; the word only fills an empty line.
  const limited = row.dotState === 'failed' && agentTurnHitUsageLimit(agent.mainAgent?.failure)
  const stateWord = limited
    ? t('agents.sections.limited', 'Limited')
    : group === 'failed'
      ? agentStateLabel(row.dotState, t)
      : needsYou && !preview
        ? needsYouWord
        : ''
  const slot = props.simple && props.feedLead === undefined ? agentRowSlot(row) : undefined
  const slotWord = slot ? agentRowSlotWord(slot, t, colors) : null
  const glyph = agentStatusGlyph(row.dotState)
  const mark = threadMark(row, slot)
  const spokenState =
    row.dotState === 'monitoring' || slot === 'working'
      ? agentStateLabel(row.dotState, t)
      : needsYou
        ? needsYouWord
        : (slotWord?.text ?? stateWord)
  // Where a Threads row runs: its project, then its host, and that host's computer when several are listed.
  const { executionHost, repo } = row.entry
  const agentHost = mobileAgentHostKey(row.hostId, executionHost?.id)
  const agentTypeLabel = useMobileAgentTypeLabel(agent.agentType, agentHost)
  const origins =
    slot && row.depth === 0 && !row.entry.bot
      ? [
          props.headed?.project ? null : repo || row.entry.workspaceName,
          executionHost?.label,
          !props.headed?.computer && (props.nameDesktop || !executionHost) ? desktop : null
        ].filter(Boolean)
      : undefined
  // With both named above, its workspace says where it is.
  const origin = origins && (origins.join(' · ') || row.entry.workspaceName)
  const spokenTitle = (origins && markdownPreviewLine(title)) || title
  const place = [
    props.footer === 'agent' ? agentTypeLabel : row.entry.workspaceName,
    ...(origins ?? [executionHost?.label, props.nameDesktop ? desktop : null])
  ]
    // A workspace can go by its project's name.
    .filter((name, at, names) => name && names.indexOf(name) === at)
    .join(' · ')
  const workerCount = row.workers.length
  const crew = row.stale ? undefined : agent.crew
  const workersLabel = crew
    ? [workerCountLabel(crew, t), workerFailedLabel(crew, t)].filter(Boolean).join(' · ')
    : workerCount === 1
      ? t('agents.list.workers_one', '{{count}} worker', { count: workerCount })
      : t('agents.list.workers_other', '{{count}} workers', { count: workerCount })
  // The row is one accessibility element, so screen readers reach the workers toggle through it.
  const workersAction =
    props.workersOpen === undefined
      ? null
      : {
          name: 'toggleWorkers',
          label: props.workersOpen
            ? t('agents.list.hideWorkers', 'Hide {{workers}}', { workers: workersLabel })
            : t('agents.list.showWorkers', 'Show {{workers}}', { workers: workersLabel })
        }
  const longPress = () => {
    triggerMediumImpact()
    props.handlers.onLongPress(row, slot !== undefined)
  }
  const open = () => {
    if (row.offline) {
      Alert.alert(
        t('agents.list.offlineTitle', '{{desktop}} is offline', { desktop }),
        t('agents.list.offlineMessage', 'Reconnect it to open this agent.')
      )
      return
    }
    props.handlers.onOpen(row)
  }
  const actionsLabel = t('agents.list.actions', 'Actions for {{title}}', { title: spokenTitle })
  const unread = row.unread === true
  const beside = useIsBeside(props.host?.id, row.entry.worktreeId, agent.paneKey)
  const computer = props.nameDesktop ? desktop : null
  // A Simple row with nothing under its name centres it; the state dot follows.
  const lines = props.simple
    ? simpleSessionLines(row, props.footer, computer, props.feedLead, origin)
    : null
  const lone = !!lines && props.workersOpen === undefined && !crew && !lines.detail && !lines.place
  const tone =
    unread && !row.stale && !finishWaitsForCrew(row.dotState, crew)
      ? unreadTone(row.dotState, limited)
      : null
  // A finish's own icon says unread; a stopped or unconfirmed one has no unread form.
  const showUnreadDot = tone === 'done' && row.dotState !== 'done'
  // Idle says nothing new; on Threads neither does an agent out of contact.
  const quiet =
    !unread && (row.dotState === 'idle' || (slot !== undefined && row.dotState === 'unverifiable'))
  return (
    <RowSwipe row={row} handlers={props.handlers} threads={slot !== undefined}>
      {(guardPress, dragged) => {
        const rowContent = (
          <>
            <View
              style={[
                homeListStyles.status,
                titleLine,
                row.stale && homeListStyles.rowDisabled,
                lone && styles.statusLone
              ]}
              accessible={false}
              aria-hidden
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {mark ? (
                <ThreadPlaceGlyph mark={mark} />
              ) : (
                <AgentSpinner
                  status={row.stale && props.staleStateEmpty ? null : glyph}
                  finish={unread ? 'unread' : undefined}
                  limited={limited}
                  visibilityKey={props.visibilityKey}
                  largeQuestion
                />
              )}
            </View>
            {props.simple ? (
              <MobileAgentSimpleRowContent
                row={row}
                footer={props.footer}
                workersOpen={props.workersOpen}
                onToggleWorkers={guardPress(() => props.onToggleWorkers(workersKey(row)))}
                computer={computer}
                feedLead={props.feedLead}
                slot={slot}
                origin={origin}
                repoColor={props.repoColor}
                quiet={quiet}
              />
            ) : (
              <View
                // Reconnecting can flatten the parent before Android finishes preallocating it (RN #60018).
                collapsable={Platform.OS !== 'android'}
                style={[styles.text, row.stale && homeListStyles.rowDisabled]}
              >
                <View style={styles.titleLine}>
                  <Text
                    style={[
                      styles.title,
                      quiet && { color: colors.textMuted },
                      tone !== null && styles.titleUnread,
                      tone && { color: unreadToneColor(colors, tone) }
                    ]}
                    numberOfLines={1}
                  >
                    {row.forked ? <MobileForkMarkedName name={title} /> : title}
                  </Text>
                  {row.timeAt > 0 ? (
                    <AgentRelativeTime at={row.timeAt} style={styles.time} />
                  ) : null}
                </View>
                {stateWord || preview ? (
                  <Text style={styles.preview} numberOfLines={1}>
                    {stateWord ? (
                      <Text
                        style={
                          limited
                            ? styles.stateLimited
                            : row.dotState === 'failed'
                              ? styles.stateFailed
                              : needsYou
                                ? styles.stateNeedsYou
                                : undefined
                        }
                      >
                        {stateWord}
                      </Text>
                    ) : null}
                    {stateWord && preview ? ' · ' : ''}
                    {preview}
                  </Text>
                ) : null}
                <View style={styles.footer}>
                  {row.entry.bot && props.footer === 'workspace' ? (
                    <MobileBotAvatar
                      avatar={mobileBotAvatarSource(
                        row.entry.bot,
                        hostBotsKey(row.hostId, row.entry.executionHost?.id)
                      )}
                      size={13}
                    />
                  ) : agent.agentType ? (
                    <MobileAgentIcon agentId={agent.agentType} hostId={agentHost} size={13} />
                  ) : null}
                  <Text style={styles.place} numberOfLines={1}>
                    {place}
                  </Text>
                  <View style={styles.trailing}>
                    {showUnreadDot ? <UnreadDot /> : null}
                    {props.workersOpen !== undefined ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ expanded: props.workersOpen }}
                        hitSlop={TOGGLE_HIT_SLOP}
                        style={styles.workers}
                        onPress={(event) => {
                          event.stopPropagation()
                          guardPress(() => props.onToggleWorkers(workersKey(row)))()
                        }}
                      >
                        <Text style={styles.workersLabel} numberOfLines={1}>
                          {workersLabel}
                        </Text>
                        {props.workersOpen ? (
                          <ChevronDown size={13} color={colors.textSecondary} />
                        ) : (
                          <ChevronRight size={13} color={colors.textSecondary} />
                        )}
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </View>
            )}
          </>
        )
        return (
          <AgentAgedPressable
            accessibilityRole="button"
            at={
              slot === 'working' || slot === 'until' ? 0 : slot ? agentRowShownAt(row) : row.timeAt
            }
            snoozedUntil={mark === 'snoozed' ? row.thread?.until : undefined}
            spokenLabel={(age, until) => {
              const simple = props.feedLead ? null : lines
              const spokenPlace = simple?.worktreePill
                ? (origins ?? [executionHost?.label, props.nameDesktop ? desktop : null])
                    .filter(Boolean)
                    .join(' · ')
                : place
              const spokenDetail = simple?.detail ?? null
              const spokenPreview = preview && preview !== spokenDetail ? preview : null
              const name = simple ? simple.title : spokenTitle
              return [
                simple?.worktreePill ?? null,
                name && row.forked && (!simple || simple.chatTitle)
                  ? mobileForkAccessibleName(name, t)
                  : name,
                unread ? t('agents.list.unread', 'Unread') : null,
                slot && row.depth === 0 && row.entry.pullRequest
                  ? spokenPullRequest(row.entry.pullRequest, t)
                  : null,
                (mark ? spokenThreadMark(mark, until, t) : spokenState) || null,
                spokenDetail,
                spokenPreview,
                spokenPlace || null,
                age,
                workersAction || crew ? workersLabel : null
              ]
                .filter(Boolean)
                .join(', ')
            }}
            accessibilityState={
              props.workersOpen === undefined ? undefined : { expanded: props.workersOpen }
            }
            aria-current={beside || undefined}
            accessibilityActions={[
              { name: 'longpress', label: actionsLabel },
              ...(workersAction ? [workersAction] : [])
            ]}
            onAccessibilityAction={(event) => {
              if (event.nativeEvent.actionName === 'longpress') {
                longPress()
              } else if (event.nativeEvent.actionName === 'toggleWorkers') {
                props.onToggleWorkers(workersKey(row))
              }
            }}
            style={[
              homeListStyles.row,
              props.simple ? { backgroundColor: colors.groupedPage } : styles.row,
              row.depth > 0 && { paddingLeft: spacing.lg + row.depth * WORKER_INDENT }
            ]}
            onPress={guardPress(open)}
            onLongPress={longPress}
            delayLongPress={400}
          >
            {({ pressed }) => (
              <>
                {beside ? <LitRow onGroup={!props.simple} /> : null}
                {pressed && !dragged ? <PressWash /> : null}
                {rowContent}
              </>
            )}
          </AgentAgedPressable>
        )
      }}
    </RowSwipe>
  )
}

/** On Threads a thread's row swipes to Snooze and Done; every other row keeps Read and Clear. */
function RowSwipe(props: {
  row: AgentListRow
  handlers: AgentListRowHandlers
  threads: boolean
  children: (guardPress: (onPress: () => void) => () => void, dragged: boolean) => ReactNode
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const { row, handlers } = props
  const { leading, trailing } = agentRowSwipeActions(row, handlers, colors, t)
  const thread = props.threads && row.thread !== undefined
  const threadActions = thread ? threadSwipeActions(row, handlers.thread, colors, t) : []
  if (threadActions.length === 0) {
    return (
      <SwipeRowActions leading={leading} trailing={thread ? undefined : trailing} inMenu>
        {(guardPress) => props.children(guardPress, false)}
      </SwipeRowActions>
    )
  }
  return (
    <SwipeFullActions leading={row.place === 'open' ? leading : undefined} trailing={threadActions}>
      {props.children}
    </SwipeFullActions>
  )
}

import { agentTurnHitUsageLimit } from '#shared/agent-status/lifecycle/agent-turn-usage-limit'
import type { ReactElement } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react-native'
import { Platform, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { isRestartContinuationMessage } from '#shared/agent-session/lifecycle/stopping/agent-session-restart-continuation'
import { chatPaneKey, chatPaneKeySessionId } from '#shared/agent-session/view/chat-pane-address'
import { getAgentRowPrimaryText } from '#shared/agent-status/presentation/agent-row-primary-text'
import { BOT_HOME_NAME } from '#shared/bots/chats/bot-home-of'
import { formatMobileAgentTypeLabel } from './mobile-tui-agents'
import { unreadTone } from '#shared/agent-status/presentation/unread-tone'
import { MobileBotAvatar } from '../bots/avatars/MobileBotAvatar'
import { mobileBotAvatarSource } from '../bots/host-bot-row-facts'
import { hostBotsKey } from '../bots/core/host-bots-read'
import { MobileAgentIcon } from '../components/icons/MobileAgentIcon'
import { mobileAgentHostKey } from './mobile-agent-host-context'
import { useMobileTranslation } from '../i18n/use-mobile-translation'
import { SessionTitle } from '../home/list-style/SessionTitle'
import { MobileForkMarkedName } from '../session/fork/MobileForkMarkedName'
import { spacing, type } from '../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../theme/themed-styles'
import { useMobileColors } from '../theme/use-mobile-color-scheme'
import { RowPullRequest } from '../worktree/row-presentation/RowPullRequest'
import type { AgentListSection } from './agent-list-model'
import { agentRowShownAt, rowNeedsYou, type AgentListRow } from './agent-list-rows'
import { useSnoozeTime } from './threads/use-snooze-time'
import { agentRowSlotWord, type AgentRowSlot } from './agent-row-slot'
import { useAgentAge } from './presentation/AgentRelativeTime'
import { unreadToneColor } from './presentation/UnreadDot'
import { markdownPreviewLine } from '../components/markdown/parsing/markdown-preview-line'
import {
  flattenSingleLine,
  resolveSimpleChatLines
} from '../worktree/row-presentation/simple-row-chat-lines'
import { finishWaitsForCrew } from '#shared/agent-status/presentation/worker-crew'
import { workerCountLabel, workerFailedLabel } from './worker-count-label'
import { WorktreePill } from '../worktree/row-presentation/WorktreePill'

/** A Simple session row's text: the name with the agent's mark, then where and when, then its workers. */
export function MobileAgentSimpleRowContent(props: {
  row: AgentListRow
  footer: AgentListSection['footer']
  /** Undefined when the row has no workers to show. */
  workersOpen?: boolean
  onToggleWorkers: () => void
  /** The row's computer when the list names computers; a bot with no request shows it. */
  computer: string | null
  feedLead?: FeedRowLead
  /** A Threads row's right-hand slot; without one the row shows its age and no pull request, as Feed's do. */
  slot?: AgentRowSlot
  /** A Threads row with no prompt to show names its project and host under the title. */
  origin?: string
  repoColor?: string
  /** Idle or out of contact: its title steps back. */
  quiet: boolean
}) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const { row } = props
  const count = row.workers.length
  const crew = row.stale ? undefined : row.entry.agent.crew
  const failedWorkers = crew && workerFailedLabel(crew, t)
  const workers =
    props.workersOpen === undefined
      ? null
      : {
          label: crew
            ? workerCountLabel(crew, t)
            : count === 1
              ? t('agents.list.workers_one', '{{count}} worker', { count })
              : t('agents.list.workers_other', '{{count}} workers', { count }),
          open: props.workersOpen,
          onToggle: props.onToggleWorkers
        }
  const { agent } = row.entry
  // The age or word keeps to the right edge, which scans for recency.
  const slot =
    props.slot === 'working' || row.timeAt <= 0 ? null : (
      <SimpleRowSlot row={row} slot={props.slot} />
    )
  const lines = simpleSessionLines(row, props.footer, props.computer, props.feedLead, props.origin)
  const where = lines.detail || lines.place
  const isRunning = row.dotState === 'working' || row.dotState === 'monitoring'
  const mark = row.entry.bot ? (
    <MobileBotAvatar
      avatar={mobileBotAvatarSource(
        row.entry.bot,
        hostBotsKey(row.hostId, row.entry.executionHost?.id)
      )}
      size={16}
    />
  ) : agent.agentType ? (
    <View style={isRunning ? undefined : styles.toned}>
      <MobileAgentIcon
        agentId={agent.agentType}
        hostId={mobileAgentHostKey(row.hostId, row.entry.executionHost?.id)}
        size={14}
      />
    </View>
  ) : null
  const needYouCount = workers ? row.workers.filter(rowNeedsYou).length : 0
  const needYou =
    needYouCount === 0
      ? null
      : needYouCount === 1
        ? t('agents.sections.needYouCount_one', '{{count}} needs you', { count: 1 })
        : t('agents.sections.needYouCount_other', '{{count}} need you', { count: needYouCount })
  const pullRequest = props.slot && row.depth === 0 ? row.entry.pullRequest : undefined
  const limited = row.dotState === 'failed' && agentTurnHitUsageLimit(agent.mainAgent?.failure)
  const tone =
    row.unread === true && !row.stale && !finishWaitsForCrew(row.dotState, crew)
      ? unreadTone(row.dotState, limited)
      : null
  const weight = titleTone(row, props.slot)
  const titleStyle = [
    styles.title,
    props.quiet && styles.titleQuiet,
    weight && styles[weight],
    tone && [styles.titleUnread, { color: unreadToneColor(colors, tone) }]
  ]
  const titleShare = pullRequest ? styles.titleBeforePr : styles.titleAlone
  const titleText =
    row.forked && lines.chatTitle ? <MobileForkMarkedName name={lines.title} /> : lines.title
  const sessionId = props.slot && row.thread ? chatPaneKeySessionId(agent.paneKey) : null
  const name = lines.title ? (
    sessionId ? (
      <SessionTitle
        title={titleText}
        sessionId={sessionId}
        ground={colors.groupedPage}
        style={titleStyle}
        boxStyle={titleShare}
      />
    ) : (
      <Text style={[titleStyle, titleShare]} numberOfLines={1}>
        {titleText}
      </Text>
    )
  ) : pullRequest ? null : (
    <View style={styles.titleAlone} />
  )
  const title =
    lines.worktreePill || pullRequest ? (
      <View style={styles.named}>
        {lines.worktreePill ? (
          <WorktreePill
            label={lines.worktreePill}
            repoColor={props.repoColor}
            seed={row.entry.repo || lines.worktreePill}
            capped={Boolean(lines.title)}
          />
        ) : null}
        {name}
        {pullRequest ? (
          <View style={row.place === 'done' && styles.donePr}>
            <RowPullRequest {...pullRequest} />
          </View>
        ) : null}
      </View>
    ) : (
      name
    )
  const { first, second } = rowEnds(props.slot, slot, mark, styles.end)
  // Keep the text parent mounted on Android when a reconnect clears stale opacity (RN #60018).
  // Nothing to say under the name: it sits in the middle, the mark and age stacked beside it.
  const inlineCrew = crew && !workers ? crew : undefined
  if (!where && !workers && !inlineCrew) {
    return (
      <View
        collapsable={Platform.OS !== 'android'}
        style={[styles.text, styles.lone, row.stale && styles.stale]}
      >
        {title}
        <View style={styles.side}>
          {first}
          {second}
        </View>
      </View>
    )
  }
  return (
    <View collapsable={Platform.OS !== 'android'} style={[styles.text, row.stale && styles.stale]}>
      <View style={styles.titleLine}>
        {title}
        {first}
      </View>
      {where || second || inlineCrew ? (
        <View style={[styles.whereLine, props.slot && styles.whereLineMarked]}>
          {lines.detail ? (
            <Text
              style={[
                styles.where,
                lines.fullDetailWidth && !lines.place ? styles.whereFill : styles.whereCapped
              ]}
              numberOfLines={1}
            >
              {lines.detail}
            </Text>
          ) : null}
          {lines.place ? (
            <Text style={styles.where} numberOfLines={1}>
              {/* One line trims a plain leading space on the page. */}
              {lines.detail ? `\u00A0· ${lines.place}` : lines.place}
            </Text>
          ) : null}
          {inlineCrew ? (
            <Text style={[styles.where, styles.inlineCrew]} numberOfLines={1}>
              {where ? '\u00A0· ' : ''}
              {workerCountLabel(inlineCrew, t)}
              {failedWorkers ? (
                <>
                  {' · '}
                  <Text style={styles.failedWorkers}>{failedWorkers}</Text>
                </>
              ) : null}
            </Text>
          ) : null}
          {second}
        </View>
      ) : null}
      {workers ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: workers.open }}
          hitSlop={WORKERS_HIT_SLOP}
          onPress={(event) => {
            event.stopPropagation()
            workers.onToggle()
          }}
          style={({ pressed }) => [styles.workers, pressed && styles.workersPressed]}
        >
          <Text style={styles.workersText} numberOfLines={1}>
            {workers.label}
            {failedWorkers ? (
              <>
                {' · '}
                <Text style={styles.failedWorkers}>{failedWorkers}</Text>
              </>
            ) : null}
            {needYou ? (
              <>
                {' · '}
                <Text style={styles.needYou}>{needYou}</Text>
              </>
            ) : null}
          </Text>
          {workers.open ? (
            <ChevronDown size={13} color={colors.textMuted} />
          ) : (
            <ChevronRight size={13} color={colors.textMuted} />
          )}
        </Pressable>
      ) : null}
    </View>
  )
}

/** What waits on the user or came back stands out; what was put aside steps back. */
function titleTone(
  row: AgentListRow,
  slot: AgentRowSlot | undefined
): 'titleUnread' | 'titleAside' | null {
  if (row.place !== 'open') {
    return 'titleAside'
  }
  return rowNeedsYou(row) || slot === 'woke' ? 'titleUnread' : null
}

/** What ends each line. On Threads the first says what is up, so its time or word stands there, over the
 *  agent. The time a snooze ends would cut the title short, so it goes below. */
function rowEnds(
  kind: AgentRowSlot | undefined,
  slot: ReactElement | null,
  mark: ReactElement | null,
  style: StyleProp<ViewStyle>
): { first: ReactElement | null; second: ReactElement | null } {
  if (kind === undefined) {
    return { first: mark, second: slot }
  }
  const below = kind === 'until'
  return {
    first: below ? null : slot,
    second: (
      <View style={style}>
        {below ? slot : null}
        {mark}
      </View>
    )
  }
}

/** One word, when a snooze ends, or how long ago; Feed's rows always say how long ago. */
function SimpleRowSlot({ row, slot }: { row: AgentListRow; slot?: AgentRowSlot }) {
  const t = useMobileTranslation()
  const colors = useMobileColors()
  const styles = useThemedStyles(stylesSheet)
  const word = slot ? agentRowSlotWord(slot, t, colors) : null
  const until = useSnoozeTime(slot === 'until' ? row.thread?.until : undefined)
  const age = useAgentAge(word || until ? 0 : slot ? agentRowShownAt(row) : row.timeAt)
  return word ? (
    <Text style={[styles.age, styles.word, { color: word.color }]}>{word.text}</Text>
  ) : (
    <Text style={[styles.age, until ? styles.until : null]}>{until || age}</Text>
  )
}

const WORKERS_HIT_SLOP = { top: 6, bottom: 8, left: 0, right: 24 } as const

const stylesSheet = themedStyleSheet((colors) => ({
  text: {
    flex: 1,
    minWidth: 0,
    paddingTop: 9,
    paddingBottom: 11,
    paddingRight: spacing.lg,
    gap: 1
  },
  stale: { opacity: 0.45 },
  toned: { opacity: 0.55 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 21 },
  title: {
    ...type.rowTitle,
    minWidth: 0,
    fontWeight: '400',
    color: colors.textPrimary
  },
  titleQuiet: { color: colors.textMuted },
  titleUnread: { fontWeight: '600' },
  titleAside: { color: colors.textSecondary },
  // What follows the name keeps its size; the name gives way to it.
  named: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  titleAlone: { flex: 1 },
  titleBeforePr: { flexShrink: 1 },
  lone: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  side: { alignItems: 'flex-end', gap: 1 },
  whereLine: { flexDirection: 'row', alignItems: 'baseline', minWidth: 0 },
  whereLineMarked: { alignItems: 'center' },
  end: {
    marginLeft: 'auto',
    paddingLeft: spacing.sm,
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  where: { ...type.rowSubtitle, flexShrink: 1, minWidth: 0, color: colors.textMuted },
  whereFill: { flex: 1, minWidth: 0 },
  // A chat or request stops well short of the age, so long ones don't run the width of the row.
  whereCapped: { maxWidth: '80%' },
  age: {
    ...type.meta,
    marginLeft: 'auto',
    paddingLeft: spacing.sm,
    flexShrink: 0,
    color: colors.textMuted
  },
  word: { fontWeight: '500' },
  until: { color: colors.textSecondary },
  donePr: { flexShrink: 0, opacity: 0.7 },
  workers: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    marginTop: 2
  },
  workersPressed: { opacity: 0.6 },
  workersText: { ...type.rowSubtitle, flexShrink: 1, color: colors.textMuted },
  needYou: { color: colors.agentQuestionText },
  inlineCrew: { flexShrink: 0 },
  failedWorkers: { color: colors.statusRed }
}))

/** 'chat' when another shown row has the same workspace, whose name then tells neither apart. */
export type FeedRowLead = 'workspace' | 'chat'

type SimpleSessionLines = {
  /** Worktree badge placed before the session title on first line. */
  worktreePill: string | null
  title: string
  /** The title is the chat's own (a bot's, a worker's, or a row grouped under its workspace). */
  chatTitle: boolean
  /** The chat or request under the title, capped so where and when stay visible. */
  detail: string | null
  /** Let the second line use full width up to the age when no trailing place shares it. */
  fullDetailWidth: boolean
  /** Where it runs: its relay host, and its computer when the list names computers. */
  place: string | null
}

/** A Simple session row's lines; on Threads a row with no prompt names its `origin`, project and host, instead. */
export function simpleSessionLines(
  row: AgentListRow,
  footer: AgentListSection['footer'],
  computer: string | null,
  feedLead?: FeedRowLead,
  origin?: string
): SimpleSessionLines {
  const lines = sessionLines(row, footer, computer, feedLead)
  return origin && !lines.detail ? { ...lines, place: origin } : lines
}

/** A Simple session row leads with a colored worktree pill + session title and puts the latest user
 *  prompt under it; Feed (`feedLead`) keeps its project summary layout. A bot's Home leads with the
 *  bot's name, its other chats with their title, over the last request; a worker, and a row whose
 *  section already names its workspace, keep the chat's title. With neither detail nor place the row is one line, its name centred. */
function sessionLines(
  row: AgentListRow,
  footer: AgentListSection['footer'],
  computer: string | null,
  feedLead?: FeedRowLead
): SimpleSessionLines {
  const agentHost = mobileAgentHostKey(row.hostId, row.entry.executionHost?.id)
  const at = [row.entry.executionHost?.label, computer].filter(Boolean).join(' · ') || null
  // Beside a chat's name or message the computer only crowds it; the list's filter picks one.
  const placeBy = (detail: string | null) => (feedLead || !detail ? at : null)
  if (row.entry.bot) {
    const { agent, bot } = row.entry
    const detail =
      botLatestRequestLine(agent) || agent.lastAssistantMessage?.trim().split('\n')[0] || null
    // Every bot's Home is named alike, so only the bot's name tells them apart. A side chat can be named Home too.
    const namesBot =
      footer === 'workspace' &&
      row.title === BOT_HOME_NAME &&
      bot.chatSessionId !== null &&
      agent.paneKey === chatPaneKey(bot.chatSessionId)
    return {
      worktreePill: null,
      title: namesBot ? bot.name : row.title,
      chatTitle: !namesBot,
      detail: detail && markdownPreviewLine(detail),
      fullDetailWidth: false,
      place: placeBy(detail)
    }
  }
  const workspace = row.entry.workspaceName.trim()
  if (footer === 'workspace' && row.depth === 0 && workspace) {
    const chat = row.title === workspace ? null : row.title
    if (feedLead === 'chat' && chat) {
      const detail = [workspace, row.entry.repo].filter(Boolean).join(' · ')
      return {
        worktreePill: null,
        title: chat,
        chatTitle: true,
        detail,
        fullDetailWidth: false,
        place: at
      }
    }
    if (feedLead) {
      const detail = row.entry.repo || null
      return {
        worktreePill: null,
        title: workspace,
        chatTitle: false,
        detail: detail && markdownPreviewLine(detail),
        fullDetailWidth: false,
        place: placeBy(detail)
      }
    }
    const { sessionTitle, latestPrompt } = resolveSimpleChatLines({
      rawTitle: row.title,
      agent: row.entry.agent,
      agentHost
    })
    return {
      worktreePill: workspace,
      title: sessionTitle ?? '',
      chatTitle: Boolean(sessionTitle),
      detail: latestPrompt,
      fullDetailWidth: true,
      place: placeBy(latestPrompt)
    }
  }
  if (!feedLead && row.depth === 0 && footer === 'agent') {
    const { sessionTitle, latestPrompt } = resolveSimpleChatLines({
      rawTitle: row.title,
      agent: row.entry.agent,
      agentHost
    })
    const safeFallbackTitle = isRestartContinuationMessage(row.title.trim())
      ? formatMobileAgentTypeLabel(row.entry.agent.agentType, agentHost)
      : flattenSingleLine(row.title) ||
        formatMobileAgentTypeLabel(row.entry.agent.agentType, agentHost)
    const detail = sessionTitle ? latestPrompt : null
    return {
      worktreePill: null,
      title: sessionTitle ?? safeFallbackTitle,
      chatTitle: true,
      detail,
      fullDetailWidth: Boolean(detail),
      place: placeBy(detail)
    }
  }
  const fallbackTitle = isRestartContinuationMessage(row.title.trim())
    ? formatMobileAgentTypeLabel(row.entry.agent.agentType, agentHost)
    : row.title
  return {
    worktreePill: null,
    title: fallbackTitle,
    chatTitle: true,
    detail: null,
    fullDetailWidth: false,
    place: at
  }
}

// A person's request names them when the host knows who ("Ana · …"); an automation's run names the
// automation, not its prompt. Null from the host: only Orca has written. Older hosts send no field.
function botLatestRequestLine(agent: AgentListRow['entry']['agent']): string {
  const request = agent.botLatestRequest
  if (request === undefined) {
    if (isRestartContinuationMessage(agent.prompt.trim())) {
      return ''
    }
    return oneLine(getAgentRowPrimaryText({ prompt: agent.prompt }))
  }
  if (request === null) {
    return ''
  }
  return request.from === 'automation'
    ? request.name
    : [request.name, oneLine(request.text)].filter(Boolean).join(' · ')
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

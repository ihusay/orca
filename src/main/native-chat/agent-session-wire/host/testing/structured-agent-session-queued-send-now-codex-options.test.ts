import { afterEach, expect, it } from 'vitest'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalSubmissionKey } from '../../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { QUEUE_BATCH_BLOCK_COPY } from '../../../../../shared/agent-session/requests/agent-session-queued-message-wire'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from './structured-agent-session-queued-message-rig.test-fixture'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION,
  HOST_TEST_THREAD as THREAD,
  hostTestMessage
} from './structured-agent-session-host-test-data.test-fixture'
import { eventually } from './structured-agent-session-queued-message-rig-provider.test-fixture'
import { openBatchTurn } from './structured-agent-session-queue-batch.test-fixture'

// Codex's steer carries no settings: a message choosing another effort than its turn needs a new one.
let rig: QueuedMessageTestRig | undefined
afterEach(async () => {
  await rig?.dispose()
  rig = undefined
})

async function runningXhighTurn() {
  const current = await createQueuedMessageTestRig({
    reportsEffort: 'xhigh',
    hostDeps: { isProviderSwitchReleased: () => true }
  })
  rig = current
  return { current, finish: await openBatchTurn(current) }
}

async function queuedId(
  current: QueuedMessageTestRig,
  text: string,
  effort: string,
  delivery?: 'queue-if-active'
): Promise<string> {
  const sent = await current.send(text, delivery, { carried: { effort } }).result
  if (!sent.ok || !('queued' in sent.value)) {
    throw new Error('expected the message to queue')
  }
  return sent.value.queued.messageId
}

/** The card as clients see it: waiting, and never drawn as a steer into the running turn. */
async function expectWaitingCard(current: QueuedMessageTestRig, messageId: string) {
  expect(await current.journal().queuedMessages.get(messageId)).toMatchObject({
    state: 'waiting',
    deliveryMode: 'queue'
  })
  const page = await current.host.history({ sessionId: SESSION, direction: 'tail' })
  const card = page.ok ? page.page.queuedMessages?.find((m) => m.messageId === messageId) : null
  expect(card).toMatchObject({ state: 'waiting' })
  expect(card).not.toHaveProperty('steers')
}

async function expectSentWithEffort(current: QueuedMessageTestRig, id: string, effort: string) {
  await eventually(async () =>
    expect(await current.handoff(id)).toMatchObject({
      options: { effort },
      handedOverAt: expect.any(Number)
    })
  )
}

/** Opens the running turn of a send the queue handed over while the agent was starting, as Codex
 *  does: the turn starts before its opener settles, so the chat never looks idle in between. */
async function openTurnFor(current: QueuedMessageTestRig, submissionId: string) {
  const id = { provider: 'codex' as const, threadId: THREAD, turnId: 'opened-turn', ordinal: 0 }
  const userItemId = agentJournalSubmissionKey(submissionId)
  const turn = { kind: 'turn' as const, turnId: 'opened-turn', userItemId, startedAt: NOW }
  const place = { fence: 1, turnScope: AGENT_JOURNAL_THREAD_SCOPE }
  await current.journal().appendItem(id, { ...turn, state: 'running' }, place)
  await current.settleAccepted(submissionId, 'opening')
  return () =>
    current
      .journal()
      .appendItem(
        id,
        { ...turn, state: 'completed', completedAt: NOW + 1, outcome: 'success' },
        place
      )
}

it('refuses Send now on a card with other Codex settings, never marking it a steer, and sends it after the turn', async () => {
  const { current, finish } = await runningXhighTurn()
  const messageId = await queuedId(current, 'Steer me', 'high', 'queue-if-active')

  expect(await current.sendNow(messageId)).toMatchObject({
    ok: false,
    refusal: { code: 'agent_session_operation_invalid', message: QUEUE_BATCH_BLOCK_COPY.settings }
  })
  await expectWaitingCard(current, messageId)
  expect(await current.handoff(messageId)).toBeUndefined()

  await finish('success')
  await expectSentWithEffort(current, messageId, 'high')
})

it('still steers Send now into the turn when the card matches its settings', async () => {
  const { current } = await runningXhighTurn()
  const messageId = await queuedId(current, 'Steer me', 'xhigh', 'queue-if-active')

  expect(await current.sendNow(messageId)).toMatchObject({ ok: true })
  await expectSentWithEffort(current, messageId, 'xhigh')
})

it('admits a composer steer with other Codex settings as a card that holds no later steer', async () => {
  const { current, finish } = await runningXhighTurn()
  const mismatched = await queuedId(current, 'Needs high', 'high')
  await expectWaitingCard(current, mismatched)

  const matching = await queuedId(current, 'Same settings', 'xhigh')
  await expectSentWithEffort(current, matching, 'xhigh')
  expect(await current.handoff(mismatched)).toBeUndefined()

  await current.settleAccepted(await current.handoffId(matching), 'running-turn')
  await finish('success')
  await expectSentWithEffort(current, mismatched, 'high')
})

it('holds Send now while the queue opens a turn, then requeues a mismatched steer and lets a matching one join', async () => {
  const current = await createQueuedMessageTestRig({ reportsEffort: 'xhigh', starting: true })
  rig = current
  await current.host.history({ sessionId: SESSION, direction: 'tail' })
  const insert = (messageId: string, effort: string) =>
    current.journal().queuedMessages.insert({
      messageId,
      body: hostTestMessage(messageId),
      unattended: false,
      deliveryMode: 'queue',
      options: { effort },
      optionsAgent: 'codex'
    })
  await insert('opener', 'xhigh')
  await eventually(async () =>
    expect(await current.journal().queuedMessages.get('opener')).toMatchObject({
      state: 'dispatched'
    })
  )
  await insert('mismatched', 'high')
  await insert('matching', 'xhigh')
  await insert('returned', 'high')
  await current.journal().queuedMessages.returnStopped(['returned'])

  // The opener's turn has not started, so neither card is handed over yet.
  for (const id of ['mismatched', 'matching']) {
    expect(await current.sendNow(id)).toMatchObject({ ok: true })
    expect(await current.journal().queuedMessages.get(id)).toMatchObject({
      state: 'waiting',
      deliveryMode: 'steer'
    })
  }
  // A returned card can't wait as a steer, so its Retry is refused rather than sent.
  expect(await current.sendNow('returned')).toMatchObject({ ok: false })
  expect(await current.journal().queuedMessages.get('returned')).toMatchObject({
    state: 'returned'
  })

  await current.proveStart()
  await expectSentWithEffort(current, 'opener', 'xhigh')
  const finish = await openTurnFor(current, await current.handoffId('opener'))
  await expectSentWithEffort(current, 'matching', 'xhigh')
  await expectWaitingCard(current, 'mismatched')

  await current.settleAccepted(await current.handoffId('matching'), 'matching')
  await finish()
  await expectSentWithEffort(current, 'mismatched', 'high')
})

it("judges a composer steer by its same-agent pick's options, as the drain does", async () => {
  const { current, finish } = await runningXhighTurn()
  const pick = (effort: string) => ({ targetSelection: { agent: 'codex', options: { effort } } })
  const send = async (text: string, carried: string, picked: string) => {
    const sent = await current.send(text, undefined, {
      carried: { effort: carried },
      ...pick(picked)
    }).result
    if (!sent.ok || !('queued' in sent.value)) {
      throw new Error('expected the message to queue')
    }
    return sent.value.queued.messageId
  }
  const picksHigh = await send('Picks high', 'xhigh', 'high')
  await expectWaitingCard(current, picksHigh)

  const picksXhigh = await send('Picks xhigh', 'high', 'xhigh')
  await expectSentWithEffort(current, picksXhigh, 'xhigh')

  await current.settleAccepted(await current.handoffId(picksXhigh), 'running-turn')
  await finish('success')
  await expectSentWithEffort(current, picksHigh, 'high')
})

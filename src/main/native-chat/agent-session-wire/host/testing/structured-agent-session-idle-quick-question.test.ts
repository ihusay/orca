import { expect, it, vi } from 'vitest'
import { claudeAndCodexDeclared } from '../../providers/testing/structured-agent-session-adapter-router.test-fixture'
import { HOST_TEST_SESSION as SESSION } from './structured-agent-session-host-test-data.test-fixture'
import { createQueuedMessageTestRig } from './structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from './structured-agent-session-queued-message-rig-provider.test-fixture'

// A quick question leaves no turn, so a finished run nobody watches would stop the agent under it
// and lose the answer.
it('keeps the agent through a release until its quick question is answered', async () => {
  const answer = Promise.withResolvers<string>()
  const quickQuestion = vi.fn(() => answer.promise)
  const agents = claudeAndCodexDeclared()
  Object.assign(agents.registration('codex')!.adapter, { quickQuestion })
  const rig = await createQueuedMessageTestRig({ hostDeps: { agents } })
  try {
    const { sessions } = rig.host.collaboratorsForTests()
    const running = () => sessions.get(SESSION)?.child?.phase === 'ready'
    await eventually(() => expect(running()).toBe(true))

    const asked = rig.host.mutations.askQuickQuestion({
      sessionId: SESSION,
      question: 'Why?',
      history: []
    })
    await eventually(() => expect(quickQuestion).toHaveBeenCalled())
    await rig.host.releaseIdleSession(SESSION, true)
    expect(running()).toBe(true)

    answer.resolve('Because.')
    await expect(asked).resolves.toEqual({ status: 'answered', answer: 'Because.' })
    await rig.host.releaseIdleSession(SESSION, true)
    expect(running()).toBe(false)
  } finally {
    await rig.dispose()
  }
})

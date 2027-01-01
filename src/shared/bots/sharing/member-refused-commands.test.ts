import { expect, it } from 'vitest'
import { memberMayNotRun } from './member-refused-commands'

it("keeps a Member's turn from redirecting speech, but lets it dictate", () => {
  for (const method of [
    'speech.compatibleServer.set',
    'speech.terms.add',
    'speech.aiCleanup.set',
    'speech.openAiKey.clear',
    'speech.dictation.setup'
  ]) {
    expect(memberMayNotRun(method), method).toBe(true)
  }
  for (const method of ['speech.dictation.start', 'speech.models.list', 'speech.terms.list']) {
    expect(memberMayNotRun(method), method).toBe(false)
  }
})

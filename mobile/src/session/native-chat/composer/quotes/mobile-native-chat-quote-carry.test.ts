import { afterEach, expect, it } from 'vitest'
import type { SessionOptionDescriptor } from '#shared/native-chat/input/native-chat-session-options'
import { mountFixture } from '../../../../test-support/mount-fixture'
import type { MobileNativeChatStructuredComposer } from '../commands/mobile-native-chat-structured-composer'
import {
  forgetMobileNativeChatSkillOrigin,
  recordMobileNativeChatSkillPick
} from '../drafts/mobile-native-chat-draft-store'
import { mobileNativeChatQuotePlace } from './mobile-native-chat-quote-carry'

const KEY = 'quote-carry'
const chat = mountFixture<MobileNativeChatStructuredComposer>({
  catalog: { reported: [], conversationCommands: ['clear'] }
})
const modes = [mountFixture<SessionOptionDescriptor>({ id: 'interactionMode' })]
const place = (
  value: string,
  args: Partial<Parameters<typeof mobileNativeChatQuotePlace>[0]> = {}
) =>
  mobileNativeChatQuotePlace({
    value,
    agent: 'claude',
    structured: chat,
    commands: [{ name: 'review' }],
    snapshot: modes,
    draftKey: KEY,
    attachmentCount: 0,
    ...args
  })

afterEach(() => forgetMobileNativeChatSkillOrigin(KEY, '/plan'))

it('puts the quotes above an ordinary message, a path included', () => {
  expect(place('hello')).toEqual({ lead: '', body: 'hello' })
  expect(place('/tmp/log.txt is empty')).toEqual({ lead: '', body: '/tmp/log.txt is empty' })
})

it('leaves the quotes waiting for a command, and until the agent is known', () => {
  expect(place('/review')).toBeNull()
  expect(place('/clear')).toBeNull()
  expect(place('/anything', { agent: null })).toBeNull()
  // A terminal would type them as part of the command.
  expect(place('/tmp', { structured: null })).toBeNull()
})

it('quotes into the prompt of a mode switch, unless /plan was picked as a skill', () => {
  expect(place('/plan fix the login')).toEqual({ lead: '/plan\n', body: 'fix the login' })
  expect(place('/plan')).toBeNull()
  expect(place('/plan /review')).toBeNull()
  recordMobileNativeChatSkillPick(KEY, { token: '/plan' })
  expect(place('/plan fix the login')).toBeNull()
})

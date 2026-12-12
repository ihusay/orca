// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import type { StoredWebRuntimeEnvironment } from '../../pairing/web-runtime-environment'

const active = vi.hoisted(() => {
  const state: { environment: { id: string } | null } = { environment: null }
  return state
})

vi.mock('../../runtime/client/web-runtime-session', () => ({
  requireActiveEnvironmentOrNull: () => active.environment
}))
vi.mock('../../runtime/client/web-runtime-calls', () => ({ callEnvironmentEnvelope: vi.fn() }))

import * as chatSettings from './web-native-chat-settings'
import { getDefaultSettings } from '../../../../../shared/orca-profiles/constants'

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the code under test keys by `id`; the only other fields it reads (pairingRevision, createdAt) go to the mocked callEnvironmentEnvelope.
const server = { id: 'env-server' } as StoredWebRuntimeEnvironment
const browserSettings = (surface: 'chat' | 'terminal'): GlobalSettings => ({
  ...getDefaultSettings('~'),
  agentDefaultSurface: surface
})

describe('web client agent default surface', () => {
  afterEach(() => {
    active.environment = null
  })

  it('shows the serving host’s saved surface instead of the browser’s own', () => {
    active.environment = server
    chatSettings.publish(server, { agentDefaultSurface: 'terminal' })
    expect(chatSettings.project(browserSettings('chat')).agentDefaultSurface).toBe('terminal')
  })

  it('keeps the browser value for a host that does not report one', () => {
    active.environment = server
    chatSettings.publish(server, {})
    expect(chatSettings.hostAgentDefaultSurface()).toBeUndefined()
    expect(chatSettings.project(browserSettings('chat')).agentDefaultSurface).toBe('chat')
  })

  it('does not apply one host’s surface to another host', () => {
    active.environment = server
    chatSettings.publish(server, { agentDefaultSurface: 'terminal' })
    active.environment = { id: 'env-other' }
    expect(chatSettings.project(browserSettings('chat')).agentDefaultSurface).toBe('chat')
  })

  it('forwards a surface choice to a host that reported one', async () => {
    active.environment = server
    chatSettings.publish(server, { agentDefaultSurface: 'terminal' })
    await expect(chatSettings.updates({ agentDefaultSurface: 'chat' }, server)).resolves.toEqual({
      agentDefaultSurface: 'chat'
    })
  })

  it('never sends a surface choice to a host that did not report it', async () => {
    active.environment = server
    chatSettings.publish(server, {})
    await expect(chatSettings.updates({ agentDefaultSurface: 'chat' }, server)).resolves.toEqual({})
  })
})

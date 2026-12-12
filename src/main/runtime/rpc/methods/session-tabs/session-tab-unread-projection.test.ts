import { describe, expect, it } from 'vitest'
import type { AgentStatusIpcPayload } from '../../../../../shared/agent-status/contracts/agent-status-ipc-payload'
import type { PersistedUIState } from '../../../../../shared/orca-profiles/persisted-ui-state-types'
import type { RuntimeMobileSessionTabsResult } from '../../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import { chatPaneKey } from '../../../../../shared/agent-session/view/structured-agent-session-projection'
import { activityMarkRegistryFor } from '../../../client/activity-marks/activity-mark-registry'
import { projectSessionTabUnreadForClient } from './session-tab-unread-projection'

describe('session tab unread with no desktop window', () => {
  it('holds a finished turn unread until a read mark reaches it', () => {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the registry reads only the mark fields, which start absent.
    let ui = {} as PersistedUIState
    const registry = activityMarkRegistryFor({
      getUI: () => ui,
      updateUI: (updates) => {
        ui = { ...ui, ...updates }
      }
    })
    const paneKey = chatPaneKey('session-1')
    const turnAt = 1_000
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only these status fields.
    const status = {
      paneKey,
      state: 'done',
      stateStartedAt: turnAt,
      receivedAt: turnAt
    } as AgentStatusIpcPayload
    const runtime = {
      readAgentListPublication: () => null,
      readWindowlessReadMarks: () => registry.marks().acknowledgedAgentsByPaneKey,
      readAgentStatusOfPanes: () => [status]
    }
    const tabs = [{ type: 'agent-session', id: 'tab-1', sessionId: 'session-1' }]
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the projection reads only the tabs.
    const snapshot = { tabs } as RuntimeMobileSessionTabsResult
    const project = () => projectSessionTabUnreadForClient(runtime, snapshot, 'mobile').tabs[0]

    expect(project()).toMatchObject({ unread: true, unreadAt: turnAt })
    registry.apply({ acknowledgedAgentsByPaneKey: { [paneKey]: turnAt } })
    expect(project()).not.toHaveProperty('unread')
  })
})

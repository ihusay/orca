import { expect, it, vi } from 'vitest'
import { AUTOMATION_EXTRA_AGENT_ARGS_RUNTIME_CAPABILITY } from '#shared/automations/automation-runtime-capabilities'
import type { RuntimeClient } from '../runtime/client'
import { createRepoAutomation, type AutomationCreateParams } from './automation-destination'

const CREATE: AutomationCreateParams = {
  name: 'Check status',
  prompt: 'Check status',
  agentId: 'claude',
  rrule: '0 9 * * *',
  dtstart: 0,
  workspaceMode: 'new_per_run'
}

async function sentCreate(create: AutomationCreateParams): Promise<Record<string, unknown>> {
  const call = vi.fn(async (_method: string, _params?: Record<string, unknown>) => ({
    result: { capabilities: [AUTOMATION_EXTRA_AGENT_ARGS_RUNTIME_CAPABILITY] }
  }))
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: creating an automation only calls the host and asks whether it is remote.
  await createRepoAutomation({ call, isRemote: false } as unknown as RuntimeClient, {}, create)
  return call.mock.calls.find(([method]) => method === 'automation.create')?.[1] ?? {}
}

it('leaves the surface to the host default', async () => {
  const sent = await sentCreate({ ...CREATE, extraAgentArgs: '  ' })
  expect(sent).toMatchObject(CREATE)
  expect(sent).not.toHaveProperty('launchSetupPatch')
  expect(sent).not.toHaveProperty('extraAgentArgs')
})

it('still sends extra agent arguments, which keep the automation in a terminal', async () => {
  const sent = await sentCreate({ ...CREATE, extraAgentArgs: '--verbose' })
  expect(sent).toMatchObject({ extraAgentArgs: '--verbose' })
  expect(sent).not.toHaveProperty('launchSetupPatch')
})

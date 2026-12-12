import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { agentSessionSetupFor } from '#shared/agent-session/lifecycle/launch/agent-session-setup-commands'
import type { AgentSessionModelOption } from '#shared/agent-session/options/model-catalog/agent-session-model-option'
import type { StructuredAgentSessionHistory } from '../native-chat/conversation-adoption/structured-agent-cli-conversations'
import { doubaoSessionEnvGap, publishDoubaoSessionToolEnv } from './doubao-session-tool-env'

// Orca runs doubao as chat only, so no history row or terminal resume maps to a chat.
const DOUBAO_SESSION_HISTORY: StructuredAgentSessionHistory = {
  rowAgents: [],
  rowSessionId: (link) => link.handle.nativeId,
  parseResumeArgs: () => null
}

/** Parses `doubao model list --json`: one result object on stdout. */
export function parseDoubaoModelListing(stdout: string): AgentSessionModelOption[] {
  const models = new Map<string, AgentSessionModelOption>()
  for (const line of stdout.split(/\r?\n/)) {
    for (const row of modelRows(line)) {
      const { id, name, is_default, efforts, default_effort } = row
      if (typeof id !== 'string' || !id || models.has(id)) {
        continue
      }
      models.set(id, {
        id,
        label: typeof name === 'string' && name ? name : id,
        isDefault: is_default === true,
        efforts: (Array.isArray(efforts) ? efforts : [])
          .filter((effort): effort is string => typeof effort === 'string')
          .map((effort) => ({ value: effort, label: effort })),
        ...(typeof default_effort === 'string' ? { defaultEffort: default_effort } : {})
      })
    }
  }
  return [...models.values()]
}

function modelRows(line: string): Record<string, unknown>[] {
  if (!line.startsWith('{')) {
    return []
  }
  try {
    const models: unknown = JSON.parse(line)?.result?.models
    return Array.isArray(models)
      ? models.filter((row): row is Record<string, unknown> => typeof row === 'object' && !!row)
      : []
  } catch {
    return []
  }
}

export const DOUBAO_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'doubao',
  command: 'doubao',
  args: () => ['acp', 'serve'],
  env: { DOUBAO_CLI_NO_UPDATE_CHECK: '1' },
  // Its permission selector carries no category, and its values differ from the ACP mode ids.
  dialect: { permissionConfig: { category: 'permissions', defaultId: '_permissions' } },
  loginCommand: agentSessionSetupFor('doubao')?.loginCommand ?? [],
  // Data and the runtime itself share this root, so it only pins the default.
  account: directoryAccountBinding('XDG_DATA_HOME', (homePath) =>
    join(homePath, '.local', 'share')
  ),
  installDirectories: ({ homePath }) => [join(homePath, '.local', 'bin')],
  minimumVersions: ['2.40.2'],
  permissionModeConfig: {
    values: { ask: 'ask_always', auto: 'ask_risky', 'full-access': 'always_allow' },
    checkAutoOffered: true,
    fullAccessAnswersRequests: true
  },
  modelDiscovery: {
    kind: 'command',
    args: ['model', 'list', '--json'],
    parse: parseDoubaoModelListing,
    // A new session runs the model the listing marks default.
    listingNamesConfiguredModel: true
  },
  compaction: true,
  // It rejects a stdio MCP server whose command is not absolute, failing the whole session.
  absoluteMcpCommands: true,
  transcriptImport: null,
  sessionHistory: DOUBAO_SESSION_HISTORY,
  // No session/delete: a naming task's session would land in the user's doubao history.
  keepsEverySession: true,
  sharedToolProcess: {
    publishSessionEnv: publishDoubaoSessionToolEnv,
    sessionEnvGap: doubaoSessionEnvGap,
    namesProvider: true
  }
}

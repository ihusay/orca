import type { TuiAgentConfigSource } from './tui-agent-config-types'

export const QODER_TUI_AGENT_CONFIGS = {
  qoder: {
    detectCmd: 'qodercli',
    // The documented `qoder` dispatcher still launches the legacy CLI binary.
    detectCmdAliases: ['qoder'],
    promptInjectionMode: 'flag-prompt-interactive',
    preflightTrust: 'qoder'
  },
  'qoder-cn': {
    detectCmd: 'qoderclicn',
    detectCmdAliases: ['qodercn'],
    promptInjectionMode: 'flag-prompt-interactive',
    preflightTrust: 'qoder-cn'
  }
} satisfies Record<'qoder' | 'qoder-cn', TuiAgentConfigSource>

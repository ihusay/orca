import type { AgentSessionOptionCatalog } from './agent-session-option-catalog-types'

// The levels any listed model takes; each model offers its own subset in chat.
const DOUBAO_EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']

// Model and effort apply over ACP only; doubao has no terminal launch in Orca.
export const DOUBAO_LAUNCH_OPTION_CATALOG: AgentSessionOptionCatalog = {
  supportsWorkerLaunchPreferences: true,
  models: [],
  modelApply: {},
  unknownModelOptions: [
    {
      id: 'effort',
      label: 'Reasoning effort',
      category: 'thought_level',
      kind: {
        type: 'select',
        choices: DOUBAO_EFFORT_LEVELS.map((level) => ({ value: level, label: level })),
        defaultValue: ''
      },
      apply: {}
    }
  ]
}

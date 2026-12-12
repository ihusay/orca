import { describe, expect, it } from 'vitest'
import { AcpStructuredOptions } from '../acp/options/acp-structured-options'
import { DOUBAO_LAUNCH_SPEC, parseDoubaoModelListing } from './doubao-acp-launch-spec'

describe('parseDoubaoModelListing', () => {
  it('reads each model and its efforts from the result line', () => {
    const models = [
      { id: '9', name: 'Auto', is_default: true, efforts: ['low', 'high'], default_effort: 'low' },
      { id: 'glm', name: 'GLM', is_default: false, efforts: ['max'] }
    ]
    const stdout = [
      'log noise',
      JSON.stringify({ type: 'result', result: { type: 'model_list', models } })
    ].join('\n')

    expect(parseDoubaoModelListing(stdout)).toEqual([
      {
        id: '9',
        label: 'Auto',
        isDefault: true,
        efforts: [
          { value: 'low', label: 'low' },
          { value: 'high', label: 'high' }
        ],
        defaultEffort: 'low'
      },
      { id: 'glm', label: 'GLM', isDefault: false, efforts: [{ value: 'max', label: 'max' }] }
    ])
  })

  it('lists nothing from an error or broken output', () => {
    expect(parseDoubaoModelListing('{"type":"result","is_error":true}\n{broken')).toEqual([])
  })
})

describe('doubao permission modes', () => {
  it('writes the selector doubao reports, which carries no category', () => {
    const values = ['ask_always', 'ask_risky', 'always_allow']
    const options = new AcpStructuredOptions(DOUBAO_LAUNCH_SPEC.dialect)
    // As `session/new` reports it (2.40.2).
    options.adoptConfigOptions([
      {
        id: '_permissions',
        name: 'Permissions',
        type: 'select',
        currentValue: 'ask_always',
        options: values.map((value) => ({ value, name: value }))
      }
    ])
    const modes = DOUBAO_LAUNCH_SPEC.permissionModeConfig!.values

    expect(options.permissionConfigId()).toBe('_permissions')
    expect(Object.values(modes)).toEqual(values)
    expect(options.reportedPermissionMode(modes)).toBe('ask')
  })
})

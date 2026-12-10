import { describe, expect, it } from 'vitest'
import { parseDoubaoModelListing } from './doubao-acp-launch-spec'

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

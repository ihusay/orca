import { expect, it, vi } from 'vitest'
import { pinCloudTranscriptionTarget } from './cloud-transcription-target'

it('refuses a server set after a first read that failed', async () => {
  const resolve = vi.fn().mockRejectedValueOnce(new Error('locked')).mockResolvedValue({ url: 'b' })
  let changes = 0
  const pinned = pinCloudTranscriptionTarget(resolve, () => changes)
  await expect(pinned()).rejects.toThrow('locked')
  changes += 1
  await expect(pinned()).rejects.toThrow('changed during')
})

it('keeps a dictation on the server it started with, but takes its new key', async () => {
  const at = (host: string, apiKey: string) => ({
    url: `https://${host}/v1/audio/transcriptions`,
    model: 'm',
    apiKey,
    label: host
  })
  let current = at('a', 'old')
  const resolve = pinCloudTranscriptionTarget(async () => current)
  await resolve()
  current = at('a', 'new')
  expect(await resolve()).toEqual(at('a', 'new'))
  current = at('b', 'other')
  expect(await resolve()).toEqual(at('a', 'new'))
})

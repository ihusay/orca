import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { parsePlanMarkdown } from './ultraplan-markdown'
import { UltraplanStore } from './ultraplan-store'
import { latestRound, publishRound } from './ultraplan-versions'

const FOLDER = 'e'.repeat(32)

it('refuses to name the latest round while a disk error may hide a newer one', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-ultraplan-rounds-'))
  try {
    const { blocks } = parsePlanMarkdown('Plan')
    const input = { folder: FOLDER, title: 'Plan', blocks }
    const first = await publishRound(new UltraplanStore(() => root), () => '', input)
    const second = await publishRound(new UltraplanStore(() => root), () => '', {
      ...input,
      revises: first.reviewId
    })
    const location = { folder: FOLDER, reviewId: first.reviewId }
    const probe = await open(second.path, 'r')
    const handle: { stat: () => Promise<unknown> } = Object.getPrototypeOf(probe)
    await probe.close()
    const store = new UltraplanStore(() => root)
    await store.roundOf(location)
    const stat = vi
      .spyOn(handle, 'stat')
      .mockRejectedValueOnce(Object.assign(new Error('disk'), { code: 'EIO' }))
    await expect(latestRound(store, location)).rejects.toMatchObject({ code: 'EIO' })
    stat.mockRestore()
    expect((await latestRound(store, location)).reviewId).toBe(second.reviewId)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

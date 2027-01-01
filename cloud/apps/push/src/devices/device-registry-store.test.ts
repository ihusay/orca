import { afterEach, expect, it } from 'vitest'
import { PUSH_LIMITS } from '@orca-cloud/push-contract/push-limits'
import { cleanupDurablePushFixtures, fixture } from '../delivery/durable-push-store.test-fixture.js'
import { PushDeviceRegistryStore, type PushDeviceUpsert } from './device-registry-store.js'

afterEach(cleanupDurablePushFixtures)

const phone: PushDeviceUpsert = {
  hostFingerprint: 'host',
  deviceId: 'phone',
  platform: 'ios',
  token: 'token-1',
  apnsEnvironment: 'sandbox'
}

async function registered() {
  const { db, clock, advance } = await fixture()
  const devices = new PushDeviceRegistryStore(db, clock)
  const first = await devices.upsert(phone)
  if (!first.ok) {
    throw new Error('registration_failed')
  }
  advance(1_000)
  const updatedAt = async (): Promise<number> => {
    const [row] = await db.query('SELECT updated_at FROM push_devices WHERE registration_id = ?', [
      first.registrationId
    ])
    return Number(row?.updated_at)
  }
  return { db, advance, devices, registrationId: first.registrationId, updatedAt }
}

it('leaves the row untouched when a live device registers the same details', async () => {
  const { devices, registrationId, updatedAt } = await registered()
  expect(await devices.upsert(phone)).toEqual({ ok: true, registrationId })
  expect(await updatedAt()).toBe(1_000_000)
})

it('stores a changed token, APNs environment or platform under the same registration', async () => {
  const { devices, registrationId, updatedAt } = await registered()
  const { apnsEnvironment: _none, ...android } = { ...phone, platform: 'android' as const }
  const changes: PushDeviceUpsert[] = [
    { ...phone, token: 'token-2' },
    { ...phone, token: 'token-2', apnsEnvironment: 'production' },
    { ...android, token: 'token-2', apnsEnvironment: 'production' },
    { ...android, token: 'token-2' }
  ]
  for (const change of changes) {
    expect(await devices.upsert(change)).toEqual({ ok: true, registrationId })
    expect(await devices.findById(registrationId)).toEqual({
      ...change,
      registrationId,
      dead: false
    })
  }
  expect(await updatedAt()).toBe(1_001_000)
})

it('revives a dead device that registers the same details', async () => {
  const { devices, registrationId } = await registered()
  await devices.markDead((await devices.findById(registrationId))!)
  expect(await devices.findById(registrationId)).toMatchObject({ dead: true })
  expect(await devices.upsert(phone)).toEqual({ ok: true, registrationId })
  expect(await devices.findById(registrationId)).toMatchObject({ token: 'token-1', dead: false })
})

const DAY = 24 * 60 * 60_000

it('forgets a phone 30 days after it last registered, even with the same details', async () => {
  const { advance, devices, registrationId } = await registered()
  advance(20 * DAY)
  expect(await devices.upsert(phone)).toEqual({ ok: true, registrationId })
  advance(20 * DAY)
  expect(await devices.pruneUnseen()).toBe(0)
  advance(11 * DAY)
  expect(await devices.pruneUnseen()).toBe(1)
  expect(await devices.findById(registrationId)).toBeNull()
})

it('refuses new phones once the gateway is full, and keeps serving the ones it has', async () => {
  const { db, devices, registrationId } = await registered()
  await db.query(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?)
     INSERT INTO push_devices
     SELECT 'r' || i, 'h' || i, 'd', 'ios', 't', NULL, NULL, 1000000, 1000000 FROM n`,
    [PUSH_LIMITS.maxDevices - 1]
  )
  expect(await devices.upsert({ ...phone, hostFingerprint: 'new' })).toEqual({
    ok: false,
    reason: 'too_many_devices'
  })
  expect(await devices.upsert({ ...phone, token: 'token-2' })).toEqual({ ok: true, registrationId })
})

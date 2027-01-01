import { cleanCloudServiceOrigin } from '#shared/network/cloud-service-url'

// Our phone apps get alerts only from our own gateway, and alert text must not reach another one by a typo.
const OWN_GATEWAY = 'https://push.ihusay.com'

export function resolvePushGatewayOrigin(env: NodeJS.ProcessEnv, packaged: boolean): string {
  const configured = env.ORCA_PUSH_GATEWAY_URL?.trim()
  const origin = cleanCloudServiceOrigin(configured, !packaged)
  if (configured && !origin) {
    console.warn(`[push] ORCA_PUSH_GATEWAY_URL is not a valid origin; using ${OWN_GATEWAY}`)
  }
  return origin ?? OWN_GATEWAY
}

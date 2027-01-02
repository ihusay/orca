import type { WorkerCrew } from '#shared/agent-status/presentation/worker-crew'
import type { Translate } from '../i18n/mobile-i18n'

/** How many of an agent's workers still run, out of all it has. */
export function workerCountLabel({ running, total }: WorkerCrew, t: Translate): string {
  return t('agents.list.workersRunning', 'Workers {{running}}/{{total}}', { running, total })
}

export function workerFailedLabel({ failed }: WorkerCrew, t: Translate): string | null {
  return failed ? t('agents.list.workersFailed', '{{failed}} failed', { failed }) : null
}

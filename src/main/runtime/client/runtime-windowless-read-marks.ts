import { activityMarkRegistryForStore } from './activity-marks/activity-mark-registry'
import { OrcaRuntimeWithPtyForegroundProcessReads } from './runtime-client-state'

/** ihusay fork (unread markers): orcad keeps read state itself while no desktop window publishes verdicts. */
export abstract class OrcaRuntimeWithWindowlessReadMarks extends OrcaRuntimeWithPtyForegroundProcessReads {
  /** The host's read marks while no window publishes verdicts; null otherwise. */
  readWindowlessReadMarks(): Readonly<Record<string, number>> | null {
    if (this.agentList.read()) {
      return null
    }
    return activityMarkRegistryForStore(this.store)?.marks().acknowledgedAgentsByPaneKey ?? null
  }

  /** With no window, a moved mark is what changes the list's unread rows. */
  noteActivityMarksChanged(): void {
    this.agentList.noteMarksChanged()
  }
}

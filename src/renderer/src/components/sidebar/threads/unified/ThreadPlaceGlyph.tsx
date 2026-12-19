import { Archive, Check, Clock } from 'lucide-react'

/** What a quiet row's corner shows beside its time: read, or where the user put the thread. */
export type ThreadPlace = 'read' | 'snoozed' | 'done'

/** Decorative: the row's label and its section already say so. */
export function ThreadPlaceGlyph({ place }: { place: ThreadPlace }): React.JSX.Element {
  const Icon = place === 'read' ? Check : place === 'snoozed' ? Clock : Archive
  return (
    <Icon
      aria-hidden
      className={
        place === 'read'
          ? 'size-3.5 shrink-0 text-muted-foreground/75'
          : 'size-3.5 shrink-0 text-muted-foreground'
      }
    />
  )
}

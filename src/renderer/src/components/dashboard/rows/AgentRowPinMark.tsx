import { Pin } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'

/** Marks an agent whose tab is pinned. */
export function AgentRowPinMark(): React.JSX.Element {
  const t = useTranslate()
  const label = t('auto.components.sidebar.WorkspaceKanbanCard.cefae8983e', 'Pinned')
  return (
    <span className="inline-flex shrink-0 text-muted-foreground" title={label}>
      <Pin className="size-2.5" role="img" aria-label={label} />
    </span>
  )
}

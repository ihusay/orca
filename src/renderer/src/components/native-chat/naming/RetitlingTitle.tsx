import { useState } from 'react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'

// Stepped: each step is one small repaint. The light is the text's own colour on a dimmed title.
const SWEEP =
  'text-muted-foreground shimmer shimmer-color-foreground shimmer-duration-2400 shimmer-steps-30 motion-reduce:animate-none'

/** A title that light sweeps over while its host writes a new one, which then fades in. */
export function RetitlingTitle({
  retitling,
  className,
  children
}: {
  retitling: boolean
  className?: string
  children: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  const [retitled, setRetitled] = useState(false)
  if (retitling && !retitled) {
    setRetitled(true)
  }
  return (
    <span
      key={retitling ? 'retitling' : 'title'}
      data-tab-retitling={retitling ? '' : undefined}
      aria-busy={retitling || undefined}
      className={cn(
        className,
        retitling && SWEEP,
        !retitling && retitled && 'animate-in fade-in duration-200 motion-reduce:animate-none'
      )}
    >
      {children}
      {retitling ? (
        <span className="sr-only">
          {t('components.tab.bar.regenerateTitle.active', 'Regenerating title')}
        </span>
      ) : null}
    </span>
  )
}

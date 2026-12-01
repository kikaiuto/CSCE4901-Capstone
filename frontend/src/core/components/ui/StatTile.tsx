import type { ReactNode } from 'react'
import { cn } from '@/core/lib/cn'
import { Figure, type FigureKind, type FigureTone } from './Figure'

export interface StatTileProps {
  label: string
  value: string | null
  kind?: FigureKind
  places?: number
  tone?: FigureTone
  detail?: ReactNode
  emptyLabel?: string
  className?: string
}

export function StatTile({
  label,
  value,
  kind = 'decimal',
  places,
  tone = 'default',
  detail,
  emptyLabel = 'Not tracked yet',
  className,
}: StatTileProps) {
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <p className="section-label">{label}</p>
      {value === null ? (
        <span aria-label={emptyLabel}className="figure text-2xl tracking-tight text-ink-faint">
          —
        </span>
      ) : (
        <Figure value={value} kind={kind} places={places} tone={tone} className="text-2xl tracking-tight" />
      )}
      {detail && <p className="text-xs text-ink-muted">{detail}</p>}
    </div>
  )
}

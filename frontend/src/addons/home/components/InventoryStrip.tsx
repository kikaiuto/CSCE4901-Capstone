import { Figure, type FigureKind } from '@/core/components/ui/Figure'
import { riseAt } from '@/core/lib/motion'
import { cn } from '@/core/lib/cn'
import type { InventoryDashboardSummary } from '../fixtures/dashboard'
import { useInventoryDashboard } from '../hooks/useInventoryDashboard'

interface Tile {
  key: keyof InventoryDashboardSummary
  label: string
  kind: FigureKind
  places?: number
  alert?: boolean
}

const TILES: Tile[] = [
  { key: 'inventory_value', label: 'Inventory value', kind: 'money', places: 0 },
  { key: 'available_units', label: 'Available units', kind: 'quantity' },
  { key: 'low_stock_products', label: 'Low stock', kind: 'quantity', alert: true },
  { key: 'out_of_stock_products', label: 'Out of stock', kind: 'quantity', alert: true },
]

export interface InventoryStripProps {
  fresh?: boolean
}

export function InventoryStrip({ fresh = false }: InventoryStripProps) {
  const { record, error } = useInventoryDashboard()

  if (!record) {
    return (
      <p
        role={error ? 'alert' : 'status'}
        className={cn('border-b border-line py-5 text-base', error ? 'text-negative' : 'text-ink-muted')}
      >
        {error ?? 'Loading stock figures…'}
      </p>
    )
  }

  return (
    <dl
      aria-label="Inventory"
      className="grid grid-cols-2 gap-x-10 gap-y-7 border-b border-line py-7 sm:grid-cols-4"
    >
      {TILES.map((tile, index) => {
        const value = String(record[tile.key])
        return (
          <div
            key={tile.key}
            className={cn(fresh && 'rise', 'flex flex-col gap-1.5')}
            style={fresh ? riseAt(index + 7) : undefined}
          >
            <dt className="section-label">{tile.label}</dt>
            <dd>
              <Figure
                value={value}
                kind={tile.kind}
                places={tile.places}
                tone={tile.alert && Number(value) > 0 ? 'negative' : 'default'}
                className="text-2xl tracking-tight"
              />
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

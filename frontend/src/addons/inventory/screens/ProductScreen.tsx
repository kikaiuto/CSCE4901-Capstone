import { useMemo, useState } from 'react'
import { useParams } from 'react-router'
import { ActionBar } from '@/core/components/ui/ActionBar'
import { Button } from '@/core/components/ui/Button'
import { EmptyState } from '@/core/components/ui/EmptyState'
import { Figure, type FigureTone } from '@/core/components/ui/Figure'
import { PageHeader } from '@/core/components/ui/PageHeader'
import { SegmentedControl } from '@/core/components/ui/SegmentedControl'
import { StatTile } from '@/core/components/ui/StatTile'
import { StatusPill } from '@/core/components/ui/StatusPill'
import { ColumnHeaders, Table, TBody, Td, Th, Tr } from '@/core/components/ui/Table'
import { ChartCard, StepAreaChart, chartColor, type StockPoint } from '@/core/components/charts'
import { cn } from '@/core/lib/cn'
import { useFirstVisit } from '@/core/lib/useFirstVisit'
import { overlayFor } from '@/core/app/overlays'
import { useRecordPager } from '@/core/app/useRecordPager'
import { ReorderControl } from '../components/ReorderControl'
import { categoryNames, useCategories, useProducts } from '../hooks/useCatalog'
import { useProductHealth } from '../hooks/useProductHealth'
import { useStockHistory } from '../hooks/useStockHistory'
import type { StockStatus } from '../fixtures/health'
import { openDocuments, type StockWindow } from '../fixtures/stock'

const WINDOWS = [
  { id: '30D' as const, label: '30D' },
  { id: '60D' as const, label: '60D' },
  { id: '90D' as const, label: '90D' },
]

const STOCK_STATUS: Record<StockStatus, { label: string; tone: FigureTone }> = {
  HEALTHY: { label: 'At or above safety stock', tone: 'default' },
  LOW_STOCK: { label: 'Below safety stock', tone: 'negative' },
  OUT_OF_STOCK: { label: 'Out of stock', tone: 'negative' },
}

export function ProductScreen() {
  const { sku } = useParams()
  const [range, setRange] = useState<StockWindow>('60D')
  const products = useProducts()
  const categories = useCategories()
  const names = useMemo(() => categoryNames(categories.items), [categories.items])
  const product = products.items.find((item) => item.sku === sku)
  const fresh = useFirstVisit(`inventory/product/${sku}`)
  const health = useProductHealth(product?.product_id)
  const stock = useStockHistory(range)
  const status = health.record ? STOCK_STATUS[health.record.status] : null
  const restock = health.record?.suggested_restock_quantity ?? 0

  useRecordPager(
    products.items,
    (row) => row.sku === sku,
    (row) => `/inventory/products/${row.sku}`,
    'product',
  )

  const overlay = overlayFor('S-05')

  const data = useMemo(() => {
    const history = stock.series.map((point) => ({ ...point }) as Record<string, unknown>)
    const byLabel = new Map(history.map((point) => [point.label as string, point]))

    for (const row of overlay?.rows(range) ?? []) {
      const existing = byLabel.get(row.label)
      if (existing) Object.assign(existing, row)
      else history.push({ ...row })
    }

    return history as StockPoint[]
  }, [range, stock.series, overlay])

  const actions = (
    <ActionBar
      preview={
        product && (
          <span>
            Unit cost <Figure value={product.unit_cost} places={4} tone="muted" /> · avg cost{' '}
            <Figure value={product.average_cost} places={4} tone="muted" /> · safety{' '}
            <Figure value={String(product.safety_stock_threshold)} kind="quantity" tone="muted" />
            {restock > 0 && (
              <>
                {' '}
                · reorder <Figure value={String(restock)} kind="quantity" tone="muted" />
              </>
            )}
          </span>
        )
      }
    >
      <Button shortcut="A" unwired>
        Adjust
      </Button>
      <ReorderControl product={product} quantity={health.record ? restock : null} />
    </ActionBar>
  )

  if (products.error) {
    return (
      <div className="mx-auto max-w-6xl pb-16">
        <PageHeader title={sku ?? ''} />
        <p role="alert" className="py-4 text-base text-negative">
          {products.error}
        </p>
        {actions}
      </div>
    )
  }

  if (products.loading) {
    return (
      <div className="mx-auto max-w-6xl pb-16">
        <PageHeader title={sku ?? ''} />
        <p role="status" className="py-4 text-base text-ink-muted">
          Loading product…
        </p>
        {actions}
      </div>
    )
  }

  if (!product) {
    return (
      <div className="mx-auto max-w-6xl pb-16">
        <PageHeader title={sku ?? ''} />
        <EmptyState
          title="No product with this SKU"
          detail={`Nothing in this organization's catalog is filed under ${sku}.`}
        />
        {actions}
      </div>
    )
  }

  const safetyStock = product.safety_stock_threshold
  const category = names.get(product.category_id)
  const availableDetail = health.error ?? status?.label ?? 'Checking stock…'

  return (
    <div className={cn(fresh && 'rise', 'mx-auto max-w-6xl pb-16')}>
      <PageHeader
        title={product.name}
        meta={
          <span className="text-md text-ink-muted">
            <span className="figure">{product.sku}</span>
            {category && <span> · {category}</span>}
          </span>
        }
      />

      <dl className="mt-7 grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-6 sm:grid-cols-6">
        <StatTile label="On hand" value={null} detail={`safety stock ${safetyStock}`} />
        <StatTile label="Committed" value={null} detail="confirmed orders" />
        <StatTile
          label="Available"
          value={health.record ? String(health.record.quantity) : null}
          kind="quantity"
          tone={status?.tone}
          detail={availableDetail}
          emptyLabel={health.error ? 'Could not load' : 'Loading'}
        />
        <StatTile label="Incoming" value={null} detail="open purchase orders" />
        <StatTile label="Moving avg cost" value={product.average_cost} places={4} />
        <StatTile label="Unit price" value={product.unit_price} kind="money" />
      </dl>

      <div className="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-[1.5fr_1fr]">
        <ChartCard
          title={`Stock on hand · ${range}`}
          description={`Sample units on hand over the last ${range}, with the forecast after today and this product's safety stock level`}
          height={240}
          figures={<span className="text-micro text-ink-faint">Sample data</span>}
          controls={
            <SegmentedControl
              options={WINDOWS}
              value={range}
              onChange={setRange}
              label="Chart range"
            />
          }
          series={[
            { key: 'onHand', label: 'On hand', color: chartColor.current, shape: 'line' },
            { key: 'projected', label: 'Forecast', color: chartColor.highlight, shape: 'dashed' },
            { key: 'safety', label: 'Safety stock', color: 'var(--color-negative)', shape: 'dashed' },
          ]}
          table={{
            caption: `Stock on hand over ${range}`,
            categoryLabel: 'Date',
            categories: stock.series.map((point) => point.label),
            rows: [
              {
                key: 'onHand',
                label: 'On hand',
                values: stock.series.map((point) => String(point.onHand)),
              },
            ],
          }}
        >
          <StepAreaChart
            data={data}
            color={chartColor.current}
            format={String}
            safetyStock={safetyStock}
            safetyColor="var(--color-negative)"
            todayLabel={stock.todayLabel}
            riskFrom={overlay?.risk?.from}
            riskTo={overlay?.risk?.to}
            riskColor="var(--color-negative)"
            overlay={overlay?.spec}
          />
        </ChartCard>

        <section className="rounded-card border border-line bg-surface p-5">
          <div className="flex items-baseline justify-between">
            <h2 className="section-label">Stock ledger</h2>
            <span className="text-micro text-ink-faint">Sample data</span>
          </div>

          <Table className="mt-3">
            <ColumnHeaders>
              <Th className="pl-0">Date</Th>
              <Th>Source</Th>
              <Th align="right">Δ</Th>
              <Th align="right" className="pr-0">
                Bal
              </Th>
            </ColumnHeaders>
            <TBody>
              {stock.rows.map((entry) => (
                <Tr key={entry.ledger_id}>
                  <Td className="pl-0">
                    <span className="figure text-ink-muted">{entry.created_at.slice(5, 10)}</span>
                  </Td>
                  <Td>
                    <span className="figure">{entry.reference_document ?? 'No document'}</span>
                  </Td>
                  <Td align="right">
                    <Figure
                      value={String(entry.change_quantity)}
                      kind="quantity"
                      sign="always"
                      tone="signed"
                    />
                  </Td>
                  <Td align="right" className="pr-0">
                    <Figure value={String(entry.resulting_on_hand)} kind="quantity" />
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </section>
      </div>

      <section className="mt-9">
        <div className="flex items-baseline justify-between">
          <h2 className="section-label">Open documents for this item</h2>
          <span className="text-micro text-ink-faint">Sample data</span>
        </div>

        <Table className="mt-3">
          <ColumnHeaders>
            <Th className="pl-3">Document</Th>
            <Th>Party</Th>
            <Th>Expected</Th>
            <Th align="right">Qty</Th>
            <Th className="w-32 pl-6">Status</Th>
            <Th align="right" className="w-28">
              Action
            </Th>
          </ColumnHeaders>
          <TBody>
            {openDocuments.map((doc) => (
              <Tr key={doc.id}>
                <Td className="pl-3">
                  <span className="figure">{doc.document}</span>
                </Td>
                <Td>{doc.party}</Td>
                <Td>
                  <span className="figure text-ink-muted">{doc.expected}</span>
                </Td>
                <Td align="right">
                  <Figure value={doc.quantity} kind="quantity" sign="always" tone="signed" />
                </Td>
                <Td className="pl-6">
                  <StatusPill status={doc.status} />
                </Td>
                <Td align="right">
                  <button
                    type="button"
                    aria-disabled="true"
                    title="Not wired up yet"
                    className="text-base text-accent"
                  >
                    {doc.action}
                  </button>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>

      {actions}
    </div>
  )
}

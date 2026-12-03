import { useState } from 'react'
import { messageOf, useMutation } from '@/core/app/data'
import { notify } from '@/core/app/notify'
import { Button } from '@/core/components/ui/Button'
import { Select } from '@/core/components/ui/Select'
import type { ProductResponse } from '../fixtures/catalog'
import { createDraftPurchaseOrder, useSuppliers } from '../hooks/useReorder'

export interface ReorderControlProps {
  product: ProductResponse | undefined
  quantity: number | null
}

export function ReorderControl({ product, quantity }: ReorderControlProps) {
  const [open, setOpen] = useState(false)
  const [supplierId, setSupplierId] = useState('')
  const suppliers = useSuppliers(open)
  const create = useMutation(createDraftPurchaseOrder)

  const start = () => {
    if (!product) {
      notify.error('Open a product to reorder it')
      return
    }
    if (quantity === null) {
      notify.info('Stock is still loading')
      return
    }
    if (quantity <= 0) {
      notify.info('Stock is at or above safety stock, so there is nothing to reorder')
      return
    }
    setOpen((current) => !current)
  }

  const submit = async () => {
    if (!product || quantity === null || !supplierId) return
    try {
      const po = await create.run({
        supplierId,
        productId: product.product_id,
        quantity,
        unitCost: product.unit_cost,
      })
      notify.success(`Draft purchase order ${po.number} created`)
      setOpen(false)
      setSupplierId('')
    } catch (cause) {
      notify.error(messageOf(cause, 'Could not create the purchase order'))
    }
  }

  const empty = open && !suppliers.loading && !suppliers.error && suppliers.items.length === 0

  return (
    <>
      {open && (
        <div className="flex items-center gap-2.5">
          {suppliers.loading && <span className="text-xs text-ink-muted">Loading suppliers…</span>}
          {suppliers.error && (
            <span role="alert" className="text-xs text-negative">
              {suppliers.error}
            </span>
          )}
          {empty && (
            <span role="status" className="text-xs text-ink-muted">
              No suppliers yet. Add one in Procurement before reordering.
            </span>
          )}
          {suppliers.items.length > 0 && (
            <>
              <Select
                label="Supplier"
                labelHidden
                size="sm"
                value={supplierId}
                onChange={(event) => setSupplierId(event.target.value)}
                options={[
                  { value: '', label: 'Choose a supplier' },
                  ...suppliers.items.map((s) => ({ value: s.supplier_id, label: s.name })),
                ]}
              />
              <Button size="sm" loading={create.pending} onClick={submit}>
                Create draft PO
              </Button>
            </>
          )}
        </div>
      )}
      <Button variant="primary" shortcut="R" onClick={start}>
        Reorder
      </Button>
    </>
  )
}

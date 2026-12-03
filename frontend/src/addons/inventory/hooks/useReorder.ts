import { useList } from '@/core/app/data'
import { authorized } from '@/core/app/session'
import type { PurchaseOrderResponse, ReorderRequest, SupplierResponse } from '../fixtures/reorder'

export const useSuppliers = (enabled: boolean) =>
  useList<SupplierResponse>(enabled ? '/api/procurement/suppliers' : null)

export function createDraftPurchaseOrder(
  request: ReorderRequest,
  signal: AbortSignal,
): Promise<PurchaseOrderResponse> {
  return authorized<PurchaseOrderResponse>('/api/procurement/purchase-orders', {
    method: 'POST',
    body: {
      supplier_id: request.supplierId,
      lines: [
        {
          product_id: request.productId,
          quantity: request.quantity,
          unit_cost: request.unitCost,
        },
      ],
    },
    signal,
  })
}

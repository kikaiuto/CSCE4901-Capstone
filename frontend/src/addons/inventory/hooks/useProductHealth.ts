import { useRecord } from '@/core/app/data'
import type { InventoryHealthResponse } from '../fixtures/health'

export const useProductHealth = (productId: string | undefined) =>
  useRecord<InventoryHealthResponse>(
    productId ? `/api/inventory/products/${productId}/health` : null,
  )

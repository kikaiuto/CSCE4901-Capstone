import { describe, expect, it } from 'vitest'
import { jsonResponse, mockFetch } from '@/core/test/fetch'
import { createDraftPurchaseOrder } from './useReorder'

const fetchMock = mockFetch()

describe('createDraftPurchaseOrder', () => {
  it('posts one line for the product with the supplier and no totals', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ po_id: 'po-1', number: 'PO-0001', supplier_id: 's-1', status: 'DRAFT', total: '1100.00' }, 201),
    )

    const po = await createDraftPurchaseOrder(
      { supplierId: 's-1', productId: 'prod-lap-01', quantity: 2, unitCost: '550.0000' },
      new AbortController().signal,
    )

    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toBe('/api/procurement/purchase-orders')
    expect(init?.method).toBe('POST')
    expect(JSON.parse(String(init?.body))).toEqual({
      supplier_id: 's-1',
      lines: [{ product_id: 'prod-lap-01', quantity: 2, unit_cost: '550.0000' }],
    })
    expect(po.number).toBe('PO-0001')
  })
})

import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notify } from '@/core/app/notify'
import { jsonResponse, mockFetch } from '@/core/test/fetch'
import { renderWithRouter } from '@/core/test/renderWithRouter'
import { demoCategories, demoProducts } from '../fixtures/catalog'
import type { InventoryHealthResponse } from '../fixtures/health'
import { ProductScreen } from './ProductScreen'

const fetchMock = mockFetch()

const lowStock: InventoryHealthResponse = {
  product_id: 'prod-lap-01',
  quantity: 3,
  safety_stock_threshold: 5,
  status: 'LOW_STOCK',
  suggested_restock_quantity: 2,
}

function serve(health: () => Response = () => jsonResponse(lowStock)) {
  const routes: [string, () => Response][] = [
    ['/health', health],
    ['/categories', () => jsonResponse(demoCategories)],
    ['/products', () => jsonResponse(demoProducts)],
  ]
  fetchMock.mockImplementation(async (input) => {
    const match = routes.find(([fragment]) => String(input).includes(fragment))
    return match ? match[1]() : jsonResponse({ error: 'not_found', message: 'No route', details: {} }, 404)
  })
}

function renderAt(sku: string) {
  return renderWithRouter(<ProductScreen />, {
    path: `/inventory/products/${sku}`,
    routePath: '/inventory/products/:sku',
  })
}

beforeEach(() => {
  serve()
})

describe('ProductScreen', () => {
  it('shows the product the SKU in the URL names', async () => {
    renderAt('ACC-01')

    expect(await screen.findByRole('heading', { name: 'Wireless Mouse' })).toBeInTheDocument()
    expect(screen.getByText('ACC-01')).toBeInTheDocument()
    expect(screen.getByText('· Accessories')).toBeInTheDocument()
  })

  it('reads cost and price from the catalog and leaves untracked stock blank', async () => {
    renderAt('LAP-01')

    await screen.findByRole('heading', { name: 'Business Laptop' })
    expect(screen.getAllByText('550.0000').length).toBeGreaterThan(0)
    expect(screen.getByText('$899.00')).toBeInTheDocument()
    expect(await screen.findByText('Below safety stock')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Not tracked yet')).toHaveLength(3)
  })

  it('reads available stock, its status and the restock amount from the health endpoint', async () => {
    renderAt('LAP-01')

    expect(await screen.findByText('Below safety stock')).toBeInTheDocument()
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(
      '/api/inventory/products/prod-lap-01/health',
    )
    expect(screen.getByText(/· reorder/)).toHaveTextContent('· reorder 2')
  })

  it('names an empty shelf', async () => {
    serve(() => jsonResponse({ ...lowStock, quantity: 0, status: 'OUT_OF_STOCK', suggested_restock_quantity: 5 }))
    renderAt('LAP-01')

    expect(await screen.findByText('Out of stock')).toBeInTheDocument()
  })

  it('keeps the product on screen when the health check fails', async () => {
    serve(() => jsonResponse({ error: 'server_error', message: 'Stock check failed', details: {} }, 500))
    renderAt('LAP-01')

    expect(await screen.findByText('Stock check failed')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Business Laptop' })).toBeInTheDocument()
    expect(screen.queryByText(/· reorder/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Could not load')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Not tracked yet')).toHaveLength(3)
  })

  it('says so when no product carries the SKU', async () => {
    renderAt('ZZ-999')

    expect(await screen.findByText('No product with this SKU')).toBeInTheDocument()
  })

  it('says what went wrong when the catalog cannot load', async () => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ error: 'forbidden', message: 'Your role cannot see products', details: {} }, 403),
    )
    renderAt('LAP-01')

    expect(await screen.findByRole('alert')).toHaveTextContent('Your role cannot see products')
  })

  it('leaves Adjust unwired and Reorder live', async () => {
    renderAt('LAP-01')

    await screen.findByRole('heading', { name: 'Business Laptop' })
    expect(screen.getByRole('button', { name: /Adjust/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: /Reorder/ })).not.toHaveAttribute('aria-disabled')
  })

  describe('Reorder', () => {
    const suppliers = [
      { supplier_id: 's-1', name: 'Demo Supplier 1', supplier_terms: 'Net 30', lead_time_days: null },
      { supplier_id: 's-2', name: 'Demo Supplier 2', supplier_terms: null, lead_time_days: 5 },
    ]

    function serveReorder(options: { suppliers?: unknown[]; create?: () => Response } = {}) {
      fetchMock.mockImplementation(async (input, init) => {
        const url = String(input)
        if (url.includes('/purchase-orders') && init?.method === 'POST') {
          return (
            options.create?.() ??
            jsonResponse({ po_id: 'po-1', number: 'PO-0007', supplier_id: 's-2', status: 'DRAFT', total: '1100.00' }, 201)
          )
        }
        if (url.includes('/suppliers')) return jsonResponse(options.suppliers ?? suppliers)
        if (url.includes('/health')) return jsonResponse(lowStock)
        if (url.includes('/categories')) return jsonResponse(demoCategories)
        if (url.includes('/products')) return jsonResponse(demoProducts)
        return jsonResponse({ error: 'not_found', message: 'No route', details: {} }, 404)
      })
    }

    async function openPicker() {
      const user = userEvent.setup()
      renderAt('LAP-01')
      await screen.findByText('Below safety stock')
      await user.click(screen.getByRole('button', { name: /Reorder/ }))
      return user
    }

    afterEach(() => {
      vi.restoreAllMocks()
    })

    it('asks for a supplier, then drafts the order with the suggested quantity', async () => {
      serveReorder()
      const success = vi.spyOn(notify, 'success')
      const user = await openPicker()

      await user.selectOptions(await screen.findByLabelText('Supplier'), 's-2')
      await user.click(screen.getByRole('button', { name: 'Create draft PO' }))

      await waitFor(() => expect(success).toHaveBeenCalledWith('Draft purchase order PO-0007 created'))
      const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')
      expect(String(post?.[0])).toBe('/api/procurement/purchase-orders')
      expect(JSON.parse(String(post?.[1]?.body))).toEqual({
        supplier_id: 's-2',
        lines: [{ product_id: 'prod-lap-01', quantity: 2, unit_cost: '550.0000' }],
      })
    })

    it('does not create anything until a supplier is chosen', async () => {
      serveReorder()
      const user = await openPicker()

      await screen.findByLabelText('Supplier')
      await user.click(screen.getByRole('button', { name: 'Create draft PO' }))

      expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false)
    })

    it('shows an error toast when the order is refused', async () => {
      serveReorder({
        create: () => jsonResponse({ error: 'forbidden', message: 'Not allowed to manage procurement', details: {} }, 403),
      })
      const error = vi.spyOn(notify, 'error')
      const user = await openPicker()

      await user.selectOptions(await screen.findByLabelText('Supplier'), 's-1')
      await user.click(screen.getByRole('button', { name: 'Create draft PO' }))

      await waitFor(() => expect(error).toHaveBeenCalledWith('Not allowed to manage procurement'))
    })

    it('says plainly when the organization has no suppliers', async () => {
      serveReorder({ suppliers: [] })
      await openPicker()

      expect(await screen.findByText(/No suppliers yet/)).toBeInTheDocument()
      expect(screen.queryByLabelText('Supplier')).not.toBeInTheDocument()
    })

    it('has nothing to reorder when stock is at the safety level', async () => {
      serveReorder()
      fetchMock.mockImplementation(async (input) => {
        const url = String(input)
        if (url.includes('/health')) {
          return jsonResponse({ ...lowStock, quantity: 9, status: 'HEALTHY', suggested_restock_quantity: 0 })
        }
        if (url.includes('/categories')) return jsonResponse(demoCategories)
        return jsonResponse(demoProducts)
      })
      const info = vi.spyOn(notify, 'info')
      const user = userEvent.setup()
      renderAt('LAP-01')

      await screen.findByText('At or above safety stock')
      await user.click(screen.getByRole('button', { name: /Reorder/ }))

      expect(info).toHaveBeenCalledWith('Stock is at or above safety stock, so there is nothing to reorder')
      expect(screen.queryByLabelText('Supplier')).not.toBeInTheDocument()
    })
  })
})

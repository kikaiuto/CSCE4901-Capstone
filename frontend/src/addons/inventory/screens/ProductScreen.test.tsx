import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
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

  it('leaves Adjust and Reorder unwired', async () => {
    renderAt('LAP-01')

    await screen.findByRole('heading', { name: 'Business Laptop' })
    expect(screen.getByRole('button', { name: /Adjust/ })).toHaveAttribute('aria-disabled', 'true')
    expect(screen.getByRole('button', { name: /Reorder/ })).toHaveAttribute('aria-disabled', 'true')
  })
})

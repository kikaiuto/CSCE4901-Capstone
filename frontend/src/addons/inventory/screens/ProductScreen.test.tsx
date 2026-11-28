import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { jsonResponse, mockFetch } from '@/core/test/fetch'
import { renderWithRouter } from '@/core/test/renderWithRouter'
import { demoCategories, demoProducts } from '../fixtures/catalog'
import { ProductScreen } from './ProductScreen'

const fetchMock = mockFetch()

function serve(products = demoProducts, categories = demoCategories) {
  fetchMock.mockImplementation(async (input) =>
    String(input).includes('/categories') ? jsonResponse(categories) : jsonResponse(products),
  )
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

  it('reads cost and price from the catalog and leaves stock untracked', async () => {
    renderAt('LAP-01')

    await screen.findByRole('heading', { name: 'Business Laptop' })
    expect(screen.getAllByText('550.0000').length).toBeGreaterThan(0)
    expect(screen.getByText('$899.00')).toBeInTheDocument()
    expect(screen.getAllByLabelText('Not tracked yet')).toHaveLength(4)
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

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { demoCustomers, demoOrders } from '@/addons/sales/fixtures/orders'
import { jsonResponse, mockFetch } from '@/core/test/fetch'
import { renderWithRouter } from '@/core/test/renderWithRouter'
import { OrdersScreen } from './OrdersScreen'

const fetchMock = mockFetch()

function serve(orders = demoOrders, customers = demoCustomers) {
  fetchMock.mockImplementation(async (input) =>
    String(input).includes('/customers') ? jsonResponse(customers) : jsonResponse(orders),
  )
}

function bodyRows() {
  const [, ...rows] = screen.getAllByRole('row')
  return rows
}

async function loaded() {
  await waitFor(() => expect(bodyRows()).toHaveLength(demoOrders.length))
}

beforeEach(() => {
  serve()
})

describe('OrdersScreen', () => {
  it('lists every order the API returns when the All tab is active', async () => {
    renderWithRouter(<OrdersScreen />)

    await loaded()
    expect(screen.getByText('4 orders')).toBeInTheDocument()
  })

  it('asks for the orders and the customers of the signed-in organization', async () => {
    renderWithRouter(<OrdersScreen />)

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const urls = fetchMock.mock.calls.map(([input]) => String(input)).sort()
    expect(urls).toEqual(['/api/sales/customers', '/api/sales/orders'])
  })

  it('shows the server total, the customer name and the order date', async () => {
    renderWithRouter(<OrdersScreen />)

    await loaded()
    const [, second] = bodyRows()
    expect(within(second).getByText('2,140.00')).toBeInTheDocument()
    expect(within(second).getByText('Blue Oak Builders')).toBeInTheDocument()
    expect(within(second).getByText('2026-09-24')).toBeInTheDocument()
  })

  it('links each order through to its record by id', async () => {
    renderWithRouter(<OrdersScreen />)

    expect(await screen.findByRole('link', { name: 'A3F09C1E' })).toHaveAttribute(
      'href',
      `/sales/orders/${demoOrders[0].order_id}`,
    )
  })

  it('marks a customer the list cannot name instead of showing its id', async () => {
    serve(demoOrders, [])
    renderWithRouter(<OrdersScreen />)

    await loaded()
    expect(screen.getAllByLabelText('Customer not found')).toHaveLength(demoOrders.length)
    expect(screen.queryByText(demoOrders[0].customer_id)).not.toBeInTheDocument()
  })

  it('filters the table down to drafts', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('tab', { name: /Draft/ }))

    expect(bodyRows()).toHaveLength(1)
    expect(screen.getByText('A3F09C1E')).toBeInTheDocument()
    expect(screen.queryByText('7B2E4D90')).not.toBeInTheDocument()
  })

  it('filters down to the cancelled order', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('tab', { name: /Cancelled/ }))

    expect(bodyRows()).toHaveLength(1)
    expect(screen.getByText('4D6A8B13')).toBeInTheDocument()
  })

  it('returns to the full list when All is chosen again', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('tab', { name: /Draft/ }))
    await userEvent.click(screen.getByRole('tab', { name: /^All/ }))

    expect(bodyRows()).toHaveLength(demoOrders.length)
  })

  it('keeps the bulk bar hidden until a row is selected', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
  })

  it('raises the bulk bar when a row is selected', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select A3F09C1E' }))

    expect(screen.getByText(/selected/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Confirm/ })).toBeInTheDocument()
  })

  it('counts multiple selected rows', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select A3F09C1E' }))
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select 7B2E4D90' }))

    const bar = screen.getByText(/selected/).closest('div') as HTMLElement
    expect(within(bar).getByText('2')).toBeInTheDocument()
  })

  it('selects every visible row from the header checkbox', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select every order' }))

    const bar = screen.getByText(/selected/).closest('div') as HTMLElement
    expect(within(bar).getByText(String(demoOrders.length))).toBeInTheDocument()
  })

  it('clears the selection from the bulk bar', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select A3F09C1E' }))
    await userEvent.click(screen.getByRole('button', { name: 'Clear selection' }))

    expect(screen.queryByText(/selected/)).not.toBeInTheDocument()
  })

  it('marks the header checkbox mixed for a partial selection', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select A3F09C1E' }))

    expect(screen.getByRole('checkbox', { name: 'Select every order' })).toHaveAttribute(
      'aria-checked',
      'mixed',
    )
  })

  it('leaves the write actions visibly unwired', async () => {
    renderWithRouter(<OrdersScreen />)
    await loaded()

    expect(screen.getByRole('button', { name: /New order/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByRole('button', { name: /Export/ })).toHaveAttribute('aria-disabled', 'true')

    await userEvent.click(screen.getByRole('checkbox', { name: 'Select A3F09C1E' }))
    expect(screen.getByRole('button', { name: /Confirm/ })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })
})

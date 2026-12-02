import { describe, expect, it } from 'vitest'
import { demoCustomers, demoOrders } from '../fixtures/orders'
import { countByStatus, customerNames, orderReference, statusOf } from './useOrders'

describe('countByStatus', () => {
  it('counts every order once under All and once under its own status', () => {
    expect(countByStatus(demoOrders)).toEqual({
      all: 4,
      draft: 1,
      confirmed: 1,
      fulfilled: 1,
      cancelled: 1,
    })
  })

  it('counts nothing for an empty list', () => {
    expect(countByStatus([])).toEqual({ all: 0, draft: 0, confirmed: 0, fulfilled: 0, cancelled: 0 })
  })
})

describe('statusOf', () => {
  it('reads the API spelling as the screen status', () => {
    expect(statusOf(demoOrders[0])).toBe('draft')
  })
})

describe('customerNames', () => {
  it('maps each customer id to its name', () => {
    expect(customerNames(demoCustomers).get(demoCustomers[1].customer_id)).toBe('Blue Oak Builders')
  })
})

describe('orderReference', () => {
  it('shortens the order id to its first eight characters', () => {
    expect(orderReference(demoOrders[0])).toBe('A3F09C1E')
  })
})

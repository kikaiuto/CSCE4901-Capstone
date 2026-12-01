import { describe, expect, it } from 'vitest'
import type { LedgerRow } from '../fixtures/stock'
import { seriesFromLedger } from './useStockHistory'

function row(day: string, balance: number, time = '12:00:00'): LedgerRow {
  return {
    ledger_id: `l-${day}-${balance}`,
    product_id: 'p',
    change_quantity: 0,
    resulting_on_hand: balance,
    unit_cost: '1.0000',
    reference_document: null,
    user_id: null,
    created_at: `${day}T${time}Z`,
  }
}

const today = '2026-09-30'

describe('seriesFromLedger', () => {
  it('orders newest-first rows by time and closes the line at today', () => {
    const rows = [row('2026-09-20', 10), row('2026-09-12', 58), row('2026-09-05', 8)]

    expect(seriesFromLedger(rows, today, '30D')).toEqual([
      { label: 'Sep 5', onHand: 8 },
      { label: 'Sep 12', onHand: 58 },
      { label: 'Sep 20', onHand: 10 },
      { label: 'Sep 30', onHand: 10 },
    ])
  })

  it('opens the window at the balance carried in from before it', () => {
    const rows = [row('2026-09-10', 30), row('2026-08-20', 41)]

    expect(seriesFromLedger(rows, today, '30D')).toEqual([
      { label: 'Sep 1', onHand: 41 },
      { label: 'Sep 10', onHand: 30 },
      { label: 'Sep 30', onHand: 30 },
    ])
  })

  it('keeps the last balance when several rows land on one day', () => {
    const rows = [row('2026-09-12', 40, '12:30:00'), row('2026-09-12', 58, '11:30:00')]

    expect(seriesFromLedger(rows, today, '30D')).toEqual([
      { label: 'Sep 12', onHand: 40 },
      { label: 'Sep 30', onHand: 40 },
    ])
  })

  it('draws a flat line when nothing moved inside the window', () => {
    expect(seriesFromLedger([row('2026-06-01', 12)], today, '30D')).toEqual([
      { label: 'Sep 1', onHand: 12 },
      { label: 'Sep 30', onHand: 12 },
    ])
  })

  it('keeps a 30 day window to 30 days, today included', () => {
    const rows = [row('2026-09-01', 20), row('2026-08-31', 29)]

    expect(seriesFromLedger(rows, today, '30D')).toEqual([
      { label: 'Sep 1', onHand: 20 },
      { label: 'Sep 30', onHand: 20 },
    ])
  })

  it('ends on today when an evening movement carries the next UTC date', () => {
    const rows = [row('2026-10-01', 7, '01:00:00'), row('2026-09-20', 10)]

    expect(seriesFromLedger(rows, today, '30D')).toEqual([
      { label: 'Sep 20', onHand: 10 },
      { label: 'Sep 30', onHand: 7 },
    ])
  })

  it('returns nothing for an empty ledger', () => {
    expect(seriesFromLedger([], today, '90D')).toEqual([])
  })
})

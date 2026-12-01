import { useMemo } from 'react'
import { shortDate } from '@/core/lib/date'
import { stockLedger, stockToday, type LedgerRow, type StockWindow } from '../fixtures/stock'

export interface StockHistoryPoint {
  label: string
  onHand: number
}

type Balance = [day: string, onHand: number]

const WINDOW_DAYS: Record<StockWindow, number> = { '30D': 30, '60D': 60, '90D': 90 }

const pad = (value: number) => String(value).padStart(2, '0')

function localDay(timestamp: string): string {
  const moment = new Date(timestamp)
  return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`
}

function daysBefore(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, date - days)).toISOString().slice(0, 10)
}

const balanceAt = (day: string, entry: LedgerRow | undefined): Balance[] =>
  entry ? [[day, entry.resulting_on_hand]] : []

export function seriesFromLedger(
  rows: readonly LedgerRow[],
  today: string,
  window: StockWindow,
): StockHistoryPoint[] {
  const dayOf = (entry: LedgerRow) => [localDay(entry.created_at), today].sort()[0]
  const start = daysBefore(today, WINDOW_DAYS[window] - 1)
  const ordered = [...rows].sort((a, b) => a.created_at.localeCompare(b.created_at))
  const opening = ordered.filter((entry) => dayOf(entry) < start).at(-1)
  const inside = ordered.filter((entry) => dayOf(entry) >= start)

  const balances = new Map<string, number>([
    ...balanceAt(start, opening),
    ...inside.map((entry): Balance => [dayOf(entry), entry.resulting_on_hand]),
    ...balanceAt(today, ordered.at(-1)),
  ])

  return [...balances].map(([day, onHand]) => ({ label: shortDate(day), onHand }))
}

export function useStockHistory(window: StockWindow) {
  return useMemo(
    () => ({
      rows: stockLedger,
      series: seriesFromLedger(stockLedger, stockToday, window),
      todayLabel: shortDate(stockToday),
    }),
    [window],
  )
}

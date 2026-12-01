export type StockWindow = '30D' | '60D' | '90D'

export interface LedgerRow {
  ledger_id: string
  product_id: string
  change_quantity: number
  resulting_on_hand: number
  unit_cost: string
  reference_document: string | null
  user_id: string | null
  created_at: string
}

export interface OpenDocument {
  id: string
  document: string
  party: string
  expected: string
  quantity: string
  status: 'submitted' | 'draft'
  action: string
}

export const stockToday = '2026-09-30'

function row(
  id: number,
  date: string,
  document: string,
  change: number,
  balance: number,
  cost: string,
): LedgerRow {
  return {
    ledger_id: `ledger-${id}`,
    product_id: 'sample',
    change_quantity: change,
    resulting_on_hand: balance,
    unit_cost: cost,
    reference_document: document,
    user_id: null,
    created_at: `${date}T15:00:00Z`,
  }
}

export const stockLedger: LedgerRow[] = [
  row(11, '2026-09-24', 'SO-1039', -6, 4, '548.2000'),
  row(10, '2026-09-20', 'SO-1031', -46, 10, '548.2000'),
  row(9, '2026-09-18', 'ADJ-0042', -2, 56, '548.2000'),
  row(8, '2026-09-12', 'PO-0211', 50, 58, '548.2000'),
  row(7, '2026-09-05', 'SO-1024', -12, 8, '550.0000'),
  row(6, '2026-09-01', 'SO-1020', -9, 20, '550.0000'),
  row(5, '2026-08-22', 'SO-1017', -12, 29, '550.0000'),
  row(4, '2026-08-15', 'SO-1011', -6, 41, '550.0000'),
  row(3, '2026-08-05', 'SO-1002', -5, 47, '550.0000'),
  row(2, '2026-07-20', 'SO-0987', -12, 52, '550.0000'),
  row(1, '2026-07-05', 'PO-0198', 64, 64, '550.0000'),
]

export const openDocuments: OpenDocument[] = [
  {
    id: 'd-1',
    document: 'PO-0214',
    party: 'Northstar Parts',
    expected: '2026-09-28',
    quantity: '+50',
    status: 'submitted',
    action: 'Receive',
  },
  {
    id: 'd-2',
    document: 'SO-1044',
    party: 'Riverside Hardware',
    expected: '2026-09-25',
    quantity: '-10',
    status: 'draft',
    action: 'Review',
  },
]

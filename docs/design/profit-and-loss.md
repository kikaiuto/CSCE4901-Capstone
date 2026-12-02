# Profit and loss query

`GET /api/accounting/profit-and-loss?start=YYYY-MM-DD&end=YYYY-MM-DD` returns the
profit and loss statement for the caller's organization. It is read-only and
guarded by `READ_PROFIT_AND_LOSS` (Owner, Admin, Accounting). S-13 does not read
it yet.

## What counts

- Only journal entries with status `POSTED`. Drafts never appear.
- Only lines on accounts whose type is `revenue` or `expense`, compared without
  regard to case because the chart stores both `Revenue` and `revenue`. Asset,
  liability, and equity accounts never appear.
- Cost of goods sold and inventory adjustments are expense accounts (`5000`,
  `5100`), so the automatic sale and adjustment postings land in expenses.
- Sales tax payable is a liability, so the tax on a sale is not revenue.

## Sign convention

Each account's amount is reported in its normal balance, so a typical figure is
positive:

- Revenue is credit-normal: amount = credits − debits.
- Expense is debit-normal: amount = debits − credits.
- Net income = total revenue − total expenses. A loss is negative.

A debit to a revenue account, such as a sales return, reduces revenue rather
than appearing as an expense.

## Date range

- `start` and `end` are both required and both inclusive, compared with the
  entry's `entry_date` (a calendar date with no time zone).
- `start` equal to `end` is a one-day statement.
- `start` after `end` is refused with 422 `invalid_date_range`. A missing or
  malformed date is refused with FastAPI's own 422.
- A range with no posted entries returns empty lists and zero totals.
- Automatic postings are dated the day they are made (`date.today()` in
  `AccountingService._post`), not the document date.

## Where the arithmetic happens

The database sums each account's lines in one grouped query
(`repository.profit_and_loss_balances`). The service adds those per-account
amounts into the totals and net income. Everything is `Decimal`; the client
never supplies or sends back a total.

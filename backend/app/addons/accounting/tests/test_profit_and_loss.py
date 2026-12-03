from datetime import date

from app.addons.accounting.models import ChartOfAccounts, JournalEntry, JournalEntryLine
from app.addons.accounting.service import AccountingService
from app.addons.accounting.tests.conftest import add_accounts
from app.addons.accounting.tests.test_posting import ctx_for, sale
from app.core.roles import Role
from app.core.tenancy import bind_session

URL = "/api/accounting/profit-and-loss"
JOURNAL = "/api/accounting/journal-entries"
NOVEMBER = {"start": "2026-11-01", "end": "2026-11-30"}
ZERO = {"total_revenue": "0.00", "total_expenses": "0.00", "net_income": "0.00"}


def totals(body):
    return {key: body[key] for key in ZERO}


async def post(client, tenant, entry_date, debit_account, credit_account, amount):
    resp = await client.post(
        JOURNAL,
        json={
            "entry_date": entry_date,
            "memo": "test",
            "lines": [
                {"account_id": str(debit_account), "debit": amount},
                {"account_id": str(credit_account), "credit": amount},
            ],
        },
        headers=tenant.headers(),
    )
    assert resp.status_code == 201, resp.text


async def add_draft(sessions, tenant, entry_date, debit_account, credit_account, amount):
    async with sessions() as session:
        bind_session(session, tenant.organization_id)
        entry = JournalEntry(
            organization_id=tenant.organization_id, status="DRAFT", entry_date=entry_date
        )
        session.add(entry)
        await session.flush()
        session.add_all(
            [
                JournalEntryLine(
                    organization_id=tenant.organization_id,
                    entry_id=entry.entry_id,
                    account_id=debit_account,
                    debit=amount,
                    credit=0,
                ),
                JournalEntryLine(
                    organization_id=tenant.organization_id,
                    entry_id=entry.entry_id,
                    account_id=credit_account,
                    debit=0,
                    credit=amount,
                ),
            ]
        )
        await session.commit()


async def add_equity(sessions, tenant):
    async with sessions() as session:
        bind_session(session, tenant.organization_id)
        row = ChartOfAccounts(
            organization_id=tenant.organization_id,
            account_code="3000",
            account_name="Owner Equity",
            account_type="Equity",
        )
        session.add(row)
        await session.commit()
    return row.account_id


async def test_empty_range_returns_zeros(client, tenants):
    acme, _ = tenants
    resp = await client.get(URL, params=NOVEMBER, headers=acme.headers(Role.ACCOUNTING))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert (body["start"], body["end"]) == ("2026-11-01", "2026-11-30")
    assert (body["revenue"], body["expenses"]) == ([], [])
    assert totals(body) == ZERO


async def test_revenue_and_expense_entries_give_net_income(client, tenants, sessions):
    acme, _ = tenants
    accounts = await add_accounts(sessions, acme, ("5000",))
    await post(client, acme, "2026-11-05", acme.asset_id, acme.revenue_id, "1000.00")
    await post(client, acme, "2026-11-06", acme.asset_id, acme.revenue_id, "250.50")
    await post(client, acme, "2026-11-10", accounts["5000"], acme.asset_id, "400.25")

    body = (await client.get(URL, params=NOVEMBER, headers=acme.headers())).json()
    assert body["revenue"] == [
        {
            "account_id": str(acme.revenue_id),
            "account_code": "4000",
            "account_name": "Sales",
            "amount": "1250.50",
        }
    ]
    assert body["expenses"] == [
        {
            "account_id": str(accounts["5000"]),
            "account_code": "5000",
            "account_name": "Cost of Goods Sold",
            "amount": "400.25",
        }
    ]
    assert totals(body) == {
        "total_revenue": "1250.50",
        "total_expenses": "400.25",
        "net_income": "850.25",
    }


async def test_expenses_above_revenue_give_a_net_loss(client, tenants, sessions):
    acme, _ = tenants
    accounts = await add_accounts(sessions, acme, ("5100",))
    await post(client, acme, "2026-11-05", acme.asset_id, acme.revenue_id, "100.00")
    await post(client, acme, "2026-11-06", accounts["5100"], acme.asset_id, "130.00")
    body = (await client.get(URL, params=NOVEMBER, headers=acme.headers())).json()
    assert totals(body) == {
        "total_revenue": "100.00",
        "total_expenses": "130.00",
        "net_income": "-30.00",
    }


async def test_debits_to_revenue_reduce_it(client, tenants):
    acme, _ = tenants
    await post(client, acme, "2026-11-05", acme.asset_id, acme.revenue_id, "300.00")
    await post(client, acme, "2026-11-07", acme.revenue_id, acme.asset_id, "45.00")
    body = (await client.get(URL, params=NOVEMBER, headers=acme.headers())).json()
    assert [x["amount"] for x in body["revenue"]] == ["255.00"]
    assert body["net_income"] == "255.00"


async def test_range_is_inclusive_and_excludes_outside_and_draft_entries(
    client, tenants, sessions
):
    acme, _ = tenants
    await post(client, acme, "2026-10-31", acme.asset_id, acme.revenue_id, "1.00")
    await post(client, acme, "2026-11-01", acme.asset_id, acme.revenue_id, "10.00")
    await post(client, acme, "2026-11-30", acme.asset_id, acme.revenue_id, "100.00")
    await post(client, acme, "2026-12-01", acme.asset_id, acme.revenue_id, "1000.00")
    await add_draft(sessions, acme, date(2026, 11, 15), acme.asset_id, acme.revenue_id, 5000)

    body = (await client.get(URL, params=NOVEMBER, headers=acme.headers())).json()
    assert body["total_revenue"] == "110.00"

    one_day = {"start": "2026-11-30", "end": "2026-11-30"}
    body = (await client.get(URL, params=one_day, headers=acme.headers())).json()
    assert body["total_revenue"] == "100.00"


async def test_balance_sheet_accounts_never_appear(client, tenants, sessions):
    acme, _ = tenants
    accounts = await add_accounts(sessions, acme, ("1100", "2000"))
    equity = await add_equity(sessions, acme)
    await post(client, acme, "2026-11-02", acme.asset_id, equity, "5000.00")
    await post(client, acme, "2026-11-03", acme.asset_id, accounts["2000"], "700.00")
    await post(client, acme, "2026-11-04", accounts["1100"], acme.asset_id, "80.00")

    body = (await client.get(URL, params=NOVEMBER, headers=acme.headers())).json()
    assert (body["revenue"], body["expenses"]) == ([], [])
    assert totals(body) == ZERO


async def test_automatic_sale_posting_shows_revenue_and_cost_of_goods_sold(
    client, tenants, sessions, inventory
):
    acme, _ = tenants
    accounts = await add_accounts(sessions, acme)
    async with sessions() as session:
        bind_session(session, acme.organization_id)
        await AccountingService(session).post_sale(ctx_for(acme), sale(acme))
        await session.commit()

    today = date.today().isoformat()
    body = (
        await client.get(URL, params={"start": today, "end": today}, headers=acme.headers())
    ).json()
    assert [(x["account_id"], x["amount"]) for x in body["revenue"]] == [
        (str(acme.revenue_id), "30.00")
    ]
    assert [(x["account_id"], x["amount"]) for x in body["expenses"]] == [
        (str(accounts["5000"]), "20.00")
    ]
    assert body["net_income"] == "10.00"


async def test_start_after_end_is_rejected(client, tenants):
    acme, _ = tenants
    resp = await client.get(
        URL, params={"start": "2026-11-30", "end": "2026-11-01"}, headers=acme.headers()
    )
    assert resp.status_code == 422
    assert resp.json()["error"] == "invalid_date_range"


async def test_missing_or_malformed_dates_are_rejected(client, tenants):
    acme, _ = tenants
    for params in ({"start": "2026-11-01"}, {"start": "2026-11-01", "end": "November"}):
        resp = await client.get(URL, params=params, headers=acme.headers())
        assert resp.status_code == 422


async def test_roles_without_accounting_access_are_refused(client, tenants):
    acme, _ = tenants
    for role in (Role.SALES, Role.INVENTORY, Role.PURCHASING):
        resp = await client.get(URL, params=NOVEMBER, headers=acme.headers(role))
        assert resp.status_code == 403
    for role in (Role.OWNER, Role.ADMIN, Role.ACCOUNTING):
        resp = await client.get(URL, params=NOVEMBER, headers=acme.headers(role))
        assert resp.status_code == 200

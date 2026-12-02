"""Cross-tenant isolation tests for the accounting addon.

Features: F10, F11, F12, F13, F19. Requirements: R18, R19, R20, R21, R22, R23, R31.
A request carrying tenant A's JWT must never read one row belonging to
tenant B. Non-functional: NF5.
"""

from datetime import date

from app.addons.accounting import repository
from app.addons.accounting.tests.test_router import URL, entry, row_counts


async def test_other_tenants_account_is_refused(client, tenants, sessions):
    acme, northstar = tenants
    body = entry(acme)
    body["lines"][1]["account_id"] = str(northstar.revenue_id)
    resp = await client.post(URL, json=body, headers=acme.headers())
    assert resp.status_code == 422
    assert resp.json()["error"] == "unknown_account"
    assert resp.json()["details"] == {"field": "lines[1].account_id"}
    assert await row_counts(sessions) == (0, 0)


async def test_tenant_cannot_list_another_tenants_entries_or_accounts(client, tenants):
    acme, northstar = tenants
    assert (await client.post(URL, json=entry(acme), headers=acme.headers())).status_code == 201
    assert (await client.get(URL, headers=northstar.headers())).json() == []
    accounts = await client.get("/api/accounting/accounts", headers=northstar.headers())
    assert {a["account_id"] for a in accounts.json()} == {
        str(northstar.asset_id),
        str(northstar.revenue_id),
    }


async def test_profit_and_loss_contains_only_the_callers_entries(client, tenants, sessions):
    acme, northstar = tenants
    url = "/api/accounting/profit-and-loss"
    params = {"start": "2026-11-01", "end": "2026-11-30"}
    assert (await client.post(URL, json=entry(acme), headers=acme.headers())).status_code == 201
    big = entry(northstar, debit="9000.00", credit="9000.00")
    assert (await client.post(URL, json=big, headers=northstar.headers())).status_code == 201

    acme_body = (await client.get(url, params=params, headers=acme.headers())).json()
    assert [(x["account_id"], x["amount"]) for x in acme_body["revenue"]] == [
        (str(acme.revenue_id), "250.00")
    ]
    assert acme_body["total_revenue"] == "250.00"

    north_body = (await client.get(url, params=params, headers=northstar.headers())).json()
    assert [(x["account_id"], x["amount"]) for x in north_body["revenue"]] == [
        (str(northstar.revenue_id), "9000.00")
    ]

    async with sessions() as session:
        rows = await repository.profit_and_loss_balances(
            session, acme.organization_id, date(2026, 11, 1), date(2026, 11, 30)
        )
    assert [(row.account_id, row.amount) for row in rows] == [(acme.revenue_id, 250)]

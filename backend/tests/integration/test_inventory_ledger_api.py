"""Integration tests for the tenant-scoped inventory ledger API."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

from app.addons.inventory.models import InventoryLedger
from app.core.roles import Role
from app.core.tenancy import bind_session


def ledger_url(product_id):
    return f"/api/inventory/products/{product_id}/ledger"


async def test_ledger_requires_authentication(client, tenants):
    first, _ = tenants

    response = await client.get(ledger_url(first.product_id))

    assert response.status_code == 401


async def test_ledger_rejects_invalid_token(client, tenants):
    first, _ = tenants

    response = await client.get(
        ledger_url(first.product_id),
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401


async def test_ledger_rejects_unauthorized_role(client, tenants):
    first, _ = tenants

    response = await client.get(
        ledger_url(first.product_id),
        headers=first.headers(Role.ACCOUNTING),
    )

    assert response.status_code == 403


async def test_ledger_allows_owner(client, tenants):
    first, _ = tenants

    response = await client.get(
        ledger_url(first.product_id),
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 200
    assert isinstance(response.json(), list)


async def test_ledger_prevents_cross_tenant_access(client, tenants):
    first, second = tenants

    response = await client.get(
        ledger_url(second.product_id),
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 404


async def test_ledger_rejects_unknown_product(client, tenants):
    first, _ = tenants

    response = await client.get(
        ledger_url(uuid4()),
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 404


async def test_ledger_rejects_invalid_limit(client, tenants):
    first, _ = tenants

    response = await client.get(
        ledger_url(first.product_id),
        params={"limit": 101},
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 422


async def test_ledger_rejects_zero_limit(client, tenants):
    first, _ = tenants

    response = await client.get(
        ledger_url(first.product_id),
        params={"limit": 0},
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 422


async def test_ledger_returns_real_stock_movements(client, sessions, tenants):
    first, _ = tenants

    async with sessions() as session:
        bind_session(session, first.organization_id)

        session.add(
            InventoryLedger(
                organization_id=first.organization_id,
                product_id=first.product_id,
                change_quantity=12,
                resulting_on_hand=12,
                unit_cost=Decimal("10.0000"),
                reference_document="PO-TEST-001",
            )
        )

        await session.commit()

    response = await client.get(
        ledger_url(first.product_id),
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 200

    rows = response.json()

    assert len(rows) == 1

    row = rows[0]

    assert row["product_id"] == str(first.product_id)
    assert row["change_quantity"] == 12
    assert row["resulting_on_hand"] == 12
    assert Decimal(str(row["unit_cost"])) == Decimal("10.0000")
    assert row["reference_document"] == "PO-TEST-001"
    assert row["user_id"] is None
    assert row["created_at"] is not None


async def test_ledger_returns_newest_movements_first(client, sessions, tenants):
    first, _ = tenants
    now = datetime.now(timezone.utc)

    async with sessions() as session:
        bind_session(session, first.organization_id)

        session.add_all(
            [
                InventoryLedger(
                    organization_id=first.organization_id,
                    product_id=first.product_id,
                    change_quantity=5,
                    resulting_on_hand=5,
                    unit_cost=Decimal("10.0000"),
                    reference_document="PO-OLD",
                    created_at=now - timedelta(days=2),
                ),
                InventoryLedger(
                    organization_id=first.organization_id,
                    product_id=first.product_id,
                    change_quantity=3,
                    resulting_on_hand=8,
                    unit_cost=Decimal("10.0000"),
                    reference_document="PO-NEW",
                    created_at=now,
                ),
            ]
        )

        await session.commit()

    response = await client.get(
        ledger_url(first.product_id),
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 200

    rows = response.json()

    assert len(rows) == 2
    assert rows[0]["reference_document"] == "PO-NEW"
    assert rows[1]["reference_document"] == "PO-OLD"

    assert rows[0]["change_quantity"] == 3
    assert rows[0]["resulting_on_hand"] == 8
    assert rows[1]["change_quantity"] == 5
    assert rows[1]["resulting_on_hand"] == 5


async def test_ledger_respects_limit(client, sessions, tenants):
    first, _ = tenants
    now = datetime.now(timezone.utc)

    async with sessions() as session:
        bind_session(session, first.organization_id)

        session.add_all(
            [
                InventoryLedger(
                    organization_id=first.organization_id,
                    product_id=first.product_id,
                    change_quantity=1,
                    resulting_on_hand=i + 1,
                    unit_cost=Decimal("10.0000"),
                    reference_document=f"PO-LIMIT-{i}",
                    created_at=now + timedelta(minutes=i),
                )
                for i in range(3)
            ]
        )

        await session.commit()

    response = await client.get(
        ledger_url(first.product_id),
        params={"limit": 2},
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 200

    rows = response.json()

    assert len(rows) == 2
    assert rows[0]["reference_document"] == "PO-LIMIT-2"
    assert rows[1]["reference_document"] == "PO-LIMIT-1"

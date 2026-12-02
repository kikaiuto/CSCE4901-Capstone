
"""Integration tests for the tenant-scoped inventory ledger API."""

from uuid import uuid4

from app.core.roles import Role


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

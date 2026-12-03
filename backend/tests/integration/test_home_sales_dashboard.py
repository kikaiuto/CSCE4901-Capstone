"""Integration tests for the tenant-scoped Sales Dashboard API."""

from decimal import Decimal

from app.addons.sales.models import Customer, SalesOrder
from app.core.roles import Role
from app.core.tenancy import bind_session

PATH = "/api/home/dashboard/sales"


async def test_sales_dashboard_requires_authentication(client):
    """Reject requests without authentication."""

    response = await client.get(PATH)

    assert response.status_code == 401


async def test_sales_dashboard_rejects_invalid_token(client):
    """Reject requests with an invalid access token."""

    response = await client.get(
        PATH,
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401


async def test_sales_dashboard_enforces_permissions(client, tenants):
    """Allow Sales readers and reject unauthorized roles."""

    first, _ = tenants

    allowed_roles = (
        Role.OWNER,
        Role.ADMIN,
        Role.SALES,
        Role.ACCOUNTING,
    )

    for role in allowed_roles:
        response = await client.get(
            PATH,
            headers=first.headers(role),
        )

        assert response.status_code == 200

    for role in (Role.INVENTORY, Role.PURCHASING):
        response = await client.get(
            PATH,
            headers=first.headers(role),
        )

        assert response.status_code == 403


async def test_sales_dashboard_returns_zero_for_empty_tenant(
    client,
    tenants,
):
    """Return zero-valued metrics when there are no sales orders."""

    first, _ = tenants

    response = await client.get(
        PATH,
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["total_orders"] == 0
    assert data["draft_orders"] == 0
    assert data["confirmed_orders"] == 0
    assert data["fulfilled_orders"] == 0
    assert data["cancelled_orders"] == 0

    assert Decimal(str(data["fulfilled_sales_total"])) == Decimal("0.00")


async def test_sales_dashboard_aggregates_real_orders_and_isolates_tenants(
    client,
    sessions,
    tenants,
):
    """Aggregate real sales orders without exposing another tenant's data."""

    first, second = tenants

    async with sessions() as session:
        bind_session(session, first.organization_id)

        customer = Customer(
            organization_id=first.organization_id,
            name="Sales Dashboard Test Customer",
        )

        session.add(customer)
        await session.flush()

        session.add_all(
            [
                SalesOrder(
                    organization_id=first.organization_id,
                    customer_id=customer.customer_id,
                    status="DRAFT",
                    order_total=Decimal("100.00"),
                ),
                SalesOrder(
                    organization_id=first.organization_id,
                    customer_id=customer.customer_id,
                    status="CONFIRMED",
                    order_total=Decimal("200.00"),
                ),
                SalesOrder(
                    organization_id=first.organization_id,
                    customer_id=customer.customer_id,
                    status="FULFILLED",
                    order_total=Decimal("300.50"),
                ),
                SalesOrder(
                    organization_id=first.organization_id,
                    customer_id=customer.customer_id,
                    status="FULFILLED",
                    order_total=Decimal("400.25"),
                ),
                SalesOrder(
                    organization_id=first.organization_id,
                    customer_id=customer.customer_id,
                    status="CANCELLED",
                    order_total=Decimal("500.00"),
                ),
            ]
        )

        await session.commit()

    response = await client.get(
        PATH,
        headers=first.headers(Role.OWNER),
    )

    assert response.status_code == 200

    data = response.json()

    assert data["total_orders"] == 5
    assert data["draft_orders"] == 1
    assert data["confirmed_orders"] == 1
    assert data["fulfilled_orders"] == 2
    assert data["cancelled_orders"] == 1

    # Draft, confirmed, and cancelled amounts are excluded.
    assert Decimal(str(data["fulfilled_sales_total"])) == Decimal("700.75")

    other_response = await client.get(
        PATH,
        headers=second.headers(Role.OWNER),
    )

    assert other_response.status_code == 200

    other_data = other_response.json()

    assert other_data["total_orders"] == 0
    assert other_data["draft_orders"] == 0
    assert other_data["confirmed_orders"] == 0
    assert other_data["fulfilled_orders"] == 0
    assert other_data["cancelled_orders"] == 0

    assert Decimal(str(other_data["fulfilled_sales_total"])) == Decimal("0.00")

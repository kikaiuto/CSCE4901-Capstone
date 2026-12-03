"""Tenant-scoped data access for the sales addon.

Features: F3, F6, F7. Requirements: R5, R6, R13, R14, R15.
"""

from collections.abc import Collection
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.inventory.models import Product
from app.addons.sales.models import Customer, SalesOrder, SalesOrderLine
from app.core.contracts.sales import OrderStatus, SalesDashboardMetrics


async def list_customers(
    session: AsyncSession,
    organization_id: UUID,
) -> list[Customer]:
    """List customers belonging to the specified organization."""

    statement = (
        select(Customer).where(Customer.organization_id == organization_id).order_by(Customer.name)
    )

    return list((await session.scalars(statement)).all())


async def get_customer(
    session: AsyncSession,
    organization_id: UUID,
    customer_id: UUID,
) -> Customer | None:
    """Retrieve a customer belonging to the specified organization."""

    statement = select(Customer).where(
        Customer.organization_id == organization_id,
        Customer.customer_id == customer_id,
    )

    return (await session.scalars(statement)).one_or_none()


async def add(
    session: AsyncSession,
    *rows: object,
) -> None:
    """Add database rows and flush without committing the transaction."""

    session.add_all(rows)
    await session.flush()


async def product_prices(
    session: AsyncSession,
    organization_id: UUID,
    product_ids: Collection[UUID],
) -> dict[UUID, Decimal]:
    """Retrieve product prices for tenant-owned products."""

    statement = select(
        Product.product_id,
        Product.unit_price,
    ).where(
        Product.organization_id == organization_id,
        Product.product_id.in_(product_ids),
    )

    return {row[0]: row[1] for row in (await session.execute(statement)).all()}


async def get_order(
    session: AsyncSession,
    organization_id: UUID,
    order_id: UUID,
    *,
    lock: bool = False,
) -> SalesOrder | None:
    """Retrieve a tenant-owned sales order.

    An optional row lock protects concurrent order transitions.
    """

    statement = select(SalesOrder).where(
        SalesOrder.organization_id == organization_id,
        SalesOrder.order_id == order_id,
    )

    if lock:
        # Two concurrent transitions of one order serialize here.
        statement = statement.with_for_update()

    return (await session.scalars(statement)).one_or_none()


async def list_orders(
    session: AsyncSession,
    organization_id: UUID,
    status: str | None = None,
) -> list[SalesOrder]:
    """List tenant-owned orders, with optional status filtering."""

    statement = (
        select(SalesOrder)
        .where(SalesOrder.organization_id == organization_id)
        .order_by(SalesOrder.created_at.desc())
    )

    if status is not None:
        statement = statement.where(
            SalesOrder.status == status,
        )

    return list((await session.scalars(statement)).all())


async def lines_for(
    session: AsyncSession,
    organization_id: UUID,
    order_ids: Collection[UUID],
) -> list[SalesOrderLine]:
    """Retrieve sales order lines belonging to the specified organization."""

    statement = select(SalesOrderLine).where(
        SalesOrderLine.organization_id == organization_id,
        SalesOrderLine.order_id.in_(order_ids),
    )

    return list((await session.scalars(statement)).all())


async def flush(
    session: AsyncSession,
) -> None:
    """Flush pending database changes without committing."""

    await session.flush()


async def sales_dashboard_metrics(
    session: AsyncSession,
    organization_id: UUID,
) -> SalesDashboardMetrics:
    """Calculate sales order metrics for one organization.

    Counts orders by their current status and calculates the total
    monetary value of fulfilled orders.

    The database performs the aggregation, so individual orders
    do not need to be loaded into Python.

    All results are restricted to the supplied organization_id.
    """

    statement = (
        select(
            SalesOrder.status,
            func.count(SalesOrder.order_id),
            func.sum(SalesOrder.order_total),
        )
        .where(
            SalesOrder.organization_id == organization_id,
        )
        .group_by(SalesOrder.status)
    )

    result = await session.execute(statement)
    rows = result.all()

    # Initialize every known order status with a zero count.
    # This supports organizations without sales orders.
    counts = {status.value: 0 for status in OrderStatus}

    fulfilled_total = Decimal("0.00")

    for status, count, amount in rows:
        counts[status] = int(count)

        # Only fulfilled orders contribute to the displayed total.
        if status == OrderStatus.FULFILLED.value:
            fulfilled_total = Decimal(str(amount)) if amount is not None else Decimal("0.00")

    return SalesDashboardMetrics(
        total_orders=sum(counts.values()),
        draft_orders=counts[OrderStatus.DRAFT.value],
        confirmed_orders=counts[OrderStatus.CONFIRMED.value],
        fulfilled_orders=counts[OrderStatus.FULFILLED.value],
        cancelled_orders=counts[OrderStatus.CANCELLED.value],
        fulfilled_sales_total=fulfilled_total,
    )

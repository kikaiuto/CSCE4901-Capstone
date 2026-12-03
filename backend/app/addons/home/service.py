"""Business logic for the Home dashboard.

Features: F14.
Requirements: R24.

Dashboard data comes from registered read-only providers.
The Home addon does not import operational ORM models.

Inventory and Sales dashboard metrics are provided through
the shared core registry to preserve addon boundaries.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.home.schemas import (
    InventoryDashboardSummary,
    SalesDashboardSummary,
)
from app.core.contracts.inventory import InventoryDashboardMetrics
from app.core.contracts.sales import SalesDashboardMetrics
from app.core.registry import dashboard_metric
from app.core.tenancy import TenantContext


async def get_inventory_dashboard(
    session: AsyncSession,
    ctx: TenantContext,
) -> InventoryDashboardSummary:
    """Return authoritative inventory KPIs for the current organization.

    Retrieves inventory metrics from the registered Inventory
    dashboard provider.

    The provider receives the tenant-bound database session
    and authenticated tenant context.

    No direct Inventory ORM imports are required.
    """

    metrics = await dashboard_metric(
        name="inventory",
        session=session,
        ctx=ctx,
    )

    if not isinstance(metrics, InventoryDashboardMetrics):
        raise RuntimeError("Inventory dashboard provider returned unexpected metrics")

    return InventoryDashboardSummary(
        total_products=metrics.total_products,
        on_hand_units=metrics.on_hand_units,
        available_units=metrics.available_units,
        inventory_value=metrics.inventory_value,
        low_stock_products=metrics.low_stock_products,
        out_of_stock_products=metrics.out_of_stock_products,
    )


async def get_sales_dashboard(
    session: AsyncSession,
    ctx: TenantContext,
) -> SalesDashboardSummary:
    """Return authoritative Sales Dashboard KPIs for the current organization.

    Retrieves sales metrics from the registered Sales provider.

    The Sales addon performs database aggregation and restricts
    results to the authenticated organization's sales orders.

    The Home addon does not access Sales ORM models directly.

    Returned metrics include:
    - Total sales orders.
    - Draft sales orders.
    - Confirmed sales orders.
    - Fulfilled sales orders.
    - Cancelled sales orders.
    - Total value of fulfilled sales orders.
    """

    metrics = await dashboard_metric(
        name="sales",
        session=session,
        ctx=ctx,
    )

    if not isinstance(metrics, SalesDashboardMetrics):
        raise RuntimeError("Sales dashboard provider returned unexpected metrics")

    return SalesDashboardSummary(
        total_orders=metrics.total_orders,
        draft_orders=metrics.draft_orders,
        confirmed_orders=metrics.confirmed_orders,
        fulfilled_orders=metrics.fulfilled_orders,
        cancelled_orders=metrics.cancelled_orders,
        fulfilled_sales_total=metrics.fulfilled_sales_total,
    )

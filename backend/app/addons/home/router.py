"""FastAPI route declarations for the Home addon.

Features: F14.
Requirements: R24.

Provides tenant-scoped Inventory and Sales Dashboard endpoints
using registered read-only dashboard metric providers.
"""

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.home import service
from app.addons.home.permissions import (
    READ_INVENTORY_DASHBOARD,
    READ_SALES_DASHBOARD,
)
from app.addons.home.schemas import (
    InventoryDashboardSummary,
    SalesDashboardSummary,
)
from app.core.tenancy import TenantContext, get_tenant_session

router = APIRouter()


# --------------------------------------------------
# INVENTORY DASHBOARD
# --------------------------------------------------


@router.get(
    "/dashboard/inventory",
    response_model=InventoryDashboardSummary,
)
async def inventory_dashboard_route(
    ctx: Annotated[
        TenantContext,
        Depends(READ_INVENTORY_DASHBOARD),
    ],
    session: Annotated[
        AsyncSession,
        Depends(get_tenant_session, scope="function"),
    ],
) -> InventoryDashboardSummary:
    """Return Inventory Dashboard metrics for the authenticated tenant.

    Retrieves inventory KPIs through the Home service and
    the registered Inventory dashboard metrics provider.

    All results are restricted to the authenticated organization.
    """

    return await service.get_inventory_dashboard(
        session=session,
        ctx=ctx,
    )


# --------------------------------------------------
# SALES DASHBOARD
# --------------------------------------------------


@router.get(
    "/dashboard/sales",
    response_model=SalesDashboardSummary,
)
async def sales_dashboard_route(
    ctx: Annotated[
        TenantContext,
        Depends(READ_SALES_DASHBOARD),
    ],
    session: Annotated[
        AsyncSession,
        Depends(get_tenant_session, scope="function"),
    ],
) -> SalesDashboardSummary:
    """Return Sales Dashboard metrics for the authenticated tenant.

    Retrieves sales KPIs through the Home service and
    the registered Sales dashboard metrics provider.

    Includes order counts by status and the total monetary
    value of fulfilled sales orders.

    All results are restricted to the authenticated organization.
    """

    return await service.get_sales_dashboard(
        session=session,
        ctx=ctx,
    )

"""Tenant-protected inventory product API endpoints."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.inventory import service
from app.addons.inventory.permissions import CREATE_PRODUCTS, READ_PRODUCTS
from app.addons.inventory.schemas import (
    CategoryResponse,
    InventoryHealthResponse,
    ProductCreateRequest,
    ProductResponse,
)
from app.core.contracts import bind
from app.core.contracts.inventory import InventoryContract, InventoryDashboardMetrics
from app.core.registry import register_dashboard_metric
from app.core.tenancy import TenantContext, get_tenant_session

# Register the inventory service implementation.
bind(InventoryContract, service.InventoryService)

router = APIRouter()


async def _inventory_dashboard_metric(
    session: AsyncSession,
    ctx: TenantContext,
) -> InventoryDashboardMetrics:
    """Provide inventory KPIs to the operational dashboard."""

    return await service.InventoryService(session).get_dashboard_metrics(ctx)


# Register the provider once when the Inventory addon loads.
register_dashboard_metric("inventory", _inventory_dashboard_metric)


@router.get("/categories", response_model=list[CategoryResponse])
async def list_categories_route(
    ctx: Annotated[TenantContext, Depends(READ_PRODUCTS)],
    session: Annotated[AsyncSession, Depends(get_tenant_session, scope="function")],
) -> list[CategoryResponse]:
    """List product categories belonging to the authenticated organization."""

    categories = await service.list_categories(
        session=session,
        organization_id=ctx.organization_id,
    )

    return [CategoryResponse.model_validate(category) for category in categories]


@router.get("/products", response_model=list[ProductResponse])
async def list_products_route(
    ctx: Annotated[TenantContext, Depends(READ_PRODUCTS)],
    session: Annotated[
        AsyncSession,
        Depends(get_tenant_session, scope="function"),
    ],
    limit: int = Query(default=100, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[ProductResponse]:
    """List products belonging to the authenticated organization."""

    products = await service.list_products(
        session=session,
        organization_id=ctx.organization_id,
        limit=limit,
        offset=offset,
    )

    return [
        ProductResponse.model_validate(product)
        for product in products
    ]


# --------------------------------------------------
# GET SINGLE PRODUCT
# --------------------------------------------------

@router.get(
    "/products/{product_id}",
    response_model=ProductResponse,
)
async def get_product_route(
    product_id: UUID,
    ctx: Annotated[TenantContext, Depends(READ_PRODUCTS)],
    session: Annotated[
        AsyncSession,
        Depends(get_tenant_session, scope="function"),
    ],
) -> ProductResponse:
    """Get a product belonging to the authenticated organization."""

    product = await service.get_product(
        session=session,
        organization_id=ctx.organization_id,
        product_id=product_id,
    )

    return ProductResponse.model_validate(product)


# --------------------------------------------------
# CREATE PRODUCT
# --------------------------------------------------

@router.post(
    "/products",
    response_model=ProductResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_product_route(
    payload: ProductCreateRequest,
    ctx: Annotated[TenantContext, Depends(CREATE_PRODUCTS)],
    session: Annotated[
        AsyncSession,
        Depends(get_tenant_session, scope="function"),
    ],
) -> ProductResponse:
    """Create a product within the authenticated organization."""

    product = await service.create_product(
        session=session,
        organization_id=ctx.organization_id,
        payload=payload,
    )

    return ProductResponse.model_validate(product)


# --------------------------------------------------
# SMART INVENTORY HEALTH
# --------------------------------------------------

@router.get(
    "/products/{product_id}/health",
    response_model=InventoryHealthResponse,
)
async def get_product_health_route(
    product_id: UUID,
    ctx: Annotated[TenantContext, Depends(READ_PRODUCTS)],
    session: Annotated[
        AsyncSession,
        Depends(get_tenant_session, scope="function"),
    ],
) -> InventoryHealthResponse:
    """Return stock health for a tenant-owned inventory product."""

    # Retrieve the product's available stock and
    # calculate its current inventory health.
    health = await service.get_product_health(
        session=session,
        ctx=ctx,
        product_id=product_id,
    )

    # Return the result using the validated API schema.
    return InventoryHealthResponse(
        product_id=product_id,
        quantity=health.quantity,
        safety_stock_threshold=health.safety_stock_threshold,
        status=health.status,
        suggested_restock_quantity=health.suggested_restock_quantity,
    )

"""Customers, sales orders, and the order state machine.

SalesService implements SalesContract. It reaches inventory and accounting only
through provide(InventoryContract) and provide(AccountingContract), resolved on
the request's session when a transition needs them, so every write in a confirm
or fulfil shares the request's one transaction. Nothing here commits.

The Sales Dashboard uses a read-only repository query to retrieve
organization-scoped sales order metrics.

Features: F3, F6, F7. Requirements: R5, R6, R13, R14, R15.
"""

from collections.abc import Sequence
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.sales import repository
from app.addons.sales.models import Customer, SalesOrder, SalesOrderLine
from app.addons.sales.schemas import CustomerIn
from app.core.contracts import provide
from app.core.contracts.accounting import AccountingContract, SaleDocument, SaleLine
from app.core.contracts.common import DocumentKind, DocumentRef
from app.core.contracts.inventory import InventoryContract, StockLine
from app.core.contracts.sales import (
    ORDER_TRANSITIONS,
    InvalidTransition,
    Order,
    OrderDraft,
    OrderLine,
    OrderStatus,
    SalesDashboardMetrics,
)
from app.core.errors import AppError, NotFound
from app.core.tenancy import TenantContext

CENT = Decimal("0.01")

# One flat rate for every tenant; supporting per-organization tax rates
# would require an additional organization-level configuration column.
TAX_RATE = Decimal("0.0825")


class UnknownReference(AppError):
    """A customer or product ID does not belong to the caller's organization."""

    status_code = 422
    code = "unknown_reference"

    def __init__(self, field: str) -> None:
        super().__init__(f"{field} not found")
        self.field = field

    def details(self) -> dict[str, str]:
        """Identify the missing or inaccessible reference."""

        return {"field": self.field}


def money(value: Decimal) -> Decimal:
    """Round monetary values to two decimal places."""

    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def document(order_id: UUID) -> DocumentRef:
    """Create a document reference for a sales order.

    The sales_orders table has no order-number column, so the
    document number is derived from the order UUID.
    """

    return DocumentRef(
        DocumentKind.SALES_ORDER,
        order_id,
        f"SO-{order_id.hex[:8].upper()}",
    )


def _order(
    row: SalesOrder,
    lines: Sequence[SalesOrderLine],
) -> Order:
    """Convert a database sales order into its contract representation."""

    return Order(
        order_id=row.order_id,
        customer_id=row.customer_id,
        status=OrderStatus(row.status),
        created_at=row.created_at,
        lines=tuple(
            OrderLine(
                x.line_id,
                x.product_id,
                x.quantity,
                x.line_total,
            )
            for x in lines
        ),
        order_total=row.order_total,
    )


async def list_customers(
    session: AsyncSession,
    ctx: TenantContext,
) -> list[Customer]:
    """List customers belonging to the authenticated organization."""

    return await repository.list_customers(
        session,
        ctx.organization_id,
    )


async def get_customer(
    session: AsyncSession,
    ctx: TenantContext,
    customer_id: UUID,
) -> Customer:
    """Retrieve a tenant-owned customer or raise NotFound."""

    customer = await repository.get_customer(
        session,
        ctx.organization_id,
        customer_id,
    )

    if customer is None:
        raise NotFound("Customer not found")

    return customer


async def create_customer(
    session: AsyncSession,
    ctx: TenantContext,
    body: CustomerIn,
) -> Customer:
    """Create a customer for the authenticated organization."""

    customer = Customer(
        customer_id=uuid4(),
        organization_id=ctx.organization_id,
        name=body.name,
        contact_details=body.contact_details,
        credit_status="GOOD",
    )

    await repository.add(
        session,
        customer,
    )

    return customer


class SalesService:
    """Implements SalesContract using one tenant-bound transaction.

    Inventory and accounting operations are accessed through
    registered contracts to preserve addon boundaries.
    """

    def __init__(
        self,
        session: AsyncSession,
    ) -> None:
        self.session = session

    def _inventory(self) -> InventoryContract:
        """Resolve the Inventory contract for the current session."""

        return provide(InventoryContract)(self.session)

    def _accounting(self) -> AccountingContract:
        """Resolve the Accounting contract for the current session."""

        return provide(AccountingContract)(self.session)

    async def _lines(
        self,
        ctx: TenantContext,
        order_id: UUID,
    ) -> list[SalesOrderLine]:
        """Retrieve lines for one tenant-owned sales order."""

        return await repository.lines_for(
            self.session,
            ctx.organization_id,
            [order_id],
        )

    async def get_order(
        self,
        ctx: TenantContext,
        order_id: UUID,
    ) -> Order:
        """Retrieve a sales order and its lines."""

        row = await repository.get_order(
            self.session,
            ctx.organization_id,
            order_id,
        )

        if row is None:
            raise NotFound("Order not found")

        return _order(
            row,
            await self._lines(ctx, order_id),
        )

    async def list_orders(
        self,
        ctx: TenantContext,
        status: OrderStatus | None = None,
    ) -> Sequence[Order]:
        """List orders and their associated lines for the current tenant."""

        rows = await repository.list_orders(
            self.session,
            ctx.organization_id,
            status.value if status else None,
        )

        lines = await repository.lines_for(
            self.session,
            ctx.organization_id,
            [row.order_id for row in rows],
        )

        by_order: dict[UUID, list[SalesOrderLine]] = {row.order_id: [] for row in rows}

        for line in lines:
            by_order[line.order_id].append(line)

        return [_order(row, by_order[row.order_id]) for row in rows]

    async def create_order(
        self,
        ctx: TenantContext,
        draft: OrderDraft,
    ) -> Order:
        """Create a new sales order with server-calculated prices.

        Product prices are read from the product catalog.
        Client-provided draft prices are never trusted.
        """

        org = ctx.organization_id

        if (
            await repository.get_customer(
                self.session,
                org,
                draft.customer_id,
            )
            is None
        ):
            raise UnknownReference("customer_id")

        prices = await repository.product_prices(
            self.session,
            org,
            {line.product_id for line in draft.lines},
        )

        for index, line in enumerate(draft.lines):
            if line.product_id not in prices:
                raise UnknownReference(f"lines[{index}].product_id")

        order = SalesOrder(
            order_id=uuid4(),
            organization_id=org,
            customer_id=draft.customer_id,
            status=OrderStatus.DRAFT.value,
            created_at=datetime.now(UTC),
        )

        lines = [
            SalesOrderLine(
                line_id=uuid4(),
                organization_id=org,
                order_id=order.order_id,
                product_id=line.product_id,
                quantity=line.quantity,
                line_total=money(prices[line.product_id] * line.quantity),
            )
            for line in draft.lines
        ]

        subtotal = sum(
            (line.line_total for line in lines),
            Decimal("0.00"),
        )

        order.order_total = subtotal + money(subtotal * TAX_RATE)

        await repository.add(
            self.session,
            order,
        )

        await repository.add(
            self.session,
            *lines,
        )

        return _order(
            order,
            lines,
        )

    async def transition_order_status(
        self,
        ctx: TenantContext,
        order_id: UUID,
        to: OrderStatus,
    ) -> Order:
        """Apply a valid sales order state transition.

        Confirming reserves inventory.
        Cancelling a confirmed order releases its reservation.
        Fulfilling ships inventory and posts accounting entries.

        All changes are part of the same database transaction.
        """

        row = await repository.get_order(
            self.session,
            ctx.organization_id,
            order_id,
            lock=True,
        )

        if row is None:
            raise NotFound("Order not found")

        current = OrderStatus(row.status)

        if to not in ORDER_TRANSITIONS[current]:
            raise InvalidTransition(
                current,
                to,
            )

        lines = await self._lines(
            ctx,
            order_id,
        )

        doc = document(order_id)

        if to is OrderStatus.CONFIRMED:
            # Inventory raises InsufficientStock before the order
            # status changes if the reservation cannot be completed.
            await self._inventory().reserve(
                ctx,
                doc,
                [StockLine(line.product_id, line.quantity) for line in lines],
            )

        elif to is OrderStatus.CANCELLED and current is OrderStatus.CONFIRMED:
            await self._inventory().release(
                ctx,
                doc,
            )

        elif to is OrderStatus.FULFILLED:
            shipped = await self._inventory().ship(
                ctx,
                doc,
            )

            # COGS uses inventory ledger unit costs rather than
            # recalculating inventory costs inside Sales.
            costs = {movement.product_id: movement.unit_cost for movement in shipped}

            subtotal = sum(
                (line.line_total for line in lines),
                Decimal("0.00"),
            )

            await self._accounting().post_sale(
                ctx,
                SaleDocument(
                    document=doc,
                    lines=[
                        SaleLine(
                            line.product_id,
                            line.quantity,
                            line.line_total / line.quantity,
                            costs[line.product_id],
                        )
                        for line in lines
                    ],
                    tax=row.order_total - subtotal,
                ),
            )

        row.status = to.value

        await repository.flush(
            self.session,
        )

        return _order(
            row,
            lines,
        )


async def get_sales_dashboard_metrics(
    session: AsyncSession,
    ctx: TenantContext,
) -> SalesDashboardMetrics:
    """Return read-only Sales Dashboard metrics for one organization.

    The repository performs aggregation directly in the database.

    Metrics include:
    - Total sales orders.
    - Draft orders.
    - Confirmed orders.
    - Fulfilled orders.
    - Cancelled orders.
    - Total monetary value of fulfilled orders.

    All queries are scoped to ctx.organization_id.
    """

    return await repository.sales_dashboard_metrics(
        session=session,
        organization_id=ctx.organization_id,
    )

"""Sales contract.

The sales order state machine: Draft, Confirmed, Fulfilled, Cancelled.
transition_order_status is the only way an order changes state, and it runs
one order at a time on the server even when the UI offers a bulk action.

Open question, recorded in docs/requirements/traceability.md: F7 and R14 also
name a Closed state that the design and screens do not have. ORDER_TRANSITIONS
is the four-state machine the design uses; adding Closed is a team decision and a
change to this file.

SalesReader is the read-only facet; ai and home may only use readers.

Owned by: sales (SLS). Called by: home (queue rows), ai (reader only).

Features: F6, F7. Requirements: R13, R14, R15.
"""

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any, Protocol, runtime_checkable

from app.core.errors import Conflict
from app.core.tenancy import TenantContext


class OrderStatus(StrEnum):
    """Values are the spellings ck_sales_order_status allows."""

    DRAFT = "DRAFT"
    CONFIRMED = "CONFIRMED"
    FULFILLED = "FULFILLED"
    CANCELLED = "CANCELLED"


ORDER_TRANSITIONS: dict[OrderStatus, frozenset[OrderStatus]] = {
    OrderStatus.DRAFT: frozenset(
        {
            OrderStatus.CONFIRMED,
            OrderStatus.CANCELLED,
        }
    ),
    OrderStatus.CONFIRMED: frozenset(
        {
            OrderStatus.FULFILLED,
            OrderStatus.CANCELLED,
        }
    ),
    OrderStatus.FULFILLED: frozenset(),
    OrderStatus.CANCELLED: frozenset(),
}


@dataclass(frozen=True, slots=True)
class OrderLineDraft:
    """No line_total: the server computes it (R13).

    Client totals are never read.
    """

    product_id: uuid.UUID
    quantity: int
    unit_price: Decimal


@dataclass(frozen=True, slots=True)
class OrderDraft:
    """Customer and product lines used to create an order."""

    customer_id: uuid.UUID
    lines: Sequence[OrderLineDraft]


@dataclass(frozen=True, slots=True)
class OrderLine:
    """A persisted sales order line."""

    line_id: uuid.UUID
    product_id: uuid.UUID
    quantity: int
    line_total: Decimal


@dataclass(frozen=True, slots=True)
class Order:
    """Mirrors sales_orders.

    Adding a number, owner, or tax split needs a migration.
    """

    order_id: uuid.UUID
    customer_id: uuid.UUID
    status: OrderStatus
    created_at: datetime
    lines: Sequence[OrderLine]
    order_total: Decimal


@dataclass(frozen=True, slots=True)
class SalesDashboardMetrics:
    """Read-only sales order KPIs for one organization.

    All counts are derived from the authenticated organization's
    sales orders.

    fulfilled_sales_total includes only orders with status
    FULFILLED. Draft, confirmed, and cancelled orders are excluded.

    Monetary values use Decimal to preserve financial precision.
    """

    total_orders: int
    draft_orders: int
    confirmed_orders: int
    fulfilled_orders: int
    cancelled_orders: int
    fulfilled_sales_total: Decimal


class InvalidTransition(Conflict):
    """Raised when a sales order attempts an invalid state transition."""

    code = "invalid_transition"

    def __init__(
        self,
        current: OrderStatus,
        requested: OrderStatus,
    ) -> None:
        super().__init__(f"An order in {current} cannot move to {requested}")

        self.current = current
        self.requested = requested

    def details(self) -> dict[str, Any]:
        """Return the current, requested, and allowed order statuses."""

        return {
            "current": self.current.value,
            "requested": self.requested.value,
            "allowed": sorted(status.value for status in ORDER_TRANSITIONS[self.current]),
        }


@runtime_checkable
class SalesReader(Protocol):
    """Read-only operations available to other ERP addons."""

    async def get_order(
        self,
        ctx: TenantContext,
        order_id: uuid.UUID,
    ) -> Order:
        """Raise NotFound for missing or cross-organization order IDs."""
        ...

    async def list_orders(
        self,
        ctx: TenantContext,
        status: OrderStatus | None = None,
    ) -> Sequence[Order]:
        """List orders belonging to the authenticated organization."""
        ...


@runtime_checkable
class SalesContract(SalesReader, Protocol):
    """Sales write operations.

    Each operation flushes changes and leaves the final commit
    to the request transaction.
    """

    async def create_order(
        self,
        ctx: TenantContext,
        draft: OrderDraft,
    ) -> Order:
        """Create a DRAFT order using server-calculated line totals."""
        ...

    async def transition_order_status(
        self,
        ctx: TenantContext,
        order_id: uuid.UUID,
        to: OrderStatus,
    ) -> Order:
        """Transition an order to an allowed state.

        DRAFT -> CONFIRMED:
            Reserve stock using InventoryContract.

        CONFIRMED -> FULFILLED:
            Ship inventory and post revenue and COGS through
            AccountingContract in the same transaction.

        CONFIRMED -> CANCELLED:
            Release the existing stock reservation.

        Invalid transitions raise InvalidTransition.
        """
        ...

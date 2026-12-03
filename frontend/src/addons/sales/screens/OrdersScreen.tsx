import { useMemo, useState } from "react";
import { Link } from "react-router";
import { Button } from "@/core/components/ui/Button";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { PageHeader } from "@/core/components/ui/PageHeader";
import { BulkAction, BulkBar } from "@/core/components/ui/BulkBar";
import { Checkbox } from "@/core/components/ui/Checkbox";
import { Figure } from "@/core/components/ui/Figure";
import { SelectShell } from "@/core/components/ui/Field";
import { SectionNav } from "@/core/components/ui/SectionNav";
import { StatusPill } from "@/core/components/ui/StatusPill";
import {
  ColumnHeaders,
  Table,
  TBody,
  Td,
  Th,
  Tr,
} from "@/core/components/ui/Table";
import { Tabs, type TabItem } from "@/core/components/ui/Tabs";
import { useSelection } from "@/core/lib/useSelection";
import { cn } from "@/core/lib/cn";
import { useFirstVisit } from "@/core/lib/useFirstVisit";
import { countOf } from "@/core/lib/text";
import type { OrderStatus } from "@/addons/sales/fixtures/orders";
import {
  countByStatus,
  customerNames,
  orderReference,
  statusOf,
  useCustomers,
  useOrders,
} from "@/addons/sales/hooks/useOrders";
import { SALES_SECTIONS } from "@/addons/sales/sections";

type Filter = OrderStatus | "all";

const LABELS: readonly [Filter, string][] = [
  ["all", "All"],
  ["draft", "Draft"],
  ["confirmed", "Confirmed"],
  ["fulfilled", "Fulfilled"],
  ["cancelled", "Cancelled"],
];

export function OrdersScreen() {
  const [filter, setFilter] = useState<Filter>("all");
  const orders = useOrders();
  const customers = useCustomers();
  const names = useMemo(
    () => customerNames(customers.items),
    [customers.items],
  );
  const counts = useMemo(() => countByStatus(orders.items), [orders.items]);

  const ready = !orders.loading && !orders.error;

  const tabs: TabItem<Filter>[] = LABELS.map(([id, label]) => ({
    id,
    label,
    count: ready ? counts[id] : undefined,
  }));

  const rows = useMemo(
    () =>
      filter === "all"
        ? orders.items
        : orders.items.filter((order) => statusOf(order) === filter),
    [filter, orders.items],
  );

  const ids = useMemo(() => rows.map((order) => order.order_id), [rows]);
  const selection = useSelection(ids);
  const fresh = useFirstVisit("sales/orders");

  return (
    <div className={cn(fresh && "rise", "mx-auto max-w-6xl pb-24")}>
      <PageHeader
        title="Orders"
        actions={
          <Button variant="primary" shortcut="N" unwired>
            New order
          </Button>
        }
      />

      <SectionNav
        label="Sales sections"
        items={SALES_SECTIONS}
        className="mt-5"
      />

      <Tabs
        items={tabs}
        active={filter}
        onChange={setFilter}
        className="mt-6"
      />

      <div className="flex items-center gap-2.5 py-4">
        <SelectShell value="Last 30 days" unwired />
        <SelectShell value="Customer" unwired />
        <SelectShell value="Owner" unwired />
        <button
          type="button"
          aria-disabled="true"
          title="Not wired up yet"
          className="px-1.5 text-base text-accent"
        >
          + Filter
        </button>

        <div className="ml-auto flex items-center gap-3">
          {ready && (
            <p className="text-base text-ink-muted">
              {countOf(rows.length, "order")}
            </p>
          )}
          <SelectShell value="Columns" unwired />
          <Button unwired>Export</Button>
        </div>
      </div>

      {orders.error && (
        <p role="alert" className="mb-4 text-base text-negative">
          {orders.error}
        </p>
      )}

      {orders.loading && (
        <p role="status" className="py-4 text-base text-ink-muted">
          Loading orders…
        </p>
      )}

      {ready && (
        <Table>
          <ColumnHeaders>
            <Th className="w-10 pl-4">
              <Checkbox
                checked={selection.allSelected}
                indeterminate={selection.someSelected}
                onChange={selection.toggleAll}
                label="Select every order"
              />
            </Th>
            <Th>Order</Th>
            <Th>Customer</Th>
            <Th>Date</Th>
            <Th align="right">Total</Th>
            <Th className="w-32 pl-6">Status</Th>
          </ColumnHeaders>

          <TBody>
            {rows.map((order) => {
              const reference = orderReference(order);
              return (
                <Tr
                  key={order.order_id}
                  selected={selection.isSelected(order.order_id)}
                >
                  <Td className="pl-4">
                    <Checkbox
                      checked={selection.isSelected(order.order_id)}
                      onChange={() => selection.toggle(order.order_id)}
                      label={`Select ${reference}`}
                    />
                  </Td>
                  <Td>
                    <Link
                      to={`/sales/orders/${order.order_id}`}
                      className="figure text-accent hover:underline"
                    >
                      {reference}
                    </Link>
                  </Td>
                  <Td>
                    {names.get(order.customer_id) ?? (
                      <span
                        aria-label="Customer not found"
                        className="text-ink-faint"
                      >
                        —
                      </span>
                    )}
                  </Td>
                  <Td>
                    <span className="figure text-ink-muted">
                      {order.created_at.slice(0, 10)}
                    </span>
                  </Td>
                  <Td align="right">
                    <Figure value={order.order_total} />
                  </Td>
                  <Td className="pl-6">
                    <StatusPill status={statusOf(order)} />
                  </Td>
                </Tr>
              );
            })}
          </TBody>
        </Table>
      )}

      {ready && orders.items.length === 0 && (
        <EmptyState
          title="No orders yet"
          detail="Orders for this organization will appear here once one is created."
        />
      )}

      {ready && orders.items.length > 0 && rows.length === 0 && (
        <EmptyState
          title="No orders here"
          detail="Nothing matches this stage."
        />
      )}

      <BulkBar count={selection.count} onDismiss={selection.clear}>
        <BulkAction unwired>Confirm</BulkAction>
        <BulkAction unwired>Cancel</BulkAction>
        <BulkAction unwired>Export</BulkAction>
      </BulkBar>
    </div>
  );
}

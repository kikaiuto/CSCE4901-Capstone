import { useList } from '@/core/app/data'
import type { CustomerResponse, OrderResponse, OrderStatus } from '../fixtures/orders'

export const useOrders = () => useList<OrderResponse>('/api/sales/orders')

export const useCustomers = () => useList<CustomerResponse>('/api/sales/customers')

export function statusOf(order: OrderResponse): OrderStatus {
  return order.status.toLowerCase() as OrderStatus
}

export function countByStatus(orders: OrderResponse[]): Record<OrderStatus | 'all', number> {
  const counts = { all: orders.length, draft: 0, confirmed: 0, fulfilled: 0, cancelled: 0 }
  for (const order of orders) counts[statusOf(order)] += 1
  return counts
}

export function customerNames(customers: CustomerResponse[]): Map<string, string> {
  return new Map(customers.map((customer) => [customer.customer_id, customer.name]))
}

export function orderReference(order: OrderResponse): string {
  return order.order_id.slice(0, 8).toUpperCase()
}

import { useRecord } from '@/core/app/data'
import type { InventoryDashboardSummary } from '../fixtures/dashboard'

export const useInventoryDashboard = () =>
  useRecord<InventoryDashboardSummary>('/api/home/dashboard/inventory')

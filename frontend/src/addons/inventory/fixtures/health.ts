export type StockStatus = 'HEALTHY' | 'LOW_STOCK' | 'OUT_OF_STOCK'

export interface InventoryHealthResponse {
  product_id: string
  quantity: number
  safety_stock_threshold: number
  status: StockStatus
  suggested_restock_quantity: number
}

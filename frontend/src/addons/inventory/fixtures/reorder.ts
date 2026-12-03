export interface SupplierResponse {
  supplier_id: string
  name: string
  supplier_terms: string | null
  lead_time_days: number | null
}

export interface PurchaseOrderResponse {
  po_id: string
  number: string
  supplier_id: string
  status: string
  total: string
}

export interface ReorderRequest {
  supplierId: string
  productId: string
  quantity: number
  unitCost: string
}

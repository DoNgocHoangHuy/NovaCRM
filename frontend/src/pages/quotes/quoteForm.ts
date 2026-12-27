import { toDateInput } from '../../format'

export type LineRow = {
  key: number
  productId: string
  productLabel?: string
  catalogPrice?: number
  description: string
  quantity: string
  unitPrice: string
  discountPercent: string
}

export type QuoteForm = {
  id: string | null
  customerId: string
  customerName: string
  opportunityId: string
  issueDate: string
  validUntil: string
  taxPercent: string
  notes: string
  items: LineRow[]
  rowVersion?: string | null
}

let rowSeq = 1

export const makeRow = (init?: Partial<Omit<LineRow, 'key'>>): LineRow => ({
  key: rowSeq++,
  productId: init?.productId ?? '',
  productLabel: init?.productLabel,
  catalogPrice: init?.catalogPrice,
  description: init?.description ?? '',
  quantity: init?.quantity ?? '1',
  unitPrice: init?.unitPrice ?? '0',
  discountPercent: init?.discountPercent ?? '0',
})

export const newQuoteForm = (): QuoteForm => {
  const today = new Date()
  const valid = new Date(today.getTime() + 30 * 86400_000)
  return {
    id: null,
    customerId: '',
    customerName: '',
    opportunityId: '',
    issueDate: toDateInput(today),
    validUntil: toDateInput(valid),
    taxPercent: '10',
    notes: '',
    items: [makeRow()],
  }
}

export const lineTotal = (r: LineRow): number => {
  const q = Number(r.quantity) || 0
  const p = Number(r.unitPrice) || 0
  const d = Number(r.discountPercent) || 0
  return Math.round(q * p * (1 - d / 100))
}

/** Chiết khấu thực tế so với giá niêm yết danh mục (ngăn hạ UnitPrice với CK 0%). */
export const effectiveRowDiscount = (r: LineRow): number => {
  const nominal = Number(r.discountPercent) || 0
  if (r.catalogPrice && r.catalogPrice > 0) {
    const unit = Number(r.unitPrice) || 0
    const netUnit = unit * (1 - nominal / 100)
    const vsList = Math.max(0, Math.round((1 - netUnit / r.catalogPrice) * 10000) / 100)
    return Math.max(nominal, vsList)
  }
  return nominal
}

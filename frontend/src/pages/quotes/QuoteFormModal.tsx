import type { FormEvent } from 'react'
import type { Opportunity, Product } from '../../api/types'
import { CustomerCombobox, ProductCombobox } from '../../components/AsyncCombobox'
import { Icon } from '../../components/icons'
import { ErrorBox, Field, Modal } from '../../components/ui'
import { money, percent } from '../../format'
import { effectiveRowDiscount, lineTotal, makeRow } from './quoteForm'
import type { LineRow, QuoteForm } from './quoteForm'

export function QuoteFormModal({
  form,
  customerOpps,
  error,
  saving,
  onChange,
  onUpdateItem,
  onSelectProduct,
  onSubmit,
  onClose,
}: {
  form: QuoteForm
  customerOpps: Opportunity[]
  error: string | null
  saving: boolean
  onChange: (form: QuoteForm) => void
  onUpdateItem: (key: number, patch: Partial<LineRow>) => void
  onSelectProduct: (key: number, product: Product | null) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  const subTotal = form.items.reduce((s, r) => s + lineTotal(r), 0)
  const taxPct = Number(form.taxPercent) || 0
  const taxAmt = Math.round(subTotal * taxPct / 100)
  const grandTotal = subTotal + taxAmt
  const maxFormDiscount = Math.max(0, ...form.items.map(effectiveRowDiscount))
  const formNeedsApproval = maxFormDiscount > 15 || grandTotal >= 500_000_000

  return (
    <Modal wide title={form.id ? 'Chỉnh sửa báo giá' : 'Tạo báo giá mới'} subtitle="Báo giá chiết khấu > 15% hoặc tổng ≥ 500 triệu cần Quản lý phê duyệt" onClose={onClose}>
      <form onSubmit={onSubmit}>
        {error && <ErrorBox message={error} />}
        {formNeedsApproval && (
          <div className="alert error">
            <Icon name="alert" size={16} />
            <span>Lưu ý: Chiết khấu cao nhất ({percent(maxFormDiscount)}) vượt 15% hoặc tổng giá trị đạt ≥ 500 triệu — Sales cần gửi Quản lý duyệt trước khi gửi khách.</span>
          </div>
        )}
        <div className="form-grid">
          <Field label="Khách hàng *">
            <CustomerCombobox
              required
              value={form.customerId}
              initialLabel={form.customerName}
              onChange={(id, opt) => onChange({ ...form, customerId: id, customerName: opt?.label ?? '', opportunityId: '' })}
            />
          </Field>
          <Field label="Cơ hội bán hàng">
            <select value={form.opportunityId} disabled={!form.customerId} onChange={(e) => onChange({ ...form, opportunityId: e.target.value })}>
              <option value="">— Không liên kết —</option>
              {customerOpps.map((o) => <option key={o.id} value={o.id}>{o.code} - {o.title}</option>)}
            </select>
          </Field>
          <Field label="Ngày lập">
            <input type="date" value={form.issueDate} onChange={(e) => onChange({ ...form, issueDate: e.target.value })} />
          </Field>
          <Field label="Hiệu lực đến *">
            <input type="date" required value={form.validUntil} onChange={(e) => onChange({ ...form, validUntil: e.target.value })} />
          </Field>
          <Field label="Thuế VAT (%)">
            <input type="number" min={0} max={100} step="any" value={form.taxPercent} onChange={(e) => onChange({ ...form, taxPercent: e.target.value })} />
          </Field>
          <Field label="Ghi chú">
            <input placeholder="Điều kiện giao hàng, thanh toán…" value={form.notes} onChange={(e) => onChange({ ...form, notes: e.target.value })} />
          </Field>
        </div>

        <div className="section-head">
          <h4>Dòng hàng *</h4>
          <button type="button" className="btn small" onClick={() => onChange({ ...form, items: [...form.items, makeRow()] })}>
            <Icon name="plus" size={14} /> Thêm dòng
          </button>
        </div>

        <div className="items-box">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th style={{ minWidth: 160 }}>Sản phẩm</th>
                  <th style={{ minWidth: 170 }}>Mô tả *</th>
                  <th style={{ width: 72 }}>SL</th>
                  <th style={{ width: 120 }}>Đơn giá</th>
                  <th style={{ width: 72 }}>CK %</th>
                  <th className="right">Thành tiền</th>
                  <th style={{ width: 38 }} />
                </tr>
              </thead>
              <tbody>
                {form.items.map((row) => (
                  <tr key={row.key}>
                    <td style={{ minWidth: 180 }}>
                      <ProductCombobox
                        value={row.productId}
                        initialLabel={row.productLabel}
                        placeholder="— Tự nhập / Tìm SP —"
                        onChange={(prod) => onSelectProduct(row.key, prod)}
                      />
                    </td>
                    <td>
                      <input required placeholder="Tên hạng mục" value={row.description}
                        onChange={(e) => onUpdateItem(row.key, { description: e.target.value })} />
                    </td>
                    <td>
                      <input type="number" min={0.01} step="any" required value={row.quantity}
                        onChange={(e) => onUpdateItem(row.key, { quantity: e.target.value })} />
                    </td>
                    <td>
                      <input type="number" min={0} step="any" required aria-label="Đơn giá" value={row.unitPrice}
                        onChange={(e) => onUpdateItem(row.key, { unitPrice: e.target.value })} />
                    </td>
                    <td>
                      <input type="number" min={0} max={100} step="any" aria-label="Chiết khấu %" value={row.discountPercent}
                        onChange={(e) => onUpdateItem(row.key, { discountPercent: e.target.value })} />
                    </td>
                    <td className="right nowrap num"><strong>{money(lineTotal(row))}</strong></td>
                    <td>
                      {form.items.length > 1 && (
                        <button type="button" className="icon-btn" aria-label="Xoá dòng"
                          onClick={() => onChange({ ...form, items: form.items.filter((x) => x.key !== row.key) })}>
                          <Icon name="x" size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="totals-card">
          <div className="totals-row"><span className="muted">Tạm tính</span><span className="num">{money(subTotal)}</span></div>
          <div className="totals-row"><span className="muted">Thuế VAT ({percent(taxPct)})</span><span className="num">{money(taxAmt)}</span></div>
          <div className="totals-row grand"><span>Tổng cộng</span><span className="num">{money(grandTotal)}</span></div>
        </div>

        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu báo giá'}</button>
        </div>
      </form>
    </Modal>
  )
}

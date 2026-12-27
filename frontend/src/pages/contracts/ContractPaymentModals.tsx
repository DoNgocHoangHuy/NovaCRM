import type { FormEvent } from 'react'
import type { ContractDetail } from '../../api/types'
import { Field, Modal } from '../../components/ui'
import { money } from '../../format'
import type { MarkPayTarget, PaymentForm } from './contractTypes'

export function AddPaymentModal({
  detail,
  form,
  saving,
  onChange,
  onSubmit,
  onClose,
}: {
  detail: ContractDetail
  form: PaymentForm
  saving: boolean
  onChange: (form: PaymentForm) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal variant="dialog" title="Thêm đợt thanh toán" subtitle={`${detail.code}, còn nợ ${money(detail.remainingAmount ?? detail.value)}`} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <div className="span2">
            <Field label="Tên đợt thanh toán *">
              <input required placeholder="VD: Đợt 1 - Đặt cọc 30%" value={form.title} onChange={(e) => onChange({ ...form, title: e.target.value })} />
            </Field>
          </div>
          <Field label="Số tiền (₫) *">
            <input type="number" min={1} step="any" required value={form.amount} onChange={(e) => onChange({ ...form, amount: e.target.value })} />
          </Field>
          <Field label="Hạn thanh toán *">
            <input type="date" required value={form.dueDate} onChange={(e) => onChange({ ...form, dueDate: e.target.value })} />
          </Field>
          <div className="span2">
            <Field label="Số hoá đơn (tuỳ chọn)">
              <input placeholder="VD: INV-2026-001" value={form.invoiceNumber} onChange={(e) => onChange({ ...form, invoiceNumber: e.target.value })} />
            </Field>
          </div>
          <div className="span2">
            <Field label="Ghi chú">
              <textarea rows={2} value={form.notes} onChange={(e) => onChange({ ...form, notes: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Thêm đợt thu'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function MarkPaymentPaidModal({
  target,
  busy = false,
  onChange,
  onSubmit,
  onClose,
}: {
  target: MarkPayTarget
  busy?: boolean
  onChange: (target: MarkPayTarget) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal variant="dialog" title="Ghi nhận đã thu tiền" subtitle={`${target.payment.title}, ${money(target.payment.amount)}`} onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <Field label="Ngày thu tiền *">
            <input type="date" required value={target.paidDate} onChange={(e) => onChange({ ...target, paidDate: e.target.value })} />
          </Field>
          <Field label="Phương thức">
            <select value={target.paymentMethod} onChange={(e) => onChange({ ...target, paymentMethod: e.target.value })}>
              <option value="Chuyển khoản">Chuyển khoản</option>
              <option value="Tiền mặt">Tiền mặt</option>
              <option value="Thẻ / Ví điện tử">Thẻ / Ví điện tử</option>
            </select>
          </Field>
          <div className="span2">
            <Field label="Số hoá đơn / Mã giao dịch">
              <input value={target.invoiceNumber} onChange={(e) => onChange({ ...target, invoiceNumber: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Đang lưu…' : 'Xác nhận đã thu'}</button>
        </div>
      </form>
    </Modal>
  )
}

import type { FormEvent } from 'react'
import type { Opportunity } from '../../api/types'
import { CustomerCombobox } from '../../components/AsyncCombobox'
import { ErrorBox, Field, Modal } from '../../components/ui'
import type { ContractForm } from './contractTypes'

export function ContractFormModal({
  form,
  customerOpps,
  error,
  saving,
  onChange,
  onSubmit,
  onClose,
}: {
  form: ContractForm
  customerOpps: Opportunity[]
  error: string | null
  saving: boolean
  onChange: (form: ContractForm) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal title={form.id ? 'Cập nhật hợp đồng' : 'Tạo hợp đồng mới'} subtitle="Nhập thông tin và thời hạn thực hiện hợp đồng" onClose={onClose}>
      <form onSubmit={onSubmit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          <div className="span2">
            <Field label="Tên hợp đồng *">
              <input required maxLength={250} value={form.title} onChange={(e) => onChange({ ...form, title: e.target.value })} />
            </Field>
          </div>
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
              {customerOpps.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.title}</option>)}
            </select>
          </Field>
          <Field label="Giá trị (₫) *">
            <input type="number" min={0} step="1000" required value={form.value} onChange={(e) => onChange({ ...form, value: e.target.value })} />
          </Field>
          <Field label={form.status === 'Active' ? 'Ngày ký (đã cố định khi hiệu lực)' : 'Ngày ký'}>
            <input type="date" disabled={form.status === 'Active'} value={form.signedDate} onChange={(e) => onChange({ ...form, signedDate: e.target.value })} />
          </Field>
          <Field label="Ngày bắt đầu *">
            <input type="date" required value={form.startDate} onChange={(e) => onChange({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="Ngày kết thúc">
            <input type="date" value={form.endDate} onChange={(e) => onChange({ ...form, endDate: e.target.value })} />
          </Field>
          <div className="span2">
            <Field label="Điều khoản thanh toán">
              <textarea rows={2} maxLength={1000} value={form.paymentTerms} onChange={(e) => onChange({ ...form, paymentTerms: e.target.value })} />
            </Field>
          </div>
          <div className="span2">
            <Field label="Ghi chú">
              <textarea rows={3} maxLength={2000} value={form.notes} onChange={(e) => onChange({ ...form, notes: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu hợp đồng'}</button>
        </div>
      </form>
    </Modal>
  )
}

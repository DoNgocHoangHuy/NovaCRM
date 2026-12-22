import type { FormEvent } from 'react'
import type { CustomerRequest, CustomerStatus, Employee } from '../../api/types'
import { ErrorBox, Field, Modal } from '../../components/ui'
import {
  customerStatuses, customerStatusLabel, customerTypeLabel, customerTypes, sourceLabel, sources,
} from '../../labels'

export function CustomerFormModal({
  editingId,
  form,
  isManager,
  employees,
  error,
  saving,
  onPatch,
  onSubmit,
  onClose,
}: {
  editingId: string | null
  form: CustomerRequest
  isManager: boolean
  employees: Employee[]
  error: string | null
  saving: boolean
  onPatch: (patch: Partial<CustomerRequest>) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal
      title={editingId ? 'Cập nhật khách hàng' : 'Thêm khách hàng'}
      subtitle={editingId ? 'Chỉnh sửa đầy đủ thông tin khách hàng' : 'Nhập thông tin để tạo khách hàng mới'}
      onClose={onClose}
    >
      <form onSubmit={onSubmit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          <div className="span2"><Field label="Tên khách hàng *"><input required maxLength={200} value={form.name} onChange={(e) => onPatch({ name: e.target.value })} /></Field></div>
          <Field label="Loại">
            <select value={form.type} onChange={(e) => onPatch({ type: e.target.value as CustomerRequest['type'] })}>
              {customerTypes.map((t) => <option key={t} value={t}>{customerTypeLabel[t]}</option>)}
            </select>
          </Field>
          <Field label="Trạng thái">
            <select value={form.status} onChange={(e) => onPatch({ status: e.target.value as CustomerStatus })}>
              {customerStatuses.map((s) => <option key={s} value={s}>{customerStatusLabel[s]}</option>)}
            </select>
          </Field>
          <Field label="Email"><input type="email" maxLength={200} value={form.email ?? ''} onChange={(e) => onPatch({ email: e.target.value })} /></Field>
          <Field label="Số điện thoại"><input maxLength={30} value={form.phone ?? ''} onChange={(e) => onPatch({ phone: e.target.value })} /></Field>
          <Field label="Website"><input maxLength={200} placeholder="https://…" value={form.website ?? ''} onChange={(e) => onPatch({ website: e.target.value })} /></Field>
          <Field label="Mã số thuế"><input maxLength={30} value={form.taxCode ?? ''} onChange={(e) => onPatch({ taxCode: e.target.value })} /></Field>
          <Field label="Ngành nghề"><input maxLength={100} value={form.industry ?? ''} onChange={(e) => onPatch({ industry: e.target.value })} /></Field>
          <Field label="Nguồn">
            <select value={form.source} onChange={(e) => onPatch({ source: e.target.value as CustomerRequest['source'] })}>
              {sources.map((s) => <option key={s} value={s}>{sourceLabel[s]}</option>)}
            </select>
          </Field>
          <Field label="Tỉnh / Thành phố"><input maxLength={100} value={form.city ?? ''} onChange={(e) => onPatch({ city: e.target.value })} /></Field>
          {isManager && (
            <Field label="Nhân viên phụ trách">
              <select value={form.ownerId ?? ''} onChange={(e) => onPatch({ ownerId: e.target.value || undefined })}>
                <option value="">— Mặc định —</option>
                {employees.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
              </select>
            </Field>
          )}
          <div className="span2"><Field label="Địa chỉ"><input maxLength={300} value={form.address ?? ''} onChange={(e) => onPatch({ address: e.target.value })} /></Field></div>
          <div className="span2"><Field label="Ghi chú"><textarea rows={3} maxLength={2000} value={form.notes ?? ''} onChange={(e) => onPatch({ notes: e.target.value })} /></Field></div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  )
}

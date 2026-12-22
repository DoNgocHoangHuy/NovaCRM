import type { FormEvent } from 'react'
import type { ContactRequest } from '../../api/types'
import { ErrorBox, Field, Modal } from '../../components/ui'

export function ContactFormModal({
  customerName,
  contactId,
  form,
  error,
  saving,
  onChange,
  onSubmit,
  onClose,
}: {
  customerName: string
  contactId: string | null
  form: ContactRequest
  error: string | null
  saving: boolean
  onChange: (form: ContactRequest) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal variant="dialog" title={contactId ? 'Cập nhật người liên hệ' : 'Thêm người liên hệ'} subtitle={customerName} onClose={onClose}>
      <form onSubmit={onSubmit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          <div className="span2">
            <Field label="Họ và tên *">
              <input required maxLength={200} value={form.fullName}
                onChange={(e) => onChange({ ...form, fullName: e.target.value })} />
            </Field>
          </div>
          <Field label="Chức vụ">
            <input maxLength={100} value={form.position ?? ''}
              onChange={(e) => onChange({ ...form, position: e.target.value })} />
          </Field>
          <Field label="Số điện thoại">
            <input maxLength={30} value={form.phone ?? ''}
              onChange={(e) => onChange({ ...form, phone: e.target.value })} />
          </Field>
          <div className="span2">
            <Field label="Email">
              <input type="email" maxLength={200} value={form.email ?? ''}
                onChange={(e) => onChange({ ...form, email: e.target.value })} />
            </Field>
          </div>
          <div className="span2">
            <label className="check-row">
              <input type="checkbox" checked={form.isPrimary}
                onChange={(e) => onChange({ ...form, isPrimary: e.target.checked })} />
              <span>Đặt làm người liên hệ chính</span>
            </label>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  )
}

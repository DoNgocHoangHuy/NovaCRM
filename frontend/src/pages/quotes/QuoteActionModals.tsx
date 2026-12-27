import type { FormEvent } from 'react'
import type { QuoteDetail } from '../../api/types'
import { ErrorBox, Field, Modal } from '../../components/ui'
import { money } from '../../format'

export type ApprovalModalState = { id: string; code: string; mode: 'approve' | 'reject'; note: string; rowVersion?: string | null }
export type EmailModalState = { id: string; code: string; recipientEmail: string; customMessage: string }
export type ConvertFormState = { title: string; startDate: string; endDate: string; paymentTerms: string }

export function QuoteApprovalModal({
  modal,
  busy,
  onChange,
  onSubmit,
  onClose,
}: {
  modal: ApprovalModalState
  busy: boolean
  onChange: (modal: ApprovalModalState) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal
      variant="dialog"
      title={modal.mode === 'approve' ? `Phê duyệt báo giá ${modal.code}` : `Từ chối báo giá ${modal.code}`}
      onClose={onClose}
    >
      <form onSubmit={onSubmit}>
        <Field label={modal.mode === 'approve' ? 'Ghi chú phê duyệt (tuỳ chọn)' : 'Lý do từ chối *'}>
          <textarea
            rows={3}
            required={modal.mode === 'reject'}
            autoFocus
            placeholder={modal.mode === 'approve' ? 'VD: Đồng ý mức chiết khấu cho khách hàng chiến lược' : 'VD: Chiết khấu vượt trần cho phép, đề nghị giảm xuống 12%'}
            value={modal.note}
            onChange={(e) => onChange({ ...modal, note: e.target.value })}
          />
        </Field>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className={`btn ${modal.mode === 'approve' ? 'primary' : 'danger-fill'}`} disabled={busy}>
            {busy ? 'Đang xử lý…' : modal.mode === 'approve' ? 'Xác nhận phê duyệt' : 'Từ chối phê duyệt'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function QuoteSendEmailModal({
  modal,
  busy,
  onChange,
  onSubmit,
  onClose,
}: {
  modal: EmailModalState
  busy: boolean
  onChange: (modal: EmailModalState) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal variant="dialog" title={`Gửi email báo giá ${modal.code}`} subtitle="Hệ thống gửi bảng giá chi tiết trực tiếp qua SMTP" onClose={onClose}>
      <form onSubmit={onSubmit}>
        <div className="form-grid">
          <div className="span2">
            <Field label="Email người nhận *">
              <input type="email" required value={modal.recipientEmail}
                onChange={(e) => onChange({ ...modal, recipientEmail: e.target.value })} />
            </Field>
          </div>
          <div className="span2">
            <Field label="Lời nhắn kèm theo">
              <textarea rows={3} placeholder="Kính gửi Quý khách bảng báo giá chi tiết…" value={modal.customMessage}
                onChange={(e) => onChange({ ...modal, customMessage: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi email ngay'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function QuoteConvertModal({
  quote,
  form,
  error,
  busy,
  onChange,
  onSubmit,
  onClose,
}: {
  quote: QuoteDetail
  form: ConvertFormState
  error: string | null
  busy: boolean
  onChange: (form: ConvertFormState) => void
  onSubmit: (e: FormEvent) => void
  onClose: () => void
}) {
  return (
    <Modal variant="dialog" title="Tạo hợp đồng từ báo giá" subtitle={`${quote.code}, giá trị ${money(quote.total)}`} onClose={onClose}>
      <form onSubmit={onSubmit}>
        {error && <ErrorBox message={error} />}
        <div className="form-grid">
          <div className="span2">
            <Field label="Tên hợp đồng">
              <input value={form.title} onChange={(e) => onChange({ ...form, title: e.target.value })} />
            </Field>
          </div>
          <Field label="Ngày bắt đầu *">
            <input type="date" required value={form.startDate} onChange={(e) => onChange({ ...form, startDate: e.target.value })} />
          </Field>
          <Field label="Ngày kết thúc">
            <input type="date" value={form.endDate} onChange={(e) => onChange({ ...form, endDate: e.target.value })} />
          </Field>
          <div className="span2">
            <Field label="Điều khoản thanh toán">
              <textarea rows={2} value={form.paymentTerms} onChange={(e) => onChange({ ...form, paymentTerms: e.target.value })} />
            </Field>
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn" onClick={onClose}>Huỷ</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Đang tạo…' : 'Tạo hợp đồng'}</button>
        </div>
      </form>
    </Modal>
  )
}

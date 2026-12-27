import { downloadFile, errorMessage } from '../../api/client'
import type { QuoteDetail, QuoteStatus } from '../../api/types'
import { AttachmentsPanel } from '../../components/AttachmentsPanel'
import { Icon } from '../../components/icons'
import { Badge, ErrorBox, Modal } from '../../components/ui'
import { useToast } from '../../components/useToast'
import { date, dateTime, money, num, percent } from '../../format'
import { approvalStatusLabel, quoteStatusLabel } from '../../labels'
import { printQuote } from '../../utils/printDoc'

export function QuoteDetailModal({
  detail,
  isManager,
  actionError,
  actionBusy = false,
  onClose,
  onOpenEmail,
  onSubmitApproval,
  onOpenApprovalModal,
  onChangeStatus,
  onEdit,
  onClone,
  onConvert,
  onDelete,
}: {
  detail: QuoteDetail
  isManager: boolean
  actionError: string | null
  actionBusy?: boolean
  onClose: () => void
  onOpenEmail: (q: QuoteDetail) => void
  onSubmitApproval: (id: string) => void
  onOpenApprovalModal: (q: QuoteDetail, mode: 'approve' | 'reject') => void
  onChangeStatus: (id: string, next: QuoteStatus) => void
  onEdit: (id: string) => void
  onClone: (id: string) => void
  onConvert: (q: QuoteDetail) => void
  onDelete: (id: string, code: string) => void
}) {
  const toast = useToast()

  return (
    <Modal wide title={`Báo giá ${detail.code}`} subtitle={detail.customerName} onClose={onClose}>
      {actionError && <ErrorBox message={actionError} />}

      {detail.requiresApproval && (
        <div className={`alert ${detail.approvalStatus === 'Approved' ? 'success' : 'error'}`} style={{ marginBottom: 14 }}>
          <Icon name={detail.approvalStatus === 'Approved' ? 'check' : 'alert'} size={16} />
          <div>
            <strong>{approvalStatusLabel[detail.approvalStatus ?? 'None']}</strong>
            {' '}— Chiết khấu tối đa {percent(detail.maxDiscountPercent ?? 0)}, tổng {money(detail.total)}.
            {detail.approvedByName && (
              <span> ({detail.approvedByName}{detail.approvedAt ? ` lúc ${dateTime(detail.approvedAt)}` : ''}{detail.approvalNote ? `: "${detail.approvalNote}"` : ''})</span>
            )}
          </div>
        </div>
      )}

      <div className="status-bar">
        <div className="inline-actions">
          <span className="muted">Trạng thái:</span>
          <Badge value={detail.status} label={quoteStatusLabel[detail.status]} />
        </div>
        <div className="inline-actions">
          <button
            type="button"
            className="btn small"
            onClick={() => void downloadFile(`/api/quotes/${detail.id}/pdf`, `BaoGia-${detail.code}.pdf`).then(() => toast.success(`Đã tải PDF báo giá ${detail.code}.`)).catch((e) => toast.error(errorMessage(e)))}
          >
            <Icon name="download" size={14} /> Tải PDF
          </button>
          <button type="button" className="btn small" onClick={() => printQuote(detail)}>
            <Icon name="printer" size={14} /> In
          </button>
          <button type="button" className="btn small" disabled={actionBusy} onClick={() => onClone(detail.id)}>
            <Icon name="copy" size={14} /> Nhân bản
          </button>
          {(detail.status === 'Draft' || detail.status === 'Sent') && (!detail.requiresApproval || detail.approvalStatus === 'Approved' || isManager) && (
            <button type="button" className="btn small" disabled={actionBusy} onClick={() => onOpenEmail(detail)}>
              <Icon name="mail" size={14} /> Gửi Email
            </button>
          )}
          {detail.status === 'Draft' && detail.requiresApproval && detail.approvalStatus !== 'Approved' && !isManager && (
            <button type="button" className="btn small primary" disabled={actionBusy} onClick={() => onSubmitApproval(detail.id)}>
              Gửi duyệt quản lý
            </button>
          )}
          {detail.status === 'PendingApproval' && isManager && (
            <>
              <button type="button" className="btn small primary" disabled={actionBusy} onClick={() => onOpenApprovalModal(detail, 'approve')}>
                <Icon name="check" size={14} /> Phê duyệt
              </button>
              <button type="button" className="btn small danger" disabled={actionBusy} onClick={() => onOpenApprovalModal(detail, 'reject')}>
                Từ chối duyệt
              </button>
            </>
          )}
          {detail.status === 'Draft' && (!detail.requiresApproval || detail.approvalStatus === 'Approved' || isManager) && (
            <button type="button" className="btn small primary" disabled={actionBusy} onClick={() => onChangeStatus(detail.id, 'Sent')}>Gửi khách hàng</button>
          )}
          {detail.status === 'Draft' && (
            <button type="button" className="btn small" disabled={actionBusy} onClick={() => onEdit(detail.id)}>Sửa</button>
          )}
          {detail.status === 'Sent' && (
            <>
              <button type="button" className="btn small primary" disabled={actionBusy} onClick={() => onChangeStatus(detail.id, 'Accepted')}>Khách chấp nhận</button>
              <button type="button" className="btn small danger" disabled={actionBusy} onClick={() => onChangeStatus(detail.id, 'Rejected')}>Từ chối</button>
              <button type="button" className="btn small" disabled={actionBusy} onClick={() => onChangeStatus(detail.id, 'Expired')}>Hết hạn</button>
            </>
          )}
          {detail.status === 'Accepted' && (
            <button type="button" className="btn small primary" disabled={actionBusy} onClick={() => onConvert(detail)}>
              <Icon name="filePlus" size={15} /> Tạo hợp đồng từ báo giá
            </button>
          )}
          {detail.status !== 'Accepted' && (
            <button type="button" className="btn small danger" disabled={actionBusy} onClick={() => onDelete(detail.id, detail.code)}>Xoá</button>
          )}
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-item"><div className="k">Khách hàng</div><div className="v">{detail.customerName}</div></div>
        <div className="detail-item"><div className="k">Ngày lập</div><div className="v num">{date(detail.issueDate)}</div></div>
        <div className="detail-item"><div className="k">Hiệu lực đến</div><div className="v num">{date(detail.validUntil)}</div></div>
        <div className="detail-item"><div className="k">Thuế VAT</div><div className="v num">{percent(detail.taxPercent)}</div></div>
        {detail.notes && (
          <div className="detail-item span2"><div className="k">Ghi chú</div><div className="v">{detail.notes}</div></div>
        )}
      </div>

      <div className="section-head"><h4>Chi tiết dòng hàng ({detail.items.length})</h4></div>
      <div className="items-box">
        <div className="table-scroll">
          <table>
            <thead>
              <tr><th>Hạng mục</th><th className="right">SL</th><th className="right">Đơn giá</th><th className="right">CK %</th><th className="right">Thành tiền</th></tr>
            </thead>
            <tbody>
              {detail.items.map((it) => (
                <tr key={it.id}>
                  <td>{it.description}</td>
                  <td className="right num">{num(it.quantity)}</td>
                  <td className="right nowrap num">{money(it.unitPrice)}</td>
                  <td className="right num">{percent(it.discountPercent)}</td>
                  <td className="right nowrap num"><strong>{money(it.lineTotal)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="totals-card">
        <div className="totals-row"><span className="muted">Tạm tính</span><span className="num">{money(detail.subTotal)}</span></div>
        <div className="totals-row"><span className="muted">Thuế VAT ({percent(detail.taxPercent)})</span><span className="num">{money(detail.taxAmount)}</span></div>
        <div className="totals-row grand"><span>Tổng cộng</span><span className="num">{money(detail.total)}</span></div>
      </div>

      <div className="divider" />
      <AttachmentsPanel entityType="Quote" entityId={detail.id} category="QuoteDoc" />
    </Modal>
  )
}

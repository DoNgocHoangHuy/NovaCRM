import type { ContractDetail, ContractPayment, ContractStatus } from '../../api/types'
import { AttachmentsPanel } from '../../components/AttachmentsPanel'
import { Icon } from '../../components/icons'
import { NotesPanel } from '../../components/NotesPanel'
import { Badge, ErrorBox, Modal } from '../../components/ui'
import { date, money, toDateInput } from '../../format'
import { contractStatusLabel, paymentStatusLabel } from '../../labels'
import { printContract } from '../../utils/printDoc'
import type { ContractDetailTab, MarkPayTarget, PaymentForm } from './contractTypes'

export function ContractDetailModal({
  detail,
  tab,
  actionError,
  onTabChange,
  onClose,
  onChangeStatus,
  onEdit,
  onDelete,
  onApplyQuickSchedule,
  onOpenAddPayment,
  onOpenMarkPaid,
  onDeletePayment,
}: {
  detail: ContractDetail
  tab: ContractDetailTab
  actionError: string | null
  onTabChange: (tab: ContractDetailTab) => void
  onClose: () => void
  onChangeStatus: (id: string, next: ContractStatus) => void
  onEdit: (id: string) => void
  onDelete: (id: string, code: string) => void
  onApplyQuickSchedule: (firstPct: number) => void
  onOpenAddPayment: (init: PaymentForm) => void
  onOpenMarkPaid: (target: MarkPayTarget) => void
  onDeletePayment: (p: ContractPayment) => void
}) {
  const paidPercent = detail.value > 0
    ? Math.min(100, Math.round(((detail.paidAmount ?? 0) / detail.value) * 100))
    : 0
  const isClosed = detail.status === 'Completed' || detail.status === 'Terminated'
  const canMarkPaid = detail.status === 'Active' || detail.status === 'PendingSignature'
  const scheduledAmount = (detail.payments ?? [])
    .filter((p) => p.status !== 'Cancelled')
    .reduce((sum, p) => sum + p.amount, 0)
  const unscheduledAmount = Math.max(0, Math.round(detail.value - scheduledAmount))

  return (
    <Modal wide title={`Hợp đồng ${detail.code}`} subtitle={detail.customerName} onClose={onClose}>
      {actionError && <ErrorBox message={actionError} />}

      <div className="status-bar">
        <div className="inline-actions">
          <span className="muted">Trạng thái:</span>
          <Badge value={detail.status} label={contractStatusLabel[detail.status]} />
        </div>
        <div className="inline-actions">
          <button type="button" className="btn small" onClick={() => printContract(detail)}>
            <Icon name="printer" size={14} /> In / PDF
          </button>
          {detail.status === 'Draft' && (
            <>
              <button type="button" className="btn small" onClick={() => onChangeStatus(detail.id, 'PendingSignature')}>Chờ ký</button>
              <button type="button" className="btn small primary" onClick={() => onChangeStatus(detail.id, 'Active')}>Kích hoạt</button>
              <button type="button" className="btn small" onClick={() => onEdit(detail.id)}>Sửa</button>
              <button type="button" className="btn small danger" onClick={() => onDelete(detail.id, detail.code)}>Xoá</button>
            </>
          )}
          {detail.status === 'PendingSignature' && (
            <>
              <button type="button" className="btn small primary" onClick={() => onChangeStatus(detail.id, 'Active')}>Kích hoạt hiệu lực</button>
              <button type="button" className="btn small" onClick={() => onEdit(detail.id)}>Sửa</button>
              <button type="button" className="btn small danger" onClick={() => onChangeStatus(detail.id, 'Terminated')}>Chấm dứt</button>
            </>
          )}
          {detail.status === 'Active' && (
            <>
              <button type="button" className="btn small primary" onClick={() => onChangeStatus(detail.id, 'Completed')}>Hoàn thành</button>
              <button type="button" className="btn small" onClick={() => onEdit(detail.id)}>Sửa</button>
              <button type="button" className="btn small danger" onClick={() => onChangeStatus(detail.id, 'Terminated')}>Chấm dứt</button>
            </>
          )}
        </div>
      </div>

      <div className="detail-stats">
        <div className="mini-stat"><div className="k">Giá trị HĐ</div><div className="v">{money(detail.value)}</div></div>
        <div className="mini-stat"><div className="k">Đã thu ({paidPercent}%)</div><div className="v up">{money(detail.paidAmount ?? 0)}</div></div>
        <div className="mini-stat"><div className="k">Còn nợ</div><div className="v">{money(detail.remainingAmount ?? detail.value)}</div></div>
        <div className="mini-stat"><div className="k">Quá hạn</div><div className={`v${(detail.overdueAmount ?? 0) > 0 ? ' down' : ''}`}>{money(detail.overdueAmount ?? 0)}</div></div>
      </div>

      <div className="tabs">
        <button type="button" className={`tab${tab === 'info' ? ' active' : ''}`} onClick={() => onTabChange('info')}>Thông tin</button>
        <button type="button" className={`tab${tab === 'payments' ? ' active' : ''}`} onClick={() => onTabChange('payments')}>
          Thanh toán &amp; Công nợ ({detail.payments?.length ?? 0})
        </button>
        <button type="button" className={`tab${tab === 'files' ? ' active' : ''}`} onClick={() => onTabChange('files')}>Bản scan &amp; Tài liệu</button>
        <button type="button" className={`tab${tab === 'notes' ? ' active' : ''}`} onClick={() => onTabChange('notes')}>Ghi chú</button>
      </div>

      {tab === 'info' && (
        <>
          <div className="detail-grid">
            <div className="detail-item span2"><div className="k">Tên hợp đồng</div><div className="v">{detail.title}</div></div>
            <div className="detail-item"><div className="k">Khách hàng</div><div className="v">{detail.customerName}</div></div>
            <div className="detail-item"><div className="k">Ngày ký</div><div className="v">{date(detail.signedDate)}</div></div>
            <div className="detail-item"><div className="k">Ngày bắt đầu</div><div className="v">{date(detail.startDate)}</div></div>
            <div className="detail-item"><div className="k">Ngày kết thúc</div><div className="v">{date(detail.endDate)}</div></div>
            {detail.paymentTerms && (
              <div className="detail-item span2"><div className="k">Điều khoản thanh toán</div><div className="v">{detail.paymentTerms}</div></div>
            )}
            {detail.notes && (
              <div className="detail-item span2"><div className="k">Ghi chú</div><div className="v">{detail.notes}</div></div>
            )}
          </div>
          {(detail.status === 'Draft' || detail.status === 'PendingSignature') && (
            <p className="muted" style={{ fontSize: 12.5 }}>
              Khi chuyển sang <strong>Hiệu lực</strong>, hệ thống sẽ tự ghi nhận ngày ký, nâng khách hàng tiềm năng thành Khách hàng chính thức và chốt Thắng cơ hội liên kết (nếu có).
            </p>
          )}
        </>
      )}

      {tab === 'payments' && (
        <div>
          <div style={{ marginBottom: 14 }}>
            <div className="inline-actions" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="muted" style={{ fontSize: 12.5 }}>Tiến độ thu tiền</span>
              <strong>{paidPercent}%</strong>
            </div>
            <div className="progress"><div className={paidPercent >= 100 ? 'ok' : ''} style={{ width: `${paidPercent}%` }} /></div>
          </div>

          <div className="section-head" style={{ marginTop: 4 }}>
            <h4><Icon name="creditCard" size={15} /> Các đợt thanh toán</h4>
            {!isClosed && (
              <div className="inline-actions">
                {(detail.payments?.length ?? 0) === 0 && detail.value > 0 && (
                  <>
                    <button type="button" className="btn small" onClick={() => onApplyQuickSchedule(30)}>Chia nhanh 30/70</button>
                    <button type="button" className="btn small" onClick={() => onApplyQuickSchedule(50)}>Chia nhanh 50/50</button>
                  </>
                )}
                {unscheduledAmount > 0 && (
                  <button
                    type="button"
                    className="btn small primary"
                    onClick={() => onOpenAddPayment({
                      title: '',
                      amount: String(unscheduledAmount),
                      dueDate: toDateInput(new Date(Date.now() + 14 * 86400_000)),
                      invoiceNumber: '',
                      notes: '',
                    })}
                  >
                    <Icon name="plus" size={14} /> Thêm đợt thu
                  </button>
                )}
              </div>
            )}
          </div>

          {detail.payments?.length ? (
            <div className="items-box"><div className="table-scroll"><table>
              <thead>
                <tr><th>Đợt thanh toán</th><th>Hạn thu</th><th>Số hoá đơn</th><th className="right">Số tiền</th><th>Trạng thái</th><th /></tr>
              </thead>
              <tbody>
                {detail.payments.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <strong>{p.title}</strong>
                      {p.paymentMethod && <div className="muted" style={{ fontSize: 11.5 }}>{p.paymentMethod}</div>}
                    </td>
                    <td className={`nowrap${p.isOverdue ? ' down' : ''}`}>
                      {date(p.dueDate)}
                      {p.paidDate && <div className="muted" style={{ fontSize: 11.5 }}>Thu: {date(p.paidDate)}</div>}
                    </td>
                    <td className="code nowrap">{p.invoiceNumber ?? '—'}</td>
                    <td className="right nowrap"><strong>{money(p.amount)}</strong></td>
                    <td><Badge value={p.status} label={paymentStatusLabel[p.status]} /></td>
                    <td className="right nowrap">
                      {!isClosed && p.status !== 'Paid' && p.status !== 'Cancelled' && (
                        <>
                          {canMarkPaid && (
                            <button
                              type="button"
                              className="btn small primary"
                              onClick={() => onOpenMarkPaid({
                                payment: p,
                                paidDate: toDateInput(new Date()),
                                paymentMethod: 'Chuyển khoản',
                                invoiceNumber: p.invoiceNumber ?? '',
                              })}
                            >
                              Đã thu
                            </button>
                          )}{' '}
                          <button type="button" className="btn small danger" onClick={() => onDeletePayment(p)}>Xoá</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div></div>
          ) : (
            <div className="empty" style={{ padding: 24 }}>Chưa tạo lịch thanh toán. Bạn có thể bấm "Chia nhanh 30/70" hoặc "Thêm đợt thu".</div>
          )}
        </div>
      )}

      {tab === 'files' && <AttachmentsPanel entityType="Contract" entityId={detail.id} category="ContractScan" />}
      {tab === 'notes' && <NotesPanel entityType="Contract" entityId={detail.id} />}
    </Modal>
  )
}

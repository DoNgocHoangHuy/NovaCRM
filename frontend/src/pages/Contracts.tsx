import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  Contract, ContractDetail, ContractPayment, ContractStatus, Opportunity, Paged,
} from '../api/types'
import { CustomerCombobox } from '../components/AsyncCombobox'
import { AttachmentsPanel } from '../components/AttachmentsPanel'
import { Icon } from '../components/icons'
import { NotesPanel } from '../components/NotesPanel'
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, SearchBox, SortableTh } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { date, money, toDateInput } from '../format'
import { useApi } from '../hooks'
import { contractStatuses, contractStatusLabel, paymentStatusLabel } from '../labels'
import { printContract } from '../utils/printDoc'

type ContractForm = {
  id: string | null
  status?: ContractStatus
  customerId: string
  customerName: string
  opportunityId: string
  title: string
  value: string
  startDate: string
  endDate: string
  signedDate: string
  paymentTerms: string
  notes: string
  rowVersion?: string | null
}

type PaymentForm = {
  title: string
  amount: string
  dueDate: string
  invoiceNumber: string
  notes: string
}

const newContractForm = (): ContractForm => {
  const today = new Date()
  const nextYear = new Date(today)
  nextYear.setFullYear(nextYear.getFullYear() + 1)
  return {
    id: null,
    customerId: '',
    customerName: '',
    opportunityId: '',
    title: '',
    value: '',
    startDate: toDateInput(today),
    endDate: toDateInput(nextYear),
    signedDate: '',
    paymentTerms: '',
    notes: '',
  }
}

type DetailTab = 'info' | 'payments' | 'files' | 'notes'

export default function Contracts() {
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()

  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const status = (params.get('status') ?? '') as ContractStatus | ''
  const expiringOnly = params.get('expiring') === '1'
  const sortBy = params.get('sortBy') ?? 'createdAt'
  const sortDir = (params.get('sortDir') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'
  const openId = params.get('open')
  const openTab = params.get('tab') as DetailTab | null

  const [actionError, setActionError] = useState<string | null>(null)

  function updateParam(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  function toggleSort(field: string) {
    const nextDir = sortBy === field && sortDir === 'desc' ? 'asc' : 'desc'
    updateParam({ sortBy: field, sortDir: nextDir, page: null })
  }

  const list = useApi(
    (signal) => api<Paged<Contract>>('/api/contracts', {
      query: { page, pageSize: 15, search, status, expiringInDays: expiringOnly ? 30 : undefined, sortBy, sortDir },
      signal,
    }),
    [page, search, status, expiringOnly, sortBy, sortDir],
  )

  const [detail, setDetail] = useState<ContractDetail | null>(null)
  const [detailTab, setDetailTab] = useState<DetailTab>('info')
  const [form, setForm] = useState<ContractForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Payment milestones state
  const [payForm, setPayForm] = useState<PaymentForm | null>(null)
  const [paySaving, setPaySaving] = useState(false)
  const [markPayTarget, setMarkPayTarget] = useState<{ payment: ContractPayment; paidDate: string; paymentMethod: string; invoiceNumber: string } | null>(null)

  const customerOpps = useApi<Paged<Opportunity> | null>(
    (signal) => (form?.customerId ? api<Paged<Opportunity>>('/api/opportunities', { query: { customerId: form.customerId, pageSize: 100 }, signal }) : Promise.resolve(null)),
    [form?.customerId],
  )

  async function openDetail(id: string, tab: DetailTab = 'info') {
    setActionError(null)
    try {
      setDetail(await api<ContractDetail>(`/api/contracts/${id}`))
      setDetailTab(tab)
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  useEffect(() => {
    if (!openId) return
    const tab: DetailTab = openTab && ['info', 'payments', 'files', 'notes'].includes(openTab) ? openTab : 'info'
    void openDetail(openId, tab).finally(() => updateParam({ open: null, tab: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  function openCreate() {
    setFormError(null)
    setForm(newContractForm())
  }

  async function openEditById(id: string) {
    setActionError(null)
    try {
      const c = detail?.id === id ? detail : await api<ContractDetail>(`/api/contracts/${id}`)
      setDetail(null)
      setFormError(null)
      setForm({
        id: c.id,
        status: c.status,
        customerId: c.customerId,
        customerName: c.customerName,
        opportunityId: c.opportunityId ?? '',
        title: c.title,
        value: String(c.value),
        startDate: toDateInput(c.startDate),
        endDate: toDateInput(c.endDate),
        signedDate: toDateInput(c.signedDate),
        paymentTerms: c.paymentTerms ?? '',
        notes: c.notes ?? '',
        rowVersion: c.rowVersion,
      })
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.customerId) { setFormError('Vui lòng chọn khách hàng.'); return }
    setSaving(true)
    setFormError(null)
    try {
      const body = {
        customerId: form.customerId,
        opportunityId: form.opportunityId || null,
        title: form.title,
        value: Number(form.value) || 0,
        startDate: new Date(`${form.startDate}T00:00:00`).toISOString(),
        endDate: form.endDate ? new Date(`${form.endDate}T00:00:00`).toISOString() : null,
        signedDate: form.signedDate ? new Date(`${form.signedDate}T00:00:00`).toISOString() : null,
        paymentTerms: form.paymentTerms || null,
        notes: form.notes || null,
        rowVersion: form.rowVersion ?? null,
      }
      const saved = form.id
        ? await api<ContractDetail>(`/api/contracts/${form.id}`, { method: 'PUT', body })
        : await api<ContractDetail>('/api/contracts', { method: 'POST', body })
      setForm(null)
      setDetail(saved)
      setDetailTab('info')
      toast.success(form.id ? 'Đã cập nhật hợp đồng.' : 'Đã tạo hợp đồng mới.')
      list.reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function changeStatus(id: string, next: ContractStatus) {
    if (next === 'Completed' || next === 'Terminated') {
      const ok = await confirm({
        title: 'Chuyển trạng thái hợp đồng',
        message: `Chuyển hợp đồng sang "${contractStatusLabel[next]}"? Thao tác này không thể hoàn tác.`,
        confirmText: 'Xác nhận',
        danger: next === 'Terminated',
      })
      if (!ok) return
    }
    try {
      setActionError(null)
      const updated = await api<ContractDetail>(`/api/contracts/${id}/status`, { method: 'PATCH', body: { status: next } })
      setDetail(updated)
      toast.success(`Đã chuyển hợp đồng sang "${contractStatusLabel[next]}".`)
      list.reload()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  async function remove(id: string, code: string) {
    const ok = await confirm({
      title: 'Xoá hợp đồng',
      message: `Bạn có chắc muốn xoá hợp đồng nháp "${code}"?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      setActionError(null)
      await api(`/api/contracts/${id}`, { method: 'DELETE' })
      if (detail?.id === id) setDetail(null)
      toast.success(`Đã xoá hợp đồng ${code}.`)
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  // ---- Payment Milestones CRUD ----
  async function addPayment(e: FormEvent) {
    e.preventDefault()
    if (!detail || !payForm) return
    setPaySaving(true)
    try {
      await api(`/api/contracts/${detail.id}/payments`, {
        method: 'POST',
        body: {
          title: payForm.title,
          amount: Number(payForm.amount) || 0,
          dueDate: new Date(`${payForm.dueDate}T00:00:00`).toISOString(),
          invoiceNumber: payForm.invoiceNumber || null,
          notes: payForm.notes || null,
        },
      })
      setPayForm(null)
      toast.success('Đã thêm đợt thanh toán.')
      await openDetail(detail.id, 'payments')
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setPaySaving(false)
    }
  }

  async function applyQuickSchedule(firstPct: number) {
    if (!detail || detail.value <= 0) return
    const firstAmt = Math.round(detail.value * firstPct / 100)
    const secondAmt = detail.value - firstAmt
    const now = new Date()
    const due1 = new Date(now.getTime() + 7 * 86400_000)
    const due2 = new Date(now.getTime() + 45 * 86400_000)
    try {
      await api(`/api/contracts/${detail.id}/payments`, {
        method: 'POST',
        body: { title: `Đợt 1 - Đặt cọc ${firstPct}%`, amount: firstAmt, dueDate: due1.toISOString() },
      })
      await api(`/api/contracts/${detail.id}/payments`, {
        method: 'POST',
        body: { title: `Đợt 2 - Nghiệm thu ${100 - firstPct}%`, amount: secondAmt, dueDate: due2.toISOString() },
      })
      toast.success(`Đã tạo nhanh lịch thanh toán ${firstPct}/${100 - firstPct}.`)
      await openDetail(detail.id, 'payments')
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function submitMarkPaid(e: FormEvent) {
    e.preventDefault()
    if (!detail || !markPayTarget) return
    try {
      await api(`/api/contracts/${detail.id}/payments/${markPayTarget.payment.id}/pay`, {
        method: 'PATCH',
        body: {
          paidDate: markPayTarget.paidDate ? new Date(`${markPayTarget.paidDate}T00:00:00`).toISOString() : null,
          paymentMethod: markPayTarget.paymentMethod || null,
          invoiceNumber: markPayTarget.invoiceNumber || null,
        },
      })
      toast.success(`Đã ghi nhận thu tiền "${markPayTarget.payment.title}".`)
      setMarkPayTarget(null)
      await openDetail(detail.id, 'payments')
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function deletePayment(p: ContractPayment) {
    if (!detail) return
    const ok = await confirm({
      title: 'Xoá đợt thanh toán',
      message: `Xoá đợt thanh toán "${p.title}" (${money(p.amount)})?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      await api(`/api/contracts/${detail.id}/payments/${p.id}`, { method: 'DELETE' })
      toast.success('Đã xoá đợt thanh toán.')
      await openDetail(detail.id, 'payments')
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const isClosed = (s: ContractStatus) => s === 'Completed' || s === 'Terminated'
  const paidPercent = detail && detail.value > 0 ? Math.min(100, Math.round(((detail.paidAmount ?? 0) / detail.value) * 100)) : 0

  return (
    <>
      <PageHeader title="Hợp đồng" subtitle="Quản lý hợp đồng, các đợt thanh toán công nợ, bản scan PDF và hiệu lực">
        <button type="button" className="btn" onClick={() => void downloadFile('/api/reports/export/contracts', 'hop-dong.csv').then(() => toast.success('Đã xuất danh sách hợp đồng (CSV).')).catch((e) => toast.error(errorMessage(e)))}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openCreate}><Icon name="plus" size={16} /> Tạo hợp đồng</button>
      </PageHeader>

      <div className="toolbar">
        <SearchBox placeholder="Tìm theo mã, tên hợp đồng, khách hàng…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
        <select value={status} onChange={(e) => updateParam({ status: e.target.value || null, page: null })}>
          <option value="">Tất cả trạng thái</option>
          {contractStatuses.map((s) => <option key={s} value={s}>{contractStatusLabel[s]}</option>)}
        </select>
        <label className="btn" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={expiringOnly} onChange={(e) => updateParam({ expiring: e.target.checked ? '1' : null, page: null })} />
          Sắp hết hạn (30 ngày)
        </label>
      </div>

      {(list.error || actionError) && <ErrorBox message={list.error ?? actionError ?? ''} />}
      <div className="card table-wrap">
        {list.loading && !list.data ? <Loading /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr>
                <SortableTh label="Mã" field="code" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Hợp đồng" field="title" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Khách hàng" field="customer" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Kết thúc" field="endDate" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Giá trị" field="value" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} className="right" />
                <th className="right">Đã thu / Còn nợ</th>
                <SortableTh label="Trạng thái" field="status" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => void openDetail(c.id)}>
                  <td className="code nowrap">{c.code}</td>
                  <td><strong>{c.title}</strong></td>
                  <td>{c.customerName}</td>
                  <td className="nowrap">{date(c.endDate)}</td>
                  <td className="right nowrap"><strong>{money(c.value)}</strong></td>
                  <td className="right nowrap">
                    <span className="up">{money(c.paidAmount ?? 0)}</span>
                    <div className="muted" style={{ fontSize: 11.5 }}>Nợ: {money(c.remainingAmount ?? c.value)}</div>
                  </td>
                  <td><Badge value={c.status} label={contractStatusLabel[c.status]} /></td>
                  <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                    {!isClosed(c.status) && (
                      <button type="button" className="btn small" onClick={() => void openEditById(c.id)}>Sửa</button>
                    )}{' '}
                    {c.status === 'Draft' && (
                      <button type="button" className="btn small danger" onClick={() => void remove(c.id, c.code)}>Xoá</button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data?.items.length === 0 && <tr><td colSpan={8} className="empty">Chưa có hợp đồng nào.</td></tr>}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {detail && (
        <Modal wide title={`Hợp đồng ${detail.code}`} subtitle={detail.customerName} onClose={() => setDetail(null)}>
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
                  <button type="button" className="btn small" onClick={() => void changeStatus(detail.id, 'PendingSignature')}>Chờ ký</button>
                  <button type="button" className="btn small primary" onClick={() => void changeStatus(detail.id, 'Active')}>Kích hoạt</button>
                  <button type="button" className="btn small" onClick={() => void openEditById(detail.id)}>Sửa</button>
                  <button type="button" className="btn small danger" onClick={() => void remove(detail.id, detail.code)}>Xoá</button>
                </>
              )}
              {detail.status === 'PendingSignature' && (
                <>
                  <button type="button" className="btn small primary" onClick={() => void changeStatus(detail.id, 'Active')}>Kích hoạt hiệu lực</button>
                  <button type="button" className="btn small" onClick={() => void openEditById(detail.id)}>Sửa</button>
                  <button type="button" className="btn small danger" onClick={() => void changeStatus(detail.id, 'Terminated')}>Chấm dứt</button>
                </>
              )}
              {detail.status === 'Active' && (
                <>
                  <button type="button" className="btn small primary" onClick={() => void changeStatus(detail.id, 'Completed')}>Hoàn thành</button>
                  <button type="button" className="btn small" onClick={() => void openEditById(detail.id)}>Sửa</button>
                  <button type="button" className="btn small danger" onClick={() => void changeStatus(detail.id, 'Terminated')}>Chấm dứt</button>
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
            <button type="button" className={`tab${detailTab === 'info' ? ' active' : ''}`} onClick={() => setDetailTab('info')}>Thông tin</button>
            <button type="button" className={`tab${detailTab === 'payments' ? ' active' : ''}`} onClick={() => setDetailTab('payments')}>
              Thanh toán &amp; Công nợ ({detail.payments?.length ?? 0})
            </button>
            <button type="button" className={`tab${detailTab === 'files' ? ' active' : ''}`} onClick={() => setDetailTab('files')}>Bản scan &amp; Tài liệu</button>
            <button type="button" className={`tab${detailTab === 'notes' ? ' active' : ''}`} onClick={() => setDetailTab('notes')}>Ghi chú</button>
          </div>

          {detailTab === 'info' && (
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

          {detailTab === 'payments' && (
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
                <div className="inline-actions">
                  {(detail.payments?.length ?? 0) === 0 && detail.value > 0 && (
                    <>
                      <button type="button" className="btn small" onClick={() => void applyQuickSchedule(30)}>Chia nhanh 30/70</button>
                      <button type="button" className="btn small" onClick={() => void applyQuickSchedule(50)}>Chia nhanh 50/50</button>
                    </>
                  )}
                  <button
                    type="button"
                    className="btn small primary"
                    onClick={() => setPayForm({
                      title: '',
                      amount: String(detail.remainingAmount ?? detail.value),
                      dueDate: toDateInput(new Date(Date.now() + 14 * 86400_000)),
                      invoiceNumber: '',
                      notes: '',
                    })}
                  >
                    <Icon name="plus" size={14} /> Thêm đợt thu
                  </button>
                </div>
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
                          {p.status !== 'Paid' && p.status !== 'Cancelled' && (
                            <>
                              <button
                                type="button"
                                className="btn small primary"
                                onClick={() => setMarkPayTarget({
                                  payment: p,
                                  paidDate: toDateInput(new Date()),
                                  paymentMethod: 'Chuyển khoản',
                                  invoiceNumber: p.invoiceNumber ?? '',
                                })}
                              >
                                Đã thu
                              </button>{' '}
                              <button type="button" className="btn small danger" onClick={() => void deletePayment(p)}>Xoá</button>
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

          {detailTab === 'files' && <AttachmentsPanel entityType="Contract" entityId={detail.id} category="ContractScan" />}
          {detailTab === 'notes' && <NotesPanel entityType="Contract" entityId={detail.id} />}
        </Modal>
      )}

      {payForm && detail && (
        <Modal variant="dialog" title="Thêm đợt thanh toán" subtitle={`${detail.code} · Còn nợ ${money(detail.remainingAmount ?? detail.value)}`} onClose={() => setPayForm(null)}>
          <form onSubmit={(e) => void addPayment(e)}>
            <div className="form-grid">
              <div className="span2">
                <Field label="Tên đợt thanh toán *">
                  <input required placeholder="VD: Đợt 1 - Đặt cọc 30%" value={payForm.title} onChange={(e) => setPayForm({ ...payForm, title: e.target.value })} />
                </Field>
              </div>
              <Field label="Số tiền (₫) *">
                <input type="number" min={1} step="1000" required value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
              </Field>
              <Field label="Hạn thanh toán *">
                <input type="date" required value={payForm.dueDate} onChange={(e) => setPayForm({ ...payForm, dueDate: e.target.value })} />
              </Field>
              <div className="span2">
                <Field label="Số hoá đơn (tuỳ chọn)">
                  <input placeholder="VD: INV-2026-001" value={payForm.invoiceNumber} onChange={(e) => setPayForm({ ...payForm, invoiceNumber: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Ghi chú">
                  <textarea rows={2} value={payForm.notes} onChange={(e) => setPayForm({ ...payForm, notes: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setPayForm(null)}>Huỷ</button>
              <button className="btn primary" disabled={paySaving}>{paySaving ? 'Đang lưu…' : 'Thêm đợt thu'}</button>
            </div>
          </form>
        </Modal>
      )}

      {markPayTarget && (
        <Modal variant="dialog" title="Ghi nhận đã thu tiền" subtitle={`${markPayTarget.payment.title} · ${money(markPayTarget.payment.amount)}`} onClose={() => setMarkPayTarget(null)}>
          <form onSubmit={(e) => void submitMarkPaid(e)}>
            <div className="form-grid">
              <Field label="Ngày thu tiền *">
                <input type="date" required value={markPayTarget.paidDate} onChange={(e) => setMarkPayTarget({ ...markPayTarget, paidDate: e.target.value })} />
              </Field>
              <Field label="Phương thức">
                <select value={markPayTarget.paymentMethod} onChange={(e) => setMarkPayTarget({ ...markPayTarget, paymentMethod: e.target.value })}>
                  <option value="Chuyển khoản">Chuyển khoản</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                  <option value="Thẻ / Ví điện tử">Thẻ / Ví điện tử</option>
                </select>
              </Field>
              <div className="span2">
                <Field label="Số hoá đơn / Mã giao dịch">
                  <input value={markPayTarget.invoiceNumber} onChange={(e) => setMarkPayTarget({ ...markPayTarget, invoiceNumber: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setMarkPayTarget(null)}>Huỷ</button>
              <button className="btn primary">Xác nhận đã thu</button>
            </div>
          </form>
        </Modal>
      )}

      {form && (
        <Modal title={form.id ? 'Cập nhật hợp đồng' : 'Tạo hợp đồng mới'} subtitle="Nhập thông tin và thời hạn thực hiện hợp đồng" onClose={() => setForm(null)}>
          <form onSubmit={(e) => void save(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Tên hợp đồng *">
                  <input required maxLength={250} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                </Field>
              </div>
              <Field label="Khách hàng *">
                <CustomerCombobox
                  required
                  value={form.customerId}
                  initialLabel={form.customerName}
                  onChange={(id, opt) => setForm({ ...form, customerId: id, customerName: opt?.label ?? '', opportunityId: '' })}
                />
              </Field>
              <Field label="Cơ hội bán hàng">
                <select value={form.opportunityId} disabled={!form.customerId} onChange={(e) => setForm({ ...form, opportunityId: e.target.value })}>
                  <option value="">— Không liên kết —</option>
                  {customerOpps.data?.items.map((o) => <option key={o.id} value={o.id}>{o.code} · {o.title}</option>)}
                </select>
              </Field>
              <Field label="Giá trị (₫) *">
                <input type="number" min={0} step="1000" required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} />
              </Field>
              <Field label={form.status === 'Active' ? 'Ngày ký (đã cố định khi hiệu lực)' : 'Ngày ký'}>
                <input type="date" disabled={form.status === 'Active'} value={form.signedDate} onChange={(e) => setForm({ ...form, signedDate: e.target.value })} />
              </Field>
              <Field label="Ngày bắt đầu *">
                <input type="date" required value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
              </Field>
              <Field label="Ngày kết thúc">
                <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              </Field>
              <div className="span2">
                <Field label="Điều khoản thanh toán">
                  <textarea rows={2} maxLength={1000} value={form.paymentTerms} onChange={(e) => setForm({ ...form, paymentTerms: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Ghi chú">
                  <textarea rows={3} maxLength={2000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setForm(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu hợp đồng'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

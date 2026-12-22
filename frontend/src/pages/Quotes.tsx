import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  ContractDetail, Opportunity, Paged, Product, Quote, QuoteDetail, QuoteStatus,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { CustomerCombobox } from '../components/AsyncCombobox'
import { AttachmentsPanel } from '../components/AttachmentsPanel'
import { Icon } from '../components/icons'
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, SearchBox, SortableTh } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { date, dateTime, money, toDateInput } from '../format'
import { useApi } from '../hooks'
import { approvalStatusLabel, quoteStatuses, quoteStatusLabel } from '../labels'
import { printQuote } from '../utils/printDoc'

type LineRow = {
  key: number
  productId: string
  description: string
  quantity: string
  unitPrice: string
  discountPercent: string
}

type QuoteForm = {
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
const makeRow = (init?: Partial<Omit<LineRow, 'key'>>): LineRow => ({
  key: rowSeq++,
  productId: init?.productId ?? '',
  description: init?.description ?? '',
  quantity: init?.quantity ?? '1',
  unitPrice: init?.unitPrice ?? '0',
  discountPercent: init?.discountPercent ?? '0',
})

const newQuoteForm = (): QuoteForm => {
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

const lineTotal = (r: LineRow) => {
  const q = Number(r.quantity) || 0
  const p = Number(r.unitPrice) || 0
  const d = Number(r.discountPercent) || 0
  return Math.round(q * p * (1 - d / 100))
}

export default function Quotes() {
  const { isManager } = useAuth()
  const navigate = useNavigate()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()

  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const status = (params.get('status') ?? '') as QuoteStatus | ''
  const pendingOnly = params.get('pending') === '1'
  const sortBy = params.get('sortBy') ?? 'createdAt'
  const sortDir = (params.get('sortDir') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'
  const openId = params.get('open')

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
    (signal) => api<Paged<Quote>>('/api/quotes', {
      query: { page, pageSize: 15, search, status, pendingApprovalOnly: pendingOnly || undefined, sortBy, sortDir },
      signal,
    }),
    [page, search, status, pendingOnly, sortBy, sortDir],
  )
  const products = useApi((signal) => api<Paged<Product>>('/api/products', { query: { pageSize: 200, isActive: true }, signal }), [])

  const [detail, setDetail] = useState<QuoteDetail | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [form, setForm] = useState<QuoteForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Approval decision modal
  const [approvalModal, setApprovalModal] = useState<{ id: string; code: string; mode: 'approve' | 'reject'; note: string } | null>(null)
  const [approvalBusy, setApprovalBusy] = useState(false)

  // Send email modal
  const [emailModal, setEmailModal] = useState<{ id: string; code: string; recipientEmail: string; customMessage: string } | null>(null)
  const [emailBusy, setEmailBusy] = useState(false)

  // Convert to contract modal
  const [convertQuote, setConvertQuote] = useState<QuoteDetail | null>(null)
  const [convertForm, setConvertForm] = useState({ title: '', startDate: '', endDate: '', paymentTerms: '' })
  const [convertError, setConvertError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)

  const customerOpps = useApi<Paged<Opportunity> | null>(
    (signal) => (form?.customerId ? api<Paged<Opportunity>>('/api/opportunities', { query: { customerId: form.customerId, pageSize: 100 }, signal }) : Promise.resolve(null)),
    [form?.customerId],
  )

  async function openDetail(id: string) {
    setActionError(null)
    setDetailLoading(true)
    try {
      const q = await api<QuoteDetail>(`/api/quotes/${id}`)
      setDetail(q)
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setDetailLoading(false)
    }
  }

  useEffect(() => {
    if (!openId) return
    void openDetail(openId).finally(() => updateParam({ open: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  function openCreate() {
    setFormError(null)
    setForm(newQuoteForm())
  }

  async function openEditById(id: string) {
    setActionError(null)
    try {
      const q = detail?.id === id ? detail : await api<QuoteDetail>(`/api/quotes/${id}`)
      setDetail(null)
      setFormError(null)
      setForm({
        id: q.id,
        customerId: q.customerId,
        customerName: q.customerName,
        opportunityId: q.opportunityId ?? '',
        issueDate: toDateInput(q.issueDate),
        validUntil: toDateInput(q.validUntil),
        taxPercent: String(q.taxPercent),
        notes: q.notes ?? '',
        rowVersion: q.rowVersion,
        items: q.items.length > 0
          ? q.items.map((it) => makeRow({
              productId: it.productId ?? '',
              description: it.description,
              quantity: String(it.quantity),
              unitPrice: String(it.unitPrice),
              discountPercent: String(it.discountPercent),
            }))
          : [makeRow()],
      })
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  function updateItem(key: number, patch: Partial<LineRow>) {
    setForm((cur) => {
      if (!cur) return cur
      return { ...cur, items: cur.items.map((r) => (r.key === key ? { ...r, ...patch } : r)) }
    })
  }

  function selectProduct(key: number, productId: string) {
    const prod = products.data?.items.find((p) => p.id === productId)
    if (prod) updateItem(key, { productId, description: prod.name, unitPrice: String(prod.unitPrice) })
    else updateItem(key, { productId: '' })
  }

  async function saveQuote(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.customerId) { setFormError('Vui lòng chọn khách hàng.'); return }
    if (form.items.length === 0) { setFormError('Báo giá cần ít nhất 1 dòng hàng.'); return }
    setSaving(true)
    setFormError(null)
    try {
      const body = {
        customerId: form.customerId,
        opportunityId: form.opportunityId || null,
        issueDate: form.issueDate ? new Date(`${form.issueDate}T00:00:00`).toISOString() : null,
        validUntil: new Date(`${form.validUntil}T00:00:00`).toISOString(),
        taxPercent: Number(form.taxPercent) || 0,
        notes: form.notes || null,
        rowVersion: form.rowVersion ?? null,
        items: form.items.map((it) => ({
          productId: it.productId || null,
          description: it.description || null,
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || 0,
          discountPercent: Number(it.discountPercent) || 0,
        })),
      }
      const saved = form.id
        ? await api<QuoteDetail>(`/api/quotes/${form.id}`, { method: 'PUT', body })
        : await api<QuoteDetail>('/api/quotes', { method: 'POST', body })
      setForm(null)
      setDetail(saved)
      toast.success(form.id ? 'Đã cập nhật báo giá.' : 'Đã tạo báo giá mới.')
      list.reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function changeStatus(id: string, next: QuoteStatus) {
    try {
      setActionError(null)
      const updated = await api<QuoteDetail>(`/api/quotes/${id}/status`, { method: 'PATCH', body: { status: next } })
      setDetail(updated)
      toast.success(`Đã chuyển báo giá sang trạng thái "${quoteStatusLabel[next]}".`)
      list.reload()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  async function submitApproval(id: string) {
    try {
      setActionError(null)
      const updated = await api<QuoteDetail>(`/api/quotes/${id}/submit-approval`, { method: 'POST' })
      setDetail(updated)
      toast.success('Đã gửi báo giá lên Quản lý phê duyệt.')
      list.reload()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  async function submitApprovalDecision(e: FormEvent) {
    e.preventDefault()
    if (!approvalModal) return
    setApprovalBusy(true)
    try {
      const endpoint = approvalModal.mode === 'approve' ? 'approve' : 'reject-approval'
      const updated = await api<QuoteDetail>(`/api/quotes/${approvalModal.id}/${endpoint}`, {
        method: 'POST',
        body: { note: approvalModal.note.trim() || null },
      })
      setDetail(updated)
      setApprovalModal(null)
      toast.success(approvalModal.mode === 'approve' ? 'Đã phê duyệt báo giá.' : 'Đã từ chối phê duyệt báo giá.')
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setApprovalBusy(false)
    }
  }

  async function submitSendEmail(e: FormEvent) {
    e.preventDefault()
    if (!emailModal) return
    setEmailBusy(true)
    try {
      await api(`/api/quotes/${emailModal.id}/send-email`, {
        method: 'POST',
        body: {
          recipientEmail: emailModal.recipientEmail.trim() || null,
          customMessage: emailModal.customMessage.trim() || null,
        },
      })
      toast.success(`Đã gửi email báo giá ${emailModal.code}.`)
      setEmailModal(null)
      await openDetail(emailModal.id)
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setEmailBusy(false)
    }
  }

  async function removeQuote(id: string, code: string) {
    const ok = await confirm({
      title: 'Xoá báo giá',
      message: `Bạn có chắc muốn xoá báo giá "${code}"?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      setActionError(null)
      await api(`/api/quotes/${id}`, { method: 'DELETE' })
      if (detail?.id === id) setDetail(null)
      toast.success(`Đã xoá báo giá ${code}.`)
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  function openConvert(q: QuoteDetail) {
    const today = new Date()
    const nextYear = new Date(today)
    nextYear.setFullYear(nextYear.getFullYear() + 1)
    setConvertError(null)
    setConvertForm({
      title: `Hợp đồng ${q.customerName} (${q.code})`,
      startDate: toDateInput(today),
      endDate: toDateInput(nextYear),
      paymentTerms: 'Thanh toán 30% đặt cọc, 70% nghiệm thu.',
    })
    setConvertQuote(q)
  }

  async function submitConvert(e: FormEvent) {
    e.preventDefault()
    if (!convertQuote) return
    setConverting(true)
    setConvertError(null)
    try {
      const created = await api<ContractDetail>(`/api/contracts/from-quote/${convertQuote.id}`, {
        method: 'POST',
        body: {
          title: convertForm.title || null,
          startDate: new Date(`${convertForm.startDate}T00:00:00`).toISOString(),
          endDate: convertForm.endDate ? new Date(`${convertForm.endDate}T00:00:00`).toISOString() : null,
          paymentTerms: convertForm.paymentTerms || null,
        },
      })
      setConvertQuote(null)
      setDetail(null)
      toast.success('Đã tạo hợp đồng từ báo giá.')
      navigate(`/contracts?open=${created.id}`)
    } catch (err) {
      setConvertError(errorMessage(err))
    } finally {
      setConverting(false)
    }
  }

  const subTotal = form ? form.items.reduce((s, r) => s + lineTotal(r), 0) : 0
  const taxPct = form ? Number(form.taxPercent) || 0 : 0
  const taxAmt = Math.round(subTotal * taxPct / 100)
  const grandTotal = subTotal + taxAmt
  const maxFormDiscount = form ? Math.max(0, ...form.items.map((r) => Number(r.discountPercent) || 0)) : 0
  const formNeedsApproval = maxFormDiscount > 15 || grandTotal >= 500_000_000

  return (
    <>
      <PageHeader title="Báo giá" subtitle="Tạo báo giá, phê duyệt chiết khấu >15%, gửi email trực tiếp & chuyển sang hợp đồng">
        <button type="button" className="btn" onClick={() => void downloadFile('/api/reports/export/quotes', 'bao-gia.csv').then(() => toast.success('Đã xuất danh sách báo giá (CSV).')).catch((e) => toast.error(errorMessage(e)))}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openCreate}><Icon name="plus" size={16} /> Tạo báo giá</button>
      </PageHeader>

      <div className="toolbar">
        <SearchBox placeholder="Tìm theo mã, khách hàng…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
        <select value={status} onChange={(e) => updateParam({ status: e.target.value || null, page: null })}>
          <option value="">Tất cả trạng thái</option>
          {quoteStatuses.map((s) => <option key={s} value={s}>{quoteStatusLabel[s]}</option>)}
        </select>
        {isManager && (
          <label className="btn" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={pendingOnly} onChange={(e) => updateParam({ pending: e.target.checked ? '1' : null, page: null })} />
            Chỉ báo giá chờ duyệt
          </label>
        )}
      </div>

      {(list.error || actionError) && <ErrorBox message={list.error ?? actionError ?? ''} />}
      <div className="card table-wrap">
        {list.loading && !list.data ? <Loading /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr>
                <SortableTh label="Mã" field="code" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Khách hàng" field="customer" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Ngày lập</th>
                <SortableTh label="Hết hạn" field="validUntil" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Tổng tiền" field="total" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} className="right" />
                <SortableTh label="Trạng thái" field="status" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Phê duyệt</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((q) => (
                <tr key={q.id} className="clickable" onClick={() => void openDetail(q.id)}>
                  <td className="code nowrap">{q.code}</td>
                  <td><strong>{q.customerName}</strong></td>
                  <td className="nowrap">{date(q.issueDate)}</td>
                  <td className="nowrap">{date(q.validUntil)}</td>
                  <td className="right nowrap"><strong>{money(q.total)}</strong></td>
                  <td><Badge value={q.status} label={quoteStatusLabel[q.status]} /></td>
                  <td>
                    {q.requiresApproval ? (
                      <Badge value={q.approvalStatus ?? 'Pending'} label={approvalStatusLabel[q.approvalStatus ?? 'Pending']} />
                    ) : <span className="muted">—</span>}
                  </td>
                  <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                    {(q.status === 'Draft' || q.status === 'PendingApproval') && (
                      <button type="button" className="btn small" onClick={() => void openEditById(q.id)}>Sửa</button>
                    )}{' '}
                    {q.status !== 'Accepted' && (
                      <button type="button" className="btn small danger" onClick={() => void removeQuote(q.id, q.code)}>Xoá</button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data?.items.length === 0 && <tr><td colSpan={8} className="empty">Chưa có báo giá nào.</td></tr>}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {detailLoading && <Loading />}

      {detail && (
        <Modal wide title={`Báo giá ${detail.code}`} subtitle={detail.customerName} onClose={() => setDetail(null)}>
          {actionError && <ErrorBox message={actionError} />}

          {detail.requiresApproval && (
            <div className={`alert ${detail.approvalStatus === 'Approved' ? 'success' : 'error'}`} style={{ marginBottom: 14 }}>
              <Icon name={detail.approvalStatus === 'Approved' ? 'check' : 'alert'} size={16} />
              <div>
                <strong>{approvalStatusLabel[detail.approvalStatus ?? 'None']}</strong>
                {' '}— Chiết khấu tối đa {detail.maxDiscountPercent ?? 0}% · Tổng {money(detail.total)}.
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
              <button type="button" className="btn small" onClick={() => printQuote(detail)}>
                <Icon name="printer" size={14} /> In / PDF
              </button>
              {(detail.status === 'Draft' || detail.status === 'Sent') && (!detail.requiresApproval || detail.approvalStatus === 'Approved' || isManager) && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => setEmailModal({ id: detail.id, code: detail.code, recipientEmail: detail.customerEmail ?? '', customMessage: '' })}
                >
                  <Icon name="mail" size={14} /> Gửi Email
                </button>
              )}
              {detail.status === 'Draft' && detail.requiresApproval && detail.approvalStatus !== 'Approved' && !isManager && (
                <button type="button" className="btn small primary" onClick={() => void submitApproval(detail.id)}>
                  Gửi duyệt quản lý
                </button>
              )}
              {detail.status === 'PendingApproval' && isManager && (
                <>
                  <button type="button" className="btn small primary" onClick={() => setApprovalModal({ id: detail.id, code: detail.code, mode: 'approve', note: '' })}>
                    <Icon name="check" size={14} /> Phê duyệt
                  </button>
                  <button type="button" className="btn small danger" onClick={() => setApprovalModal({ id: detail.id, code: detail.code, mode: 'reject', note: '' })}>
                    Từ chối duyệt
                  </button>
                </>
              )}
              {detail.status === 'Draft' && (!detail.requiresApproval || detail.approvalStatus === 'Approved' || isManager) && (
                <button type="button" className="btn small primary" onClick={() => void changeStatus(detail.id, 'Sent')}>Gửi khách hàng</button>
              )}
              {(detail.status === 'Draft' || detail.status === 'PendingApproval') && (
                <button type="button" className="btn small" onClick={() => void openEditById(detail.id)}>Sửa</button>
              )}
              {detail.status === 'Sent' && (
                <>
                  <button type="button" className="btn small primary" onClick={() => void changeStatus(detail.id, 'Accepted')}>Khách chấp nhận</button>
                  <button type="button" className="btn small danger" onClick={() => void changeStatus(detail.id, 'Rejected')}>Từ chối</button>
                  <button type="button" className="btn small" onClick={() => void changeStatus(detail.id, 'Expired')}>Hết hạn</button>
                </>
              )}
              {detail.status === 'Accepted' && (
                <button type="button" className="btn small primary" onClick={() => openConvert(detail)}>
                  <Icon name="filePlus" size={15} /> Tạo hợp đồng từ báo giá
                </button>
              )}
              {detail.status !== 'Accepted' && (
                <button type="button" className="btn small danger" onClick={() => void removeQuote(detail.id, detail.code)}>Xoá</button>
              )}
            </div>
          </div>

          <div className="detail-grid">
            <div className="detail-item"><div className="k">Khách hàng</div><div className="v">{detail.customerName}</div></div>
            <div className="detail-item"><div className="k">Ngày lập</div><div className="v">{date(detail.issueDate)}</div></div>
            <div className="detail-item"><div className="k">Hiệu lực đến</div><div className="v">{date(detail.validUntil)}</div></div>
            <div className="detail-item"><div className="k">Thuế VAT</div><div className="v">{detail.taxPercent}%</div></div>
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
                      <td className="right">{it.quantity}</td>
                      <td className="right nowrap">{money(it.unitPrice)}</td>
                      <td className="right">{it.discountPercent}%</td>
                      <td className="right nowrap"><strong>{money(it.lineTotal)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="totals-card">
            <div className="totals-row"><span className="muted">Tạm tính</span><span>{money(detail.subTotal)}</span></div>
            <div className="totals-row"><span className="muted">Thuế VAT ({detail.taxPercent}%)</span><span>{money(detail.taxAmount)}</span></div>
            <div className="totals-row grand"><span>Tổng cộng</span><span>{money(detail.total)}</span></div>
          </div>

          <div className="divider" />
          <AttachmentsPanel entityType="Quote" entityId={detail.id} category="QuoteDoc" />
        </Modal>
      )}

      {form && (
        <Modal wide title={form.id ? 'Chỉnh sửa báo giá' : 'Tạo báo giá mới'} subtitle="Báo giá chiết khấu > 15% hoặc tổng ≥ 500 triệu cần Quản lý phê duyệt" onClose={() => setForm(null)}>
          <form onSubmit={(e) => void saveQuote(e)}>
            {formError && <ErrorBox message={formError} />}
            {formNeedsApproval && (
              <div className="alert error">
                <Icon name="alert" size={16} />
                <span>Lưu ý: Chiết khấu cao nhất ({maxFormDiscount}%) vượt 15% hoặc tổng giá trị đạt ≥ 500 triệu — Sales cần gửi Quản lý duyệt trước khi gửi khách.</span>
              </div>
            )}
            <div className="form-grid">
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
              <Field label="Ngày lập">
                <input type="date" value={form.issueDate} onChange={(e) => setForm({ ...form, issueDate: e.target.value })} />
              </Field>
              <Field label="Hiệu lực đến *">
                <input type="date" required value={form.validUntil} onChange={(e) => setForm({ ...form, validUntil: e.target.value })} />
              </Field>
              <Field label="Thuế VAT (%)">
                <input type="number" min={0} max={100} step="0.5" value={form.taxPercent} onChange={(e) => setForm({ ...form, taxPercent: e.target.value })} />
              </Field>
              <Field label="Ghi chú">
                <input placeholder="Điều kiện giao hàng, thanh toán…" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
              </Field>
            </div>

            <div className="section-head">
              <h4>Dòng hàng *</h4>
              <button type="button" className="btn small" onClick={() => setForm({ ...form, items: [...form.items, makeRow()] })}>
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
                        <td>
                          <select value={row.productId} onChange={(e) => selectProduct(row.key, e.target.value)}>
                            <option value="">— Tự nhập —</option>
                            {products.data?.items.map((p) => <option key={p.id} value={p.id}>{p.code} - {p.name}</option>)}
                          </select>
                        </td>
                        <td>
                          <input required placeholder="Tên hạng mục" value={row.description}
                            onChange={(e) => updateItem(row.key, { description: e.target.value })} />
                        </td>
                        <td>
                          <input type="number" min={0.01} step="any" required value={row.quantity}
                            onChange={(e) => updateItem(row.key, { quantity: e.target.value })} />
                        </td>
                        <td>
                          <input type="number" min={0} step="1000" required value={row.unitPrice}
                            onChange={(e) => updateItem(row.key, { unitPrice: e.target.value })} />
                        </td>
                        <td>
                          <input type="number" min={0} max={100} step="any" value={row.discountPercent}
                            onChange={(e) => updateItem(row.key, { discountPercent: e.target.value })} />
                        </td>
                        <td className="right nowrap"><strong>{money(lineTotal(row))}</strong></td>
                        <td>
                          {form.items.length > 1 && (
                            <button type="button" className="icon-btn" aria-label="Xoá dòng"
                              onClick={() => setForm({ ...form, items: form.items.filter((x) => x.key !== row.key) })}>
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
              <div className="totals-row"><span className="muted">Tạm tính</span><span>{money(subTotal)}</span></div>
              <div className="totals-row"><span className="muted">Thuế VAT ({taxPct}%)</span><span>{money(taxAmt)}</span></div>
              <div className="totals-row grand"><span>Tổng cộng</span><span>{money(grandTotal)}</span></div>
            </div>

            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setForm(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu báo giá'}</button>
            </div>
          </form>
        </Modal>
      )}

      {approvalModal && (
        <Modal
          variant="dialog"
          title={approvalModal.mode === 'approve' ? `Phê duyệt báo giá ${approvalModal.code}` : `Từ chối báo giá ${approvalModal.code}`}
          onClose={() => setApprovalModal(null)}
        >
          <form onSubmit={(e) => void submitApprovalDecision(e)}>
            <Field label={approvalModal.mode === 'approve' ? 'Ghi chú phê duyệt (tuỳ chọn)' : 'Lý do từ chối *'}>
              <textarea
                rows={3}
                required={approvalModal.mode === 'reject'}
                autoFocus
                placeholder={approvalModal.mode === 'approve' ? 'VD: Đồng ý mức chiết khấu cho khách hàng chiến lược' : 'VD: Chiết khấu vượt trần cho phép, đề nghị giảm xuống 12%'}
                value={approvalModal.note}
                onChange={(e) => setApprovalModal({ ...approvalModal, note: e.target.value })}
              />
            </Field>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setApprovalModal(null)}>Huỷ</button>
              <button className={`btn ${approvalModal.mode === 'approve' ? 'primary' : 'danger-fill'}`} disabled={approvalBusy}>
                {approvalBusy ? 'Đang xử lý…' : approvalModal.mode === 'approve' ? 'Xác nhận phê duyệt' : 'Từ chối phê duyệt'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {emailModal && (
        <Modal variant="dialog" title={`Gửi email báo giá ${emailModal.code}`} subtitle="Hệ thống gửi bảng giá chi tiết trực tiếp qua SMTP" onClose={() => setEmailModal(null)}>
          <form onSubmit={(e) => void submitSendEmail(e)}>
            <div className="form-grid">
              <div className="span2">
                <Field label="Email người nhận *">
                  <input type="email" required value={emailModal.recipientEmail}
                    onChange={(e) => setEmailModal({ ...emailModal, recipientEmail: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Lời nhắn kèm theo">
                  <textarea rows={3} placeholder="Kính gửi Quý khách bảng báo giá chi tiết…" value={emailModal.customMessage}
                    onChange={(e) => setEmailModal({ ...emailModal, customMessage: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setEmailModal(null)}>Huỷ</button>
              <button className="btn primary" disabled={emailBusy}>{emailBusy ? 'Đang gửi…' : 'Gửi email ngay'}</button>
            </div>
          </form>
        </Modal>
      )}

      {convertQuote && (
        <Modal variant="dialog" title="Tạo hợp đồng từ báo giá" subtitle={`${convertQuote.code} · Giá trị ${money(convertQuote.total)}`} onClose={() => setConvertQuote(null)}>
          <form onSubmit={(e) => void submitConvert(e)}>
            {convertError && <ErrorBox message={convertError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Tên hợp đồng">
                  <input value={convertForm.title} onChange={(e) => setConvertForm({ ...convertForm, title: e.target.value })} />
                </Field>
              </div>
              <Field label="Ngày bắt đầu *">
                <input type="date" required value={convertForm.startDate} onChange={(e) => setConvertForm({ ...convertForm, startDate: e.target.value })} />
              </Field>
              <Field label="Ngày kết thúc">
                <input type="date" value={convertForm.endDate} onChange={(e) => setConvertForm({ ...convertForm, endDate: e.target.value })} />
              </Field>
              <div className="span2">
                <Field label="Điều khoản thanh toán">
                  <textarea rows={2} value={convertForm.paymentTerms} onChange={(e) => setConvertForm({ ...convertForm, paymentTerms: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setConvertQuote(null)}>Huỷ</button>
              <button className="btn primary" disabled={converting}>{converting ? 'Đang tạo…' : 'Tạo hợp đồng'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

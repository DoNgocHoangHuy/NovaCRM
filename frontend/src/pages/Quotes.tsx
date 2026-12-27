import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  ContractDetail, Opportunity, Paged, Product, Quote, QuoteDetail, QuoteStatus,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Icon } from '../components/icons'
import {
  Badge, EmptyState, ErrorBox, FilterChips, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { date, money, toDateInput, toDateOnlyIso } from '../format'
import { useApi } from '../hooks'
import { approvalStatusLabel, quoteStatuses, quoteStatusLabel } from '../labels'
import { QuoteApprovalModal, QuoteConvertModal, QuoteSendEmailModal } from './quotes/QuoteActionModals'
import type { ApprovalModalState, ConvertFormState, EmailModalState } from './quotes/QuoteActionModals'
import { QuoteDetailModal } from './quotes/QuoteDetailModal'
import { makeRow, newQuoteForm } from './quotes/quoteForm'
import type { LineRow, QuoteForm } from './quotes/quoteForm'
import { QuoteFormModal } from './quotes/QuoteFormModal'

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
  const [actionBusy, setActionBusy] = useState(false)
  const [form, setForm] = useState<QuoteForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [approvalModal, setApprovalModal] = useState<ApprovalModalState | null>(null)
  const [approvalBusy, setApprovalBusy] = useState(false)
  const [emailModal, setEmailModal] = useState<EmailModalState | null>(null)
  const [emailBusy, setEmailBusy] = useState(false)
  const [convertQuote, setConvertQuote] = useState<QuoteDetail | null>(null)
  const [convertForm, setConvertForm] = useState<ConvertFormState>({ title: '', startDate: '', endDate: '', paymentTerms: '' })
  const [convertError, setConvertError] = useState<string | null>(null)
  const [converting, setConverting] = useState(false)

  const customerOpps = useApi<Paged<Opportunity> | null>(
    (signal) => (form?.customerId ? api<Paged<Opportunity>>('/api/opportunities', { query: { customerId: form.customerId, pageSize: 100 }, signal }) : Promise.resolve(null)),
    [form?.customerId],
  )

  async function openDetail(id: string) {
    setActionError(null)
    try {
      const q = await api<QuoteDetail>(`/api/quotes/${id}`)
      setDetail(q)
    } catch (err) {
      setActionError(errorMessage(err))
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
    setForm((cur) => (cur ? { ...cur, items: cur.items.map((r) => (r.key === key ? { ...r, ...patch } : r)) } : cur))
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
        issueDate: form.issueDate ? toDateOnlyIso(form.issueDate) : null,
        validUntil: toDateOnlyIso(form.validUntil),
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
    if (actionBusy) return
    setActionBusy(true)
    try {
      setActionError(null)
      const updated = await api<QuoteDetail>(`/api/quotes/${id}/status`, { method: 'PATCH', body: { status: next } })
      setDetail(updated)
      toast.success(`Đã chuyển báo giá sang trạng thái "${quoteStatusLabel[next]}".`)
      list.reload()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  async function submitApproval(id: string) {
    if (actionBusy) return
    setActionBusy(true)
    try {
      setActionError(null)
      const updated = await api<QuoteDetail>(`/api/quotes/${id}/submit-approval`, { method: 'POST' })
      setDetail(updated)
      toast.success('Đã gửi báo giá lên Quản lý phê duyệt.')
      list.reload()
    } catch (err) {
      setActionError(errorMessage(err))
    } finally {
      setActionBusy(false)
    }
  }

  async function cloneQuote(id: string) {
    if (actionBusy) return
    setActionBusy(true)
    try {
      setActionError(null)
      const cloned = await api<QuoteDetail>(`/api/quotes/${id}/clone`, { method: 'POST' })
      setDetail(cloned)
      toast.success(`Đã nhân bản thành báo giá nháp ${cloned.code}.`)
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setActionBusy(false)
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
        body: { note: approvalModal.note.trim() || null, rowVersion: approvalModal.rowVersion ?? null },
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
          startDate: toDateOnlyIso(convertForm.startDate),
          endDate: convertForm.endDate ? toDateOnlyIso(convertForm.endDate) : null,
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

  const activeFilters: ActiveFilter[] = []
  if (search) activeFilters.push({ key: 'search', label: `Từ khoá: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
  if (status) activeFilters.push({ key: 'status', label: `Trạng thái: ${quoteStatusLabel[status]}`, onRemove: () => updateParam({ status: null, page: null }) })
  if (isManager && pendingOnly) activeFilters.push({ key: 'pending', label: 'Chỉ báo giá chờ duyệt', onRemove: () => updateParam({ pending: null, page: null }) })
  const clearAllFilters = () => updateParam({ search: null, status: null, pending: null, page: null })

  return (
    <>
      <PageHeader title="Báo giá" subtitle="Tạo báo giá, phê duyệt chiết khấu >15%, gửi email và chuyển sang hợp đồng">
        <button type="button" className="btn" onClick={() => void downloadFile('/api/reports/export/quotes', 'bao-gia.csv').then(() => toast.success('Đã xuất danh sách báo giá (CSV).')).catch((e) => toast.error(errorMessage(e)))}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openCreate}><Icon name="plus" size={16} /> Tạo báo giá</button>
      </PageHeader>

      {(list.error || actionError) && <ErrorBox message={list.error ?? actionError ?? ''} />}
      <div className="card table-wrap">
        <div className="table-toolbar">
          <div className="table-toolbar-row">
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
          <FilterChips filters={activeFilters} onClearAll={clearAllFilters} />
        </div>

        {list.loading && !list.data ? <TableSkeleton /> : (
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
                  <td className="nowrap num">{date(q.issueDate)}</td>
                  <td className="nowrap num">{date(q.validUntil)}</td>
                  <td className="right nowrap num"><strong>{money(q.total)}</strong></td>
                  <td><Badge value={q.status} label={quoteStatusLabel[q.status]} /></td>
                  <td>
                    {q.requiresApproval ? (
                      <Badge value={q.approvalStatus ?? 'Pending'} label={approvalStatusLabel[q.approvalStatus ?? 'Pending']} />
                    ) : <span className="muted">—</span>}
                  </td>
                  <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                    {q.status === 'Draft' && (
                      <button type="button" className="btn small" onClick={() => void openEditById(q.id)}>Sửa</button>
                    )}{' '}
                    {q.status !== 'Accepted' && (
                      <button type="button" className="btn small danger" onClick={() => void removeQuote(q.id, q.code)}>Xoá</button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty">
                    <EmptyState
                      message={activeFilters.length > 0 ? 'Không có báo giá nào khớp bộ lọc.' : 'Chưa có báo giá nào.'}
                      actionLabel={activeFilters.length > 0 ? 'Xoá bộ lọc' : 'Tạo báo giá'}
                      onAction={activeFilters.length > 0 ? clearAllFilters : openCreate}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {detail && (
        <QuoteDetailModal
          detail={detail}
          isManager={isManager}
          actionError={actionError}
          actionBusy={actionBusy}
          onClose={() => setDetail(null)}
          onOpenEmail={(q) => setEmailModal({ id: q.id, code: q.code, recipientEmail: q.customerEmail ?? '', customMessage: '' })}
          onSubmitApproval={(id) => void submitApproval(id)}
          onOpenApprovalModal={(q, mode) => setApprovalModal({ id: q.id, code: q.code, mode, note: '', rowVersion: q.rowVersion })}
          onChangeStatus={(id, next) => void changeStatus(id, next)}
          onEdit={(id) => void openEditById(id)}
          onClone={(id) => void cloneQuote(id)}
          onConvert={openConvert}
          onDelete={(id, code) => void removeQuote(id, code)}
        />
      )}

      {form && (
        <QuoteFormModal
          form={form}
          products={products.data?.items ?? []}
          customerOpps={customerOpps.data?.items ?? []}
          error={formError}
          saving={saving}
          onChange={setForm}
          onUpdateItem={updateItem}
          onSelectProduct={selectProduct}
          onSubmit={(e) => void saveQuote(e)}
          onClose={() => setForm(null)}
        />
      )}

      {approvalModal && (
        <QuoteApprovalModal
          modal={approvalModal}
          busy={approvalBusy}
          onChange={setApprovalModal}
          onSubmit={(e) => void submitApprovalDecision(e)}
          onClose={() => setApprovalModal(null)}
        />
      )}

      {emailModal && (
        <QuoteSendEmailModal
          modal={emailModal}
          busy={emailBusy}
          onChange={setEmailModal}
          onSubmit={(e) => void submitSendEmail(e)}
          onClose={() => setEmailModal(null)}
        />
      )}

      {convertQuote && (
        <QuoteConvertModal
          quote={convertQuote}
          form={convertForm}
          error={convertError}
          busy={converting}
          onChange={setConvertForm}
          onSubmit={(e) => void submitConvert(e)}
          onClose={() => setConvertQuote(null)}
        />
      )}
    </>
  )
}

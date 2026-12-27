import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  Contract, ContractDetail, ContractPayment, ContractStatus, Opportunity, Paged,
} from '../api/types'
import { Icon } from '../components/icons'
import {
  Badge, EmptyState, ErrorBox, FilterChips, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { date, money, toDateInput, toDateOnlyIso } from '../format'
import { useApi } from '../hooks'
import { contractStatuses, contractStatusLabel } from '../labels'
import { ContractDetailModal } from './contracts/ContractDetailModal'
import { ContractFormModal } from './contracts/ContractFormModal'
import { AddPaymentModal, MarkPaymentPaidModal } from './contracts/ContractPaymentModals'
import { newContractForm } from './contracts/contractTypes'
import type { ContractDetailTab, ContractForm, MarkPayTarget, PaymentForm } from './contracts/contractTypes'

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
  const openTab = params.get('tab') as ContractDetailTab | null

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
  const [detailTab, setDetailTab] = useState<ContractDetailTab>('info')
  const [form, setForm] = useState<ContractForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [payForm, setPayForm] = useState<PaymentForm | null>(null)
  const [paySaving, setPaySaving] = useState(false)
  const [markPayTarget, setMarkPayTarget] = useState<MarkPayTarget | null>(null)
  const [markPayBusy, setMarkPayBusy] = useState(false)
  const [quickBusy, setQuickBusy] = useState(false)

  const customerOpps = useApi<Paged<Opportunity> | null>(
    (signal) => (form?.customerId ? api<Paged<Opportunity>>('/api/opportunities', { query: { customerId: form.customerId, pageSize: 100 }, signal }) : Promise.resolve(null)),
    [form?.customerId],
  )

  async function openDetail(id: string, tab: ContractDetailTab = 'info') {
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
    const tab: ContractDetailTab = openTab && ['info', 'payments', 'files', 'notes'].includes(openTab) ? openTab : 'info'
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
        startDate: toDateOnlyIso(form.startDate),
        endDate: form.endDate ? toDateOnlyIso(form.endDate) : null,
        signedDate: form.signedDate ? toDateOnlyIso(form.signedDate) : null,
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
          dueDate: toDateOnlyIso(payForm.dueDate),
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
    if (!detail || detail.value <= 0 || quickBusy) return
    setQuickBusy(true)
    const firstAmt = Math.round(detail.value * firstPct / 100)
    const secondAmt = detail.value - firstAmt
    const now = new Date()
    const due1 = toDateOnlyIso(toDateInput(new Date(now.getTime() + 7 * 86400_000)))
    const due2 = toDateOnlyIso(toDateInput(new Date(now.getTime() + 45 * 86400_000)))
    try {
      await api(`/api/contracts/${detail.id}/payments`, {
        method: 'POST',
        body: { title: `Đợt 1 - Đặt cọc ${firstPct}%`, amount: firstAmt, dueDate: due1 },
      })
      await api(`/api/contracts/${detail.id}/payments`, {
        method: 'POST',
        body: { title: `Đợt 2 - Nghiệm thu ${100 - firstPct}%`, amount: secondAmt, dueDate: due2 },
      })
      toast.success(`Đã tạo nhanh lịch thanh toán ${firstPct}/${100 - firstPct}.`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      await openDetail(detail.id, 'payments')
      list.reload()
      setQuickBusy(false)
    }
  }

  async function submitMarkPaid(e: FormEvent) {
    e.preventDefault()
    if (!detail || !markPayTarget || markPayBusy) return
    setMarkPayBusy(true)
    try {
      await api(`/api/contracts/${detail.id}/payments/${markPayTarget.payment.id}/pay`, {
        method: 'PATCH',
        body: {
          paidDate: markPayTarget.paidDate ? toDateOnlyIso(markPayTarget.paidDate) : null,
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
    } finally {
      setMarkPayBusy(false)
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

  const activeFilters: ActiveFilter[] = []
  if (search) activeFilters.push({ key: 'search', label: `Từ khoá: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
  if (status) activeFilters.push({ key: 'status', label: `Trạng thái: ${contractStatusLabel[status]}`, onRemove: () => updateParam({ status: null, page: null }) })
  if (expiringOnly) activeFilters.push({ key: 'expiring', label: 'Sắp hết hạn (30 ngày)', onRemove: () => updateParam({ expiring: null, page: null }) })
  const clearAllFilters = () => updateParam({ search: null, status: null, expiring: null, page: null })

  return (
    <>
      <PageHeader title="Hợp đồng" subtitle="Quản lý hợp đồng, đợt thanh toán công nợ và bản scan PDF">
        <button type="button" className="btn" onClick={() => void downloadFile('/api/reports/export/contracts', 'hop-dong.csv').then(() => toast.success('Đã xuất danh sách hợp đồng (CSV).')).catch((e) => toast.error(errorMessage(e)))}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openCreate}><Icon name="plus" size={16} /> Tạo hợp đồng</button>
      </PageHeader>

      {(list.error || actionError) && <ErrorBox message={list.error ?? actionError ?? ''} />}
      <div className="card table-wrap">
        <div className="table-toolbar">
          <div className="table-toolbar-row">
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
          <FilterChips filters={activeFilters} onClearAll={clearAllFilters} />
        </div>

        {list.loading && !list.data ? <TableSkeleton /> : (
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
                  <td className="nowrap num">{date(c.endDate)}</td>
                  <td className="right nowrap num"><strong>{money(c.value)}</strong></td>
                  <td className="right nowrap num">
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
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty">
                    <EmptyState
                      message={activeFilters.length > 0 ? 'Không có hợp đồng nào khớp bộ lọc.' : 'Chưa có hợp đồng nào.'}
                      actionLabel={activeFilters.length > 0 ? 'Xoá bộ lọc' : 'Tạo hợp đồng'}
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
        <ContractDetailModal
          detail={detail}
          tab={detailTab}
          actionError={actionError}
          onTabChange={setDetailTab}
          onClose={() => setDetail(null)}
          onChangeStatus={(id, next) => void changeStatus(id, next)}
          onEdit={(id) => void openEditById(id)}
          onDelete={(id, code) => void remove(id, code)}
          onApplyQuickSchedule={(pct) => void applyQuickSchedule(pct)}
          onOpenAddPayment={setPayForm}
          onOpenMarkPaid={setMarkPayTarget}
          onDeletePayment={(p) => void deletePayment(p)}
        />
      )}

      {payForm && detail && (
        <AddPaymentModal
          detail={detail}
          form={payForm}
          saving={paySaving}
          onChange={setPayForm}
          onSubmit={(e) => void addPayment(e)}
          onClose={() => setPayForm(null)}
        />
      )}

      {markPayTarget && (
        <MarkPaymentPaidModal
          target={markPayTarget}
          busy={markPayBusy}
          onChange={setMarkPayTarget}
          onSubmit={(e) => void submitMarkPaid(e)}
          onClose={() => setMarkPayTarget(null)}
        />
      )}

      {form && (
        <ContractFormModal
          form={form}
          customerOpps={customerOpps.data?.items ?? []}
          error={formError}
          saving={saving}
          onChange={setForm}
          onSubmit={(e) => void save(e)}
          onClose={() => setForm(null)}
        />
      )}
    </>
  )
}

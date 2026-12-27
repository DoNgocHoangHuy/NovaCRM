import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  BulkActionResult, Contact, ContactRequest, Customer, CustomerDetail, CustomerOverview, CustomerRequest,
  CustomerStatus, CustomerType, Employee, LeadSource, Paged,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Icon } from '../components/icons'
import {
  Avatar, Badge, EmptyState, ErrorBox, FilterChips, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { date } from '../format'
import { useApi } from '../hooks'
import {
  customerStatuses, customerStatusLabel, customerTypeLabel, customerTypes, sourceLabel, sources,
} from '../labels'
import { ContactFormModal } from './customers/ContactFormModal'
import { CustomerDetailModal } from './customers/CustomerDetailModal'
import type { CustomerDetailTab } from './customers/CustomerDetailModal'
import { CustomerFormModal } from './customers/CustomerFormModal'
import { CustomerImportModal } from './customers/CustomerImportModal'

const emptyCustomer: CustomerRequest = {
  name: '', type: 'Company', email: '', phone: '', website: '', taxCode: '',
  address: '', city: '', industry: '', source: 'Other', status: 'Lead', notes: '',
}
const emptyContact: ContactRequest = { fullName: '', position: '', email: '', phone: '', isPrimary: false }

export default function Customers() {
  const { isManager } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()

  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const status = (params.get('status') ?? '') as CustomerStatus | ''
  const typeFilter = (params.get('type') ?? '') as CustomerType | ''
  const sourceFilter = (params.get('source') ?? '') as LeadSource | ''
  const ownerFilter = params.get('ownerId') ?? ''
  const sortBy = params.get('sortBy') ?? 'createdAt'
  const sortDir = (params.get('sortDir') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'
  const openId = params.get('open')

  const [actionError, setActionError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkStatus, setBulkStatus] = useState<CustomerStatus>('Prospect')

  useEffect(() => {
    setSelectedIds([])
  }, [page, search, status, typeFilter, sourceFilter, ownerFilter])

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
    (signal) => api<Paged<Customer>>('/api/customers', {
      query: {
        page, pageSize: 15, search, status,
        type: typeFilter || undefined,
        source: sourceFilter || undefined,
        ownerId: isManager && ownerFilter ? ownerFilter : undefined,
        sortBy, sortDir,
      },
      signal,
    }),
    [page, search, status, typeFilter, sourceFilter, ownerFilter, sortBy, sortDir, isManager],
  )
  const employees = useApi<Paged<Employee> | null>(
    (signal) => (isManager ? api<Paged<Employee>>('/api/employees', { query: { pageSize: 200, isActive: true }, signal }) : Promise.resolve(null)),
    [isManager],
  )

  const [overview, setOverview] = useState<CustomerOverview | null>(null)
  const [detailTab, setDetailTab] = useState<CustomerDetailTab>('info')
  const [editing, setEditing] = useState<{ id: string | null; form: CustomerRequest } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [contactModal, setContactModal] = useState<{ contactId: string | null; form: ContactRequest } | null>(null)
  const [contactError, setContactError] = useState<string | null>(null)
  const [savingContact, setSavingContact] = useState(false)

  const [importOpen, setImportOpen] = useState(false)
  const detail = overview?.customer ?? null

  async function loadOverview(id: string) {
    const ov = await api<CustomerOverview>(`/api/customers/${id}/overview`)
    setOverview(ov)
    return ov
  }

  async function openDetail(id: string) {
    try {
      setActionError(null)
      setDetailTab('info')
      await loadOverview(id)
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  useEffect(() => {
    if (!openId) return
    void openDetail(openId).finally(() => updateParam({ open: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  function openNew() {
    setFormError(null)
    setEditing({ id: null, form: { ...emptyCustomer } })
  }

  async function openEditById(id: string) {
    try {
      setActionError(null)
      const d = detail?.id === id ? detail : await api<CustomerDetail>(`/api/customers/${id}`)
      setOverview(null)
      setFormError(null)
      setEditing({
        id: d.id,
        form: {
          name: d.name, type: d.type, email: d.email ?? '', phone: d.phone ?? '',
          website: d.website ?? '', taxCode: d.taxCode ?? '', address: d.address ?? '',
          city: d.city ?? '', industry: d.industry ?? '', source: d.source, status: d.status,
          notes: d.notes ?? '', ownerId: d.ownerId ?? undefined, rowVersion: d.rowVersion,
        },
      })
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  function patch(p: Partial<CustomerRequest>) {
    setEditing((cur) => (cur ? { ...cur, form: { ...cur.form, ...p } } : cur))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    setSaving(true)
    setFormError(null)
    try {
      const body: CustomerRequest = {
        ...editing.form,
        email: editing.form.email?.trim() || undefined,
        phone: editing.form.phone?.trim() || undefined,
        website: editing.form.website?.trim() || undefined,
        taxCode: editing.form.taxCode?.trim() || undefined,
        address: editing.form.address?.trim() || undefined,
        city: editing.form.city?.trim() || undefined,
        industry: editing.form.industry?.trim() || undefined,
        notes: editing.form.notes?.trim() || undefined,
      }
      const saved = editing.id
        ? await api<CustomerDetail>(`/api/customers/${editing.id}`, { method: 'PUT', body })
        : await api<CustomerDetail>('/api/customers', { method: 'POST', body })
      setEditing(null)
      toast.success(editing.id ? 'Đã cập nhật khách hàng.' : 'Đã thêm khách hàng mới.')
      list.reload()
      try {
        await loadOverview(saved.id)
        setDetailTab('info')
      } catch (ovErr) {
        toast.error(errorMessage(ovErr))
      }
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string, name: string) {
    const ok = await confirm({
      title: 'Xoá khách hàng',
      message: `Bạn có chắc muốn xoá khách hàng "${name}"? Bản ghi sẽ chuyển vào Thùng rác và có thể khôi phục.`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      setActionError(null)
      await api(`/api/customers/${id}`, { method: 'DELETE' })
      if (detail?.id === id) setOverview(null)
      setSelectedIds((prev) => prev.filter((x) => x !== id))
      toast.success(`Đã xoá khách hàng "${name}".`)
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function bulkApplyStatus() {
    try {
      const res = await api<BulkActionResult>('/api/customers/bulk-status', {
        method: 'POST',
        body: { ids: selectedIds, status: bulkStatus },
      })
      if (res.affected > 0) {
        toast.success(`Đã cập nhật trạng thái cho ${res.affected} khách hàng${res.skipped > 0 ? ` (bỏ qua ${res.skipped})` : ''}.`)
      } else {
        toast.error(res.errors[0] ?? 'Không có khách hàng nào được cập nhật.')
      }
      setSelectedIds([])
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function bulkDelete() {
    const ok = await confirm({
      title: 'Xoá hàng loạt khách hàng',
      message: `Chuyển ${selectedIds.length} khách hàng đã chọn vào Thùng rác?`,
      confirmText: 'Xoá đã chọn',
      danger: true,
    })
    if (!ok) return
    try {
      const res = await api<BulkActionResult>('/api/customers/bulk-delete', {
        method: 'POST',
        body: { ids: selectedIds },
      })
      if (res.affected > 0) {
        toast.success(`Đã xoá ${res.affected} khách hàng${res.skipped > 0 ? ` (bỏ qua ${res.skipped} do có HĐ hiệu lực)` : ''}.`)
      } else {
        toast.error(res.errors[0] ?? 'Không thể xoá các khách hàng đã chọn.')
      }
      setSelectedIds([])
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  function openNewContact() {
    setContactError(null)
    setContactModal({ contactId: null, form: { ...emptyContact, isPrimary: (detail?.contacts.length ?? 0) === 0 } })
  }

  function openEditContact(ct: Contact) {
    setContactError(null)
    setContactModal({
      contactId: ct.id,
      form: {
        fullName: ct.fullName, position: ct.position ?? '', email: ct.email ?? '',
        phone: ct.phone ?? '', isPrimary: ct.isPrimary,
      },
    })
  }

  async function saveContact(e: FormEvent) {
    e.preventDefault()
    if (!detail || !contactModal) return
    setSavingContact(true)
    setContactError(null)
    try {
      const body: ContactRequest = {
        fullName: contactModal.form.fullName,
        position: contactModal.form.position?.trim() || undefined,
        email: contactModal.form.email?.trim() || undefined,
        phone: contactModal.form.phone?.trim() || undefined,
        isPrimary: contactModal.form.isPrimary,
      }
      if (contactModal.contactId) {
        await api(`/api/customers/${detail.id}/contacts/${contactModal.contactId}`, { method: 'PUT', body })
        toast.success('Đã cập nhật người liên hệ.')
      } else {
        await api(`/api/customers/${detail.id}/contacts`, { method: 'POST', body })
        toast.success('Đã thêm người liên hệ.')
      }
      setContactModal(null)
      await loadOverview(detail.id)
    } catch (err) {
      setContactError(errorMessage(err))
    } finally {
      setSavingContact(false)
    }
  }

  async function removeContact(ct: Contact) {
    if (!detail) return
    const ok = await confirm({
      title: 'Xoá người liên hệ',
      message: `Xoá người liên hệ "${ct.fullName}" khỏi khách hàng ${detail.name}?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      await api(`/api/customers/${detail.id}/contacts/${ct.id}`, { method: 'DELETE' })
      toast.success('Đã xoá người liên hệ.')
      await loadOverview(detail.id)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function exportCsv() {
    try {
      await downloadFile('/api/reports/export/customers', 'khach-hang.csv')
      toast.success('Đã xuất danh sách khách hàng (CSV).')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const pageIds = list.data?.items.map((c) => c.id) ?? []
  const allChecked = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))

  const activeFilters: ActiveFilter[] = []
  if (search) activeFilters.push({ key: 'search', label: `Từ khoá: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
  if (status) activeFilters.push({ key: 'status', label: `Trạng thái: ${customerStatusLabel[status]}`, onRemove: () => updateParam({ status: null, page: null }) })
  if (typeFilter) activeFilters.push({ key: 'type', label: `Loại: ${customerTypeLabel[typeFilter]}`, onRemove: () => updateParam({ type: null, page: null }) })
  if (sourceFilter) activeFilters.push({ key: 'source', label: `Nguồn: ${sourceLabel[sourceFilter]}`, onRemove: () => updateParam({ source: null, page: null }) })
  if (isManager && ownerFilter) {
    const ownerName = employees.data?.items.find((e) => e.id === ownerFilter)?.fullName ?? 'Đã chọn'
    activeFilters.push({ key: 'ownerId', label: `Phụ trách: ${ownerName}`, onRemove: () => updateParam({ ownerId: null, page: null }) })
  }
  const clearAllFilters = () => updateParam({ search: null, status: null, type: null, source: null, ownerId: null, page: null })

  return (
    <>
      <PageHeader title="Khách hàng" subtitle="Hồ sơ khách hàng, liên hệ, ghi chú và lịch sử giao dịch">
        <button type="button" className="btn" onClick={() => setImportOpen(true)}>
          <Icon name="upload" size={16} /> Nhập CSV
        </button>
        <button type="button" className="btn" onClick={() => void exportCsv()}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openNew}><Icon name="plus" size={16} /> Thêm khách hàng</button>
      </PageHeader>

      {selectedIds.length > 0 && (
        <div className="bulk-bar">
          <span>Đã chọn <strong>{selectedIds.length}</strong> khách hàng</span>
          <div className="inline-actions">
            <select style={{ width: 'auto', height: 32, fontSize: 12.5 }} value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value as CustomerStatus)}>
              {customerStatuses.map((s) => <option key={s} value={s}>{customerStatusLabel[s]}</option>)}
            </select>
            <button type="button" className="btn small primary" onClick={() => void bulkApplyStatus()}>Đổi trạng thái</button>
            {isManager && (
              <button type="button" className="btn small danger-fill" onClick={() => void bulkDelete()}>
                <Icon name="trash" size={14} /> Xoá đã chọn
              </button>
            )}
            <button type="button" className="btn small" onClick={() => setSelectedIds([])}>Bỏ chọn</button>
          </div>
        </div>
      )}

      {(list.error || actionError) && <ErrorBox message={list.error ?? actionError ?? ''} />}
      <div className="card table-wrap">
        <div className="table-toolbar">
          <div className="table-toolbar-row">
            <SearchBox placeholder="Tìm theo tên, mã, email, SĐT…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
            <select value={status} onChange={(e) => updateParam({ status: e.target.value || null, page: null })}>
              <option value="">Tất cả trạng thái</option>
              {customerStatuses.map((s) => <option key={s} value={s}>{customerStatusLabel[s]}</option>)}
            </select>
            <select value={typeFilter} onChange={(e) => updateParam({ type: e.target.value || null, page: null })}>
              <option value="">Tất cả loại</option>
              {customerTypes.map((t) => <option key={t} value={t}>{customerTypeLabel[t]}</option>)}
            </select>
            <select value={sourceFilter} onChange={(e) => updateParam({ source: e.target.value || null, page: null })}>
              <option value="">Tất cả nguồn</option>
              {sources.map((s) => <option key={s} value={s}>{sourceLabel[s]}</option>)}
            </select>
            {isManager && (
              <select value={ownerFilter} onChange={(e) => updateParam({ ownerId: e.target.value || null, page: null })}>
                <option value="">Tất cả phụ trách</option>
                {employees.data?.items.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
              </select>
            )}
          </div>
          <FilterChips filters={activeFilters} onClearAll={clearAllFilters} />
        </div>

        {list.loading && !list.data ? <TableSkeleton /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr>
                <th style={{ width: 38 }}>
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả"
                    checked={allChecked}
                    onChange={(e) => setSelectedIds(e.target.checked ? pageIds : [])}
                  />
                </th>
                <SortableTh label="Mã" field="code" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Khách hàng" field="name" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Liên hệ</th>
                <SortableTh label="Nguồn" field="source" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Trạng thái" field="status" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Phụ trách</th>
                <SortableTh label="Ngày tạo" field="createdAt" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th />
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => void openDetail(c.id)}>
                  <td onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={`Chọn khách hàng ${c.name}`}
                      checked={selectedIds.includes(c.id)}
                      onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, c.id] : prev.filter((x) => x !== c.id))}
                    />
                  </td>
                  <td className="code nowrap">{c.code}</td>
                  <td>
                    <div className="cell-user">
                      <Avatar name={c.name} size={32} />
                      <div>
                        <strong>{c.name}</strong>
                        <div className="cell-sub">{customerTypeLabel[c.type]}{c.industry ? `, ${c.industry}` : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td className="nowrap">
                    <div>{c.email ?? '—'}</div>
                    {c.phone && <div className="cell-sub num">{c.phone}</div>}
                  </td>
                  <td className="nowrap">{sourceLabel[c.source]}</td>
                  <td className="nowrap"><Badge value={c.status} label={customerStatusLabel[c.status]} /></td>
                  <td className="nowrap">{c.ownerName ?? '—'}</td>
                  <td className="nowrap num" style={{ fontSize: 12.5 }}>{date(c.createdAt)}</td>
                  <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="btn small" onClick={() => void openEditById(c.id)}>Sửa</button>{' '}
                    {isManager && (
                      <button type="button" className="btn small danger" onClick={() => void remove(c.id, c.name)}>Xoá</button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={9} className="empty">
                    <EmptyState
                      message={activeFilters.length > 0 ? 'Không có khách hàng nào khớp bộ lọc.' : 'Chưa có khách hàng nào.'}
                      actionLabel={activeFilters.length > 0 ? 'Xoá bộ lọc' : 'Thêm khách hàng'}
                      onAction={activeFilters.length > 0 ? clearAllFilters : openNew}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {overview && (
        <CustomerDetailModal
          overview={overview}
          tab={detailTab}
          onTabChange={setDetailTab}
          isManager={isManager}
          onClose={() => setOverview(null)}
          onEdit={(id) => void openEditById(id)}
          onDelete={(id, name) => void remove(id, name)}
          onNavigate={(url) => { setOverview(null); navigate(url) }}
          onReloadOverview={(id) => void loadOverview(id)}
          onAddContact={openNewContact}
          onEditContact={openEditContact}
          onDeleteContact={(ct) => void removeContact(ct)}
        />
      )}

      {editing && (
        <CustomerFormModal
          editingId={editing.id}
          form={editing.form}
          isManager={isManager}
          employees={employees.data?.items ?? []}
          error={formError}
          saving={saving}
          onPatch={patch}
          onSubmit={(e) => void save(e)}
          onClose={() => setEditing(null)}
        />
      )}

      {contactModal && detail && (
        <ContactFormModal
          customerName={detail.name}
          contactId={contactModal.contactId}
          form={contactModal.form}
          error={contactError}
          saving={savingContact}
          onChange={(form) => setContactModal({ ...contactModal, form })}
          onSubmit={(e) => void saveContact(e)}
          onClose={() => setContactModal(null)}
        />
      )}

      {importOpen && (
        <CustomerImportModal
          onClose={() => setImportOpen(false)}
          onImported={() => list.reload()}
        />
      )}
    </>
  )
}

import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  BulkActionResult, Contact, ContactRequest, Customer, CustomerDetail, CustomerOverview, CustomerRequest,
  CustomerStatus, CustomerType, Employee, ImportCustomersResult, LeadSource, Paged,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { AttachmentsPanel } from '../components/AttachmentsPanel'
import { Icon } from '../components/icons'
import { NotesPanel } from '../components/NotesPanel'
import { Avatar, Badge, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, SearchBox, SortableTh, SuccessBox } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { date, dateTime, money } from '../format'
import { useApi } from '../hooks'
import {
  activityStatusLabel, activityTypeLabel, contractStatusLabel, customerStatuses, customerStatusLabel,
  customerTypeLabel, customerTypes, quoteStatusLabel, sourceLabel, sources, stageLabel,
} from '../labels'

const emptyCustomer: CustomerRequest = {
  name: '', type: 'Company', email: '', phone: '', website: '', taxCode: '',
  address: '', city: '', industry: '', source: 'Other', status: 'Lead', notes: '',
}
const emptyContact: ContactRequest = { fullName: '', position: '', email: '', phone: '', isPrimary: false }

type DetailTab = 'info' | 'timeline' | 'notes' | 'files' | 'contacts' | 'opportunities' | 'quotes' | 'contracts' | 'activities'

function parseCsvLines(text: string): string[][] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0)
  return lines.map((line) => {
    const out: string[] = []
    let cur = ''
    let inQ = false
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++ }
        else if (ch === '"') inQ = false
        else cur += ch
      } else if (ch === '"') inQ = true
      else if (ch === ',') { out.push(cur.trim()); cur = '' }
      else cur += ch
    }
    out.push(cur.trim())
    return out
  })
}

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
  const [detailTab, setDetailTab] = useState<DetailTab>('info')
  const [editing, setEditing] = useState<{ id: string | null; form: CustomerRequest } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [contactModal, setContactModal] = useState<{ contactId: string | null; form: ContactRequest } | null>(null)
  const [contactError, setContactError] = useState<string | null>(null)
  const [savingContact, setSavingContact] = useState(false)

  const [importOpen, setImportOpen] = useState(false)
  const [importRows, setImportRows] = useState<CustomerRequest[]>([])
  const [importResult, setImportResult] = useState<ImportCustomersResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)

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

  // Deep-link ?open=<id> từ Ctrl+K hoặc Chuông thông báo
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
      await loadOverview(saved.id)
      setDetailTab('info')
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
      toast.success(`Đã cập nhật trạng thái cho ${res.affected} khách hàng.`)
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
      toast.success(`Đã xoá ${res.affected} khách hàng${res.skipped > 0 ? ` (bỏ qua ${res.skipped} do có HĐ hiệu lực)` : ''}.`)
      setSelectedIds([])
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  // ---- Contacts CRUD ----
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

  // ---- CSV Import & Export ----
  function downloadSampleCsv() {
    const csv = '\uFEFFName,Type,Email,Phone,TaxCode,Industry,City,Source,Status,Address\n'
      + 'Công ty TNHH Ánh Dương,Company,contact@anhduong.vn,0905123456,0401999888,Công nghệ,Đà Nẵng,Website,Lead,123 Nguyễn Văn Linh\n'
      + 'Nguyễn Minh Khôi,Individual,khoi.nm@gmail.com,0912345678,,Bán lẻ,Hà Nội,Referral,Prospect,45 Cầu Giấy\n'
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'mau-import-khach-hang.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  function onFileSelected(e: ChangeEvent<HTMLInputElement>) {
    setImportError(null)
    setImportResult(null)
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      try {
        const rows = parseCsvLines(String(reader.result ?? ''))
        if (rows.length < 2) {
          setImportError('File CSV cần có dòng tiêu đề và ít nhất 1 dòng dữ liệu.')
          setImportRows([])
          return
        }
        const headers = rows[0].map((h) => h.toLowerCase())
        const idx = (names: string[]) => headers.findIndex((h) => names.includes(h))
        const iName = idx(['name', 'ten', 'tenkhachhang', 'tên'])
        if (iName < 0) {
          setImportError('Không tìm thấy cột "Name" trong dòng tiêu đề CSV.')
          setImportRows([])
          return
        }
        const get = (r: string[], i: number) => (i >= 0 ? r[i] ?? '' : '')
        const iType = idx(['type', 'loai'])
        const iEmail = idx(['email'])
        const iPhone = idx(['phone', 'sdt', 'sodienthoai'])
        const iTax = idx(['taxcode', 'masothue'])
        const iInd = idx(['industry', 'nganhnghe'])
        const iCity = idx(['city', 'thanhpho'])
        const iSrc = idx(['source', 'nguon'])
        const iSt = idx(['status', 'trangthai'])
        const iAddr = idx(['address', 'diachi'])

        const parsed: CustomerRequest[] = rows.slice(1).map((r) => {
          const rawType = get(r, iType)
          const rawSrc = get(r, iSrc)
          const rawSt = get(r, iSt)
          return {
            name: get(r, iName),
            type: (customerTypes.includes(rawType as CustomerType) ? rawType : 'Company') as CustomerType,
            email: get(r, iEmail) || undefined,
            phone: get(r, iPhone) || undefined,
            taxCode: get(r, iTax) || undefined,
            industry: get(r, iInd) || undefined,
            city: get(r, iCity) || undefined,
            source: (sources.includes(rawSrc as LeadSource) ? rawSrc : 'Other') as LeadSource,
            status: (customerStatuses.includes(rawSt as CustomerStatus) ? rawSt : 'Lead') as CustomerStatus,
            address: get(r, iAddr) || undefined,
          }
        })
        setImportRows(parsed)
      } catch {
        setImportError('Không đọc được nội dung file CSV.')
      }
    }
    reader.readAsText(file, 'utf-8')
  }

  async function submitImport() {
    if (importRows.length === 0) return
    setImporting(true)
    setImportError(null)
    try {
      const res = await api<ImportCustomersResult>('/api/customers/import', {
        method: 'POST',
        body: { items: importRows },
      })
      setImportResult(res)
      if (res.imported > 0) {
        toast.success(`Đã nhập ${res.imported} khách hàng mới.`)
        list.reload()
      }
    } catch (err) {
      setImportError(errorMessage(err))
    } finally {
      setImporting(false)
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
  const f = editing?.form

  return (
    <>
      <PageHeader title="Khách hàng" subtitle="Hồ sơ 360° gồm dòng thời gian hợp nhất, ghi chú @mention, tài liệu đính kèm và giao dịch">
        <button type="button" className="btn" onClick={() => { setImportRows([]); setImportResult(null); setImportError(null); setImportOpen(true) }}>
          <Icon name="upload" size={16} /> Nhập CSV
        </button>
        <button type="button" className="btn" onClick={() => void exportCsv()}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openNew}><Icon name="plus" size={16} /> Thêm khách hàng</button>
      </PageHeader>

      <div className="toolbar">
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
        {list.loading && !list.data ? <Loading /> : (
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
                        <div className="cell-sub">{customerTypeLabel[c.type]}{c.industry ? ` · ${c.industry}` : ''}</div>
                      </div>
                    </div>
                  </td>
                  <td className="nowrap">
                    <div>{c.email ?? '—'}</div>
                    {c.phone && <div className="cell-sub mono">{c.phone}</div>}
                  </td>
                  <td className="nowrap">{sourceLabel[c.source]}</td>
                  <td className="nowrap"><Badge value={c.status} label={customerStatusLabel[c.status]} /></td>
                  <td className="nowrap">{c.ownerName ?? '—'}</td>
                  <td className="nowrap mono" style={{ fontSize: 12 }}>{date(c.createdAt)}</td>
                  <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="btn small" onClick={() => void openEditById(c.id)}>Sửa</button>{' '}
                    {isManager && (
                      <button type="button" className="btn small danger" onClick={() => void remove(c.id, c.name)}>Xoá</button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data?.items.length === 0 && <tr><td colSpan={9} className="empty">Không có khách hàng nào phù hợp.</td></tr>}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {overview && detail && (
        <Modal wide title={detail.name} subtitle={`Hồ sơ 360° · ${detail.code} · ${customerTypeLabel[detail.type]}`} onClose={() => setOverview(null)}>
          <div className="status-bar">
            <div className="inline-actions">
              <Badge value={detail.status} label={customerStatusLabel[detail.status]} />
              <span className="muted">Phụ trách: <strong>{detail.ownerName ?? 'Chưa gán'}</strong></span>
            </div>
            <div className="inline-actions">
              <button type="button" className="btn small primary" onClick={() => void openEditById(detail.id)}>Chỉnh sửa</button>
              {isManager && (
                <button type="button" className="btn small danger" onClick={() => void remove(detail.id, detail.name)}>Xoá</button>
              )}
            </div>
          </div>

          <div className="detail-stats">
            <div className="mini-stat"><div className="k">Doanh thu thắng</div><div className="v">{money(detail.totalWonRevenue)}</div></div>
            <div className="mini-stat"><div className="k">Cơ hội</div><div className="v">{detail.opportunityCount}</div></div>
            <div className="mini-stat"><div className="k">Báo giá</div><div className="v">{overview.quotes.length}</div></div>
            <div className="mini-stat"><div className="k">Hợp đồng</div><div className="v">{overview.contracts.length}</div></div>
          </div>

          <div className="tabs" style={{ overflowX: 'auto' }}>
            {([
              ['info', 'Thông tin'],
              ['timeline', `Dòng thời gian (${overview.timeline?.length ?? 0})`],
              ['notes', 'Ghi chú'],
              ['files', 'Tài liệu'],
              ['contacts', `Liên hệ (${detail.contacts.length})`],
              ['opportunities', `Cơ hội (${overview.opportunities.length})`],
              ['quotes', `Báo giá (${overview.quotes.length})`],
              ['contracts', `Hợp đồng (${overview.contracts.length})`],
              ['activities', `Chăm sóc (${overview.activities.length})`],
            ] as const).map(([key, label]) => (
              <button key={key} type="button" className={`tab nowrap${detailTab === key ? ' active' : ''}`} onClick={() => setDetailTab(key)}>
                {label}
              </button>
            ))}
          </div>

          {detailTab === 'info' && (
            <div className="detail-grid">
              <div className="detail-item"><div className="k">Email</div><div className="v">{detail.email ?? '—'}</div></div>
              <div className="detail-item"><div className="k">Số điện thoại</div><div className="v">{detail.phone ?? '—'}</div></div>
              <div className="detail-item"><div className="k">Website</div><div className="v">{detail.website ?? '—'}</div></div>
              <div className="detail-item"><div className="k">Mã số thuế</div><div className="v">{detail.taxCode ?? '—'}</div></div>
              <div className="detail-item"><div className="k">Ngành nghề</div><div className="v">{detail.industry ?? '—'}</div></div>
              <div className="detail-item"><div className="k">Nguồn khách hàng</div><div className="v">{sourceLabel[detail.source]}</div></div>
              <div className="detail-item"><div className="k">Tỉnh / Thành phố</div><div className="v">{detail.city ?? '—'}</div></div>
              <div className="detail-item"><div className="k">Ngày tạo</div><div className="v">{date(detail.createdAt)}</div></div>
              <div className="detail-item span2"><div className="k">Địa chỉ</div><div className="v">{detail.address ?? '—'}</div></div>
              <div className="detail-item span2"><div className="k">Ghi chú</div><div className="v">{detail.notes ?? '—'}</div></div>
            </div>
          )}

          {detailTab === 'timeline' && (
            overview.timeline?.length ? (
              <div className="timeline">
                {overview.timeline.map((ev) => (
                  <div key={ev.id} className="timeline-item">
                    <div className="timeline-head">
                      <strong>{ev.title}</strong>
                      <div className="inline-actions">
                        {ev.badge && <Badge value={ev.badge} label={ev.badge} />}
                        <span className="muted" style={{ fontSize: 12 }}>{dateTime(ev.timestamp)}</span>
                      </div>
                    </div>
                    {ev.subtitle && <div className="muted" style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{ev.subtitle}</div>}
                    <div className="inline-actions" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                      <span className="muted" style={{ fontSize: 12 }}>{ev.author ? `Bởi ${ev.author}` : ''}</span>
                      {ev.link && (
                        <button type="button" className="btn small" onClick={() => { setOverview(null); navigate(ev.link!) }}>
                          Mở bản ghi →
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : <div className="empty" style={{ padding: 24 }}>Chưa có sự kiện nào trên dòng thời gian.</div>
          )}

          {detailTab === 'notes' && (
            <NotesPanel entityType="Customer" entityId={detail.id} onChanged={() => void loadOverview(detail.id)} />
          )}

          {detailTab === 'files' && (
            <AttachmentsPanel entityType="Customer" entityId={detail.id} category="CustomerDoc" />
          )}

          {detailTab === 'contacts' && (
            <div>
              <div className="section-head" style={{ marginTop: 0 }}>
                <h4>Danh sách người liên hệ</h4>
                <button type="button" className="btn small primary" onClick={openNewContact}>
                  <Icon name="plus" size={14} /> Thêm liên hệ
                </button>
              </div>
              {detail.contacts.length === 0 ? <p className="muted">Chưa có người liên hệ nào.</p> : (
                <div className="contact-list">
                  {detail.contacts.map((ct) => (
                    <div className="contact-card" key={ct.id}>
                      <div>
                        <div className="inline-actions">
                          <strong>{ct.fullName}</strong>
                          {ct.isPrimary && <Badge value="Customer" label="Liên hệ chính" />}
                        </div>
                        <div className="meta">
                          {ct.position && <span>{ct.position}</span>}
                          {ct.phone && <span>SĐT: {ct.phone}</span>}
                          {ct.email && <span>Email: {ct.email}</span>}
                        </div>
                      </div>
                      <div className="inline-actions">
                        <button type="button" className="btn small" onClick={() => openEditContact(ct)}>Sửa</button>
                        <button type="button" className="btn small danger" onClick={() => void removeContact(ct)}>Xoá</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {detailTab === 'opportunities' && (
            overview.opportunities.length === 0 ? <p className="muted">Khách hàng chưa có cơ hội bán hàng nào.</p> : (
              <div className="items-box"><div className="table-scroll"><table>
                <thead><tr><th>Mã</th><th>Cơ hội</th><th>Giai đoạn</th><th className="right">Giá trị</th><th>Dự kiến chốt</th></tr></thead>
                <tbody>
                  {overview.opportunities.map((o) => (
                    <tr key={o.id} className="clickable" onClick={() => { setOverview(null); navigate(`/pipeline?open=${o.id}`) }}>
                      <td className="code nowrap">{o.code}</td>
                      <td><strong>{o.title}</strong></td>
                      <td><Badge value={o.stage} label={stageLabel[o.stage]} /></td>
                      <td className="right nowrap"><strong>{money(o.amount)}</strong></td>
                      <td className="nowrap">{date(o.expectedCloseDate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div></div>
            )
          )}

          {detailTab === 'quotes' && (
            overview.quotes.length === 0 ? <p className="muted">Khách hàng chưa có báo giá nào.</p> : (
              <div className="items-box"><div className="table-scroll"><table>
                <thead><tr><th>Mã</th><th>Ngày lập</th><th>Hiệu lực đến</th><th className="right">Tổng tiền</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  {overview.quotes.map((q) => (
                    <tr key={q.id} className="clickable" onClick={() => { setOverview(null); navigate(`/quotes?open=${q.id}`) }}>
                      <td className="code nowrap">{q.code}</td>
                      <td className="nowrap">{date(q.issueDate)}</td>
                      <td className="nowrap">{date(q.validUntil)}</td>
                      <td className="right nowrap"><strong>{money(q.total)}</strong></td>
                      <td><Badge value={q.status} label={quoteStatusLabel[q.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table></div></div>
            )
          )}

          {detailTab === 'contracts' && (
            overview.contracts.length === 0 ? <p className="muted">Khách hàng chưa có hợp đồng nào.</p> : (
              <div className="items-box"><div className="table-scroll"><table>
                <thead><tr><th>Mã</th><th>Hợp đồng</th><th>Thời hạn</th><th className="right">Giá trị</th><th>Trạng thái</th></tr></thead>
                <tbody>
                  {overview.contracts.map((c) => (
                    <tr key={c.id} className="clickable" onClick={() => { setOverview(null); navigate(`/contracts?open=${c.id}`) }}>
                      <td className="code nowrap">{c.code}</td>
                      <td><strong>{c.title}</strong></td>
                      <td className="nowrap">{date(c.startDate)} → {date(c.endDate)}</td>
                      <td className="right nowrap"><strong>{money(c.value)}</strong></td>
                      <td><Badge value={c.status} label={contractStatusLabel[c.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table></div></div>
            )
          )}

          {detailTab === 'activities' && (
            overview.activities.length === 0 ? <p className="muted">Chưa có lịch sử chăm sóc nào.</p> : (
              <div className="list">
                {overview.activities.map((a) => (
                  <div className="list-row" key={a.id} style={{ cursor: 'pointer' }} onClick={() => { setOverview(null); navigate(`/activities?open=${a.id}`) }}>
                    <div>
                      <strong>{a.subject}</strong>
                      <div className="muted">{activityTypeLabel[a.type]} · <span className={a.isOverdue ? 'down' : ''}>{dateTime(a.dueDate)}</span></div>
                    </div>
                    <Badge value={a.status} label={activityStatusLabel[a.status]} />
                  </div>
                ))}
              </div>
            )
          )}
        </Modal>
      )}

      {editing && f && (
        <Modal title={editing.id ? 'Cập nhật khách hàng' : 'Thêm khách hàng'} subtitle={editing.id ? 'Chỉnh sửa đầy đủ thông tin khách hàng' : 'Nhập thông tin để tạo khách hàng mới'} onClose={() => setEditing(null)}>
          <form onSubmit={(e) => void save(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2"><Field label="Tên khách hàng *"><input required maxLength={200} value={f.name} onChange={(e) => patch({ name: e.target.value })} /></Field></div>
              <Field label="Loại">
                <select value={f.type} onChange={(e) => patch({ type: e.target.value as CustomerRequest['type'] })}>
                  {customerTypes.map((t) => <option key={t} value={t}>{customerTypeLabel[t]}</option>)}
                </select>
              </Field>
              <Field label="Trạng thái">
                <select value={f.status} onChange={(e) => patch({ status: e.target.value as CustomerStatus })}>
                  {customerStatuses.map((s) => <option key={s} value={s}>{customerStatusLabel[s]}</option>)}
                </select>
              </Field>
              <Field label="Email"><input type="email" maxLength={200} value={f.email ?? ''} onChange={(e) => patch({ email: e.target.value })} /></Field>
              <Field label="Số điện thoại"><input maxLength={30} value={f.phone ?? ''} onChange={(e) => patch({ phone: e.target.value })} /></Field>
              <Field label="Website"><input maxLength={200} placeholder="https://…" value={f.website ?? ''} onChange={(e) => patch({ website: e.target.value })} /></Field>
              <Field label="Mã số thuế"><input maxLength={30} value={f.taxCode ?? ''} onChange={(e) => patch({ taxCode: e.target.value })} /></Field>
              <Field label="Ngành nghề"><input maxLength={100} value={f.industry ?? ''} onChange={(e) => patch({ industry: e.target.value })} /></Field>
              <Field label="Nguồn">
                <select value={f.source} onChange={(e) => patch({ source: e.target.value as CustomerRequest['source'] })}>
                  {sources.map((s) => <option key={s} value={s}>{sourceLabel[s]}</option>)}
                </select>
              </Field>
              <Field label="Tỉnh / Thành phố"><input maxLength={100} value={f.city ?? ''} onChange={(e) => patch({ city: e.target.value })} /></Field>
              {isManager && (
                <Field label="Nhân viên phụ trách">
                  <select value={f.ownerId ?? ''} onChange={(e) => patch({ ownerId: e.target.value || undefined })}>
                    <option value="">— Mặc định —</option>
                    {employees.data?.items.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                  </select>
                </Field>
              )}
              <div className="span2"><Field label="Địa chỉ"><input maxLength={300} value={f.address ?? ''} onChange={(e) => patch({ address: e.target.value })} /></Field></div>
              <div className="span2"><Field label="Ghi chú"><textarea rows={3} maxLength={2000} value={f.notes ?? ''} onChange={(e) => patch({ notes: e.target.value })} /></Field></div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </form>
        </Modal>
      )}

      {contactModal && detail && (
        <Modal variant="dialog" title={contactModal.contactId ? 'Cập nhật người liên hệ' : 'Thêm người liên hệ'} subtitle={detail.name} onClose={() => setContactModal(null)}>
          <form onSubmit={(e) => void saveContact(e)}>
            {contactError && <ErrorBox message={contactError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Họ và tên *">
                  <input required maxLength={200} value={contactModal.form.fullName}
                    onChange={(e) => setContactModal({ ...contactModal, form: { ...contactModal.form, fullName: e.target.value } })} />
                </Field>
              </div>
              <Field label="Chức vụ">
                <input maxLength={100} value={contactModal.form.position ?? ''}
                  onChange={(e) => setContactModal({ ...contactModal, form: { ...contactModal.form, position: e.target.value } })} />
              </Field>
              <Field label="Số điện thoại">
                <input maxLength={30} value={contactModal.form.phone ?? ''}
                  onChange={(e) => setContactModal({ ...contactModal, form: { ...contactModal.form, phone: e.target.value } })} />
              </Field>
              <div className="span2">
                <Field label="Email">
                  <input type="email" maxLength={200} value={contactModal.form.email ?? ''}
                    onChange={(e) => setContactModal({ ...contactModal, form: { ...contactModal.form, email: e.target.value } })} />
                </Field>
              </div>
              <div className="span2">
                <label className="check-row">
                  <input type="checkbox" checked={contactModal.form.isPrimary}
                    onChange={(e) => setContactModal({ ...contactModal, form: { ...contactModal.form, isPrimary: e.target.checked } })} />
                  <span>Đặt làm người liên hệ chính</span>
                </label>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setContactModal(null)}>Huỷ</button>
              <button className="btn primary" disabled={savingContact}>{savingContact ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </form>
        </Modal>
      )}

      {importOpen && (
        <Modal wide title="Nhập khách hàng từ file CSV" subtitle="Hỗ trợ tối đa 500 dòng mỗi lần nhập; kiểm tra trùng Email / MST trực tiếp trên SQL" onClose={() => setImportOpen(false)}>
          <div className="status-bar">
            <span className="muted">Chưa có file mẫu? Tải về và điền dữ liệu theo cột chuẩn.</span>
            <button type="button" className="btn small" onClick={downloadSampleCsv}>
              <Icon name="download" size={14} /> Tải file CSV mẫu
            </button>
          </div>

          {importError && <ErrorBox message={importError} />}
          {importResult && (
            <SuccessBox message={`Hoàn tất: đã nhập ${importResult.imported} khách hàng, bỏ qua ${importResult.skipped} dòng.`} />
          )}

          <Field label="Chọn file CSV (UTF-8)">
            <input type="file" accept=".csv,text/csv" style={{ paddingTop: 9 }} onChange={onFileSelected} />
          </Field>

          {importRows.length > 0 && (
            <>
              <div className="section-head"><h4>Xem trước ({importRows.length} dòng)</h4></div>
              <div className="items-box">
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Tên khách hàng</th><th>Loại</th><th>Email</th><th>SĐT</th><th>Ngành</th><th>Thành phố</th></tr></thead>
                    <tbody>
                      {importRows.slice(0, 8).map((r, i) => (
                        <tr key={i}>
                          <td><strong>{r.name || '—'}</strong></td>
                          <td>{customerTypeLabel[r.type]}</td>
                          <td>{r.email ?? '—'}</td>
                          <td>{r.phone ?? '—'}</td>
                          <td>{r.industry ?? '—'}</td>
                          <td>{r.city ?? '—'}</td>
                        </tr>
                      ))}
                      {importRows.length > 8 && <tr><td colSpan={6} className="muted center">… và {importRows.length - 8} dòng khác</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {importResult && importResult.errors.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <strong className="down">Chi tiết dòng bị bỏ qua:</strong>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
                {importResult.errors.slice(0, 10).map((err, i) => <li key={i} className="muted">{err}</li>)}
              </ul>
            </div>
          )}

          <div className="modal-foot">
            <button type="button" className="btn" onClick={() => setImportOpen(false)}>Đóng</button>
            <button type="button" className="btn primary" disabled={importing || importRows.length === 0} onClick={() => void submitImport()}>
              {importing ? 'Đang nhập…' : `Nhập ${importRows.length} khách hàng`}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

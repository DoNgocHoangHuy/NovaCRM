import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, downloadFile, errorMessage } from '../api/client'
import type {
  Employee, Opportunity, OpportunityDetail, OpportunityStage, Paged, PipelineStage,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { CustomerCombobox } from '../components/AsyncCombobox'
import { AttachmentsPanel } from '../components/AttachmentsPanel'
import { Icon } from '../components/icons'
import { NotesPanel } from '../components/NotesPanel'
import {
  Avatar, Badge, EmptyState, ErrorBox, Field, FilterChips, Loading, Modal, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { compact, date, money, percent, toDateInput, toDateOnlyIso } from '../format'
import { useApi } from '../hooks'
import { stageLabel, stages } from '../labels'
import { subscribeRealtime } from '../realtime/hub'

type OppForm = {
  id: string | null
  title: string
  customerId: string
  customerName: string
  ownerId: string
  amount: string
  probability: string
  expectedCloseDate: string
  description: string
  rowVersion?: string | null
}

const emptyForm: OppForm = {
  id: null, title: '', customerId: '', customerName: '', ownerId: '', amount: '', probability: '', expectedCloseDate: '', description: '',
}

export default function Pipeline() {
  const { isManager } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()

  const view = (params.get('view') === 'list' ? 'list' : 'board') as 'board' | 'list'
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const stageFilter = (params.get('stage') ?? '') as OpportunityStage | ''
  const ownerFilter = params.get('ownerId') ?? ''
  const sortBy = params.get('sortBy') ?? 'createdAt'
  const sortDir = (params.get('sortDir') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'
  const openId = params.get('open')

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

  const board = useApi<PipelineStage[] | null>(
    (signal) => (view === 'board' ? api<PipelineStage[]>('/api/opportunities/pipeline', { signal }) : Promise.resolve(null)),
    [view],
  )
  const list = useApi<Paged<Opportunity> | null>(
    (signal) => (view === 'list'
      ? api<Paged<Opportunity>>('/api/opportunities', {
          query: {
            page, pageSize: 15, search,
            stage: stageFilter || undefined,
            ownerId: isManager && ownerFilter ? ownerFilter : undefined,
            sortBy, sortDir,
          },
          signal,
        })
      : Promise.resolve(null)),
    [view, page, search, stageFilter, ownerFilter, sortBy, sortDir, isManager],
  )
  const employees = useApi<Paged<Employee> | null>(
    (signal) => (isManager ? api<Paged<Employee>>('/api/employees', { query: { pageSize: 200, isActive: true }, signal }) : Promise.resolve(null)),
    [isManager],
  )

  const [dragId, setDragId] = useState<string | null>(null)
  const [overStage, setOverStage] = useState<OpportunityStage | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [detail, setDetail] = useState<OpportunityDetail | null>(null)
  const [detailTab, setDetailTab] = useState<'info' | 'notes' | 'files'>('info')
  const [form, setForm] = useState<OppForm | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [lostModal, setLostModal] = useState<{ id: string; title: string; reason: string } | null>(null)
  const [lostError, setLostError] = useState<string | null>(null)
  const [lostBusy, setLostBusy] = useState(false)

  function reloadAll() {
    if (view === 'board') board.reload()
    else list.reload()
  }

  // SignalR: tự động đồng bộ Kanban khi thành viên khác cập nhật cơ hội
  useEffect(() => {
    return subscribeRealtime('PipelineUpdated', () => {
      if (view === 'board') board.reload()
      else list.reload()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view])

  // Deep-link ?open=<id>
  useEffect(() => {
    if (!openId) return
    void openDetail(openId).finally(() => updateParam({ open: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  async function openDetail(id: string) {
    try {
      setActionError(null)
      setDetailTab('info')
      setDetail(await api<OpportunityDetail>(`/api/opportunities/${id}`))
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  function openCreate() {
    setFormError(null)
    setForm({ ...emptyForm })
  }

  async function openEditById(id: string) {
    try {
      setActionError(null)
      const d = detail?.id === id ? detail : await api<OpportunityDetail>(`/api/opportunities/${id}`)
      setDetail(null)
      setFormError(null)
      setForm({
        id: d.id,
        title: d.title,
        customerId: d.customerId,
        customerName: d.customerName,
        ownerId: d.ownerId ?? '',
        amount: String(d.amount),
        probability: String(d.probability),
        expectedCloseDate: toDateInput(d.expectedCloseDate),
        description: d.description ?? '',
        rowVersion: d.rowVersion,
      })
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  async function performChangeStage(id: string, stage: OpportunityStage, lostReason?: string) {
    try {
      setActionError(null)
      const updated = await api<OpportunityDetail>(`/api/opportunities/${id}/stage`, {
        method: 'PATCH',
        body: { stage, lostReason },
      })
      if (detail?.id === id) setDetail(updated)
      toast.success(`Đã chuyển cơ hội sang "${stageLabel[stage]}".`)
      reloadAll()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  function requestChangeStage(id: string, title: string, stage: OpportunityStage) {
    if (stage === 'Lost') {
      setLostError(null)
      setLostModal({ id, title, reason: '' })
      return
    }
    void performChangeStage(id, stage)
  }

  async function submitLost(e: FormEvent) {
    e.preventDefault()
    if (!lostModal || lostBusy) return
    if (!lostModal.reason.trim()) {
      setLostError('Vui lòng nhập lý do thất bại.')
      return
    }
    setLostBusy(true)
    try {
      setLostError(null)
      const updated = await api<OpportunityDetail>(`/api/opportunities/${lostModal.id}/stage`, {
        method: 'PATCH',
        body: { stage: 'Lost', lostReason: lostModal.reason.trim() },
      })
      if (detail?.id === lostModal.id) setDetail(updated)
      setLostModal(null)
      toast.success('Đã chuyển cơ hội sang "Thất bại".')
      reloadAll()
    } catch (err) {
      setLostError(errorMessage(err))
    } finally {
      setLostBusy(false)
    }
  }

  function drop(stage: OpportunityStage) {
    const id = dragId
    setDragId(null)
    setOverStage(null)
    if (!id) return
    const current = board.data?.flatMap((c) => c.items).find((o: Opportunity) => o.id === id)
    if (!current || current.stage === stage) return
    requestChangeStage(id, current.title, stage)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    if (!form.customerId) {
      setFormError('Vui lòng chọn khách hàng.')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const body = {
        title: form.title,
        customerId: form.customerId,
        ownerId: isManager ? (form.ownerId || null) : null,
        amount: Number(form.amount) || 0,
        probability: form.probability === '' ? null : Number(form.probability),
        expectedCloseDate: form.expectedCloseDate ? toDateOnlyIso(form.expectedCloseDate) : null,
        description: form.description || null,
        rowVersion: form.rowVersion ?? null,
      }
      const saved = form.id
        ? await api<OpportunityDetail>(`/api/opportunities/${form.id}`, { method: 'PUT', body })
        : await api<OpportunityDetail>('/api/opportunities', { method: 'POST', body })
      setForm(null)
      setDetail(saved)
      setDetailTab('info')
      toast.success(form.id ? 'Đã cập nhật cơ hội.' : 'Đã thêm cơ hội mới.')
      reloadAll()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove(id: string, title: string) {
    const ok = await confirm({
      title: 'Xoá cơ hội bán hàng',
      message: `Bạn có chắc muốn xoá cơ hội "${title}"?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      setActionError(null)
      await api(`/api/opportunities/${id}`, { method: 'DELETE' })
      if (detail?.id === id) setDetail(null)
      toast.success('Đã xoá cơ hội.')
      reloadAll()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const isClosed = (s: OpportunityStage) => s === 'Won' || s === 'Lost'

  const activeFilters: ActiveFilter[] = []
  if (search) activeFilters.push({ key: 'search', label: `Tìm: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
  if (stageFilter) activeFilters.push({ key: 'stage', label: `Giai đoạn: ${stageLabel[stageFilter]}`, onRemove: () => updateParam({ stage: null, page: null }) })
  if (isManager && ownerFilter) {
    const ownerName = employees.data?.items.find((e) => e.id === ownerFilter)?.fullName ?? 'Nhân viên'
    activeFilters.push({ key: 'ownerId', label: `Phụ trách: ${ownerName}`, onRemove: () => updateParam({ ownerId: null, page: null }) })
  }
  const hasFilters = activeFilters.length > 0
  const clearAllFilters = () => updateParam({ search: null, stage: null, ownerId: null, page: null })

  return (
    <>
      <PageHeader title="Cơ hội bán hàng" subtitle="Kéo thả Kanban real-time hoặc chuyển nhanh giai đoạn trên màn hình cảm ứng">
        <div className="segmented">
          <button type="button" className={`seg-btn${view === 'board' ? ' active' : ''}`} onClick={() => updateParam({ view: null })}>
            <Icon name="grid" size={15} /> Kanban
          </button>
          <button type="button" className={`seg-btn${view === 'list' ? ' active' : ''}`} onClick={() => updateParam({ view: 'list' })}>
            <Icon name="list" size={15} /> Danh sách
          </button>
        </div>
        <button type="button" className="btn" onClick={() => void downloadFile('/api/reports/export/opportunities', 'co-hoi.csv').then(() => toast.success('Đã xuất danh sách cơ hội (CSV).')).catch((e) => toast.error(errorMessage(e)))}>
          <Icon name="download" size={16} /> Xuất CSV
        </button>
        <button type="button" className="btn primary" onClick={openCreate}><Icon name="plus" size={16} /> Thêm cơ hội</button>
      </PageHeader>

      {(board.error || list.error || actionError) && <ErrorBox message={board.error ?? list.error ?? actionError ?? ''} />}

      {view === 'board' ? (
        board.loading && !board.data ? <Loading /> : (
          <div className="board">
            {board.data?.map((col) => (
              <div
                key={col.stage}
                className={`column stage-${col.stage}${overStage === col.stage ? ' over' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setOverStage(col.stage) }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                    setOverStage((s) => (s === col.stage ? null : s))
                  }
                }}
                onDrop={() => drop(col.stage)}
              >
                <div className="column-head">
                  <span className="column-title">
                    <span className={`status-dot stage-dot-${col.stage}`} />
                    {stageLabel[col.stage]}
                  </span>
                  <span className="count-pill">{col.count}</span>
                </div>
                <div className="column-sum">{compact(col.totalAmount)}</div>
                <div className="column-cards">
                  {col.items.map((o) => (
                    <div
                      key={o.id}
                      className="deal"
                      role="button"
                      tabIndex={0}
                      draggable
                      onDragStart={() => setDragId(o.id)}
                      onDragEnd={() => { setDragId(null); setOverStage(null) }}
                      onClick={() => void openDetail(o.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          void openDetail(o.id)
                        }
                      }}
                    >
                      <div className="t">{o.title}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{o.customerName}</div>
                      <div className="amount num">{money(o.amount)}</div>
                      <div className="deal-prob"><span style={{ width: `${o.probability}%` }} /></div>
                      <div className="meta">
                        <span className="num">{percent(o.probability)}, {date(o.expectedCloseDate)}</span>
                        {o.ownerName ? <Avatar name={o.ownerName} size={24} /> : <span>—</span>}
                      </div>
                      {/* Hỗ trợ thao tác cảm ứng trên mobile/tablet không dùng HTML5 Drag & Drop */}
                      <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                        <select
                          className="deal-stage-select"
                          aria-label={`Chuyển giai đoạn cho ${o.title}`}
                          value={o.stage}
                          onChange={(e) => requestChangeStage(o.id, o.title, e.target.value as OpportunityStage)}
                        >
                          {stages.map((s) => <option key={s} value={s}>{stageLabel[s]}</option>)}
                        </select>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="card table-wrap">
          <div className="table-toolbar">
            <div className="table-toolbar-row">
              <SearchBox placeholder="Tìm theo mã, tên cơ hội, khách hàng…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
              <select aria-label="Lọc giai đoạn" value={stageFilter} onChange={(e) => updateParam({ stage: e.target.value || null, page: null })}>
                <option value="">Tất cả giai đoạn</option>
                {stages.map((s) => <option key={s} value={s}>{stageLabel[s]}</option>)}
              </select>
              {isManager && (
                <select aria-label="Lọc người phụ trách" value={ownerFilter} onChange={(e) => updateParam({ ownerId: e.target.value || null, page: null })}>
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
                  <th>Mã</th>
                  <SortableTh label="Cơ hội" field="title" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <th>Khách hàng</th>
                  <SortableTh label="Giai đoạn" field="stage" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <SortableTh label="Giá trị" field="amount" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} className="right" />
                  <th className="right">Xác suất</th>
                  <SortableTh label="Dự kiến chốt" field="expectedCloseDate" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <th>Phụ trách</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data?.items.map((o) => (
                  <tr key={o.id} className="clickable" onClick={() => void openDetail(o.id)}>
                    <td className="code nowrap">{o.code}</td>
                    <td><strong>{o.title}</strong></td>
                    <td>{o.customerName}</td>
                    <td><Badge value={o.stage} label={stageLabel[o.stage]} /></td>
                    <td className="right nowrap"><strong>{money(o.amount)}</strong></td>
                    <td className="right num">{percent(o.probability)}</td>
                    <td className="nowrap">{date(o.expectedCloseDate)}</td>
                    <td>{o.ownerName ?? '—'}</td>
                    <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                      {!isClosed(o.stage) && (
                        <button type="button" className="btn small" onClick={() => void openEditById(o.id)}>Sửa</button>
                      )}{' '}
                      <button type="button" className="btn small danger" onClick={() => void remove(o.id, o.title)}>Xoá</button>
                    </td>
                  </tr>
                ))}
                {list.data?.items.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty">
                      <EmptyState
                        message={hasFilters ? 'Không tìm thấy cơ hội phù hợp.' : 'Chưa có cơ hội bán hàng nào.'}
                        actionLabel={hasFilters ? 'Xoá bộ lọc' : 'Thêm cơ hội'}
                        onAction={hasFilters ? clearAllFilters : openCreate}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table></div>
          )}
          {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
        </div>
      )}

      {detail && (
        <Modal wide title={detail.title} subtitle={`${detail.code}, ${detail.customerName}`} onClose={() => setDetail(null)}>
          {actionError && <ErrorBox message={actionError} />}

          <div className="status-bar">
            <Badge value={detail.stage} label={stageLabel[detail.stage]} />
            <div className="inline-actions">
              {!isClosed(detail.stage) && (
                <button type="button" className="btn small primary" onClick={() => void openEditById(detail.id)}>Chỉnh sửa</button>
              )}
              <button type="button" className="btn small danger" onClick={() => void remove(detail.id, detail.title)}>Xoá</button>
            </div>
          </div>

          <div className="tabs">
            <button type="button" className={`tab${detailTab === 'info' ? ' active' : ''}`} onClick={() => setDetailTab('info')}>Thông tin</button>
            <button type="button" className={`tab${detailTab === 'notes' ? ' active' : ''}`} onClick={() => setDetailTab('notes')}>Ghi chú &amp; @mention</button>
            <button type="button" className={`tab${detailTab === 'files' ? ' active' : ''}`} onClick={() => setDetailTab('files')}>Tài liệu đính kèm</button>
          </div>

          {detailTab === 'info' && (
            <>
              <div className="detail-stats">
                <div className="mini-stat"><div className="k">Giá trị</div><div className="v">{money(detail.amount)}</div></div>
                <div className="mini-stat"><div className="k">Xác suất</div><div className="v">{percent(detail.probability)}</div></div>
              </div>

              <div className="section-head" style={{ marginTop: 4 }}><h4>Chuyển giai đoạn</h4></div>
              <div className="status-pills" style={{ marginBottom: 16 }}>
                {stages.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`btn small${detail.stage === s ? ' primary' : ''}`}
                    disabled={detail.stage === s}
                    onClick={() => requestChangeStage(detail.id, detail.title, s)}
                  >
                    {stageLabel[s]}
                  </button>
                ))}
              </div>

              {isClosed(detail.stage) && (
                <p className="muted" style={{ fontSize: 12.5, marginTop: -6, marginBottom: 14 }}>
                  Cơ hội đã đóng. Chọn một giai đoạn đang mở phía trên nếu muốn mở lại và chỉnh sửa.
                </p>
              )}

              <div className="detail-grid">
                <div className="detail-item"><div className="k">Khách hàng</div><div className="v">{detail.customerName}</div></div>
                <div className="detail-item"><div className="k">Người phụ trách</div><div className="v">{detail.ownerName ?? '—'}</div></div>
                <div className="detail-item"><div className="k">Dự kiến chốt</div><div className="v">{date(detail.expectedCloseDate)}</div></div>
                <div className="detail-item"><div className="k">Ngày chốt thực tế</div><div className="v">{date(detail.actualCloseDate)}</div></div>
                {detail.lostReason && (
                  <div className="detail-item span2"><div className="k">Lý do thất bại</div><div className="v down">{detail.lostReason}</div></div>
                )}
                <div className="detail-item span2"><div className="k">Mô tả</div><div className="v">{detail.description ?? '—'}</div></div>
              </div>
            </>
          )}

          {detailTab === 'notes' && <NotesPanel entityType="Opportunity" entityId={detail.id} />}
          {detailTab === 'files' && <AttachmentsPanel entityType="Opportunity" entityId={detail.id} />}
        </Modal>
      )}

      {form && (
        <Modal
          title={form.id ? 'Cập nhật cơ hội bán hàng' : 'Thêm cơ hội bán hàng'}
          subtitle={form.id ? 'Chỉnh sửa thông tin cơ hội đang mở' : 'Cơ hội mới sẽ vào cột Tiếp cận'}
          onClose={() => setForm(null)}
        >
          <form onSubmit={(e) => void save(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Tên cơ hội *">
                  <input required maxLength={250} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Khách hàng *">
                  <CustomerCombobox
                    required
                    value={form.customerId}
                    initialLabel={form.customerName}
                    onChange={(id, opt) => setForm({ ...form, customerId: id, customerName: opt?.label ?? '' })}
                  />
                </Field>
              </div>
              <Field label="Giá trị (₫)">
                <input type="number" min={0} step="any" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} />
              </Field>
              <Field label="Xác suất thắng (%)">
                <input type="number" min={0} max={100} placeholder="Tự động theo giai đoạn" value={form.probability}
                  onChange={(e) => setForm({ ...form, probability: e.target.value })} />
              </Field>
              <Field label="Dự kiến chốt">
                <input type="date" value={form.expectedCloseDate} onChange={(e) => setForm({ ...form, expectedCloseDate: e.target.value })} />
              </Field>
              {isManager && (
                <Field label="Người phụ trách">
                  <select value={form.ownerId} onChange={(e) => setForm({ ...form, ownerId: e.target.value })}>
                    <option value="">— Mặc định —</option>
                    {employees.data?.items.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                  </select>
                </Field>
              )}
              <div className="span2">
                <Field label="Mô tả">
                  <textarea rows={3} maxLength={2000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setForm(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </form>
        </Modal>
      )}

      {lostModal && (
        <Modal variant="dialog" title="Chuyển cơ hội sang Thất bại" subtitle={lostModal.title} onClose={() => setLostModal(null)}>
          <form onSubmit={(e) => void submitLost(e)}>
            {lostError && <ErrorBox message={lostError} />}
            <Field label="Lý do thất bại *">
              <textarea rows={3} required autoFocus placeholder="VD: Khách chọn đối thủ, ngân sách chưa phù hợp…"
                value={lostModal.reason} onChange={(e) => setLostModal({ ...lostModal, reason: e.target.value })} />
            </Field>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setLostModal(null)}>Huỷ</button>
              <button className="btn primary" disabled={lostBusy}>{lostBusy ? 'Đang cập nhật…' : 'Xác nhận thất bại'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

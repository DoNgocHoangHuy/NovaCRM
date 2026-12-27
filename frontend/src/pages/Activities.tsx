import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import type {
  Activity, ActivityStatus, ActivityType, BulkActionResult, Employee, Opportunity, Paged, Priority,
} from '../api/types'
import { useAuth } from '../auth/useAuth'
import { CustomerCombobox } from '../components/AsyncCombobox'
import { Icon } from '../components/icons'
import {
  Badge, EmptyState, ErrorBox, Field, FilterChips, Loading, Modal, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { dateTime, toDateInput, toDateOnlyIso, toLocalInput } from '../format'
import { useApi } from '../hooks'
import {
  activityStatuses, activityStatusLabel, activityTypeLabel, activityTypes, priorities, priorityLabel,
} from '../labels'

type Form = {
  id: string | null
  type: ActivityType
  subject: string
  dueDate: string
  priority: Priority
  customerId: string
  customerName: string
  opportunityId: string
  assignedToId: string
  description: string
  rowVersion?: string | null
}

const newForm = (defaultDue?: Date): Form => ({
  id: null,
  type: 'Call',
  subject: '',
  dueDate: toLocalInput(defaultDue ?? new Date(Date.now() + 3600_000)),
  priority: 'Normal',
  customerId: '',
  customerName: '',
  opportunityId: '',
  assignedToId: '',
  description: '',
})

const DOW = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']

function buildMonthGrid(year: number, monthIndex: number) {
  const first = new Date(year, monthIndex, 1)
  const startDow = (first.getDay() + 6) % 7
  const gridStart = new Date(year, monthIndex, 1 - startDow)
  const cells: Date[] = []
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i))
  }
  const gridEnd = cells[cells.length - 1]
  return { cells, gridStart, gridEnd }
}

const cellDayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export default function Activities() {
  const { isManager } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()

  const view = (params.get('view') === 'calendar' ? 'calendar' : 'list') as 'list' | 'calendar'
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const statusParam = params.get('status')
  const status = (statusParam === null ? 'Planned' : statusParam) as ActivityStatus | ''
  const typeFilter = (params.get('type') ?? '') as ActivityType | ''
  const assigneeFilter = params.get('assignedToId') ?? ''
  const overdueOnly = params.get('overdue') === '1'
  const sortBy = params.get('sortBy') ?? 'dueDate'
  const sortDir = (params.get('sortDir') === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc'
  const openId = params.get('open')

  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [dayModal, setDayModal] = useState<{ day: Date; label: string; items: Activity[] } | null>(null)

  function updateParam(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k)
      else next.set(k, v)
    }
    setSelectedIds([])
    setParams(next, { replace: true })
  }

  function toggleSort(field: string) {
    const nextDir = sortBy === field && sortDir === 'asc' ? 'desc' : 'asc'
    updateParam({ sortBy: field, sortDir: nextDir, page: null })
  }

  const [calCursor, setCalCursor] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() }
  })
  const [todayKey] = useState(() => toDateInput(new Date()))
  const calGrid = useMemo(() => buildMonthGrid(calCursor.year, calCursor.month), [calCursor.year, calCursor.month])

  const list = useApi<Paged<Activity> | null>(
    (signal) => (view === 'list'
      ? api<Paged<Activity>>('/api/activities', {
          query: {
            page, pageSize: 15, search, status: status || undefined,
            type: typeFilter || undefined,
            assignedToId: isManager && assigneeFilter ? assigneeFilter : undefined,
            overdueOnly: overdueOnly || undefined,
            sortBy, sortDir,
          },
          signal,
        })
      : Promise.resolve(null)),
    [view, page, search, status, typeFilter, assigneeFilter, overdueOnly, sortBy, sortDir, isManager],
  )

  const calendar = useApi<Activity[] | null>(
    (signal) => (view === 'calendar'
      ? api<Activity[]>('/api/activities/calendar', {
          query: {
            fromDate: toDateOnlyIso(cellDayKey(calGrid.gridStart)),
            toDate: toDateOnlyIso(cellDayKey(calGrid.gridEnd)),
            assignedToId: isManager && assigneeFilter ? assigneeFilter : undefined,
          },
          signal,
        })
      : Promise.resolve(null)),
    [view, calCursor.year, calCursor.month, assigneeFilter, isManager],
  )

  const employees = useApi<Paged<Employee> | null>(
    (signal) => (isManager ? api<Paged<Employee>>('/api/employees', { query: { pageSize: 200, isActive: true }, signal }) : Promise.resolve(null)),
    [isManager],
  )

  const [detail, setDetail] = useState<Activity | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const customerOpps = useApi<Paged<Opportunity> | null>(
    (signal) => (form?.customerId ? api<Paged<Opportunity>>('/api/opportunities', { query: { customerId: form.customerId, pageSize: 100 }, signal }) : Promise.resolve(null)),
    [form?.customerId],
  )

  // Deep-link ?open=<id>
  useEffect(() => {
    if (!openId) return
    api<Activity>(`/api/activities/${openId}`)
      .then((a) => setDetail(a))
      .catch(() => {})
      .finally(() => updateParam({ open: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  const eventsByDay = useMemo(() => {
    const map = new Map<string, Activity[]>()
    for (const a of calendar.data ?? []) {
      const k = toDateInput(a.dueDate)
      if (!k) continue
      const arr = map.get(k) ?? []
      arr.push(a)
      map.set(k, arr)
    }
    return map
  }, [calendar.data])

  function reloadActive() {
    if (view === 'list') list.reload()
    else calendar.reload()
  }

  function openCreate(day?: Date) {
    setFormError(null)
    const due = day ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9, 0) : undefined
    setForm(newForm(due))
  }

  function openEdit(a: Activity) {
    setDetail(null)
    setDayModal(null)
    setFormError(null)
    setForm({
      id: a.id,
      type: a.type,
      subject: a.subject,
      dueDate: toLocalInput(new Date(a.dueDate)),
      priority: a.priority,
      customerId: a.customerId ?? '',
      customerName: a.customerName ?? '',
      opportunityId: a.opportunityId ?? '',
      assignedToId: a.assignedToId ?? '',
      description: a.description ?? '',
      rowVersion: a.rowVersion,
    })
  }

  async function act(id: string, action: 'complete' | 'cancel') {
    try {
      const updated = await api<Activity>(`/api/activities/${id}/${action}`, { method: 'POST' })
      if (detail?.id === id) setDetail(updated)
      toast.success(action === 'complete' ? 'Đã đánh dấu hoàn thành.' : 'Đã huỷ lịch chăm sóc.')
      reloadActive()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function remove(a: Activity) {
    const ok = await confirm({
      title: 'Xoá lịch chăm sóc',
      message: `Bạn có chắc muốn xoá lịch "${a.subject}"?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      await api(`/api/activities/${a.id}`, { method: 'DELETE' })
      if (detail?.id === a.id) setDetail(null)
      setSelectedIds((prev) => prev.filter((x) => x !== a.id))
      toast.success('Đã xoá lịch chăm sóc.')
      reloadActive()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function bulkComplete() {
    try {
      const res = await api<BulkActionResult>('/api/activities/bulk-complete', { method: 'POST', body: { ids: selectedIds } })
      if (res.affected === 0 && res.errors.length > 0) {
        toast.error(res.errors[0])
      } else if (res.skipped > 0) {
        toast.success(`Đã hoàn thành ${res.affected} lịch (${res.skipped} bản ghi bị bỏ qua).`)
      } else {
        toast.success(`Đã đánh dấu hoàn thành ${res.affected} lịch chăm sóc.`)
      }
      setSelectedIds([])
      reloadActive()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function bulkDelete() {
    const ok = await confirm({
      title: 'Xoá hàng loạt lịch chăm sóc',
      message: `Chuyển ${selectedIds.length} lịch chăm sóc đã chọn vào Thùng rác?`,
      confirmText: 'Xoá đã chọn',
      danger: true,
    })
    if (!ok) return
    try {
      const res = await api<BulkActionResult>('/api/activities/bulk-delete', { method: 'POST', body: { ids: selectedIds } })
      if (res.affected === 0 && res.errors.length > 0) {
        toast.error(res.errors[0])
      } else if (res.skipped > 0) {
        toast.success(`Đã xoá ${res.affected} lịch (${res.skipped} bản ghi bị bỏ qua).`)
      } else {
        toast.success(`Đã xoá ${res.affected} lịch chăm sóc.`)
      }
      setSelectedIds([])
      reloadActive()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!form) return
    setSaving(true)
    setFormError(null)
    try {
      const body = {
        type: form.type,
        subject: form.subject,
        description: form.description || null,
        dueDate: new Date(form.dueDate).toISOString(),
        priority: form.priority,
        customerId: form.customerId || null,
        opportunityId: form.opportunityId || null,
        assignedToId: isManager ? (form.assignedToId || null) : null,
        rowVersion: form.rowVersion ?? null,
      }
      if (form.id) await api(`/api/activities/${form.id}`, { method: 'PUT', body })
      else await api('/api/activities', { method: 'POST', body })
      setForm(null)
      toast.success(form.id ? 'Đã cập nhật lịch chăm sóc.' : 'Đã thêm lịch chăm sóc mới.')
      reloadActive()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  function shiftMonth(delta: number) {
    setCalCursor((cur) => {
      const d = new Date(cur.year, cur.month + delta, 1)
      return { year: d.getFullYear(), month: d.getMonth() }
    })
  }

  const activeFilters: ActiveFilter[] = []
  if (view === 'list') {
    if (search) activeFilters.push({ key: 'search', label: `Tìm: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
    if (status) activeFilters.push({ key: 'status', label: `Trạng thái: ${activityStatusLabel[status]}`, onRemove: () => updateParam({ status: '', page: null }) })
    if (typeFilter) activeFilters.push({ key: 'type', label: `Loại: ${activityTypeLabel[typeFilter]}`, onRemove: () => updateParam({ type: null, page: null }) })
    if (overdueOnly) activeFilters.push({ key: 'overdue', label: 'Chỉ việc quá hạn', onRemove: () => updateParam({ overdue: null, page: null }) })
  }
  if (isManager && assigneeFilter) {
    const empName = employees.data?.items.find((e) => e.id === assigneeFilter)?.fullName ?? 'Nhân viên'
    activeFilters.push({ key: 'assignedToId', label: `Người làm: ${empName}`, onRemove: () => updateParam({ assignedToId: null, page: null }) })
  }
  const hasFilters = activeFilters.length > 0
  const clearAllFilters = () => updateParam({ search: null, status: '', type: null, overdue: null, assignedToId: null, page: null })

  const pageIds = list.data?.items.map((a) => a.id) ?? []
  const allChecked = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))
  const calTitle = new Date(calCursor.year, calCursor.month, 1).toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' })

  return (
    <>
      <PageHeader title="Lịch chăm sóc khách hàng" subtitle="Cuộc gọi, họp, thăm khách và công việc cần làm">
        <div className="segmented">
          <button type="button" className={`seg-btn${view === 'list' ? ' active' : ''}`} onClick={() => updateParam({ view: null })}>
            <Icon name="list" size={15} /> Danh sách
          </button>
          <button type="button" className={`seg-btn${view === 'calendar' ? ' active' : ''}`} onClick={() => updateParam({ view: 'calendar' })}>
            <Icon name="calendar" size={15} /> Lịch tháng
          </button>
        </div>
        <button type="button" className="btn primary" onClick={() => openCreate()}><Icon name="plus" size={16} /> Thêm lịch</button>
      </PageHeader>

      {view === 'list' && selectedIds.length > 0 && (
        <div className="bulk-bar">
          <span>Đã chọn <strong>{selectedIds.length}</strong> lịch chăm sóc</span>
          <div className="inline-actions">
            <button type="button" className="btn small primary" onClick={() => void bulkComplete()}>
              <Icon name="check" size={14} /> Hoàn thành đã chọn
            </button>
            <button type="button" className="btn small danger-fill" onClick={() => void bulkDelete()}>
              <Icon name="trash" size={14} /> Xoá đã chọn
            </button>
            <button type="button" className="btn small" onClick={() => setSelectedIds([])}>Bỏ chọn</button>
          </div>
        </div>
      )}

      {(list.error || calendar.error) && <ErrorBox message={list.error ?? calendar.error ?? ''} />}

      {view === 'list' ? (
        <div className="card table-wrap">
          <div className="table-toolbar">
            <div className="table-toolbar-row">
              <SearchBox placeholder="Tìm theo nội dung, khách hàng…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
              <select aria-label="Lọc trạng thái" value={status} onChange={(e) => updateParam({ status: e.target.value, page: null })}>
                <option value="">Tất cả trạng thái</option>
                {activityStatuses.map((s) => <option key={s} value={s}>{activityStatusLabel[s]}</option>)}
              </select>
              <select aria-label="Lọc loại lịch" value={typeFilter} onChange={(e) => updateParam({ type: e.target.value || null, page: null })}>
                <option value="">Tất cả loại</option>
                {activityTypes.map((t) => <option key={t} value={t}>{activityTypeLabel[t]}</option>)}
              </select>
              <label className="btn" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input type="checkbox" style={{ width: 'auto' }} checked={overdueOnly} onChange={(e) => updateParam({ overdue: e.target.checked ? '1' : null, page: null })} />
                Chỉ việc quá hạn
              </label>
              {isManager && (
                <select aria-label="Lọc nhân viên phụ trách" value={assigneeFilter} onChange={(e) => updateParam({ assignedToId: e.target.value || null, page: null })}>
                  <option value="">Tất cả nhân viên</option>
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
                    <input type="checkbox" aria-label="Chọn tất cả" checked={allChecked} onChange={(e) => setSelectedIds(e.target.checked ? pageIds : [])} />
                  </th>
                  <SortableTh label="Hạn" field="dueDate" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <SortableTh label="Loại" field="type" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <SortableTh label="Nội dung" field="subject" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <th>Khách hàng</th>
                  <SortableTh label="Ưu tiên" field="priority" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <th>Người làm</th>
                  <SortableTh label="Trạng thái" field="status" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                  <th />
                </tr>
              </thead>
              <tbody>
                {list.data?.items.map((a) => (
                  <tr key={a.id} className="clickable" onClick={() => setDetail(a)}>
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Chọn ${a.subject}`}
                        checked={selectedIds.includes(a.id)}
                        onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, a.id] : prev.filter((x) => x !== a.id))}
                      />
                    </td>
                    <td className={a.isOverdue ? 'down nowrap' : 'nowrap'}>{dateTime(a.dueDate)}{a.isOverdue && <><br /><small>Quá hạn</small></>}</td>
                    <td>{activityTypeLabel[a.type]}</td>
                    <td><strong>{a.subject}</strong>{a.description && <><br /><span className="muted">{a.description}</span></>}</td>
                    <td>{a.customerName ?? '—'}</td>
                    <td><Badge value={a.priority} label={priorityLabel[a.priority]} /></td>
                    <td>{a.assignedToName ?? '—'}</td>
                    <td><Badge value={a.status} label={activityStatusLabel[a.status]} /></td>
                    <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                      {a.status === 'Planned' && (
                        <>
                          <button type="button" className="btn small primary" onClick={() => void act(a.id, 'complete')}>Xong</button>{' '}
                          <button type="button" className="btn small" onClick={() => openEdit(a)}>Sửa</button>{' '}
                          <button type="button" className="btn small" onClick={() => void act(a.id, 'cancel')}>Huỷ</button>{' '}
                        </>
                      )}
                      <button type="button" className="btn small danger" onClick={() => void remove(a)}>Xoá</button>
                    </td>
                  </tr>
                ))}
                {list.data?.items.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty">
                      <EmptyState
                        message={hasFilters ? 'Không tìm thấy lịch chăm sóc phù hợp.' : 'Chưa có lịch chăm sóc nào.'}
                        actionLabel={hasFilters ? 'Xoá bộ lọc' : 'Thêm lịch'}
                        onAction={hasFilters ? clearAllFilters : () => openCreate()}
                      />
                    </td>
                  </tr>
                )}
              </tbody>
            </table></div>
          )}
          {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
        </div>
      ) : (
        <div className="card table-wrap">
          {isManager && (
            <div className="table-toolbar">
              <div className="table-toolbar-row">
                <select aria-label="Lọc nhân viên phụ trách" value={assigneeFilter} onChange={(e) => updateParam({ assignedToId: e.target.value || null })}>
                  <option value="">Tất cả nhân viên</option>
                  {employees.data?.items.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                </select>
              </div>
              <FilterChips filters={activeFilters} />
            </div>
          )}
          <div className="cal-bar">
            <h3>{calTitle}</h3>
            <div className="inline-actions">
              <button type="button" className="btn small" onClick={() => shiftMonth(-1)} aria-label="Tháng trước"><Icon name="chevronLeft" size={16} /></button>
              <button type="button" className="btn small" onClick={() => {
                const now = new Date()
                setCalCursor({ year: now.getFullYear(), month: now.getMonth() })
              }}>Hôm nay</button>
              <button type="button" className="btn small" onClick={() => shiftMonth(1)} aria-label="Tháng sau"><Icon name="chevronRight" size={16} /></button>
            </div>
          </div>
          {calendar.loading && !calendar.data ? <Loading /> : (
            <div className="table-scroll cal-scroll">
              <div className="cal-grid">
                {DOW.map((d) => <div key={d} className="cal-dow">{d}</div>)}
                {calGrid.cells.map((cell) => {
                  const k = cellDayKey(cell)
                  const evs = eventsByDay.get(k) ?? []
                  const isOther = cell.getMonth() !== calCursor.month
                  const isToday = k === todayKey
                  const dayLabel = cell.toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
                  return (
                    <div key={k} className={`cal-cell${isOther ? ' other' : ''}${isToday ? ' today' : ''}`}>
                      <div className="cal-day">
                        <span>{cell.getDate()}</span>
                        <button
                          type="button"
                          className="icon-btn"
                          style={{ width: 22, height: 22 }}
                          title="Thêm lịch ngày này"
                          aria-label={`Thêm lịch ngày ${cell.getDate()}/${cell.getMonth() + 1}`}
                          onClick={() => openCreate(cell)}
                        >
                          <Icon name="plus" size={13} />
                        </button>
                      </div>
                      {evs.slice(0, 3).map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          className={`cal-event${ev.status === 'Completed' ? ' done' : ev.isOverdue ? ' overdue' : ''}`}
                          title={`${dateTime(ev.dueDate)} — ${ev.subject}`}
                          onClick={() => setDetail(ev)}
                        >
                          {ev.subject}
                        </button>
                      ))}
                      {evs.length > 3 && (
                        <button
                          type="button"
                          className="cal-more"
                          onClick={() => setDayModal({ day: cell, label: dayLabel, items: evs })}
                        >
                          +{evs.length - 3} việc khác
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {dayModal && (
        <Modal variant="dialog" title={`Lịch chăm sóc (${dayModal.items.length})`} subtitle={dayModal.label} onClose={() => setDayModal(null)}>
          <div className="list">
            {dayModal.items.map((ev) => (
              <div
                key={ev.id}
                className="list-row"
                style={{ cursor: 'pointer' }}
                onClick={() => { setDayModal(null); setDetail(ev) }}
              >
                <div>
                  <strong>{ev.subject}</strong>
                  <div className="muted" style={{ fontSize: 12.5 }}>
                    {activityTypeLabel[ev.type]}, <span className={ev.isOverdue ? 'down' : ''}>{dateTime(ev.dueDate)}</span>
                    {ev.customerName ? `, ${ev.customerName}` : ''}
                  </div>
                </div>
                <Badge value={ev.status} label={activityStatusLabel[ev.status]} />
              </div>
            ))}
          </div>
          <div className="modal-foot">
            <button type="button" className="btn" onClick={() => setDayModal(null)}>Đóng</button>
            <button type="button" className="btn primary" onClick={() => { const d = dayModal.day; setDayModal(null); openCreate(d) }}>
              <Icon name="plus" size={15} /> Thêm lịch ngày này
            </button>
          </div>
        </Modal>
      )}

      {detail && (
        <Modal variant="dialog" title={detail.subject} subtitle={`${activityTypeLabel[detail.type]}, ${dateTime(detail.dueDate)}`} onClose={() => setDetail(null)}>
          <div className="status-bar">
            <div className="inline-actions">
              <Badge value={detail.status} label={activityStatusLabel[detail.status]} />
              <Badge value={detail.priority} label={priorityLabel[detail.priority]} />
              {detail.isOverdue && <span className="down" style={{ fontWeight: 600 }}>Quá hạn</span>}
            </div>
          </div>
          <div className="detail-grid">
            <div className="detail-item"><div className="k">Khách hàng</div><div className="v">{detail.customerName ?? '—'}</div></div>
            <div className="detail-item"><div className="k">Người phụ trách</div><div className="v">{detail.assignedToName ?? '—'}</div></div>
            <div className="detail-item"><div className="k">Thời hạn</div><div className="v">{dateTime(detail.dueDate)}</div></div>
            <div className="detail-item"><div className="k">Hoàn thành lúc</div><div className="v">{detail.completedAt ? dateTime(detail.completedAt) : '—'}</div></div>
            {detail.description && (
              <div className="detail-item span2"><div className="k">Ghi chú</div><div className="v">{detail.description}</div></div>
            )}
          </div>
          <div className="modal-foot">
            <button type="button" className="btn danger" onClick={() => void remove(detail)}>Xoá</button>
            {detail.status === 'Planned' && (
              <>
                <button type="button" className="btn" onClick={() => void act(detail.id, 'cancel')}>Huỷ lịch</button>
                <button type="button" className="btn" onClick={() => openEdit(detail)}>Sửa</button>
                <button type="button" className="btn primary" onClick={() => void act(detail.id, 'complete')}>Hoàn thành</button>
              </>
            )}
          </div>
        </Modal>
      )}

      {form && (
        <Modal
          title={form.id ? 'Cập nhật lịch chăm sóc' : 'Thêm lịch chăm sóc'}
          subtitle="Lên lịch gọi điện, họp hoặc thăm khách"
          onClose={() => setForm(null)}
        >
          <form onSubmit={(e) => void save(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Nội dung *">
                  <input required maxLength={250} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
                </Field>
              </div>
              <Field label="Loại">
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ActivityType })}>
                  {activityTypes.map((t) => <option key={t} value={t}>{activityTypeLabel[t]}</option>)}
                </select>
              </Field>
              <Field label="Ưu tiên">
                <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Priority })}>
                  {priorities.map((p) => <option key={p} value={p}>{priorityLabel[p]}</option>)}
                </select>
              </Field>
              <Field label="Thời hạn *">
                <input type="datetime-local" required value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} />
              </Field>
              {isManager && (
                <Field label="Giao cho nhân viên">
                  <select value={form.assignedToId} onChange={(e) => setForm({ ...form, assignedToId: e.target.value })}>
                    <option value="">— Mặc định —</option>
                    {employees.data?.items.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName}</option>)}
                  </select>
                </Field>
              )}
              <Field label="Khách hàng">
                <CustomerCombobox
                  allowClear
                  value={form.customerId}
                  initialLabel={form.customerName}
                  placeholder="Tìm & chọn khách hàng (tuỳ chọn)…"
                  onChange={(id, opt) => setForm({ ...form, customerId: id, customerName: opt?.label ?? '', opportunityId: '' })}
                />
              </Field>
              <Field label="Cơ hội liên quan">
                <select value={form.opportunityId} disabled={!form.customerId} onChange={(e) => setForm({ ...form, opportunityId: e.target.value })}>
                  <option value="">— Không gắn —</option>
                  {customerOpps.data?.items.map((o) => <option key={o.id} value={o.id}>{o.code} - {o.title}</option>)}
                </select>
              </Field>
              <div className="span2">
                <Field label="Ghi chú">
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
    </>
  )
}

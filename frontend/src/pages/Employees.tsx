import { useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import type { Employee, Paged, RegisterRequest, RoleName, TransferCustomersResult, UpdateEmployeeRequest } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Icon } from '../components/icons'
import {
  Avatar, Badge, EmptyState, ErrorBox, Field, FilterChips, Modal, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { useToast } from '../components/useToast'
import { useApi } from '../hooks'
import { roleLabel, rolesList } from '../labels'

const emptyRegister: RegisterRequest = {
  email: '', password: '', fullName: '', phone: '', department: 'Kinh doanh', position: 'Nhân viên kinh doanh', role: 'Sales',
}

export default function Employees() {
  const { user, isAdmin, isManager, refreshProfile } = useAuth()
  const toast = useToast()
  const [params, setParams] = useSearchParams()

  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const activeFilter = (params.get('active') ?? '') as '' | 'true' | 'false'
  const sortBy = params.get('sortBy') ?? 'code'
  const sortDir = (params.get('sortDir') === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc'

  function updateParam(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  function toggleSort(field: string) {
    const nextDir = sortBy === field && sortDir === 'asc' ? 'desc' : 'asc'
    updateParam({ sortBy: field, sortDir: nextDir, page: null })
  }

  const list = useApi(
    (signal) => api<Paged<Employee>>('/api/employees', {
      query: {
        page, pageSize: 15, search,
        isActive: isManager && activeFilter !== '' ? activeFilter === 'true' : undefined,
        sortBy, sortDir,
      },
      signal,
    }),
    [page, search, activeFilter, sortBy, sortDir, isManager],
  )
  const allEmployees = useApi<Paged<Employee> | null>(
    (signal) => (isManager ? api<Paged<Employee>>('/api/employees', { query: { pageSize: 200 }, signal }) : Promise.resolve(null)),
    [isManager],
  )

  const [editing, setEditing] = useState<{ emp: Employee; form: UpdateEmployeeRequest } | null>(null)
  const [registering, setRegistering] = useState<RegisterRequest | null>(null)
  const [transfer, setTransfer] = useState<{ fromId: string; toId: string; opps: boolean; acts: boolean } | null>(null)
  const [resetTarget, setResetTarget] = useState<{ emp: Employee; newPassword: string } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  function canEditEmployee(emp: Employee): boolean {
    if (!isManager) return false
    if (!isAdmin && emp.roles.includes('Admin')) return false
    return true
  }

  function openEdit(emp: Employee) {
    if (!canEditEmployee(emp)) return
    setFormError(null)
    const currentRole = (emp.roles[0] as RoleName | undefined) ?? 'Sales'
    setEditing({
      emp,
      form: {
        fullName: emp.fullName,
        phone: emp.phone ?? '',
        department: emp.department ?? '',
        position: emp.position ?? '',
        isActive: emp.isActive,
        role: isAdmin ? currentRole : undefined,
        rowVersion: emp.rowVersion,
      },
    })
  }

  function openRegister() {
    setFormError(null)
    setRegistering({ ...emptyRegister })
  }

  function openTransfer(fromId = '') {
    setFormError(null)
    setTransfer({ fromId, toId: '', opps: true, acts: true })
  }

  function openReset(emp: Employee) {
    setFormError(null)
    setResetTarget({ emp, newPassword: '' })
  }

  async function saveEdit(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    setSaving(true)
    setFormError(null)
    try {
      const body: UpdateEmployeeRequest = {
        fullName: editing.form.fullName,
        phone: editing.form.phone || undefined,
        department: editing.form.department || undefined,
        position: editing.form.position || undefined,
        isActive: editing.form.isActive,
        rowVersion: editing.form.rowVersion,
        ...(isAdmin && editing.form.role ? { role: editing.form.role } : {}),
      }
      await api(`/api/employees/${editing.emp.id}`, { method: 'PUT', body })
      if (editing.emp.id === user?.employeeId) {
        await refreshProfile().catch(() => {})
      }
      setEditing(null)
      toast.success('Đã cập nhật hồ sơ nhân viên.')
      list.reload()
      allEmployees.reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function submitRegister(e: FormEvent) {
    e.preventDefault()
    if (!registering) return
    setSaving(true)
    setFormError(null)
    try {
      await api('/api/auth/register', { method: 'POST', body: registering })
      setRegistering(null)
      toast.success(`Đã tạo tài khoản cho ${registering.fullName}.`)
      list.reload()
      allEmployees.reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function submitTransfer(e: FormEvent) {
    e.preventDefault()
    if (!transfer) return
    setSaving(true)
    setFormError(null)
    try {
      const res = await api<TransferCustomersResult>('/api/customers/transfer', {
        method: 'POST',
        body: {
          fromEmployeeId: transfer.fromId,
          toEmployeeId: transfer.toId,
          includeOpenOpportunities: transfer.opps,
          includePlannedActivities: transfer.acts,
        },
      })
      setTransfer(null)
      toast.success(`Đã chuyển giao ${res.customersTransferred} khách hàng, ${res.opportunitiesTransferred} cơ hội mở, ${res.activitiesTransferred} lịch.`)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function submitResetPassword(e: FormEvent) {
    e.preventDefault()
    if (!resetTarget || !resetTarget.emp.userId) return
    setSaving(true)
    setFormError(null)
    try {
      await api('/api/auth/reset-password', {
        method: 'POST',
        body: { userId: resetTarget.emp.userId, newPassword: resetTarget.newPassword },
      })
      toast.success(`Đã đặt lại mật khẩu và mở khoá tài khoản ${resetTarget.emp.email}.`)
      setResetTarget(null)
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const activeFilters: ActiveFilter[] = []
  if (search) activeFilters.push({ key: 'search', label: `Tìm: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
  if (isManager && activeFilter) {
    activeFilters.push({
      key: 'active',
      label: `Trạng thái: ${activeFilter === 'true' ? 'Đang hoạt động' : 'Đã vô hiệu hoá'}`,
      onRemove: () => updateParam({ active: null, page: null }),
    })
  }
  const hasFilters = activeFilters.length > 0
  const clearAllFilters = () => updateParam({ search: null, active: null, page: null })

  return (
    <>
      <PageHeader title="Nhân viên & Tài khoản" subtitle="Quản lý đội ngũ kinh doanh, phân quyền, chuyển giao khách hàng và đặt lại mật khẩu">
        {isManager && (
          <button type="button" className="btn" onClick={() => openTransfer()}>
            <Icon name="repeat" size={16} /> Chuyển giao khách hàng
          </button>
        )}
        {isAdmin && (
          <button type="button" className="btn primary" onClick={openRegister}><Icon name="plus" size={16} /> Tạo tài khoản</button>
        )}
      </PageHeader>

      {list.error && <ErrorBox message={list.error} />}
      <div className="card table-wrap">
        <div className="table-toolbar">
          <div className="table-toolbar-row">
            <SearchBox placeholder="Tìm theo tên, mã NV, email…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
            {isManager && (
              <select aria-label="Lọc trạng thái hoạt động" value={activeFilter} onChange={(e) => updateParam({ active: e.target.value || null, page: null })}>
                <option value="">Tất cả trạng thái</option>
                <option value="true">Đang hoạt động</option>
                <option value="false">Đã vô hiệu hoá</option>
              </select>
            )}
          </div>
          <FilterChips filters={activeFilters} onClearAll={clearAllFilters} />
        </div>

        {list.loading && !list.data ? <TableSkeleton /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr>
                <SortableTh label="Mã NV" field="code" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Nhân viên" field="fullName" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Điện thoại</th>
                <SortableTh label="Phòng ban / Chức vụ" field="department" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Vai trò</th>
                <th>Trạng thái</th>
                {isManager && <th />}
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((emp) => (
                <tr key={emp.id} className={canEditEmployee(emp) ? 'clickable' : undefined} onClick={() => openEdit(emp)}>
                  <td className="code nowrap">{emp.code}</td>
                  <td>
                    <div className="cell-user">
                      <Avatar name={emp.fullName} avatarUrl={emp.avatarUrl} />
                      <div>
                        <strong>{emp.fullName}{emp.id === user?.employeeId ? ' (Bạn)' : ''}</strong>
                        <div className="muted">{emp.email}</div>
                      </div>
                    </div>
                  </td>
                  <td>{emp.phone ?? '—'}</td>
                  <td>
                    {emp.department ?? '—'}
                    {emp.position && <div className="muted">{emp.position}</div>}
                  </td>
                  <td>
                    <div className="inline-actions">
                      {emp.roles.length > 0
                        ? emp.roles.map((r) => <Badge key={r} value={r} label={roleLabel[r] ?? r} />)
                        : <span className="muted">—</span>}
                    </div>
                  </td>
                  <td><Badge value={emp.isActive ? 'ActiveState' : 'InactiveState'} label={emp.isActive ? 'Hoạt động' : 'Vô hiệu hoá'} /></td>
                  {isManager && (
                    <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                      {canEditEmployee(emp) && (
                        <button type="button" className="btn small" onClick={() => openEdit(emp)}>Sửa</button>
                      )}{' '}
                      {isAdmin && emp.userId && emp.id !== user?.employeeId && (
                        <button type="button" className="btn small" title="Đặt lại mật khẩu" onClick={() => openReset(emp)}>
                          <Icon name="key" size={14} /> Đặt lại MK
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={isManager ? 7 : 6} className="empty">
                    <EmptyState
                      message={hasFilters ? 'Không có nhân viên nào phù hợp.' : 'Chưa có nhân viên nào.'}
                      actionLabel={hasFilters ? 'Xoá bộ lọc' : (isAdmin ? 'Tạo tài khoản' : undefined)}
                      onAction={hasFilters ? clearAllFilters : (isAdmin ? openRegister : undefined)}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {editing && (
        <Modal title="Cập nhật hồ sơ nhân viên" subtitle={`${editing.emp.code}, ${editing.emp.email}`} onClose={() => setEditing(null)}>
          <form onSubmit={(e) => void saveEdit(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Họ và tên *">
                  <input required value={editing.form.fullName}
                    onChange={(e) => setEditing({ ...editing, form: { ...editing.form, fullName: e.target.value } })} />
                </Field>
              </div>
              <Field label="Số điện thoại">
                <input value={editing.form.phone ?? ''}
                  onChange={(e) => setEditing({ ...editing, form: { ...editing.form, phone: e.target.value } })} />
              </Field>
              <Field label="Phòng ban">
                <input value={editing.form.department ?? ''}
                  onChange={(e) => setEditing({ ...editing, form: { ...editing.form, department: e.target.value } })} />
              </Field>
              <Field label="Chức vụ">
                <input value={editing.form.position ?? ''}
                  onChange={(e) => setEditing({ ...editing, form: { ...editing.form, position: e.target.value } })} />
              </Field>
              {isAdmin && (
                <Field label="Vai trò">
                  <select value={editing.form.role ?? 'Sales'} disabled={editing.emp.id === user?.employeeId}
                    onChange={(e) => setEditing({ ...editing, form: { ...editing.form, role: e.target.value as RoleName } })}>
                    {rolesList.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                  </select>
                </Field>
              )}
              <div className="span2">
                <Field label="Trạng thái tài khoản">
                  <label className="check-row">
                    <input type="checkbox" checked={editing.form.isActive} disabled={editing.emp.id === user?.employeeId}
                      onChange={(e) => setEditing({ ...editing, form: { ...editing.form, isActive: e.target.checked } })} />
                    <span>Đang hoạt động (bỏ chọn sẽ khoá đăng nhập và thu hồi phiên hiện tại)</span>
                  </label>
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </form>
        </Modal>
      )}

      {registering && (
        <Modal title="Tạo tài khoản nhân viên" subtitle="Hệ thống tự động tạo tài khoản đăng nhập cùng hồ sơ nhân viên" onClose={() => setRegistering(null)}>
          <form onSubmit={(e) => void submitRegister(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Họ và tên *">
                  <input required value={registering.fullName}
                    onChange={(e) => setRegistering({ ...registering, fullName: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Email đăng nhập *">
                  <input type="email" required value={registering.email}
                    onChange={(e) => setRegistering({ ...registering, email: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Mật khẩu * (≥ 8 ký tự, gồm chữ hoa, thường, số)">
                  <input type="password" required minLength={8} value={registering.password}
                    onChange={(e) => setRegistering({ ...registering, password: e.target.value })} />
                </Field>
              </div>
              <Field label="Vai trò *">
                <select value={registering.role}
                  onChange={(e) => setRegistering({ ...registering, role: e.target.value as RoleName })}>
                  {rolesList.map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                </select>
              </Field>
              <Field label="Số điện thoại">
                <input value={registering.phone ?? ''}
                  onChange={(e) => setRegistering({ ...registering, phone: e.target.value })} />
              </Field>
              <Field label="Phòng ban">
                <input value={registering.department ?? ''}
                  onChange={(e) => setRegistering({ ...registering, department: e.target.value })} />
              </Field>
              <Field label="Chức vụ">
                <input value={registering.position ?? ''}
                  onChange={(e) => setRegistering({ ...registering, position: e.target.value })} />
              </Field>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setRegistering(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang tạo…' : 'Tạo tài khoản'}</button>
            </div>
          </form>
        </Modal>
      )}

      {transfer && (
        <Modal variant="dialog" title="Chuyển giao khách hàng" subtitle="Bàn giao toàn bộ khách hàng trước khi nhân viên nghỉ hoặc luân chuyển" onClose={() => setTransfer(null)}>
          <form onSubmit={(e) => void submitTransfer(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Từ nhân viên *">
                  <select
                    required
                    value={transfer.fromId}
                    onChange={(e) => {
                      const nextFrom = e.target.value
                      setTransfer({ ...transfer, fromId: nextFrom, toId: transfer.toId === nextFrom ? '' : transfer.toId })
                    }}
                  >
                    <option value="">— Chọn nhân viên chuyển giao —</option>
                    {allEmployees.data?.items.map((emp) => <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.code})</option>)}
                  </select>
                </Field>
              </div>
              <div className="span2">
                <Field label="Sang nhân viên nhận (đang hoạt động) *">
                  <select required value={transfer.toId} onChange={(e) => setTransfer({ ...transfer, toId: e.target.value })}>
                    <option value="">— Chọn nhân viên nhận —</option>
                    {allEmployees.data?.items.filter((x) => x.isActive && x.id !== transfer.fromId).map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.fullName} ({emp.code})</option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="span2">
                <label className="check-row">
                  <input type="checkbox" checked={transfer.opps} onChange={(e) => setTransfer({ ...transfer, opps: e.target.checked })} />
                  <span>Chuyển kèm các cơ hội bán hàng đang mở</span>
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={transfer.acts} onChange={(e) => setTransfer({ ...transfer, acts: e.target.checked })} />
                  <span>Chuyển kèm các lịch chăm sóc đang dự kiến</span>
                </label>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setTransfer(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang chuyển…' : 'Thực hiện chuyển giao'}</button>
            </div>
          </form>
        </Modal>
      )}

      {resetTarget && (
        <Modal variant="dialog" title="Đặt lại mật khẩu nhân viên" subtitle={`${resetTarget.emp.fullName}, ${resetTarget.emp.email}`} onClose={() => setResetTarget(null)}>
          <form onSubmit={(e) => void submitResetPassword(e)}>
            {formError && <ErrorBox message={formError} />}
            <Field label="Mật khẩu mới * (≥ 8 ký tự, gồm chữ hoa, thường, số)">
              <input type="password" required minLength={8} autoFocus value={resetTarget.newPassword}
                onChange={(e) => setResetTarget({ ...resetTarget, newPassword: e.target.value })} />
            </Field>
            <p className="muted" style={{ fontSize: 12.5, marginTop: 10 }}>
              Thao tác này sẽ mở khoá tài khoản (nếu đang bị khoá) và đăng xuất tất cả phiên hiện tại của nhân viên.
            </p>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setResetTarget(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Đặt lại mật khẩu'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}

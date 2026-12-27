import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import type { AuditLog, Paged } from '../api/types'
import {
  Badge, EmptyState, ErrorBox, FilterChips, Modal, PageHeader, Pagination, SearchBox, SortableTh, TableSkeleton,
} from '../components/ui'
import type { ActiveFilter } from '../components/ui'
import { dateTime } from '../format'
import { useApi } from '../hooks'

const actionMeta: Record<string, { label: string; tone: string }> = {
  Created: { label: 'Tạo mới', tone: 'Customer' },
  Updated: { label: 'Cập nhật', tone: 'Prospect' },
  Deleted: { label: 'Xoá mềm', tone: 'Churned' },
  Restored: { label: 'Khôi phục', tone: 'Active' },
  Purged: { label: 'Xoá vĩnh viễn', tone: 'Terminated' },
  Login: { label: 'Đăng nhập', tone: 'Completed' },
  LoginFailed: { label: 'Đăng nhập lỗi', tone: 'Churned' },
  TwoFactorEnabled: { label: 'Bật 2FA', tone: 'Active' },
  TwoFactorDisabled: { label: 'Tắt 2FA', tone: 'PendingSignature' },
  Transferred: { label: 'Chuyển giao', tone: 'PendingSignature' },
  Imported: { label: 'Nhập CSV', tone: 'Customer' },
  ResetPassword: { label: 'Đặt lại MK', tone: 'PendingSignature' },
  ForgotPassword: { label: 'Quên MK', tone: 'PendingSignature' },
  ResetPasswordSelf: { label: 'Tự đặt lại MK', tone: 'Prospect' },
  ChangePassword: { label: 'Đổi mật khẩu', tone: 'Prospect' },
  RoleChanged: { label: 'Đổi vai trò', tone: 'PendingSignature' },
  SentEmail: { label: 'Gửi email', tone: 'Sent' },
  AutoExpired: { label: 'Tự hết hạn', tone: 'Expired' },
  DailyReminder: { label: 'Nhắc việc tự động', tone: 'Sent' },
}

const entityLabels: Record<string, string> = {
  Customer: 'Khách hàng',
  Contact: 'Người liên hệ',
  Opportunity: 'Cơ hội',
  Quote: 'Báo giá',
  Contract: 'Hợp đồng',
  ContractPayment: 'Đợt thanh toán',
  Activity: 'Lịch chăm sóc',
  Product: 'Sản phẩm',
  Employee: 'Nhân viên',
  SalesTarget: 'Chỉ tiêu KPI',
  Attachment: 'Tệp đính kèm',
  EntityNote: 'Ghi chú',
  Auth: 'Xác thực',
}

function parseJsonRecord(raw?: string | null): Record<string, unknown> {
  if (!raw) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}
  } catch {
    return {}
  }
}

function formatDiffVal(v: unknown): string {
  if (v === undefined || v === null) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

export default function AuditLogs() {
  const [params, setParams] = useSearchParams()
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const entityType = params.get('entityType') ?? ''
  const action = params.get('action') ?? ''
  const sortBy = params.get('sortBy') ?? 'createdAt'
  const sortDir = (params.get('sortDir') === 'asc' ? 'asc' : 'desc') as 'asc' | 'desc'

  const [selected, setSelected] = useState<AuditLog | null>(null)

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
    (signal) => api<Paged<AuditLog>>('/api/audit-logs', {
      query: { page, pageSize: 20, search, entityType: entityType || undefined, action: action || undefined, sortBy, sortDir },
      signal,
    }),
    [page, search, entityType, action, sortBy, sortDir],
  )

  const activeFilters: ActiveFilter[] = []
  if (search) activeFilters.push({ key: 'search', label: `Tìm: "${search}"`, onRemove: () => updateParam({ search: null, page: null }) })
  if (entityType) activeFilters.push({ key: 'entityType', label: `Đối tượng: ${entityLabels[entityType] ?? entityType}`, onRemove: () => updateParam({ entityType: null, page: null }) })
  if (action) activeFilters.push({ key: 'action', label: `Hành động: ${actionMeta[action]?.label ?? action}`, onRemove: () => updateParam({ action: null, page: null }) })
  const hasFilters = activeFilters.length > 0
  const clearAllFilters = () => updateParam({ search: null, entityType: null, action: null, page: null })

  const oldMap = parseJsonRecord(selected?.oldValues)
  const newMap = parseJsonRecord(selected?.newValues)
  const diffKeys = Array.from(new Set([...Object.keys(oldMap), ...Object.keys(newMap)]))

  return (
    <>
      <PageHeader title="Nhật ký hệ thống (Audit Log)" subtitle="Truy vết tự động toàn bộ thao tác kèm so sánh chi tiết Giá trị cũ → Giá trị mới" />

      {list.error && <ErrorBox message={list.error} />}
      <div className="card table-wrap">
        <div className="table-toolbar">
          <div className="table-toolbar-row">
            <SearchBox placeholder="Tìm theo mô tả, mã, trường thay đổi, người thao tác…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
            <select aria-label="Lọc đối tượng" value={entityType} onChange={(e) => updateParam({ entityType: e.target.value || null, page: null })}>
              <option value="">Tất cả đối tượng</option>
              {Object.entries(entityLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <select aria-label="Lọc hành động" value={action} onChange={(e) => updateParam({ action: e.target.value || null, page: null })}>
              <option value="">Tất cả hành động</option>
              {Object.entries(actionMeta).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </div>
          <FilterChips filters={activeFilters} onClearAll={clearAllFilters} />
        </div>

        {list.loading && !list.data ? <TableSkeleton rows={8} /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr>
                <SortableTh label="Thời gian" field="createdAt" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Người thực hiện" field="userName" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Hành động" field="action" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Đối tượng" field="entityType" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Mã</th>
                <th>Chi tiết thao tác</th>
                <th className="right">Diff</th>
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((log) => {
                const am = actionMeta[log.action] ?? { label: log.action, tone: 'Lead' }
                const hasDiff = Boolean(log.oldValues || log.newValues)
                return (
                  <tr key={log.id} className={hasDiff ? 'clickable' : undefined} onClick={() => hasDiff && setSelected(log)}>
                    <td className="nowrap muted">{dateTime(log.createdAt)}</td>
                    <td><strong>{log.userName}</strong></td>
                    <td><Badge value={am.tone} label={am.label} /></td>
                    <td>{entityLabels[log.entityType] ?? log.entityType}</td>
                    <td className="code nowrap">{log.entityCode ?? '—'}</td>
                    <td>
                      {log.summary}
                      {log.changedFields && (
                        <div className="muted" style={{ fontSize: 11.5 }}>Trường đổi: {log.changedFields}</div>
                      )}
                    </td>
                    <td className="right nowrap">
                      {hasDiff ? (
                        <button type="button" className="btn small" onClick={(e) => { e.stopPropagation(); setSelected(log) }}>Xem diff</button>
                      ) : <span className="muted">—</span>}
                    </td>
                  </tr>
                )
              })}
              {list.data?.items.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    <EmptyState
                      message={hasFilters ? 'Không tìm thấy bản ghi nhật ký phù hợp.' : 'Chưa có nhật ký thao tác nào.'}
                      actionLabel={hasFilters ? 'Xoá bộ lọc' : undefined}
                      onAction={hasFilters ? clearAllFilters : undefined}
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {selected && (
        <Modal
          variant="dialog"
          wide
          title="Chi tiết thay đổi dữ liệu (Diff)"
          subtitle={`${selected.userName}, ${dateTime(selected.createdAt)} — ${selected.summary}`}
          onClose={() => setSelected(null)}
        >
          {diffKeys.length === 0 ? (
            <div className="muted">Không có trường dữ liệu chi tiết.</div>
          ) : (
            <div className="table-scroll">
              <table className="diff-table">
                <thead>
                  <tr>
                    <th style={{ width: '24%' }}>Trường</th>
                    <th style={{ width: '38%' }}>Giá trị cũ</th>
                    <th style={{ width: '38%' }}>Giá trị mới</th>
                  </tr>
                </thead>
                <tbody>
                  {diffKeys.map((k) => (
                    <tr key={k}>
                      <td><strong>{k}</strong></td>
                      <td className="diff-old">{formatDiffVal(oldMap[k])}</td>
                      <td className="diff-new">{formatDiffVal(newMap[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Modal>
      )}
    </>
  )
}

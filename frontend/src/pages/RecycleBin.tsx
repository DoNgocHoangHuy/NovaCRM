import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import type { DeletedRecord, Paged } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Icon } from '../components/icons'
import { Badge, ErrorBox, Loading, PageHeader, Pagination, SearchBox } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { dateTime } from '../format'
import { useApi } from '../hooks'

const entityTypes: { value: string; label: string }[] = [
  { value: 'Customer', label: 'Khách hàng' },
  { value: 'Opportunity', label: 'Cơ hội bán hàng' },
  { value: 'Quote', label: 'Báo giá' },
  { value: 'Contract', label: 'Hợp đồng' },
  { value: 'Activity', label: 'Lịch chăm sóc' },
  { value: 'Product', label: 'Sản phẩm' },
  { value: 'Attachment', label: 'Tệp đính kèm' },
]

const entityLabelMap = Object.fromEntries(entityTypes.map((e) => [e.value, e.label]))

export default function RecycleBin() {
  const { isAdmin } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()

  const search = params.get('search') ?? ''
  const entityType = params.get('type') ?? ''
  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)

  function updateParam(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (!v) next.delete(k)
      else next.set(k, v)
    }
    setParams(next, { replace: true })
  }

  const list = useApi(
    (signal) => api<Paged<DeletedRecord>>('/api/recycle-bin', {
      query: { search: search || undefined, entityType: entityType || undefined, page, pageSize: 20 },
      signal,
    }),
    [search, entityType, page],
  )

  async function restore(rec: DeletedRecord) {
    const ok = await confirm({
      title: 'Khôi phục bản ghi',
      message: `Khôi phục ${entityLabelMap[rec.entityType] ?? rec.entityType} "${rec.title}" trở lại hệ thống?`,
      confirmText: 'Khôi phục',
    })
    if (!ok) return
    try {
      await api(`/api/recycle-bin/${rec.entityType}/${rec.id}/restore`, { method: 'POST' })
      toast.success(`Đã khôi phục "${rec.title}".`)
      list.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function purge(rec: DeletedRecord) {
    const ok = await confirm({
      title: 'Xoá vĩnh viễn',
      message: `Hành động này không thể hoàn tác. Xoá vĩnh viễn "${rec.title}" khỏi cơ sở dữ liệu?`,
      confirmText: 'Xoá vĩnh viễn',
      danger: true,
    })
    if (!ok) return
    try {
      await api(`/api/recycle-bin/${rec.entityType}/${rec.id}`, { method: 'DELETE' })
      toast.success('Đã xoá vĩnh viễn bản ghi.')
      list.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <>
      <PageHeader title="Thùng rác" subtitle="Xem và khôi phục các bản ghi đã xoá mềm (Soft Delete)" />

      <div className="toolbar">
        <SearchBox
          value={search}
          onChange={(v) => updateParam({ search: v || null, page: null })}
          placeholder="Tìm theo tên hoặc mã bản ghi đã xoá…"
        />
        <select value={entityType} onChange={(e) => updateParam({ type: e.target.value || null, page: null })}>
          <option value="">Tất cả loại dữ liệu</option>
          {entityTypes.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </div>

      {list.error && <ErrorBox message={list.error} />}

      <div className="card table-wrap">
        {list.loading ? <Loading /> : (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Loại dữ liệu</th>
                    <th>Mã</th>
                    <th>Tên / Tiêu đề</th>
                    <th>Chi tiết</th>
                    <th>Thời điểm xoá</th>
                    <th className="right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data?.items.length ? list.data.items.map((r) => (
                    <tr key={`${r.entityType}-${r.id}`}>
                      <td><Badge value={r.entityType === 'Customer' ? 'Prospect' : 'Draft'} label={entityLabelMap[r.entityType] ?? r.entityType} /></td>
                      <td>{r.code ? <span className="code">{r.code}</span> : '—'}</td>
                      <td><strong>{r.title}</strong></td>
                      <td className="muted">{r.subtitle ?? '—'}</td>
                      <td className="nowrap muted">{dateTime(r.deletedAt)}</td>
                      <td className="right nowrap">
                        <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                          <button type="button" className="btn small primary" onClick={() => void restore(r)}>
                            <Icon name="rotateCcw" size={14} /> Khôi phục
                          </button>
                          {isAdmin && (
                            <button type="button" className="btn small danger" onClick={() => void purge(r)}>
                              <Icon name="trash" size={14} /> Xoá hẳn
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )) : (
                    <tr><td colSpan={6} className="empty">Thùng rác đang trống.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {list.data && (
              <Pagination
                page={list.data.page}
                totalPages={list.data.totalPages}
                total={list.data.totalCount}
                onChange={(p) => updateParam({ page: String(p) })}
              />
            )}
          </>
        )}
      </div>
    </>
  )
}

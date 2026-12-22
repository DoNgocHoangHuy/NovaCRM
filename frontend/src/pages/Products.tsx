import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import type { BulkActionResult, Paged, Product, ProductRequest } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Icon } from '../components/icons'
import { Badge, ErrorBox, Field, Loading, Modal, PageHeader, Pagination, SearchBox, SortableTh } from '../components/ui'
import { useConfirm } from '../components/useConfirm'
import { useToast } from '../components/useToast'
import { money } from '../format'
import { useApi } from '../hooks'

const empty: ProductRequest = { code: '', name: '', description: '', unit: 'Cái', unitPrice: 0, isActive: true }

export default function Products() {
  const { isManager } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [params, setParams] = useSearchParams()

  const page = Math.max(1, Number(params.get('page') ?? '1') || 1)
  const search = params.get('search') ?? ''
  const activeFilter = (params.get('active') ?? '') as '' | 'true' | 'false'
  const sortBy = params.get('sortBy') ?? 'name'
  const sortDir = (params.get('sortDir') === 'desc' ? 'desc' : 'asc') as 'asc' | 'desc'
  const openId = params.get('open')

  const [actionError, setActionError] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])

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
    (signal) => api<Paged<Product>>('/api/products', {
      query: { page, pageSize: 15, search, isActive: activeFilter === '' ? undefined : activeFilter === 'true', sortBy, sortDir },
      signal,
    }),
    [page, search, activeFilter, sortBy, sortDir],
  )

  const [editing, setEditing] = useState<{ id: string | null; form: ProductRequest } | null>(null)
  const [viewing, setViewing] = useState<Product | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Deep-link ?open=<id>
  useEffect(() => {
    if (!openId) return
    api<Product>(`/api/products/${openId}`)
      .then((p) => {
        if (isManager) openEdit(p)
        else setViewing(p)
        updateParam({ open: null })
      })
      .catch(() => updateParam({ open: null }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  function openNew() {
    setFormError(null)
    setEditing({ id: null, form: { ...empty } })
  }

  function openEdit(p: Product) {
    if (!isManager) { setViewing(p); return }
    setFormError(null)
    setEditing({
      id: p.id,
      form: {
        code: p.code, name: p.name, description: p.description ?? '',
        unit: p.unit, unitPrice: p.unitPrice, isActive: p.isActive, rowVersion: p.rowVersion,
      },
    })
  }

  function patch(p: Partial<ProductRequest>) {
    setEditing((cur) => (cur ? { ...cur, form: { ...cur.form, ...p } } : cur))
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!editing) return
    setSaving(true)
    setFormError(null)
    try {
      const body = { ...editing.form, unitPrice: Number(editing.form.unitPrice) || 0 }
      if (editing.id) await api(`/api/products/${editing.id}`, { method: 'PUT', body })
      else await api('/api/products', { method: 'POST', body })
      setEditing(null)
      toast.success(editing.id ? 'Đã cập nhật sản phẩm.' : 'Đã thêm sản phẩm mới.')
      list.reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  async function remove(p: Product) {
    const ok = await confirm({
      title: 'Xoá sản phẩm',
      message: `Bạn có chắc muốn xoá sản phẩm "${p.name}"?`,
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      setActionError(null)
      await api(`/api/products/${p.id}`, { method: 'DELETE' })
      toast.success(`Đã xoá sản phẩm "${p.name}".`)
      setSelectedIds((prev) => prev.filter((id) => id !== p.id))
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  async function bulkDelete() {
    const ok = await confirm({
      title: 'Xoá hàng loạt sản phẩm',
      message: `Chuyển ${selectedIds.length} sản phẩm đã chọn vào Thùng rác?`,
      confirmText: 'Xoá tất cả',
      danger: true,
    })
    if (!ok) return
    try {
      const res = await api<BulkActionResult>('/api/products/bulk-delete', { method: 'POST', body: { ids: selectedIds } })
      toast.success(`Đã xoá ${res.affected} sản phẩm.`)
      setSelectedIds([])
      list.reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  const pageIds = list.data?.items.map((p) => p.id) ?? []
  const allChecked = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))
  const f = editing?.form

  return (
    <>
      <PageHeader title="Sản phẩm & Dịch vụ" subtitle="Danh mục sản phẩm dùng trong báo giá và hợp đồng">
        {isManager && (
          <button type="button" className="btn primary" onClick={openNew}><Icon name="plus" size={16} /> Thêm sản phẩm</button>
        )}
      </PageHeader>

      <div className="toolbar">
        <SearchBox placeholder="Tìm theo mã, tên sản phẩm…" value={search} onChange={(v) => updateParam({ search: v || null, page: null })} />
        <select value={activeFilter} onChange={(e) => updateParam({ active: e.target.value || null, page: null })}>
          <option value="">Tất cả trạng thái</option>
          <option value="true">Đang kinh doanh</option>
          <option value="false">Ngừng kinh doanh</option>
        </select>
      </div>

      {isManager && selectedIds.length > 0 && (
        <div className="bulk-bar">
          <span>Đã chọn <strong>{selectedIds.length}</strong> sản phẩm</span>
          <div className="inline-actions">
            <button type="button" className="btn small" onClick={() => setSelectedIds([])}>Bỏ chọn</button>
            <button type="button" className="btn small danger-fill" onClick={() => void bulkDelete()}>
              <Icon name="trash" size={14} /> Xoá đã chọn
            </button>
          </div>
        </div>
      )}

      {(list.error || actionError) && <ErrorBox message={list.error ?? actionError ?? ''} />}
      <div className="card table-wrap">
        {list.loading && !list.data ? <Loading /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr>
                {isManager && (
                  <th style={{ width: 38 }}>
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả"
                      checked={allChecked}
                      onChange={(e) => setSelectedIds(e.target.checked ? pageIds : [])}
                    />
                  </th>
                )}
                <SortableTh label="Mã" field="code" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <SortableTh label="Tên sản phẩm / dịch vụ" field="name" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                <th>Đơn vị</th>
                <SortableTh label="Đơn giá" field="unitPrice" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} className="right" />
                <SortableTh label="Trạng thái" field="isActive" sortBy={sortBy} sortDir={sortDir} onSort={toggleSort} />
                {isManager && <th />}
              </tr>
            </thead>
            <tbody>
              {list.data?.items.map((p) => (
                <tr key={p.id} className="clickable" onClick={() => openEdit(p)}>
                  {isManager && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(p.id)}
                        onChange={(e) => setSelectedIds((prev) => e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id))}
                      />
                    </td>
                  )}
                  <td className="code nowrap">{p.code}</td>
                  <td>
                    <strong>{p.name}</strong>
                    {p.description && <div className="muted">{p.description}</div>}
                  </td>
                  <td>{p.unit}</td>
                  <td className="right nowrap"><strong>{money(p.unitPrice)}</strong></td>
                  <td><Badge value={p.isActive ? 'ActiveState' : 'InactiveState'} label={p.isActive ? 'Đang bán' : 'Ngừng bán'} /></td>
                  {isManager && (
                    <td className="right nowrap">
                      <button type="button" className="btn small" onClick={(e) => { e.stopPropagation(); openEdit(p) }}>Sửa</button>{' '}
                      <button type="button" className="btn small danger" onClick={(e) => { e.stopPropagation(); void remove(p) }}>Xoá</button>
                    </td>
                  )}
                </tr>
              ))}
              {list.data?.items.length === 0 && <tr><td colSpan={isManager ? 7 : 5} className="empty">Chưa có sản phẩm nào.</td></tr>}
            </tbody>
          </table></div>
        )}
        {list.data && <Pagination page={list.data.page} totalPages={list.data.totalPages} total={list.data.totalCount} onChange={(p) => updateParam({ page: String(p) })} />}
      </div>

      {viewing && (
        <Modal variant="dialog" title={viewing.name} subtitle={viewing.code} onClose={() => setViewing(null)}>
          <div className="detail-grid">
            <div className="detail-item"><div className="k">Đơn vị</div><div className="v">{viewing.unit}</div></div>
            <div className="detail-item"><div className="k">Đơn giá</div><div className="v">{money(viewing.unitPrice)}</div></div>
            <div className="detail-item span2"><div className="k">Mô tả</div><div className="v">{viewing.description ?? '—'}</div></div>
          </div>
        </Modal>
      )}

      {editing && f && (
        <Modal
          title={editing.id ? 'Cập nhật sản phẩm' : 'Thêm sản phẩm mới'}
          subtitle={editing.id ? 'Chỉnh sửa thông tin danh mục sản phẩm' : 'Nhập thông tin sản phẩm hoặc gói dịch vụ'}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={(e) => void save(e)}>
            {formError && <ErrorBox message={formError} />}
            <div className="form-grid">
              <Field label="Mã sản phẩm *">
                <input required maxLength={50} placeholder="VD: PM-CRM" value={f.code} onChange={(e) => patch({ code: e.target.value })} />
              </Field>
              <Field label="Đơn vị tính *">
                <input required maxLength={30} placeholder="Cái, License, Gói…" value={f.unit} onChange={(e) => patch({ unit: e.target.value })} />
              </Field>
              <div className="span2">
                <Field label="Tên sản phẩm / dịch vụ *">
                  <input required maxLength={250} value={f.name} onChange={(e) => patch({ name: e.target.value })} />
                </Field>
              </div>
              <Field label="Đơn giá (₫) *">
                <input type="number" min={0} step="1000" required value={f.unitPrice} onChange={(e) => patch({ unitPrice: Number(e.target.value) })} />
              </Field>
              <Field label="Trạng thái">
                <label className="check-row">
                  <input type="checkbox" checked={f.isActive} onChange={(e) => patch({ isActive: e.target.checked })} />
                  <span>Đang kinh doanh</span>
                </label>
              </Field>
              <div className="span2">
                <Field label="Mô tả">
                  <textarea rows={3} maxLength={2000} value={f.description ?? ''} onChange={(e) => patch({ description: e.target.value })} />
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
    </>
  )
}

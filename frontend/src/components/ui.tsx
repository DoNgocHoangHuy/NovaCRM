import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { apiBaseUrl } from '../api/client'
import { toneOf } from '../labels'
import { Icon } from './icons'

const modalCloseStack: Array<() => void> = []
let savedBodyOverflow: string | null = null

/** Form nổi: "drawer" trượt từ bên phải (form dài), "dialog" ở giữa màn hình (form ngắn). */
export function Modal({ title, subtitle, onClose, children, variant = 'drawer', wide = false }: {
  title: string; subtitle?: string; onClose: () => void; children: ReactNode; variant?: 'drawer' | 'dialog'; wide?: boolean
}) {
  useEffect(() => {
    const closeFn = () => onClose()
    if (modalCloseStack.length === 0) {
      savedBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    modalCloseStack.push(closeFn)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && modalCloseStack[modalCloseStack.length - 1] === closeFn) {
        e.preventDefault()
        closeFn()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      const idx = modalCloseStack.lastIndexOf(closeFn)
      if (idx >= 0) modalCloseStack.splice(idx, 1)
      if (modalCloseStack.length === 0 && savedBodyOverflow !== null) {
        document.body.style.overflow = savedBodyOverflow
        savedBodyOverflow = null
      }
    }
  }, [onClose])

  return (
    <div className={`overlay ${variant}${wide ? ' wide' : ''}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="panel" role="dialog" aria-modal="true" aria-label={title}>
        <div className="panel-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="muted">{subtitle}</p>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Đóng"><Icon name="x" /></button>
        </div>
        <div className="panel-body">{children}</div>
      </div>
    </div>
  )
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}

export function Badge({ value, label }: { value: string; label: string }) {
  return <span className={`badge ${toneOf(value)}`}>{label}</span>
}

export function Avatar({ name, size = 32, avatarUrl }: { name: string; size?: number; avatarUrl?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const imgErr = Boolean(avatarUrl && failedUrl === avatarUrl)

  if (avatarUrl && !imgErr) {
    const src = avatarUrl.startsWith('http') ? avatarUrl : new URL(avatarUrl, apiBaseUrl()).toString()
    return (
      <img
        src={src}
        alt={name}
        className="avatar avatar-img"
        style={{ width: size, height: size }}
        onError={() => setFailedUrl(avatarUrl)}
      />
    )
  }
  const words = name.trim().split(/\s+/)
  const first = words.length > 1 ? words[words.length - 2].charAt(0) : ''
  const initials = (first + words[words.length - 1].charAt(0)).toUpperCase()
  const toneIdx = [...name].reduce((s, c) => s + c.charCodeAt(0), 0) % 6
  return (
    <span className={`avatar avatar-tone-${toneIdx}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {initials}
    </span>
  )
}

/** Ô tìm kiếm tích hợp sẵn debounce 300ms để tránh bắn nhiều HTTP request khi người dùng gõ nhanh. */
export function SearchBox({ value, onChange, placeholder, delayMs = 300 }: {
  value: string; onChange: (v: string) => void; placeholder: string; delayMs?: number
}) {
  const [local, setLocal] = useState(value)
  const [prevValue, setPrevValue] = useState(value)

  if (value !== prevValue) {
    setPrevValue(value)
    setLocal(value)
  }

  useEffect(() => {
    if (local === value) return
    const timer = window.setTimeout(() => onChange(local), delayMs)
    return () => window.clearTimeout(timer)
  }, [local, value, onChange, delayMs])

  return (
    <div className="search">
      <Icon name="search" size={16} />
      <input placeholder={placeholder} value={local} onChange={(e) => setLocal(e.target.value)} />
    </div>
  )
}

/** Tiêu đề cột có thể bấm sắp xếp tăng/giảm. */
export function SortableTh({ label, field, sortBy, sortDir, onSort, className }: {
  label: string; field: string; sortBy: string; sortDir: 'asc' | 'desc'; onSort: (field: string) => void; className?: string
}) {
  const active = sortBy === field
  return (
    <th className={className} aria-sort={active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className={`sort-th${active ? ' active' : ''}`} onClick={() => onSort(field)}>
        <span>{label}</span>
        {active && <Icon name={sortDir === 'asc' ? 'arrowUp' : 'arrowDown'} size={13} />}
      </button>
    </th>
  )
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
      </div>
      <div className="actions">{children}</div>
    </div>
  )
}

export function ErrorBox({ message }: { message: string }) {
  return <div className="alert error" role="alert"><Icon name="alert" size={16} /> {message}</div>
}

export function SuccessBox({ message }: { message: string }) {
  return <div className="alert success" role="status"><Icon name="check" size={16} /> {message}</div>
}

export function Loading() {
  return (
    <div className="skeleton-wrap" aria-busy="true" aria-label="Đang tải dữ liệu">
      <div className="skeleton" style={{ width: '32%', height: 20 }} />
      <div className="skeleton" style={{ width: '100%', height: 44 }} />
      <div className="skeleton" style={{ width: '100%', height: 44 }} />
      <div className="skeleton" style={{ width: '88%', height: 44 }} />
    </div>
  )
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skeleton-wrap" aria-busy="true" aria-label="Đang tải danh sách">
      <div className="skeleton" style={{ width: '100%', height: 34 }} />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton" style={{ width: i === rows - 1 ? '76%' : '100%', height: 44 }} />
      ))}
    </div>
  )
}

export type ActiveFilter = { key: string; label: string; onRemove: () => void }

export function FilterChips({ filters, onClearAll }: { filters: ActiveFilter[]; onClearAll?: () => void }) {
  if (filters.length === 0) return null
  return (
    <div className="filter-chips" aria-label="Bộ lọc đang bật">
      {filters.map((f) => (
        <span key={f.key} className="filter-chip">
          <span>{f.label}</span>
          <button
            type="button"
            className="filter-chip-x"
            onClick={f.onRemove}
            aria-label={`Xoá lọc ${f.label}`}
          >
            <Icon name="x" size={12} />
          </button>
        </span>
      ))}
      {filters.length > 1 && onClearAll && (
        <button type="button" className="filter-clear-all" onClick={onClearAll}>
          Xoá tất cả
        </button>
      )}
    </div>
  )
}

export function EmptyState({
  message,
  actionLabel,
  onAction,
}: {
  message: string
  actionLabel?: string
  onAction?: () => void
}) {
  return (
    <div className="empty-state">
      <p>{message}</p>
      {actionLabel && onAction && (
        <button type="button" className="btn small primary" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}

export function Pagination({ page, totalPages, total, onChange }: {
  page: number; totalPages: number; total: number; onChange: (p: number) => void
}) {
  return (
    <div className="pagination">
      <span className="muted">{total} bản ghi</span>
      <div className="pager">
        <button type="button" className="btn small" disabled={page <= 1} onClick={() => onChange(page - 1)}>‹ Trước</button>
        <span className="page-num">{page} / {Math.max(totalPages, 1)}</span>
        <button type="button" className="btn small" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>Sau ›</button>
      </div>
    </div>
  )
}

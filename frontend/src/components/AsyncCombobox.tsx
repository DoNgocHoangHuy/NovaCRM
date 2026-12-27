import { useEffect, useId, useRef, useState } from 'react'
import { api, isAbortError } from '../api/client'
import type { Customer, Paged } from '../api/types'
import { useDebounce } from '../hooks'
import { Icon } from './icons'

export type ComboboxOption = { id: string; label: string; sub?: string }

type Props = {
  value: string
  initialLabel?: string
  onChange: (id: string, option?: ComboboxOption) => void
  placeholder?: string
  required?: boolean
  allowClear?: boolean
  disabled?: boolean
}

/** Async Searchable Combobox cho Khách hàng — gõ tới đâu tìm API tới đó (không bị giới hạn 200 bản ghi). */
export function CustomerCombobox({
  value,
  initialLabel,
  onChange,
  placeholder = 'Gõ tên, mã hoặc SĐT khách hàng…',
  required = false,
  allowClear = false,
  disabled = false,
}: Props) {
  const listboxId = useId()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [fetchedLabel, setFetchedLabel] = useState<{ id: string; label: string } | null>(null)
  const [options, setOptions] = useState<ComboboxOption[]>([])
  const [loadedKey, setLoadedKey] = useState<string | null>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const debounced = useDebounce(query, 240)

  const selectedLabel = !value
    ? ''
    : (fetchedLabel?.id === value ? fetchedLabel.label : (initialLabel || ''))

  // Nếu truyền value mà chưa có initialLabel thì tải tên khách hàng
  useEffect(() => {
    if (!value || initialLabel || fetchedLabel?.id === value) return
    const controller = new AbortController()
    api<Customer>(`/api/customers/${value}`, { signal: controller.signal })
      .then((c) => {
        if (!controller.signal.aborted) setFetchedLabel({ id: c.id, label: `${c.name} (${c.code})` })
      })
      .catch(() => {})
    return () => controller.abort()
  }, [value, initialLabel, fetchedLabel?.id])

  const searchKey = open ? debounced.trim() : null
  const loading = open && loadedKey !== searchKey

  // Tải danh sách khách hàng theo từ khoá tìm kiếm khi mở combobox
  useEffect(() => {
    if (!open || searchKey === null) return
    const controller = new AbortController()
    api<Paged<Customer>>('/api/customers', {
      query: { search: searchKey || undefined, pageSize: 20, sortBy: 'name', sortDir: 'asc' },
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setOptions(res.items.map((c) => ({
            id: c.id,
            label: `${c.name} (${c.code})`,
            sub: [c.phone, c.email].filter(Boolean).join(', ') || undefined,
          })))
          setActiveIdx(0)
          setLoadedKey(searchKey)
        }
      })
      .catch((e: unknown) => {
        if (!isAbortError(e) && !controller.signal.aborted) {
          setOptions([])
          setLoadedKey(searchKey)
        }
      })
    return () => controller.abort()
  }, [open, searchKey])

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDocDown)
    return () => window.removeEventListener('mousedown', onDocDown)
  }, [])

  function pick(opt: ComboboxOption) {
    setFetchedLabel({ id: opt.id, label: opt.label })
    setQuery('')
    setOpen(false)
    onChange(opt.id, opt)
  }

  function clear() {
    setFetchedLabel(null)
    setQuery('')
    onChange('')
  }

  return (
    <div className="combo" ref={wrapRef}>
      <div className="combo-input-wrap">
        <input
          type="text"
          disabled={disabled}
          required={required && !value}
          role="combobox"
          aria-expanded={open}
          aria-controls={listboxId}
          aria-activedescendant={open && options[activeIdx] ? `${listboxId}-opt-${activeIdx}` : undefined}
          aria-autocomplete="list"
          placeholder={placeholder}
          value={open ? query : selectedLabel}
          onFocus={() => { if (!disabled) { setOpen(true); setQuery('') } }}
          onChange={(e) => { setQuery(e.target.value); if (!open) setOpen(true) }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'ArrowDown' || e.key === 'Enter')) { setOpen(true); return }
            if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); return }
            if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIdx((i) => Math.min(i + 1, Math.max(0, options.length - 1))) }
            if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIdx((i) => Math.max(i - 1, 0)) }
            if (e.key === 'Enter' && open && options[activeIdx]) { e.preventDefault(); pick(options[activeIdx]) }
          }}
        />
        {allowClear && value && !disabled && (
          <button type="button" className="combo-clear" aria-label="Xoá lựa chọn" onClick={clear}>
            <Icon name="x" size={14} />
          </button>
        )}
      </div>

      {open && (
        <div id={listboxId} className="combo-menu" role="listbox">
          {loading ? (
            <div className="combo-empty">Đang tìm khách hàng…</div>
          ) : options.length === 0 ? (
            <div className="combo-empty">Không tìm thấy khách hàng phù hợp.</div>
          ) : (
            options.map((opt, idx) => (
              <button
                key={opt.id}
                id={`${listboxId}-opt-${idx}`}
                type="button"
                role="option"
                aria-selected={opt.id === value}
                className={`combo-option${idx === activeIdx ? ' active' : ''}${opt.id === value ? ' selected' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onMouseDown={(e) => { e.preventDefault(); pick(opt) }}
              >
                <strong>{opt.label}</strong>
                {opt.sub && <span className="muted">{opt.sub}</span>}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

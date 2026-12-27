import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, errorMessage } from '../api/client'
import type { Employee, EntityNoteItem, Paged } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { dateTime } from '../format'
import { useApi } from '../hooks'
import { Icon } from './icons'
import { Avatar, ErrorBox, Loading } from './ui'
import { useConfirm } from './useConfirm'
import { useToast } from './useToast'

export function NotesPanel({ entityType, entityId, onChanged }: {
  entityType: 'Customer' | 'Opportunity' | 'Contract' | 'Quote'
  entityId: string
  onChanged?: () => void
}) {
  const { user, isManager } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()
  const [content, setContent] = useState('')
  const [mentioned, setMentioned] = useState<Array<{ id: string; fullName: string }>>([])
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const notes = useApi(
    (signal) => api<EntityNoteItem[]>('/api/notes', { query: { entityType, entityId }, signal }),
    [entityType, entityId],
  )
  const employees = useApi(
    (signal) => api<Paged<Employee>>('/api/employees', { query: { pageSize: 100, isActive: true }, signal }),
    [],
  )

  const empList = employees.data?.items ?? []
  const filteredMentions = mentionQuery !== null
    ? empList.filter((e) => e.fullName.toLowerCase().includes(mentionQuery.toLowerCase())).slice(0, 6)
    : []

  function handleTextChange(val: string) {
    setContent(val)
    const match = /@([^\s@]*)$/.exec(val)
    setMentionQuery(match ? match[1] : null)
    // Giữ lại các nhân viên mà @Tên vẫn còn xuất hiện trong nội dung
    setMentioned((prev) => prev.filter((m) => val.includes(`@${m.fullName}`)))
  }

  function insertMention(emp: Employee) {
    const next = content.replace(/@([^\s@]*)$/, `@${emp.fullName} `)
    setContent(next)
    setMentionQuery(null)
    setMentioned((prev) => (prev.some((m) => m.id === emp.id) ? prev : [...prev, { id: emp.id, fullName: emp.fullName }]))
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!content.trim()) return
    setSaving(true)
    setErr(null)
    try {
      const activeMentionIds = mentioned
        .filter((m) => content.includes(`@${m.fullName}`))
        .map((m) => m.id)
      await api<EntityNoteItem>('/api/notes', {
        method: 'POST',
        body: { entityType, entityId, content: content.trim(), mentionedEmployeeIds: activeMentionIds },
      })
      setContent('')
      setMentioned([])
      setMentionQuery(null)
      toast.success('Đã thêm ghi chú nội bộ.')
      notes.reload()
      onChanged?.()
    } catch (ex) {
      setErr(errorMessage(ex))
    } finally {
      setSaving(false)
    }
  }

  async function togglePin(n: EntityNoteItem) {
    try {
      await api(`/api/notes/${n.id}/pin`, { method: 'PATCH' })
      notes.reload()
    } catch (ex) {
      toast.error(errorMessage(ex))
    }
  }

  async function remove(n: EntityNoteItem) {
    const ok = await confirm({
      title: 'Xoá ghi chú',
      message: 'Bạn có chắc muốn xoá ghi chú nội bộ này?',
      confirmText: 'Xoá',
      danger: true,
    })
    if (!ok) return
    try {
      await api(`/api/notes/${n.id}`, { method: 'DELETE' })
      toast.success('Đã xoá ghi chú.')
      notes.reload()
      onChanged?.()
    } catch (ex) {
      toast.error(errorMessage(ex))
    }
  }

  return (
    <div>
      <form className="note-composer" onSubmit={(e) => void submit(e)}>
        {err && <ErrorBox message={err} />}
        <div style={{ position: 'relative' }}>
          <textarea
            rows={3}
            placeholder="Viết ghi chú trao đổi nội bộ… Gõ @ để nhắc đến đồng nghiệp"
            value={content}
            onChange={(e) => handleTextChange(e.target.value)}
          />
          {mentionQuery !== null && filteredMentions.length > 0 && (
            <div className="combo-menu" style={{ top: '100%' }}>
              {filteredMentions.map((emp) => (
                <button
                  key={emp.id}
                  type="button"
                  className="combo-option"
                  onMouseDown={(e) => { e.preventDefault(); insertMention(emp) }}
                >
                  <strong>@{emp.fullName}</strong>
                  <span className="muted">{emp.position ?? emp.email}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="inline-actions" style={{ justifyContent: 'space-between', marginTop: 8 }}>
          <span className="muted" style={{ fontSize: 12 }}>Gõ <code>@tên</code> để gửi thông báo trực tiếp cho đồng nghiệp.</span>
          <button className="btn small primary" disabled={saving || !content.trim()}>
            <Icon name="message" size={14} /> {saving ? 'Đang gửi…' : 'Thêm ghi chú'}
          </button>
        </div>
      </form>

      <div className="divider" />

      {notes.error && <ErrorBox message={notes.error} />}
      {notes.loading ? (
        <Loading />
      ) : !notes.data?.length ? (
        <div className="empty" style={{ padding: 20 }}>Chưa có ghi chú trao đổi nào.</div>
      ) : (
        <div className="note-list">
          {notes.data.map((n) => {
            const canDelete = isManager || (user?.employeeId !== null && n.authorEmployeeId === user?.employeeId)
            return (
              <div key={n.id} className={`note-card${n.isPinned ? ' pinned' : ''}`}>
                <div className="note-head">
                  <div className="cell-user">
                    <Avatar name={n.authorName} size={28} />
                    <div>
                      <strong>{n.authorName}</strong>
                      <span className="muted" style={{ marginLeft: 8, fontSize: 12 }}>{dateTime(n.createdAt)}</span>
                    </div>
                  </div>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 28, height: 28 }}
                      title={n.isPinned ? 'Bỏ ghim' : 'Ghim ghi chú'}
                      aria-label={n.isPinned ? 'Bỏ ghim ghi chú' : 'Ghim ghi chú'}
                      onClick={() => void togglePin(n)}
                    >
                      <Icon name="pin" size={14} />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        className="icon-btn"
                        style={{ width: 28, height: 28, color: 'var(--red)' }}
                        title="Xoá ghi chú"
                        aria-label="Xoá ghi chú"
                        onClick={() => void remove(n)}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    )}
                  </div>
                </div>
                <div className="note-body">{n.content}</div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

import { useRef, useState } from 'react'
import { api, downloadFile, errorMessage, uploadFile } from '../api/client'
import type { AttachmentItem } from '../api/types'
import { dateTime } from '../format'
import { useApi } from '../hooks'
import { Icon } from './icons'
import { ErrorBox, Loading } from './ui'
import { useConfirm } from './useConfirm'
import { useToast } from './useToast'

const sizeFmt1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
const sizeFmt2 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${sizeFmt1.format(bytes / 1024)} KB`
  return `${sizeFmt2.format(bytes / (1024 * 1024))} MB`
}

export function AttachmentsPanel({ entityType, entityId, category = 'Document' }: {
  entityType: 'Customer' | 'Contract' | 'Opportunity' | 'Quote'
  entityId: string
  category?: string
}) {
  const toast = useToast()
  const confirm = useConfirm()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const list = useApi(
    (signal) => api<AttachmentItem[]>('/api/attachments', { query: { entityType, entityId }, signal }),
    [entityType, entityId],
  )

  async function onFilePicked(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setErr(null)
    try {
      const fd = new FormData()
      fd.append('entityType', entityType)
      fd.append('entityId', entityId)
      fd.append('category', category)
      fd.append('file', file)
      await uploadFile<AttachmentItem>('/api/attachments', fd)
      toast.success(`Đã tải lên tệp "${file.name}".`)
      list.reload()
    } catch (e) {
      setErr(errorMessage(e))
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function remove(item: AttachmentItem) {
    const ok = await confirm({ title: 'Xoá tệp đính kèm', message: `Chuyển tệp "${item.fileName}" vào thùng rác?`, confirmText: 'Xoá', danger: true })
    if (!ok) return
    try {
      await api(`/api/attachments/${item.id}`, { method: 'DELETE' })
      toast.success('Đã xoá tệp đính kèm.')
      list.reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div>
      <div className="section-head" style={{ marginTop: 0 }}>
        <h4><Icon name="paperclip" size={15} /> Tài liệu đính kèm ({list.data?.length ?? 0})</h4>
        <div>
          <input
            ref={fileRef}
            type="file"
            style={{ display: 'none' }}
            accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.csv,.txt"
            onChange={(e) => void onFilePicked(e.target.files?.[0])}
          />
          <button type="button" className="btn small primary" disabled={uploading} onClick={() => fileRef.current?.click()}>
            <Icon name="upload" size={14} /> {uploading ? 'Đang tải lên…' : 'Đính kèm tệp'}
          </button>
        </div>
      </div>

      {err && <ErrorBox message={err} />}
      {list.error && <ErrorBox message={list.error} />}

      {list.loading ? (
        <Loading />
      ) : !list.data?.length ? (
        <div className="empty" style={{ padding: 24 }}>Chưa có tài liệu đính kèm (PDF, ảnh scan, giấy phép, bảng tính… tối đa 10 MB).</div>
      ) : (
        <div className="contact-list">
          {list.data.map((a) => (
            <div key={a.id} className="contact-card">
              <div style={{ minWidth: 0 }}>
                <strong style={{ wordBreak: 'break-word' }}>{a.fileName}</strong>
                <div className="meta">
                  <span>{formatSize(a.sizeBytes)}</span>
                  <span>{a.uploadedByName}</span>
                  <span>{dateTime(a.createdAt)}</span>
                </div>
              </div>
              <div className="inline-actions">
                <button
                  type="button"
                  className="btn small"
                  onClick={() => void downloadFile(a.downloadUrl, a.fileName).catch((e) => toast.error(errorMessage(e)))}
                >
                  <Icon name="download" size={14} /> Tải về
                </button>
                <button type="button" className="btn small danger" aria-label={`Xoá tệp ${a.fileName}`} title="Xoá tệp" onClick={() => void remove(a)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { api, downloadFile, errorMessage, uploadFile } from '../../api/client'
import type {
  CustomerRequest, CustomerStatus, CustomerType, ImportCustomersResult, LeadSource,
} from '../../api/types'
import { Icon } from '../../components/icons'
import { ErrorBox, Field, Modal, SuccessBox } from '../../components/ui'
import { useToast } from '../../components/useToast'
import { customerStatuses, customerTypeLabel, customerTypes, sources } from '../../labels'

/** Phân tích CSV chuẩn RFC 4180 (hỗ trợ ô có dấu ngoặc kép và xuống dòng nhiều hàng). */
function parseCsvLines(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, '')
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let inQ = false

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]
    if (inQ) {
      if (ch === '"' && input[i + 1] === '"') {
        cur += '"'
        i++
      } else if (ch === '"') {
        inQ = false
      } else {
        cur += ch
      }
    } else if (ch === '"') {
      inQ = true
    } else if (ch === ',') {
      row.push(cur.trim())
      cur = ''
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') i++
      row.push(cur.trim())
      if (row.some((cell) => cell.length > 0)) rows.push(row)
      row = []
      cur = ''
    } else {
      cur += ch
    }
  }
  row.push(cur.trim())
  if (row.some((cell) => cell.length > 0)) rows.push(row)
  return rows
}

function downloadSampleCsv() {
  const csv = '\uFEFFName,Type,Email,Phone,TaxCode,Industry,City,Source,Status,Address\n'
    + 'Công ty TNHH Ánh Dương,Company,contact@anhduong.vn,0905123456,0401999888,Công nghệ,Đà Nẵng,Website,Lead,123 Nguyễn Văn Linh\n'
    + 'Nguyễn Minh Khôi,Individual,khoi.nm@gmail.com,0912345678,,Bán lẻ,Hà Nội,Referral,Prospect,45 Cầu Giấy\n'
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'mau-import-khach-hang.csv'
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function CustomerImportModal({
  onClose,
  onImported,
}: {
  onClose: () => void
  onImported: () => void
}) {
  const toast = useToast()
  const [importRows, setImportRows] = useState<CustomerRequest[]>([])
  const [importResult, setImportResult] = useState<ImportCustomersResult | null>(null)
  const [importError, setImportError] = useState<string | null>(null)
  const [parsing, setParsing] = useState(false)
  const [importing, setImporting] = useState(false)

  async function onFileSelected(e: ChangeEvent<HTMLInputElement>) {
    setImportError(null)
    setImportResult(null)
    const file = e.target.files?.[0]
    if (!file) return

    if (file.name.toLowerCase().endsWith('.xlsx')) {
      setParsing(true)
      try {
        const fd = new FormData()
        fd.append('file', file)
        const parsed = await uploadFile<CustomerRequest[]>('/api/customers/parse-excel', fd)
        setImportRows(parsed)
      } catch (err) {
        setImportError(errorMessage(err))
        setImportRows([])
      } finally {
        setParsing(false)
      }
      return
    }

    const reader = new FileReader()
    reader.onload = () => {
      try {
        const rows = parseCsvLines(String(reader.result ?? ''))
        if (rows.length < 2) {
          setImportError('File CSV cần có dòng tiêu đề và ít nhất 1 dòng dữ liệu.')
          setImportRows([])
          return
        }
        const headers = rows[0].map((h) => h.toLowerCase())
        const idx = (names: string[]) => headers.findIndex((h) => names.includes(h))
        const iName = idx(['name', 'ten', 'tenkhachhang', 'tên'])
        if (iName < 0) {
          setImportError('Không tìm thấy cột "Name" trong dòng tiêu đề CSV.')
          setImportRows([])
          return
        }
        const get = (r: string[], i: number) => (i >= 0 ? r[i] ?? '' : '')
        const iType = idx(['type', 'loai'])
        const iEmail = idx(['email'])
        const iPhone = idx(['phone', 'sdt', 'sodienthoai'])
        const iTax = idx(['taxcode', 'masothue'])
        const iInd = idx(['industry', 'nganhnghe'])
        const iCity = idx(['city', 'thanhpho'])
        const iSrc = idx(['source', 'nguon'])
        const iSt = idx(['status', 'trangthai'])
        const iAddr = idx(['address', 'diachi'])

        const parsed: CustomerRequest[] = rows.slice(1).map((r) => {
          const rawType = get(r, iType)
          const rawSrc = get(r, iSrc)
          const rawSt = get(r, iSt)
          return {
            name: get(r, iName),
            type: (customerTypes.includes(rawType as CustomerType) ? rawType : 'Company') as CustomerType,
            email: get(r, iEmail) || undefined,
            phone: get(r, iPhone) || undefined,
            taxCode: get(r, iTax) || undefined,
            industry: get(r, iInd) || undefined,
            city: get(r, iCity) || undefined,
            source: (sources.includes(rawSrc as LeadSource) ? rawSrc : 'Other') as LeadSource,
            status: (customerStatuses.includes(rawSt as CustomerStatus) ? rawSt : 'Lead') as CustomerStatus,
            address: get(r, iAddr) || undefined,
          }
        })
        setImportRows(parsed)
      } catch {
        setImportError('Không đọc được nội dung file CSV.')
      }
    }
    reader.readAsText(file, 'utf-8')
  }

  async function submitImport() {
    if (importRows.length === 0) return
    setImporting(true)
    setImportError(null)
    try {
      const res = await api<ImportCustomersResult>('/api/customers/import', {
        method: 'POST',
        body: { items: importRows },
      })
      setImportResult(res)
      if (res.imported > 0) {
        toast.success(`Đã nhập ${res.imported} khách hàng mới.`)
        setImportRows([])
        onImported()
      }
    } catch (err) {
      setImportError(errorMessage(err))
    } finally {
      setImporting(false)
    }
  }

  return (
    <Modal wide title="Nhập khách hàng từ Excel / CSV" subtitle="Hỗ trợ file .xlsx (không lỗi font) và .csv tối đa 500 dòng; kiểm tra trùng Email / MST trên SQL" onClose={onClose}>
      <div className="status-bar">
        <span className="muted">Chưa có file mẫu? Tải về và điền dữ liệu theo cột chuẩn.</span>
        <div className="inline-actions">
          <button
            type="button"
            className="btn small primary"
            onClick={() => void downloadFile('/api/customers/import-template.xlsx', 'mau-import-khach-hang.xlsx').catch((err) => toast.error(errorMessage(err)))}
          >
            <Icon name="download" size={14} /> File mẫu Excel (.xlsx)
          </button>
          <button type="button" className="btn small" onClick={downloadSampleCsv}>
            <Icon name="download" size={14} /> File mẫu CSV
          </button>
        </div>
      </div>

      {importError && <ErrorBox message={importError} />}
      {importResult && (
        <SuccessBox message={`Hoàn tất: đã nhập ${importResult.imported} khách hàng, bỏ qua ${importResult.skipped} dòng.`} />
      )}

      <Field label="Chọn file Excel (.xlsx) hoặc CSV (UTF-8)">
        <input
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          style={{ paddingTop: 9 }}
          disabled={parsing}
          onChange={(e) => void onFileSelected(e)}
        />
      </Field>
      {parsing && <p className="muted" style={{ marginTop: 8 }}>Đang đọc dữ liệu từ file Excel…</p>}

      {importRows.length > 0 && (
        <>
          <div className="section-head"><h4>Xem trước ({importRows.length} dòng)</h4></div>
          <div className="items-box">
            <div className="table-scroll">
              <table>
                <thead><tr><th>Tên khách hàng</th><th>Loại</th><th>Email</th><th>SĐT</th><th>Ngành</th><th>Thành phố</th></tr></thead>
                <tbody>
                  {importRows.slice(0, 8).map((r, i) => (
                    <tr key={i}>
                      <td><strong>{r.name || '—'}</strong></td>
                      <td>{customerTypeLabel[r.type]}</td>
                      <td>{r.email ?? '—'}</td>
                      <td>{r.phone ?? '—'}</td>
                      <td>{r.industry ?? '—'}</td>
                      <td>{r.city ?? '—'}</td>
                    </tr>
                  ))}
                  {importRows.length > 8 && <tr><td colSpan={6} className="muted center">… và {importRows.length - 8} dòng khác</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {importResult && importResult.errors.length > 0 && (
        <div style={{ marginTop: 14 }}>
          <strong className="down">Chi tiết dòng bị bỏ qua:</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13 }}>
            {importResult.errors.slice(0, 10).map((err, i) => <li key={i} className="muted">{err}</li>)}
          </ul>
        </div>
      )}

      <div className="modal-foot">
        <button type="button" className="btn" onClick={onClose}>Đóng</button>
        <button type="button" className="btn primary" disabled={importing || importRows.length === 0} onClick={() => void submitImport()}>
          {importing ? 'Đang nhập…' : `Nhập ${importRows.length} khách hàng`}
        </button>
      </div>
    </Modal>
  )
}

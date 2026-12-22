const vnd = new Intl.NumberFormat('vi-VN')
const dec1 = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
const VN_TZ = 'Asia/Ho_Chi_Minh'

export const money = (n: number): string => `${vnd.format(Math.round(n))} ₫`

export const num = (n: number): string => dec1.format(n)

export const percent = (n: number): string => `${dec1.format(n)}%`

export const signedPercent = (n: number): string => {
  const prefix = n > 0 ? '+' : n < 0 ? '-' : ''
  return `${prefix}${dec1.format(Math.abs(n))}%`
}

export function compact(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${dec1.format(n / 1e9)} tỷ`
  if (abs >= 1e6) return `${dec1.format(n / 1e6)} tr`
  return vnd.format(Math.round(n))
}

export const date = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleDateString('vi-VN', { timeZone: VN_TZ }) : '—'

export const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: VN_TZ })

/** Giá trị cho <input type="datetime-local"> theo giờ máy. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Giá trị cho <input type="date"> theo ngày giờ Việt Nam (UTC+7). */
export function toDateInput(v: Date | string | null | undefined): string {
  if (!v) return ''
  const d = typeof v === 'string' ? new Date(v) : v
  if (Number.isNaN(d.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const y = parts.find((p) => p.type === 'year')?.value ?? ''
  const m = parts.find((p) => p.type === 'month')?.value ?? ''
  const day = parts.find((p) => p.type === 'day')?.value ?? ''
  return `${y}-${m}-${day}`
}

/** Chuyển ngày yyyy-MM-dd từ <input type="date"> sang ISO UTC ứng với 00:00 giờ Việt Nam (UTC+7). */
export function toDateOnlyIso(yyyyMmDd: string): string {
  return new Date(`${yyyyMmDd}T00:00:00+07:00`).toISOString()
}

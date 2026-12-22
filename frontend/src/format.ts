const vnd = new Intl.NumberFormat('vi-VN')

export const money = (n: number): string => `${vnd.format(Math.round(n))} ₫`

export function compact(n: number): string {
  const abs = Math.abs(n)
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1).replace('.0', '')} tỷ`
  if (abs >= 1e6) return `${Math.round(n / 1e6)} tr`
  return vnd.format(n)
}

export const date = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleDateString('vi-VN') : '—')

export const dateTime = (iso: string): string =>
  new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

/** Giá trị cho <input type="datetime-local"> theo giờ máy. */
export function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** Giá trị cho <input type="date"> theo giờ máy. */
export function toDateInput(v: Date | string | null | undefined): string {
  if (!v) return ''
  const d = typeof v === 'string' ? new Date(v) : v
  if (Number.isNaN(d.getTime())) return ''
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

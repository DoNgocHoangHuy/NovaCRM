import type { AuthResponse, UserInfo } from './types'

const RAW_BASE = import.meta.env.VITE_API_URL as string | undefined
const BASE = RAW_BASE !== undefined ? RAW_BASE : 'http://localhost:5273'

/**
 * Bảo mật XSS:
 * - RefreshToken CHỈ nằm trong HttpOnly + Secure + SameSite=Strict Cookie do backend cấp.
 * - AccessToken CHỈ giữ trong bộ nhớ RAM (không lưu localStorage).
 */
let memSession: { accessToken: string; accessTokenExpiresAt: string; user: UserInfo } | null = null

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function apiBaseUrl(): string {
  return BASE || window.location.origin
}

export function getAccessToken(): string | null {
  return memSession?.accessToken ?? null
}

export const session = {
  get() {
    return memSession
  },
  set(s: AuthResponse) {
    memSession = {
      accessToken: s.accessToken,
      accessTokenExpiresAt: s.accessTokenExpiresAt,
      user: s.user,
    }
    // Dọn dẹp key localStorage cũ nếu tồn tại từ phiên bản trước
    try { localStorage.removeItem('novacrm.session') } catch { /* ignore */ }
  },
  setUser(user: UserInfo) {
    if (memSession) memSession = { ...memSession, user }
  },
  clear() {
    memSession = null
    try { localStorage.removeItem('novacrm.session') } catch { /* ignore */ }
  },
}

let onUnauthorized: () => void = () => {}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn
}

type Query = Record<string, string | number | boolean | null | undefined>
type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  query?: Query
  anonymous?: boolean
  signal?: AbortSignal
}

function buildUrl(path: string, query?: Query): string {
  const url = new URL(path, apiBaseUrl())
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
    }
  }
  return url.toString()
}

function send(path: string, opt: Options, token: string | null): Promise<Response> {
  const headers: Record<string, string> = {}
  if (opt.body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  return fetch(buildUrl(path, opt.query), {
    method: opt.method ?? 'GET',
    headers,
    body: opt.body !== undefined ? JSON.stringify(opt.body) : undefined,
    credentials: 'include',
    signal: opt.signal,
  })
}

async function doRefresh(): Promise<boolean> {
  try {
    const res = await fetch(buildUrl('/api/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
      credentials: 'include',
    })
    if (!res.ok) return false
    session.set((await res.json()) as AuthResponse)
    return true
  } catch {
    return false
  }
}

// Nhiều request cùng hết hạn token chỉ gọi refresh một lần.
let refreshing: Promise<boolean> | null = null
export function refreshSession(): Promise<boolean> {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null })
  return refreshing
}

async function toError(res: Response): Promise<ApiError> {
  let message = `Lỗi ${res.status}`
  if (res.status === 429) message = 'Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.'
  if (res.status === 409) message = 'Dữ liệu đã bị thay đổi bởi người khác hoặc bị xung đột. Vui lòng tải lại.'
  try {
    const p = (await res.json()) as { detail?: string; title?: string; errors?: Record<string, string[]> }
    const fieldErrors = p.errors ? Object.values(p.errors).flat().filter(Boolean) : []
    if (fieldErrors.length > 0) message = fieldErrors.join(' ')
    else message = p.detail ?? p.title ?? message
  } catch {
    /* phản hồi không phải JSON */
  }
  return new ApiError(res.status, message)
}

export async function api<T = void>(path: string, opt: Options = {}): Promise<T> {
  const token = opt.anonymous ? null : getAccessToken()
  let res = await send(path, opt, token)

  if (res.status === 401 && !opt.anonymous) {
    if (await refreshSession()) {
      res = await send(path, opt, getAccessToken())
    } else {
      session.clear()
      onUnauthorized()
    }
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Tải lên file multipart/form-data (tài liệu đính kèm, ảnh đại diện). */
export async function uploadFile<T = void>(path: string, formData: FormData, signal?: AbortSignal): Promise<T> {
  const sendForm = (token: string | null) =>
    fetch(buildUrl(path), {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
      credentials: 'include',
      signal,
    })

  let res = await sendForm(getAccessToken())
  if (res.status === 401) {
    if (await refreshSession()) {
      res = await sendForm(getAccessToken())
    } else {
      session.clear()
      onUnauthorized()
    }
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Tải file nhị phân (CSV/PDF/Attachment) kèm xác thực JWT và tự làm mới token nếu 401. */
export async function downloadFile(path: string, fallbackName: string, query?: Query): Promise<void> {
  let res = await send(path, { method: 'GET', query }, getAccessToken())
  if (res.status === 401) {
    if (await refreshSession()) {
      res = await send(path, { method: 'GET', query }, getAccessToken())
    } else {
      session.clear()
      onUnauthorized()
    }
  }
  if (!res.ok) throw await toError(res)

  const disp = res.headers.get('content-disposition') ?? ''
  const utf8Match = /filename\*\s*=\s*UTF-8''([^;\r\n]+)/i.exec(disp)
  const asciiMatch = /filename\s*=\s*"?([^";\r\n]+)"?/i.exec(disp)
  let fileName = fallbackName
  if (utf8Match?.[1]) {
    try {
      fileName = decodeURIComponent(utf8Match[1].trim())
    } catch {
      fileName = utf8Match[1].trim()
    }
  } else if (asciiMatch?.[1]) {
    fileName = asciiMatch[1].trim()
  }

  const blob = await res.blob()
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function isAbortError(e: unknown): boolean {
  return e instanceof DOMException && e.name === 'AbortError'
}

export function errorMessage(e: unknown): string {
  if (e instanceof ApiError) return e.message
  if (e instanceof TypeError) return 'Không kết nối được máy chủ. Hãy kiểm tra backend đang chạy.'
  return e instanceof Error ? e.message : 'Đã xảy ra lỗi.'
}

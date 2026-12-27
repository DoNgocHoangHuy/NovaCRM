import type { AuthResponse, UserInfo } from './types'

const RAW_BASE = import.meta.env.VITE_API_URL as string | undefined
const BASE = RAW_BASE !== undefined ? RAW_BASE : 'http://localhost:5273'

/**
 * Bảo mật XSS:
 * - RefreshToken CHỈ nằm trong HttpOnly + Secure + SameSite=Strict Cookie do backend cấp.
 * - AccessToken CHỈ giữ trong bộ nhớ RAM (không lưu localStorage).
 */
let memSession: { accessToken: string; accessTokenExpiresAt: string; user: UserInfo } | null = null
let lastRefreshAt = 0

type AuthBroadcastMsg =
  | { type: 'session'; auth: AuthResponse; ts: number }
  | { type: 'logout' }

const authChannel: BroadcastChannel | null =
  typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('novacrm-auth') : null

let onSessionSync: ((user: UserInfo | null) => void) | null = null
export function setSessionSyncHandler(fn: ((user: UserInfo | null) => void) | null) {
  onSessionSync = fn
}

if (authChannel) {
  authChannel.onmessage = (e: MessageEvent<AuthBroadcastMsg>) => {
    const msg = e.data
    if (!msg) return
    if (msg.type === 'session' && msg.auth?.accessToken) {
      memSession = {
        accessToken: msg.auth.accessToken,
        accessTokenExpiresAt: msg.auth.accessTokenExpiresAt,
        user: msg.auth.user,
      }
      lastRefreshAt = msg.ts || Date.now()
      onSessionSync?.(msg.auth.user)
    } else if (msg.type === 'logout') {
      memSession = null
      lastRefreshAt = 0
      onSessionSync?.(null)
    }
  }
}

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
  set(s: AuthResponse, broadcast = true) {
    memSession = {
      accessToken: s.accessToken,
      accessTokenExpiresAt: s.accessTokenExpiresAt,
      user: s.user,
    }
    lastRefreshAt = Date.now()
    if (broadcast) {
      try { authChannel?.postMessage({ type: 'session', auth: s, ts: lastRefreshAt } satisfies AuthBroadcastMsg) } catch { /* ignore */ }
    }
    // Dọn dẹp key localStorage cũ nếu tồn tại từ phiên bản trước
    try { localStorage.removeItem('novacrm.session') } catch { /* ignore */ }
  },
  setUser(user: UserInfo) {
    if (memSession) memSession = { ...memSession, user }
  },
  clear(broadcast = false) {
    memSession = null
    lastRefreshAt = 0
    if (broadcast) {
      try { authChannel?.postMessage({ type: 'logout' } satisfies AuthBroadcastMsg) } catch { /* ignore */ }
    }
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

type RefreshOutcome = 'ok' | 'unauthenticated' | 'transient'

async function withCrossTabRefreshLock<T>(fn: () => Promise<T>): Promise<T> {
  const nav = typeof navigator !== 'undefined' ? navigator : undefined
  if (nav && 'locks' in nav && typeof nav.locks?.request === 'function') {
    return nav.locks.request('novacrm-auth-refresh', fn)
  }
  return fn()
}

async function doRefresh(staleToken: string | null): Promise<RefreshOutcome> {
  return withCrossTabRefreshLock(async () => {
    // Nếu một tab khác vừa xoay vòng token xong trong vài giây qua (đồng bộ qua BroadcastChannel), dùng luôn token mới
    if (memSession && memSession.accessToken !== staleToken && Date.now() - lastRefreshAt < 10_000) {
      return 'ok'
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(buildUrl('/api/auth/refresh'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
          credentials: 'include',
        })
        if (res.ok) {
          session.set((await res.json()) as AuthResponse)
          return 'ok'
        }
        // 409 Conflict trong cửa sổ ân hạn đa tab → đợi cookie mới cập nhật rồi thử lại 1 lần
        if (res.status === 409 && attempt === 0) {
          await new Promise((r) => setTimeout(r, 180))
          continue
        }
        // Chỉ đăng xuất khi server xác nhận phiên thực sự hết hạn / bị thu hồi (401/403).
        // Lỗi tạm thời (429 rate-limit, 5xx, mất mạng) KHÔNG đá người dùng về /login.
        if (res.status === 401 || res.status === 403) return 'unauthenticated'
        return 'transient'
      } catch {
        return 'transient'
      }
    }
    return 'transient'
  })
}

// Nhiều request cùng hết hạn token trong 1 tab chỉ gọi refresh một lần.
let refreshing: Promise<RefreshOutcome> | null = null
function refreshSessionDetailed(staleToken: string | null = getAccessToken()): Promise<RefreshOutcome> {
  if (!refreshing) refreshing = doRefresh(staleToken).finally(() => { refreshing = null })
  return refreshing
}

export async function refreshSession(): Promise<boolean> {
  return (await refreshSessionDetailed()) === 'ok'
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
    const outcome = await refreshSessionDetailed(token)
    if (outcome === 'ok') {
      res = await send(path, opt, getAccessToken())
    } else if (outcome === 'unauthenticated') {
      session.clear()
      onUnauthorized()
    } else {
      throw new ApiError(503, 'Không thể làm mới phiên tạm thời (mạng chậm hoặc quá tải). Vui lòng thử lại.')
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

  const token = getAccessToken()
  let res = await sendForm(token)
  if (res.status === 401) {
    const outcome = await refreshSessionDetailed(token)
    if (outcome === 'ok') {
      res = await sendForm(getAccessToken())
    } else if (outcome === 'unauthenticated') {
      session.clear()
      onUnauthorized()
    } else {
      throw new ApiError(503, 'Không thể làm mới phiên tạm thời (mạng chậm hoặc quá tải). Vui lòng thử lại.')
    }
  }
  if (!res.ok) throw await toError(res)
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** Tải file nhị phân (CSV/PDF/Attachment) kèm xác thực JWT và tự làm mới token nếu 401. */
export async function downloadFile(path: string, fallbackName: string, query?: Query): Promise<void> {
  const token = getAccessToken()
  let res = await send(path, { method: 'GET', query }, token)
  if (res.status === 401) {
    const outcome = await refreshSessionDetailed(token)
    if (outcome === 'ok') {
      res = await send(path, { method: 'GET', query }, getAccessToken())
    } else if (outcome === 'unauthenticated') {
      session.clear()
      onUnauthorized()
    } else {
      throw new ApiError(503, 'Không thể làm mới phiên tạm thời (mạng chậm hoặc quá tải). Vui lòng thử lại.')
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

import { Suspense, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { api, errorMessage, isAbortError, uploadFile } from '../api/client'
import type { AuthResponse, NotificationSummary, SearchHit } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { dateTime } from '../format'
import { useApi } from '../hooks'
import { roleLabel } from '../labels'
import { restartRealtime, startRealtime, stopRealtime, subscribeRealtime } from '../realtime/hub'
import { BrandMark, Icon } from './icons'
import type { IconName } from './icons'
import { TwoFactorPanel } from './TwoFactorPanel'
import { Avatar, Badge, ErrorBox, Field, Loading, Modal, SuccessBox } from './ui'
import { useToast } from './useToast'

type NavItem = { to: string; label: string; icon: IconName; end?: boolean; managerOnly?: boolean }
type NavGroup = { label: string; items: NavItem[] }

const navGroups: NavGroup[] = [
  {
    label: 'Kinh doanh',
    items: [
      { to: '/', label: 'Tổng quan', icon: 'dashboard', end: true },
      { to: '/customers', label: 'Khách hàng', icon: 'users' },
      { to: '/pipeline', label: 'Cơ hội bán hàng', icon: 'trending' },
      { to: '/quotes', label: 'Báo giá', icon: 'file' },
      { to: '/contracts', label: 'Hợp đồng', icon: 'briefcase' },
    ],
  },
  {
    label: 'Vận hành & Phân tích',
    items: [
      { to: '/activities', label: 'Lịch chăm sóc', icon: 'calendar' },
      { to: '/products', label: 'Sản phẩm', icon: 'package' },
      { to: '/kpi', label: 'KPI nhân viên', icon: 'award' },
      { to: '/reports', label: 'Báo cáo & Thống kê', icon: 'barChart' },
    ],
  },
  {
    label: 'Quản trị',
    items: [
      { to: '/employees', label: 'Nhân viên', icon: 'shield' },
      { to: '/audit-logs', label: 'Nhật ký hệ thống', icon: 'history', managerOnly: true },
      { to: '/recycle-bin', label: 'Thùng rác', icon: 'trash', managerOnly: true },
    ],
  },
]

const hitTypeLabel: Record<SearchHit['type'], string> = {
  Customer: 'Khách hàng',
  Opportunity: 'Cơ hội',
  Quote: 'Báo giá',
  Contract: 'Hợp đồng',
  Product: 'Sản phẩm',
}

export default function Layout() {
  const { user, isManager, logout, refreshProfile, applySession } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const visibleGroups = navGroups
    .map((g) => ({ ...g, items: g.items.filter((n) => !n.managerOnly || isManager) }))
    .filter((g) => g.items.length > 0)
  const allVisible = visibleGroups.flatMap((g) => g.items)
  const current = allVisible.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to)))

  const [today] = useState(() =>
    new Date().toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
  )

  // Sidebar collapse (desktop), mobile drawer & Theme
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('novacrm.sidebar') === '1')
  const [mobileOpen, setMobileOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  )

  useEffect(() => {
    setMobileOpen(false)
  }, [pathname])

  function toggleSidebar() {
    if (window.innerWidth <= 1040) {
      setMobileOpen((v) => !v)
      return
    }
    setCollapsed((v) => {
      const next = !v
      localStorage.setItem('novacrm.sidebar', next ? '1' : '0')
      return next
    })
  }

  function toggleTheme() {
    setTheme((t) => {
      const next = t === 'light' ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
      localStorage.setItem('novacrm.theme', next)
      return next
    })
  }

  // Notifications + SignalR Real-time + trạng thái đã đọc phía client
  const notifications = useApi((signal) => api<NotificationSummary>('/api/notifications', { signal }), [pathname])
  const [bellOpen, setBellOpen] = useState(false)
  const bellRef = useRef<HTMLDivElement | null>(null)
  const readStorageKey = user ? `novacrm.readNotifs.${user.id}` : 'novacrm.readNotifs'
  const [readNotifIds, setReadNotifIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(readStorageKey)
      return raw ? (JSON.parse(raw) as string[]) : []
    } catch {
      return []
    }
  })

  function markNotifRead(ids: string[]) {
    setReadNotifIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids])).slice(-200)
      try { localStorage.setItem(readStorageKey, JSON.stringify(merged)) } catch { /* ignore */ }
      return merged
    })
  }

  useEffect(() => {
    void startRealtime()
    const unsubNotif = subscribeRealtime('NotificationUpdated', () => {
      notifications.reload()
    })
    const unsubQuote = subscribeRealtime('QuoteApprovalRequested', (p) => {
      notifications.reload()
      const data = p as { code?: string; customer?: string } | null
      toast.info(`Báo giá ${data?.code ?? ''} (${data?.customer ?? ''}) đang chờ phê duyệt.`)
    })
    const unsubRevoked = subscribeRealtime('SessionRevoked', () => {
      toast.error('Phiên đăng nhập đã bị thu hồi do tài khoản bị thay đổi quyền hoặc tạm khoá.')
      void logout()
    })
    return () => {
      unsubNotif()
      unsubQuote()
      unsubRevoked()
      void stopRealtime()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [])

  // Global search (Ctrl+K) với AbortController + Debounce
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => {
          if (!v) { setSearchTerm(''); setHits([]); setSearching(false) }
          return !v
        })
      }
      if (e.key === 'Escape') {
        setMobileOpen(false)
        setBellOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    const q = searchTerm.trim()
    if (!searchOpen || q.length < 2) {
      setHits([])
      setSearching(false)
      return
    }
    const controller = new AbortController()
    const t = window.setTimeout(() => {
      setSearching(true)
      api<SearchHit[]>('/api/search', { query: { q }, signal: controller.signal })
        .then((res) => { if (!controller.signal.aborted) setHits(res) })
        .catch((e: unknown) => { if (!isAbortError(e) && !controller.signal.aborted) setHits([]) })
        .finally(() => { if (!controller.signal.aborted) setSearching(false) })
    }, 220)
    return () => {
      controller.abort()
      window.clearTimeout(t)
      setSearching(false)
    }
  }, [searchOpen, searchTerm])

  // Account, Avatar upload & Change Password modal
  const [accountOpen, setAccountOpen] = useState(false)
  const [pwd, setPwd] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' })
  const [pwdError, setPwdError] = useState<string | null>(null)
  const [pwdOk, setPwdOk] = useState<string | null>(null)
  const [savingPwd, setSavingPwd] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const avatarInputRef = useRef<HTMLInputElement | null>(null)

  function openAccount() {
    setPwd({ currentPassword: '', newPassword: '', confirmPassword: '' })
    setPwdError(null)
    setPwdOk(null)
    setAccountOpen(true)
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file) return
    setUploadingAvatar(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      await uploadFile('/api/attachments/avatar', fd)
      await refreshProfile()
      toast.success('Đã cập nhật ảnh đại diện.')
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setUploadingAvatar(false)
      if (avatarInputRef.current) avatarInputRef.current.value = ''
    }
  }

  async function submitPassword(e: FormEvent) {
    e.preventDefault()
    setPwdError(null)
    setPwdOk(null)
    if (pwd.newPassword.length < 8) {
      setPwdError('Mật khẩu mới cần ít nhất 8 ký tự.')
      return
    }
    if (pwd.newPassword !== pwd.confirmPassword) {
      setPwdError('Mật khẩu xác nhận không khớp.')
      return
    }
    setSavingPwd(true)
    try {
      const fresh = await api<AuthResponse>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: pwd.currentPassword, newPassword: pwd.newPassword },
      })
      if (fresh?.accessToken) {
        applySession?.(fresh)
        void restartRealtime()
      }
      setPwd({ currentPassword: '', newPassword: '', confirmPassword: '' })
      setPwdOk('Đổi mật khẩu thành công. Các phiên đăng nhập ở thiết bị khác đã được thu hồi.')
      toast.success('Đã cập nhật mật khẩu thành công.')
    } catch (err) {
      setPwdError(errorMessage(err))
    } finally {
      setSavingPwd(false)
    }
  }

  const allNotifs = notifications.data?.items ?? []
  const unreadNotifs = allNotifs.filter((n) => !readNotifIds.includes(n.id))
  const notifCount = unreadNotifs.length
  const hasUrgent = unreadNotifs.some((n) => n.severity === 'danger')

  return (
    <div className="shell">
      {mobileOpen && <div className="mobile-backdrop" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <aside className={`sidebar${collapsed ? ' collapsed' : ''}${mobileOpen ? ' mobile-open' : ''}`}>
        <div className="brand">
          <BrandMark />
          <div className="brand-meta">
            <span className="brand-text">NovaCRM</span>
            <span className="brand-sub">Quản trị bán hàng</span>
          </div>
          {mobileOpen && (
            <button type="button" className="icon-btn mobile-close-btn" onClick={() => setMobileOpen(false)} aria-label="Đóng menu">
              <Icon name="x" size={16} />
            </button>
          )}
        </div>
        <nav>
          {visibleGroups.map((g) => (
            <div key={g.label} className="nav-group">
              <div className="nav-group-label">{g.label}</div>
              {g.items.map((n) => (
                <NavLink key={n.to} to={n.to} end={n.end} title={n.label} className={({ isActive }) => (isActive ? 'nav-item active' : 'nav-item')}>
                  <Icon name={n.icon} size={16} />
                  <span className="nav-label">{n.label}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button type="button" className="nav-item logout" onClick={() => void logout()} title="Đăng xuất">
            <Icon name="logout" size={16} /><span className="nav-label">Đăng xuất</span>
          </button>
        </div>
      </aside>

      <div className="main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-btn"
              onClick={toggleSidebar}
              aria-expanded={!collapsed}
              title={collapsed ? 'Mở rộng menu' : 'Thu gọn menu'}
              aria-label="Chuyển đổi menu"
            >
              <Icon name="panelLeft" size={18} />
            </button>
            <div className="topbar-title-wrap">
              <span className="topbar-title">{current?.label ?? 'NovaCRM'}</span>
              <span className="topbar-date">{today}</span>
            </div>
          </div>

          <div className="topbar-right">
            <button type="button" className="cmd-trigger" onClick={() => { setSearchTerm(''); setHits([]); setSearchOpen(true) }}>
              <Icon name="search" size={16} />
              <span>Tìm kiếm</span>
              <kbd>Ctrl K</kbd>
            </button>

            <button
              type="button"
              className="icon-btn"
              onClick={toggleTheme}
              title={theme === 'dark' ? 'Chuyển giao diện Sáng' : 'Chuyển giao diện Tối'}
              aria-label="Đổi giao diện Sáng/Tối"
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
            </button>

            <div className="bell-wrap" ref={bellRef}>
              <button
                type="button"
                className="icon-btn bell-btn"
                aria-label="Thông báo"
                aria-haspopup="true"
                aria-expanded={bellOpen}
                onClick={() => {
                  const opening = !bellOpen
                  setBellOpen(opening)
                  if (opening) notifications.reload()
                }}
              >
                <Icon name="bell" size={16} />
                {notifCount > 0 && <span className={`bell-badge${hasUrgent ? ' urgent' : ''}`}>{notifCount > 99 ? '99+' : notifCount}</span>}
              </button>

              {bellOpen && (
                <div className="popover">
                  <div className="popover-head">
                    <strong>Nhắc việc &amp; Cảnh báo</strong>
                    <div className="inline-actions" style={{ gap: 8 }}>
                      {unreadNotifs.length > 0 && (
                        <button
                          type="button"
                          className="filter-clear-all"
                          onClick={() => markNotifRead(unreadNotifs.map((n) => n.id))}
                        >
                          Đã đọc hết
                        </button>
                      )}
                      <span className="muted num">{notifCount}</span>
                    </div>
                  </div>
                  <div className="popover-body">
                    {allNotifs.length ? (
                      allNotifs.map((n) => {
                        const isRead = readNotifIds.includes(n.id)
                        return (
                          <button
                            key={n.id}
                            type="button"
                            className={`notif-item ${n.severity}`}
                            style={isRead ? { opacity: 0.62 } : undefined}
                            onClick={() => {
                              markNotifRead([n.id])
                              setBellOpen(false)
                              navigate(n.link)
                            }}
                          >
                            <div className="notif-title">{n.title}</div>
                            <div className="notif-sub">{n.subtitle}, <span className="num">{dateTime(n.date)}</span></div>
                          </button>
                        )
                      })
                    ) : (
                      <div className="empty" style={{ padding: '24px 16px' }}>Không có cảnh báo</div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <button type="button" className="user-chip" onClick={openAccount} title="Thông tin tài khoản & đổi mật khẩu">
              <div className="user-text">
                <strong>{user?.fullName}</strong>
                <span>{user?.roles.map((r) => roleLabel[r] ?? r).join(', ')}</span>
              </div>
              <Avatar name={user?.fullName ?? '?'} size={32} avatarUrl={user?.avatarUrl} />
            </button>
          </div>
        </header>
        <main className="content" key={pathname}>
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {searchOpen && (
        <Modal variant="dialog" wide title="Tìm kiếm toàn hệ thống" subtitle="Mở trực tiếp hồ sơ Khách hàng, Cơ hội, Báo giá, Hợp đồng hoặc Sản phẩm" onClose={() => setSearchOpen(false)}>
          <div className="search" style={{ maxWidth: '100%', marginBottom: 16 }}>
            <Icon name="search" size={16} />
            <input
              autoFocus
              placeholder="Nhập mã, tên khách hàng hoặc tiêu đề"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          {searchTerm.trim().length < 2 ? (
            <div className="muted" style={{ padding: '12px 4px' }}>Nhập tối thiểu 2 ký tự để tìm kiếm trên toàn hệ thống</div>
          ) : searching ? (
            <div className="muted" style={{ padding: '16px 4px' }}>Đang tìm kiếm…</div>
          ) : hits.length === 0 ? (
            <div className="muted" style={{ padding: '16px 4px' }}>Không tìm thấy kết quả phù hợp</div>
          ) : (
            <div className="hit-list">
              {hits.map((h) => (
                <button
                  key={`${h.type}-${h.id}`}
                  type="button"
                  className="hit-item"
                  onClick={() => { setSearchOpen(false); navigate(h.route) }}
                >
                  <div>
                    <strong>{h.title}</strong>
                    <div className="muted" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2 }}>
                      <span className="code">{h.code}</span>
                      {h.subtitle && <span>{h.subtitle}</span>}
                    </div>
                  </div>
                  <Badge value={h.type === 'Customer' ? 'Prospect' : h.type === 'Contract' ? 'Active' : 'Proposal'} label={hitTypeLabel[h.type]} />
                </button>
              ))}
            </div>
          )}
        </Modal>
      )}

      {accountOpen && user && (
        <Modal variant="dialog" title="Tài khoản của tôi" subtitle={user.email} onClose={() => setAccountOpen(false)}>
          <div className="status-bar">
            <div className="cell-user">
              <Avatar name={user.fullName} size={44} avatarUrl={user.avatarUrl} />
              <div>
                <strong>{user.fullName}</strong>
                <div className="muted">{user.email}</div>
              </div>
            </div>
            <div className="inline-actions">
              <input
                ref={avatarInputRef}
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                style={{ display: 'none' }}
                onChange={(e) => void uploadAvatar(e.target.files?.[0])}
              />
              {user.employeeId && (
                <button type="button" className="btn small" disabled={uploadingAvatar} onClick={() => avatarInputRef.current?.click()}>
                  <Icon name="upload" size={14} /> {uploadingAvatar ? 'Đang tải…' : 'Đổi ảnh'}
                </button>
              )}
              {user.roles.map((r) => <Badge key={r} value={r} label={roleLabel[r] ?? r} />)}
            </div>
          </div>

          <div className="section-head" style={{ marginTop: 6 }}>
            <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}><Icon name="key" size={16} /> Đổi mật khẩu</h4>
          </div>

          <form onSubmit={(e) => void submitPassword(e)}>
            {pwdError && <ErrorBox message={pwdError} />}
            {pwdOk && <SuccessBox message={pwdOk} />}
            <div className="form-grid">
              <div className="span2">
                <Field label="Mật khẩu hiện tại *">
                  <input type="password" required value={pwd.currentPassword}
                    onChange={(e) => setPwd({ ...pwd, currentPassword: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Mật khẩu mới * (≥ 8 ký tự, gồm chữ hoa, thường, số)">
                  <input type="password" required minLength={8} value={pwd.newPassword}
                    onChange={(e) => setPwd({ ...pwd, newPassword: e.target.value })} />
                </Field>
              </div>
              <div className="span2">
                <Field label="Xác nhận mật khẩu mới *">
                  <input type="password" required minLength={8} value={pwd.confirmPassword}
                    onChange={(e) => setPwd({ ...pwd, confirmPassword: e.target.value })} />
                </Field>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setAccountOpen(false)}>Đóng</button>
              <button className="btn primary" disabled={savingPwd}>{savingPwd ? 'Đang lưu…' : 'Cập nhật mật khẩu'}</button>
            </div>
          </form>

          {isManager && (
            <TwoFactorPanel enabled={Boolean(user.twoFactorEnabled)} onChanged={refreshProfile} />
          )}
        </Modal>
      )}
    </div>
  )
}

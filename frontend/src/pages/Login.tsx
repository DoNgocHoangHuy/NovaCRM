import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import type { ForgotPasswordResponse } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { BrandMark, Icon } from '../components/icons'
import { ErrorBox, Field, SuccessBox } from '../components/ui'
import { LoginShowcase } from './LoginArt'

type DemoAccount = { label: string; sub: string; email: string; pass: string; dot: string }

const demoAccounts: DemoAccount[] = import.meta.env.VITE_DEMO === 'true'
  ? [
      { label: 'Admin', sub: 'Toàn quyền', email: 'admin@novacrm.local', pass: 'Admin@12345', dot: '#6d28d9' },
      { label: 'Manager', sub: 'Quản lý KD', email: 'manager@novacrm.local', pass: 'Demo@12345', dot: '#1d4ed8' },
      { label: 'Sales 1', sub: 'Kinh doanh', email: 'sales1@novacrm.local', pass: 'Demo@12345', dot: '#0f766e' },
    ]
  : []

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="login">
      <LoginShowcase />

      <section className="login-form-wrap">
        <div className="login-form-inner">
          <div className="login-mobile-brand">
            <BrandMark />
            <div className="brand-meta">
              <span className="brand-text">NovaCRM</span>
              <span className="brand-sub">Quản trị quan hệ khách hàng</span>
            </div>
          </div>

          <div className="login-card">
            {children}
          </div>
        </div>
      </section>
    </div>
  )
}

export default function Login() {
  const { login, verifyTwoFactor } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const fromRaw = (location.state as { from?: string } | null)?.from
  const redirectTo = fromRaw && fromRaw.startsWith('/') && !fromRaw.startsWith('//') ? fromRaw : '/'
  const [email, setEmail] = useState(demoAccounts[0]?.email ?? '')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [twoFactorChallenge, setTwoFactorChallenge] = useState<string | null>(null)
  const [otpCode, setOtpCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function doLogin(targetEmail: string, targetPassword: string) {
    setBusy(true)
    setError(null)
    try {
      const outcome = await login(targetEmail, targetPassword)
      if (outcome?.requiresTwoFactor && outcome.challengeToken) {
        setTwoFactorChallenge(outcome.challengeToken)
        setOtpCode('')
        return
      }
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitTwoFactor(e: FormEvent) {
    e.preventDefault()
    if (!twoFactorChallenge || !verifyTwoFactor) return
    setBusy(true)
    setError(null)
    try {
      await verifyTwoFactor(twoFactorChallenge, otpCode.trim())
      navigate(redirectTo, { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    await doLogin(email, password)
  }

  async function quickLogin(acc: DemoAccount) {
    setEmail(acc.email)
    setPassword(acc.pass)
    await doLogin(acc.email, acc.pass)
  }

  if (twoFactorChallenge) {
    return (
      <AuthShell>
        <form className="login-form" onSubmit={(e) => void submitTwoFactor(e)}>
          <div className="login-form-head">
            <h1>Xác thực 2 lớp (2FA)</h1>
            <p>Nhập mã 6 số từ ứng dụng Authenticator cho <strong>{email}</strong></p>
          </div>
          {error && <ErrorBox message={error} />}
          <Field label="Mã xác thực (OTP 6 số)">
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={10}
              required
              autoFocus
              placeholder="000000"
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value)}
            />
          </Field>
          <button className="btn primary block login-submit" disabled={busy}>
            {busy ? 'Đang xác thực…' : 'Xác nhận đăng nhập'}
          </button>
          <button
            type="button"
            className="btn block"
            disabled={busy}
            onClick={() => { setTwoFactorChallenge(null); setOtpCode(''); setError(null) }}
          >
            Quay lại đăng nhập
          </button>
        </form>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <form className="login-form" onSubmit={(e) => void submit(e)}>
        <div className="login-form-head">
          <h1>Đăng nhập</h1>
          <p>Nhập email và mật khẩu tài khoản công việc</p>
        </div>

        {error && <ErrorBox message={error} />}

        <Field label="Email công việc">
          <div className="input-icon-wrap">
            <span className="input-lead-icon"><Icon name="mail" size={16} /></span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
              placeholder="name@novacrm.local"
            />
          </div>
        </Field>

        <div className="field">
          <div className="pwd-label-row">
            <label htmlFor="login-password">Mật khẩu</label>
            <Link to="/forgot-password" className="text-link">Quên mật khẩu?</Link>
          </div>
          <div className="input-icon-wrap pwd-wrap">
            <span className="input-lead-icon"><Icon name="key" size={16} /></span>
            <input
              id="login-password"
              type={showPwd ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              placeholder="Nhập mật khẩu"
            />
            <button
              type="button"
              className="pwd-toggle"
              onClick={() => setShowPwd((v) => !v)}
              aria-label={showPwd ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            >
              <Icon name={showPwd ? 'eyeOff' : 'eye'} size={16} />
            </button>
          </div>
        </div>

        <button className="btn primary block login-submit" disabled={busy}>
          {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
        </button>

        {import.meta.env.VITE_DEMO === 'true' && demoAccounts.length > 0 && (
          <div className="demo-box">
            <div className="demo-divider">
              <span>Đăng nhập nhanh (chế độ demo)</span>
            </div>
            <div className="demo-pills">
              {demoAccounts.map((acc) => {
                const selected = email.trim().toLowerCase() === acc.email
                return (
                  <button
                    key={acc.email}
                    type="button"
                    disabled={busy}
                    className={`demo-pill${selected ? ' active' : ''}`}
                    onClick={() => void quickLogin(acc)}
                  >
                    <span className="demo-pill-head">
                      <span className="status-dot" style={{ background: acc.dot }} />
                      <strong>{acc.label}</strong>
                    </span>
                    <span className="demo-pill-sub">{acc.sub}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}
      </form>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ForgotPasswordResponse | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await api<ForgotPasswordResponse>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
        anonymous: true,
      })
      setResult(res)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <form className="login-form" onSubmit={(e) => void submit(e)}>
        <div className="login-form-head">
          <h1>Quên mật khẩu</h1>
          <p>Nhập email tài khoản để nhận liên kết đặt lại mật khẩu</p>
        </div>

        {error && <ErrorBox message={error} />}
        {result && <SuccessBox message={result.message} />}

        <Field label="Email công việc">
          <div className="input-icon-wrap">
            <span className="input-lead-icon"><Icon name="mail" size={16} /></span>
            <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@novacrm.local" />
          </div>
        </Field>

        <button className="btn primary block login-submit" disabled={busy}>
          {busy ? 'Đang gửi yêu cầu…' : 'Gửi hướng dẫn khôi phục'}
        </button>

        <div className="center">
          <Link to="/login" className="text-link">Quay lại đăng nhập</Link>
        </div>
      </form>
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [email, setEmail] = useState(params.get('email') ?? '')
  const [token, setToken] = useState(params.get('token') ?? '')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    if (newPassword.length < 8) { setError('Mật khẩu mới cần tối thiểu 8 ký tự.'); return }
    if (newPassword !== confirmPassword) { setError('Mật khẩu xác nhận không khớp.'); return }
    setBusy(true)
    try {
      await api('/api/auth/reset-password-token', {
        method: 'POST',
        body: { email, token, newPassword },
        anonymous: true,
      })
      setDone(true)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthShell>
      <form className="login-form" onSubmit={(e) => void submit(e)}>
        <div className="login-form-head">
          <h1>Đặt lại mật khẩu</h1>
          <p>Nhập mật khẩu mới cho tài khoản NovaCRM của bạn</p>
        </div>

        {error && <ErrorBox message={error} />}
        {done && <SuccessBox message="Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới." />}

        {done ? (
          <button type="button" className="btn primary block login-submit" onClick={() => navigate('/login', { replace: true })}>
            Đăng nhập ngay
          </button>
        ) : (
          <>
            <Field label="Email">
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            <Field label="Mã xác thực">
              <input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Dán mã từ email khôi phục" />
            </Field>
            <Field label="Mật khẩu mới (tối thiểu 8 ký tự, gồm chữ hoa, thường, số)">
              <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
            </Field>
            <Field label="Xác nhận mật khẩu mới">
              <input type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
            </Field>
            <button className="btn primary block login-submit" disabled={busy}>
              {busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
            </button>
          </>
        )}

        <div className="center">
          <Link to="/login" className="text-link">Quay lại đăng nhập</Link>
        </div>
      </form>
    </AuthShell>
  )
}

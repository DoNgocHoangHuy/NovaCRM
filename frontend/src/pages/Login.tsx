import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, errorMessage } from '../api/client'
import type { ForgotPasswordResponse } from '../api/types'
import loginEngraving from '../assets/login-engraving.jpg'
import { useAuth } from '../auth/useAuth'
import { BrandMark, Icon } from '../components/icons'
import { ErrorBox, Field, SuccessBox } from '../components/ui'

const demoAccounts = [
  { label: 'Admin', sub: 'Toàn quyền', email: 'admin@novacrm.local', pass: 'Admin@12345' },
  { label: 'Manager', sub: 'Quản lý KD', email: 'manager@novacrm.local', pass: 'Demo@12345' },
  { label: 'Sales 1', sub: 'Kinh doanh', email: 'sales1@novacrm.local', pass: 'Demo@12345' },
]

function MobileBrand() {
  return (
    <div className="brand login-mobile-brand" style={{ padding: 0, margin: '0 0 8px', border: 0 }}>
      <BrandMark />
      <div className="brand-meta">
        <span className="brand-text">NovaCRM</span>
        <span className="brand-sub">Quản trị bán hàng</span>
      </div>
    </div>
  )
}

function BrandPanel() {
  return (
    <section className="login-brand">
      <img
        src={loginEngraving}
        alt="Minh hoạ khắc nét thương xá và bến thương mại kiến trúc Việt Nam"
        className="login-art"
        fetchPriority="high"
      />

      <div className="login-brand-top">
        <div className="brand">
          <BrandMark />
          <div className="brand-meta">
            <span className="brand-text">NovaCRM</span>
            <span className="brand-sub">Quản trị bán hàng</span>
          </div>
        </div>

        <div className="login-hero-copy">
          <h2>Mọi thương vụ, báo giá và công nợ trong một sổ việc</h2>
          <p className="lead">
            Từ hồ sơ khách hàng 360° đến phê duyệt chiết khấu và theo dõi từng đợt thanh toán hợp đồng.
          </p>
        </div>
      </div>

      <div className="login-slip" aria-hidden="true">
        <div className="login-slip-head">
          <div>
            <div className="login-slip-code">HD-2026-041 · Công ty CP Kỹ thuật Minh Long</div>
            <div className="login-slip-title">Triển khai hệ thống ERP &amp; bảo trì</div>
          </div>
          <div className="login-slip-amount">480.000.000 ₫</div>
        </div>
        <div className="login-slip-rows">
          <div className="login-slip-row">
            <span className="login-slip-row-left">
              <span className="status-dot" style={{ background: '#15803d' }} />
              <span>Báo giá <strong>BG-2026-108</strong> · Đã duyệt chiết khấu 18%</span>
            </span>
            <span className="login-slip-meta">Đã thu 64%</span>
          </div>
        </div>
        <div className="login-slip-bar">
          <span />
        </div>
      </div>
    </section>
  )
}

export default function Login() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('admin@novacrm.local')
  const [password, setPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await login(email, password)
      navigate('/', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login">
      <BrandPanel />
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={(e) => void submit(e)}>
          <MobileBrand />
          <div className="login-form-head">
            <h1>Đăng nhập NovaCRM</h1>
            <p>Nhập tài khoản công việc để tiếp tục</p>
          </div>

          {error && <ErrorBox message={error} />}

          <Field label="Email công việc">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus placeholder="name@novacrm.local" />
          </Field>

          <Field label="Mật khẩu">
            <div className="pwd-wrap">
              <input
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
          </Field>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: -8 }}>
            <Link to="/forgot-password" className="text-link">Quên mật khẩu?</Link>
          </div>

          <button className="btn primary block" disabled={busy}>
            {busy ? 'Đang đăng nhập…' : <>Đăng nhập <Icon name="arrowRight" size={16} /></>}
          </button>

          <div className="demo-box">
            <div className="demo-box-title">Truy cập nhanh bản dùng thử</div>
            <div className="demo-pills">
              {demoAccounts.map((acc) => (
                <button
                  key={acc.email}
                  type="button"
                  className="demo-pill"
                  onClick={() => { setEmail(acc.email); setPassword(acc.pass); setError(null) }}
                >
                  <strong>{acc.label}</strong>
                  <span>{acc.sub}</span>
                </button>
              ))}
            </div>
          </div>
        </form>
        <div className="login-form-foot">
          <span>NovaCRM · Quản trị quan hệ khách hàng</span>
          <span className="mono">Bảo mật phiên JWT</span>
        </div>
      </section>
    </div>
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
    <div className="login">
      <BrandPanel />
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={(e) => void submit(e)}>
          <MobileBrand />
          <div className="login-form-head">
            <h1>Quên mật khẩu</h1>
            <p>Nhập email tài khoản để nhận liên kết đặt lại mật khẩu</p>
          </div>

          {error && <ErrorBox message={error} />}
          {result && <SuccessBox message={result.message} />}

          <Field label="Email công việc">
            <input type="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@novacrm.local" />
          </Field>

          <button className="btn primary block" disabled={busy}>
            {busy ? 'Đang gửi yêu cầu…' : 'Gửi hướng dẫn khôi phục'}
          </button>

          <div className="center">
            <Link to="/login" className="text-link">← Quay lại đăng nhập</Link>
          </div>
        </form>
      </section>
    </div>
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
    <div className="login">
      <BrandPanel />
      <section className="login-form-wrap">
        <form className="login-form" onSubmit={(e) => void submit(e)}>
          <MobileBrand />
          <div className="login-form-head">
            <h1>Đặt lại mật khẩu</h1>
            <p>Nhập mật khẩu mới cho tài khoản NovaCRM của bạn</p>
          </div>

          {error && <ErrorBox message={error} />}
          {done && <SuccessBox message="Đã đặt lại mật khẩu. Bạn có thể đăng nhập bằng mật khẩu mới." />}

          {done ? (
            <button type="button" className="btn primary block" onClick={() => navigate('/login', { replace: true })}>
              Đăng nhập ngay
            </button>
          ) : (
            <>
              <Field label="Email">
                <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label="Mã xác thực (Token)">
                <input required value={token} onChange={(e) => setToken(e.target.value)} placeholder="Dán mã từ email khôi phục" />
              </Field>
              <Field label="Mật khẩu mới (≥ 8 ký tự, chữ hoa, thường, số)">
                <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </Field>
              <Field label="Xác nhận mật khẩu mới">
                <input type="password" required minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
              </Field>
              <button className="btn primary block" disabled={busy}>
                {busy ? 'Đang cập nhật…' : 'Cập nhật mật khẩu'}
              </button>
            </>
          )}

          <div className="center">
            <Link to="/login" className="text-link">← Quay lại đăng nhập</Link>
          </div>
        </form>
      </section>
    </div>
  )
}

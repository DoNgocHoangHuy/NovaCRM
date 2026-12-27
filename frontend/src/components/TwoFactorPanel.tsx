import { useState } from 'react'
import type { FormEvent } from 'react'
import { api, errorMessage } from '../api/client'
import type { AuthResponse, TwoFactorSetupResponse } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { restartRealtime } from '../realtime/hub'
import { Icon } from './icons'
import { Badge, ErrorBox, Field, SuccessBox } from './ui'
import { useToast } from './useToast'

/** Panel quản lý xác thực 2 lớp (TOTP Authenticator) tuỳ chọn cho Admin và Manager. */
export function TwoFactorPanel({
  enabled,
  onChanged,
}: {
  enabled: boolean
  onChanged: () => Promise<void>
}) {
  const { applySession } = useAuth()
  const toast = useToast()
  const [setup, setSetup] = useState<TwoFactorSetupResponse | null>(null)
  const [code, setCode] = useState('')
  const [disableMode, setDisableMode] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [okMsg, setOkMsg] = useState<string | null>(null)

  async function startSetup() {
    setBusy(true)
    setError(null)
    setOkMsg(null)
    try {
      const data = await api<TwoFactorSetupResponse>('/api/auth/2fa/setup')
      setSetup(data)
      setCode('')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitEnable(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const fresh = await api<AuthResponse>('/api/auth/2fa/enable', { method: 'POST', body: { code: code.trim() } })
      if (fresh?.accessToken) {
        applySession?.(fresh)
        void restartRealtime()
      } else {
        await onChanged()
      }
      setSetup(null)
      setCode('')
      setOkMsg('Đã bật xác thực 2 lớp (TOTP). Lần đăng nhập tiếp theo sẽ yêu cầu mã OTP 6 số.')
      toast.success('Đã bật xác thực 2 lớp (2FA).')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  async function submitDisable(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const fresh = await api<AuthResponse>('/api/auth/2fa/disable', {
        method: 'POST',
        body: { currentPassword, code: code.trim() },
      })
      if (fresh?.accessToken) {
        applySession?.(fresh)
        void restartRealtime()
      } else {
        await onChanged()
      }
      setDisableMode(false)
      setCurrentPassword('')
      setCode('')
      setOkMsg('Đã tắt xác thực 2 lớp cho tài khoản.')
      toast.success('Đã tắt xác thực 2 lớp (2FA).')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function copyKey() {
    if (!setup) return
    void navigator.clipboard?.writeText(setup.sharedKey).then(() => toast.success('Đã sao chép khoá bí mật TOTP.'))
  }

  return (
    <div style={{ marginTop: 18 }}>
      <div className="divider" />
      <div className="section-head" style={{ marginTop: 0 }}>
        <h4 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <Icon name="shield" size={16} /> Xác thực 2 lớp (2FA — TOTP)
        </h4>
        <Badge value={enabled ? 'ActiveState' : 'Draft'} label={enabled ? 'Đang bật' : 'Chưa bật'} />
      </div>

      {error && <ErrorBox message={error} />}
      {okMsg && <SuccessBox message={okMsg} />}

      {!enabled && !setup && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Bảo vệ tài khoản Quản trị / Quản lý bằng mã OTP 6 số từ Google Authenticator, Microsoft Authenticator hoặc Authy.
          </p>
          <div>
            <button type="button" className="btn small" disabled={busy} onClick={() => void startSetup()}>
              {busy ? 'Đang tạo khoá…' : 'Thiết lập 2FA'}
            </button>
          </div>
        </div>
      )}

      {!enabled && setup && (
        <form onSubmit={(e) => void submitEnable(e)} style={{ display: 'grid', gap: 12 }}>
          <div style={{ background: 'var(--card-soft)', border: '1px solid var(--line)', borderRadius: 8, padding: 12, display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 12.5 }} className="muted">
              Mở ứng dụng Authenticator → chọn <strong>Nhập khoá thiết lập (Enter a setup key)</strong> và nhập mã sau:
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <code className="code" style={{ fontSize: 13, letterSpacing: '0.06em' }}>{setup.formattedKey}</code>
              <button type="button" className="btn small" onClick={copyKey}>
                <Icon name="copy" size={13} /> Sao chép
              </button>
            </div>
          </div>
          <Field label="Nhập mã OTP 6 số để xác nhận *">
            <input
              type="text"
              inputMode="numeric"
              required
              maxLength={10}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </Field>
          <div className="inline-actions">
            <button type="submit" className="btn small primary" disabled={busy}>
              {busy ? 'Đang xác nhận…' : 'Xác nhận bật 2FA'}
            </button>
            <button type="button" className="btn small" disabled={busy} onClick={() => { setSetup(null); setError(null) }}>
              Huỷ
            </button>
          </div>
        </form>
      )}

      {enabled && !disableMode && (
        <div style={{ display: 'grid', gap: 10 }}>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Tài khoản đang được bảo vệ bằng xác thực 2 lớp (TOTP).
          </p>
          <div>
            <button type="button" className="btn small danger" onClick={() => { setDisableMode(true); setError(null); setOkMsg(null) }}>
              Tắt xác thực 2 lớp
            </button>
          </div>
        </div>
      )}

      {enabled && disableMode && (
        <form onSubmit={(e) => void submitDisable(e)} style={{ display: 'grid', gap: 10 }}>
          <Field label="Mật khẩu hiện tại *">
            <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} />
          </Field>
          <Field label="Mã OTP 6 số hiện tại *">
            <input type="text" inputMode="numeric" required maxLength={10} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <div className="inline-actions">
            <button type="submit" className="btn small danger" disabled={busy}>
              {busy ? 'Đang xử lý…' : 'Xác nhận tắt 2FA'}
            </button>
            <button type="button" className="btn small" disabled={busy} onClick={() => { setDisableMode(false); setError(null) }}>
              Huỷ
            </button>
          </div>
        </form>
      )}
    </div>
  )
}

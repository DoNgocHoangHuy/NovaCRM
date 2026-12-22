import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/icons'

export function ForbiddenPage() {
  const navigate = useNavigate()
  return (
    <div className="status-page">
      <div className="status-card">
        <div className="status-icon warn"><Icon name="shield" size={20} /></div>
        <div className="status-code">403</div>
        <h2>Không có quyền truy cập</h2>
        <p className="muted">Tài khoản của bạn không có quyền xem phân hệ này. Vui lòng liên hệ Quản trị viên nếu cần cấp quyền.</p>
        <div className="inline-actions" style={{ justifyContent: 'center', marginTop: 20 }}>
          <button type="button" className="btn primary" onClick={() => navigate('/', { replace: true })}>Về trang tổng quan</button>
        </div>
      </div>
    </div>
  )
}

export function NotFoundPage() {
  const navigate = useNavigate()
  return (
    <div className="status-page">
      <div className="status-card">
        <div className="status-icon"><Icon name="search" size={20} /></div>
        <div className="status-code">404</div>
        <h2>Không tìm thấy trang</h2>
        <p className="muted">Đường dẫn bạn truy cập không tồn tại hoặc đã bị thay đổi.</p>
        <div className="inline-actions" style={{ justifyContent: 'center', marginTop: 20 }}>
          <button type="button" className="btn primary" onClick={() => navigate('/', { replace: true })}>Về trang tổng quan</button>
        </div>
      </div>
    </div>
  )
}

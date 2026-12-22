import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'
import { Icon } from './icons'

type Props = { children: ReactNode }
type State = { hasError: boolean; message: string }

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Đã xảy ra lỗi không mong muốn.' }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('React ErrorBoundary caught:', error, info)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="status-page" role="alert">
          <div className="status-card">
            <div className="status-icon danger"><Icon name="alert" size={20} /></div>
            <h2>Đã xảy ra sự cố hiển thị</h2>
            <p className="muted">{this.state.message}</p>
            <div className="inline-actions" style={{ justifyContent: 'center', marginTop: 20 }}>
              <button type="button" className="btn" onClick={() => { this.setState({ hasError: false, message: '' }); window.location.href = '/' }}>
                Về trang chủ
              </button>
              <button type="button" className="btn primary" onClick={() => window.location.reload()}>
                Tải lại trang
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

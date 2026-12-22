import type { ReactElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/useAuth'
import type { AuthState } from '../auth/useAuth'
import { ConfirmProvider } from '../components/ConfirmDialog'
import { ToastProvider } from '../components/Toast'
import Contracts from '../pages/Contracts'
import Dashboard from '../pages/Dashboard'
import Login, { ForgotPasswordPage } from '../pages/Login'
import Quotes from '../pages/Quotes'
import RecycleBin from '../pages/RecycleBin'

function mockAuth(role: 'Admin' | 'Manager' | 'Sales' = 'Manager'): AuthState {
  return {
    user: { id: 'u1', email: 'mgr@novacrm.local', fullName: 'Quản lý Test', employeeId: 'e1', roles: [role] },
    initializing: false,
    isAdmin: role === 'Admin',
    isManager: role === 'Admin' || role === 'Manager',
    login: vi.fn(),
    logout: vi.fn(),
    refreshProfile: vi.fn(),
  }
}

function renderWithProviders(ui: ReactElement, role: 'Admin' | 'Manager' | 'Sales' = 'Manager', initialEntries = ['/']) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <AuthContext.Provider value={mockAuth(role)}>
        <ToastProvider>
          <ConfirmProvider>{ui}</ConfirmProvider>
        </ToastProvider>
      </AuthContext.Provider>
    </MemoryRouter>,
  )
}

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('NovaCRM Page Integration Tests', () => {
  it('ForgotPasswordPage submits email and never renders a dev reset token bypass button', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonRes({ message: 'Nếu email tồn tại trong hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi qua email.' }),
    )

    renderWithProviders(<ForgotPasswordPage />)
    fireEvent.change(screen.getByPlaceholderText('name@novacrm.local'), { target: { value: 'admin@novacrm.local' } })
    fireEvent.click(screen.getByRole('button', { name: /Gửi hướng dẫn khôi phục/i }))

    await waitFor(() => {
      expect(screen.getByText(/hướng dẫn đặt lại mật khẩu đã được gửi qua email/i)).toBeInTheDocument()
    })
    expect(screen.queryByText(/Mở trang đặt lại mật khẩu ngay/i)).not.toBeInTheDocument()
  })

  it('Quotes page loads quotes list and shows approval status badges', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const url = String(input)
      if (url.includes('/api/quotes')) {
        return Promise.resolve(jsonRes({
          items: [{
            id: 'q1', code: 'BG-001', customerId: 'c1', customerName: 'Công ty ABC',
            opportunityId: null, status: 'PendingApproval', issueDate: '2026-12-01T00:00:00Z',
            validUntil: '2026-12-31T00:00:00Z', total: 120000000, createdAt: '2026-12-01T00:00:00Z',
            maxDiscountPercent: 25, requiresApproval: true, approvalStatus: 'Pending',
          }],
          page: 1, pageSize: 15, totalCount: 1, totalPages: 1,
        }))
      }
      return Promise.resolve(jsonRes({ items: [], page: 1, pageSize: 200, totalCount: 0, totalPages: 0 }))
    })

    renderWithProviders(<Quotes />, 'Manager')
    await waitFor(() => {
      expect(screen.getByText('BG-001')).toBeInTheDocument()
    })
    expect(screen.getByText('Công ty ABC')).toBeInTheDocument()
    expect(screen.getByText('Chờ quản lý duyệt')).toBeInTheDocument()
  })

  it('Contracts page displays paid & remaining amounts per contract', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonRes({
      items: [{
        id: 'con1', code: 'HD-2026-01', title: 'HĐ Triển khai CRM', customerId: 'c1', customerName: 'Tập đoàn Sao Mai',
        status: 'Active', value: 100000000, startDate: '2026-01-01T00:00:00Z', endDate: '2026-12-31T00:00:00Z',
        signedDate: '2026-01-01T00:00:00Z', paidAmount: 30000000, remainingAmount: 70000000,
      }],
      page: 1, pageSize: 15, totalCount: 1, totalPages: 1,
    }))

    renderWithProviders(<Contracts />, 'Manager')
    await waitFor(() => {
      expect(screen.getByText('HD-2026-01')).toBeInTheDocument()
    })
    expect(screen.getByText('HĐ Triển khai CRM')).toBeInTheDocument()
    expect(screen.getByText(/30\.000\.000/)).toBeInTheDocument()
    expect(screen.getByText(/70\.000\.000/)).toBeInTheDocument()
  })

  it('RecycleBin page displays deleted records and shows purge button only for Admin', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(jsonRes({
        items: [{
          id: 'del1', entityType: 'Customer', code: 'KH-999', title: 'Khách hàng Đã Xoá',
          subtitle: 'deleted@test.vn', deletedAt: '2026-12-10T10:00:00Z',
        }],
        page: 1, pageSize: 20, totalCount: 1, totalPages: 1,
      })),
    )

    const { unmount } = renderWithProviders(<RecycleBin />, 'Manager')
    await waitFor(() => {
      expect(screen.getByText('Khách hàng Đã Xoá')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /Khôi phục/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Xoá hẳn/i })).not.toBeInTheDocument()
    unmount()

    renderWithProviders(<RecycleBin />, 'Admin')
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Xoá hẳn/i })).toBeInTheDocument()
    })
  })

  it('Login hides quick-login demo credentials when VITE_DEMO is not enabled and avoids decorative AI copy', () => {
    renderWithProviders(<Login />)
    expect(screen.queryByText(/Truy cập nhanh bản dùng thử/i)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sales 1/i })).not.toBeInTheDocument()
    expect(screen.queryByText(/Mọi thương vụ/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Bảo mật phiên JWT/i)).not.toBeInTheDocument()
    expect(screen.getByPlaceholderText('name@novacrm.local')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument()
  })

  it('Quotes page shows active filter chips and actionable empty state button', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
      Promise.resolve(jsonRes({ items: [], page: 1, pageSize: 15, totalCount: 0, totalPages: 0 })),
    )

    const { unmount } = renderWithProviders(<Quotes />, 'Manager', ['/quotes'])
    await waitFor(() => {
      expect(screen.getByText('Chưa có báo giá nào.')).toBeInTheDocument()
    })
    expect(screen.getAllByRole('button', { name: /Tạo báo giá/i }).length).toBeGreaterThanOrEqual(2)
    unmount()

    renderWithProviders(<Quotes />, 'Manager', ['/quotes?status=Draft'])
    await waitFor(() => {
      expect(screen.getByText('Trạng thái: Nháp')).toBeInTheDocument()
    })
    expect(screen.getByRole('button', { name: /Xoá lọc Trạng thái: Nháp/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeInTheDocument()
  })

  it('Dashboard separates upcoming and overdue activities into distinct tabs', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonRes({
      summary: {
        totalCustomers: 10, newCustomersThisMonth: 2, openOpportunities: 3,
        pipelineValue: 500_000_000, weightedPipelineValue: 250_000_000,
        revenueThisMonth: 100_000_000, revenueLastMonth: 80_000_000, revenueGrowthPercent: 25,
        winRatePercent: 50, activeContracts: 4, pendingActivities: 32, overdueActivities: 30,
        targetThisMonth: 200_000_000, targetAchievementPercent: 50,
      },
      revenueByMonth: [{ month: '2026-12', revenue: 100_000_000, target: 200_000_000 }],
      pipelineByStage: [],
      topSalespeople: [],
      customersBySource: [],
      customersByStatus: [],
      upcomingActivities: [
        { id: 'u1', type: 'Meeting', subject: 'Họp demo tuần tới', dueDate: '2026-12-25T02:00:00Z', customerName: 'Công ty ABC', isOverdue: false },
      ],
      overdueActivities: [
        { id: 'o1', type: 'Call', subject: 'Gọi lại khách quá hạn', dueDate: '2026-11-01T02:00:00Z', customerName: 'Công ty XYZ', isOverdue: true },
      ],
    }))

    renderWithProviders(<Dashboard />, 'Manager')
    await waitFor(() => {
      expect(screen.getByText('Họp demo tuần tới')).toBeInTheDocument()
    })
    expect(screen.queryByText('Gọi lại khách quá hạn')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Quá hạn \(30\)/i }))
    expect(screen.getByText('Gọi lại khách quá hạn')).toBeInTheDocument()
    expect(screen.queryByText('Họp demo tuần tới')).not.toBeInTheDocument()
  })
})

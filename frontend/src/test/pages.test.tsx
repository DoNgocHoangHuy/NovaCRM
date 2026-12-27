import type { ReactElement } from 'react'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext } from '../auth/useAuth'
import type { AuthState } from '../auth/useAuth'
import { ConfirmProvider } from '../components/ConfirmDialog'
import { ToastProvider } from '../components/Toast'
import Contracts from '../pages/Contracts'
import { AddPaymentModal } from '../pages/contracts/ContractPaymentModals'
import Dashboard from '../pages/Dashboard'
import Login, { ForgotPasswordPage } from '../pages/Login'
import Quotes from '../pages/Quotes'
import { QuoteDetailModal } from '../pages/quotes/QuoteDetailModal'
import RecycleBin from '../pages/RecycleBin'

function mockAuth(role: 'Admin' | 'Manager' | 'Sales' = 'Manager'): AuthState {
  return {
    user: { id: 'u1', email: 'mgr@novacrm.local', fullName: 'Quản lý Test', employeeId: 'e1', roles: [role] },
    initializing: false,
    isAdmin: role === 'Admin',
    isManager: role === 'Admin' || role === 'Manager',
    login: vi.fn().mockResolvedValue({ requiresTwoFactor: false }),
    verifyTwoFactor: vi.fn(),
    logout: vi.fn(),
    applySession: vi.fn(),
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

  it('AddPaymentModal accepts round VND amounts such as 50,000,000 without step mismatch', () => {
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault())
    renderWithProviders(
      <AddPaymentModal
        detail={{
          id: 'con1', code: 'HD-01', title: 'HĐ CRM', customerId: 'c1', customerName: 'Công ty ABC',
          status: 'Active', value: 100_000_000, startDate: '2026-01-01T00:00:00Z', endDate: '2026-12-31T00:00:00Z',
          signedDate: '2026-01-01T00:00:00Z', paidAmount: 0, remainingAmount: 100_000_000,
          opportunityId: null, quoteId: null, paymentTerms: null, notes: null, createdAt: '2026-01-01T00:00:00Z',
          payments: [],
        }}
        form={{ title: 'Đợt 1', amount: '50000000', dueDate: '2026-12-31', invoiceNumber: '', notes: '' }}
        saving={false}
        onChange={vi.fn()}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    )
    const amountInput = screen.getByDisplayValue('50000000') as HTMLInputElement
    expect(amountInput.getAttribute('step')).toBe('any')
    expect(amountInput.checkValidity()).toBe(true)
  })

  it('QuoteDetailModal exposes Clone button and locks Edit when status is PendingApproval', () => {
    const onClone = vi.fn()
    renderWithProviders(
      <QuoteDetailModal
        detail={{
          id: 'q1', code: 'BG-01', customerId: 'c1', customerName: 'Công ty ABC',
          opportunityId: null, status: 'PendingApproval', issueDate: '2026-12-01T00:00:00Z',
          validUntil: '2026-12-31T00:00:00Z', subTotal: 100_000_000, taxPercent: 10,
          taxAmount: 10_000_000, total: 110_000_000, notes: null, createdAt: '2026-12-01T00:00:00Z',
          maxDiscountPercent: 25, requiresApproval: true, approvalStatus: 'Pending',
          items: [],
        }}
        isManager={false}
        actionError={null}
        onClose={vi.fn()}
        onOpenEmail={vi.fn()}
        onSubmitApproval={vi.fn()}
        onOpenApprovalModal={vi.fn()}
        onChangeStatus={vi.fn()}
        onEdit={vi.fn()}
        onClone={onClone}
        onConvert={vi.fn()}
        onDelete={vi.fn()}
      />,
      'Sales',
    )
    expect(screen.queryByRole('button', { name: 'Chỉnh sửa' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Nhân bản/i }))
    expect(onClone).toHaveBeenCalledWith('q1')
  })

  it('RecycleBin localizes English status/stage subtitles into Vietnamese', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonRes({
      items: [
        { id: 'd1', entityType: 'Opportunity', code: 'CH-1', title: 'Cơ hội A', subtitle: 'Prospecting', deletedAt: '2026-12-10T10:00:00Z' },
        { id: 'd2', entityType: 'Quote', code: 'BG-1', title: 'Báo giá B', subtitle: 'Draft', deletedAt: '2026-12-10T10:00:00Z' },
      ],
      page: 1, pageSize: 20, totalCount: 2, totalPages: 1,
    }))

    renderWithProviders(<RecycleBin />, 'Manager')
    await waitFor(() => {
      expect(screen.getByText('Tiếp cận')).toBeInTheDocument()
    })
    expect(screen.getByText('Nháp')).toBeInTheDocument()
    expect(screen.queryByText('Prospecting')).not.toBeInTheDocument()
  })

  it('Login transitions to 2FA OTP step when backend returns requiresTwoFactor', async () => {
    const verifyTwoFactor = vi.fn().mockResolvedValue(undefined)
    const auth: AuthState = {
      ...mockAuth('Manager'),
      user: null,
      login: vi.fn().mockResolvedValue({ requiresTwoFactor: true, challengeToken: 'challenge-jwt' }),
      verifyTwoFactor,
    }
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthContext.Provider value={auth}>
          <ToastProvider>
            <ConfirmProvider><Login /></ConfirmProvider>
          </ToastProvider>
        </AuthContext.Provider>
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByPlaceholderText('name@novacrm.local'), { target: { value: 'manager@novacrm.local' } })
    fireEvent.change(screen.getByPlaceholderText('Nhập mật khẩu'), { target: { value: 'Demo@12345' } })
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }))

    await waitFor(() => {
      expect(screen.getByText(/Xác thực 2 lớp \(2FA\)/i)).toBeInTheDocument()
    })
    fireEvent.change(screen.getByPlaceholderText('000000'), { target: { value: '123456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đăng nhập' }))
    await waitFor(() => {
      expect(verifyTwoFactor).toHaveBeenCalledWith('challenge-jwt', '123456')
    })
  })
})

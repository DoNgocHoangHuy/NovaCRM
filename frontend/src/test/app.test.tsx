import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { api, session, setUnauthorizedHandler } from '../api/client'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { SearchBox } from '../components/ui'
import { compact, date, money, percent, signedPercent, toDateInput, toDateOnlyIso } from '../format'
import { localizeLabel } from '../labels'
import { effectiveRowDiscount, makeRow } from '../pages/quotes/quoteForm'
import { ForbiddenPage, NotFoundPage } from '../pages/StatusPages'
import { buildContractPrintHtml, buildQuotePrintHtml, moneyInWords } from '../utils/printDoc'

function Boom(): never {
  throw new Error('Lỗi thử nghiệm ErrorBoundary')
}

describe('NovaCRM Frontend Core & UX', () => {
  it('ErrorBoundary catches render errors and shows Vietnamese fallback', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    )
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByText(/Đã xảy ra sự cố hiển thị/i)).toBeInTheDocument()
    expect(screen.getByText(/Lỗi thử nghiệm ErrorBoundary/i)).toBeInTheDocument()
    spy.mockRestore()
  })

  it('SearchBox debounces rapid input changes', () => {
    vi.useFakeTimers()
    const onChange = vi.fn()
    render(<SearchBox value="" onChange={onChange} placeholder="Tìm nhanh" delayMs={250} />)
    const input = screen.getByPlaceholderText('Tìm nhanh')

    fireEvent.change(input, { target: { value: 'a' } })
    fireEvent.change(input, { target: { value: 'ab' } })
    fireEvent.change(input, { target: { value: 'abc' } })

    expect(onChange).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(260)
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('abc')
    vi.useRealTimers()
  })

  it('session keeps accessToken in memory and does not persist refreshToken in localStorage', () => {
    session.set({
      accessToken: 'jwt-in-memory',
      accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      user: { id: 'u1', email: 'a@b.vn', fullName: 'Test User', employeeId: null, roles: ['Sales'] },
    })
    expect(session.get()?.accessToken).toBe('jwt-in-memory')
    expect(localStorage.getItem('novacrm.session')).toBeNull()
    session.clear()
    expect(session.get()).toBeNull()
  })

  it('renders clear 403 Forbidden and 404 NotFound status pages', () => {
    const { unmount } = render(
      <MemoryRouter>
        <ForbiddenPage />
      </MemoryRouter>,
    )
    expect(screen.getByText('403')).toBeInTheDocument()
    expect(screen.getByText(/Không có quyền truy cập/i)).toBeInTheDocument()
    unmount()

    render(
      <MemoryRouter>
        <NotFoundPage />
      </MemoryRouter>,
    )
    expect(screen.getByText('404')).toBeInTheDocument()
    expect(screen.getByText(/Không tìm thấy trang/i)).toBeInTheDocument()
  })

  it('formats Vietnamese currency, compact values, and decimal percentages with commas', () => {
    expect(money(1_500_000)).toContain('1.500.000')
    expect(compact(15_500_000_000)).toBe('15,5 tỷ')
    expect(compact(2_500_000_000)).toBe('2,5 tỷ')
    expect(percent(42.5)).toBe('42,5%')
    expect(signedPercent(-38.6)).toBe('-38,6%')
    expect(signedPercent(12.4)).toBe('+12,4%')
  })

  it('preserves Vietnam calendar date without off-by-one shift across ISO conversions', () => {
    const iso = toDateOnlyIso('2026-12-31')
    expect(iso).toBe('2026-12-30T17:00:00.000Z')
    expect(date(iso)).toBe('31/12/2026')
    expect(toDateInput(iso)).toBe('2026-12-31')
  })

  it('localizes raw English CRM status/type labels into Vietnamese', () => {
    expect(localizeLabel('Prospecting')).toBe('Tiếp cận')
    expect(localizeLabel('Draft')).toBe('Nháp')
    expect(localizeLabel('Note')).toBe('Ghi chú')
    expect(localizeLabel('Active')).toBe('Hiệu lực')
    expect(localizeLabel('Đã tùy chỉnh')).toBe('Đã tùy chỉnh')
  })

  it('renders print documents with NovaCRM teal palette, Be Vietnam Pro, Vietnamese percentages, and no middots', () => {
    const quoteHtml = buildQuotePrintHtml({
      id: 'q1', code: 'BG-2026-01', customerId: 'c1', customerName: 'Công ty An Khang',
      opportunityId: null, status: 'Sent', issueDate: '2026-12-01T00:00:00Z',
      validUntil: '2026-12-31T00:00:00Z', subTotal: 10_000_000, taxPercent: 8.5,
      taxAmount: 850_000, total: 10_850_000, notes: null, createdAt: '2026-12-01T00:00:00Z',
      maxDiscountPercent: 5.5, requiresApproval: false, approvalStatus: 'None',
      items: [{
        id: 'i1', productId: null, description: 'Gói triển khai', quantity: 2.5,
        unitPrice: 4_000_000, discountPercent: 5.5, lineTotal: 9_450_000,
      }],
    })
    expect(quoteHtml).toContain('#0f766e')
    expect(quoteHtml).toContain('Be Vietnam Pro')
    expect(quoteHtml).toContain('8,5%')
    expect(quoteHtml).toContain('5,5%')
    expect(quoteHtml).not.toContain('#4f46e5')
    expect(quoteHtml).not.toContain('·')

    const contractHtml = buildContractPrintHtml({
      id: 'k1', code: 'HD-2026-01', title: 'Hợp đồng CRM', customerId: 'c1', customerName: 'Công ty An Khang',
      status: 'Active', value: 50_000_000, startDate: '2026-01-01T00:00:00Z', endDate: '2026-12-31T00:00:00Z',
      signedDate: '2026-01-01T00:00:00Z', paidAmount: 0, remainingAmount: 50_000_000,
      opportunityId: null, quoteId: null, paymentTerms: null, notes: null, createdAt: '2026-01-01T00:00:00Z',
      payments: [],
    })
    expect(contractHtml).toContain('#0f766e')
    expect(contractHtml).not.toContain('#4f46e5')
    expect(contractHtml).not.toContain('·')
    expect(moneyInWords(-500_000)).toBe('Âm năm trăm nghìn đồng')
  })

  it('effectiveRowDiscount detects lowered unitPrice below catalog list price even with 0% discount', () => {
    const row = makeRow({ productId: 'p1', catalogPrice: 100_000_000, unitPrice: '75000000', discountPercent: '0' })
    expect(effectiveRowDiscount(row)).toBe(25)
  })

  it('does not clear session or force logout when /api/auth/refresh fails with 429 rate-limit', async () => {
    const onUnauth = vi.fn()
    setUnauthorizedHandler(onUnauth)
    session.set({
      accessToken: 'active-token',
      accessTokenExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      user: { id: 'u1', email: 'a@b.vn', fullName: 'Test', employeeId: null, roles: ['Sales'] },
    }, false)

    const fetchSpy = vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{}', { status: 429 }))

    await expect(api('/api/dashboard')).rejects.toThrow(/Không thể làm mới phiên tạm thời/i)
    expect(onUnauth).not.toHaveBeenCalled()
    expect(session.get()?.accessToken).toBe('active-token')

    fetchSpy.mockRestore()
    session.clear()
  })
})

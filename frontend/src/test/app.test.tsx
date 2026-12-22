import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { session } from '../api/client'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { SearchBox } from '../components/ui'
import { compact, date, money, percent, signedPercent, toDateInput, toDateOnlyIso } from '../format'
import { ForbiddenPage, NotFoundPage } from '../pages/StatusPages'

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
})

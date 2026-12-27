import { useState } from 'react'
import type { FormEvent } from 'react'
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, errorMessage } from '../api/client'
import type { EmployeeKpi, MonthlyKpi } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { EmptyState, ErrorBox, Field, Loading, Modal, PageHeader, TableSkeleton } from '../components/ui'
import { useToast } from '../components/useToast'
import { compact, money, percent } from '../format'
import { useApi } from '../hooks'

const currentMonth = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export default function Kpi() {
  const { isManager } = useAuth()
  const toast = useToast()
  const [initialYM] = useState(() => {
    const d = new Date()
    return { year: d.getFullYear(), month: d.getMonth() + 1 }
  })
  const [period, setPeriod] = useState(currentMonth)
  const [rawY, rawM] = period.split('-').map(Number)
  const year = Number.isFinite(rawY) && rawY >= 2000 && rawY <= 2100 ? rawY : initialYM.year
  const month = Number.isFinite(rawM) && rawM >= 1 && rawM <= 12 ? rawM : initialYM.month

  const list = useApi(
    (signal) => api<EmployeeKpi[]>('/api/kpi/monthly', { query: { year, month }, signal }),
    [year, month],
  )

  const [target, setTarget] = useState<{ employeeId: string; name: string; amount: string } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const [yearly, setYearly] = useState<{ employeeId: string; name: string; year: number } | null>(null)
  const yearData = useApi<MonthlyKpi[] | null>(
    (signal) => (yearly ? api<MonthlyKpi[]>(`/api/kpi/employees/${yearly.employeeId}`, { query: { year: yearly.year }, signal }) : Promise.resolve(null)),
    [yearly?.employeeId, yearly?.year],
  )

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!target) return
    setSaving(true)
    setFormError(null)
    try {
      await api('/api/kpi/targets', {
        method: 'PUT',
        body: { employeeId: target.employeeId, year, month, targetAmount: Number(target.amount) || 0 },
      })
      toast.success(`Đã lưu chỉ tiêu tháng ${month}/${year} cho ${target.name}.`)
      setTarget(null)
      list.reload()
    } catch (err) {
      setFormError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const totalYearTarget = (yearData.data ?? []).reduce((s, m) => s + m.target, 0)
  const totalYearActual = (yearData.data ?? []).reduce((s, m) => s + m.actual, 0)
  const totalYearPct = totalYearTarget > 0 ? Math.round((totalYearActual / totalYearTarget) * 1000) / 10 : 0

  return (
    <>
      <PageHeader title="KPI nhân viên kinh doanh" subtitle="Doanh thu thực tế so với chỉ tiêu tháng; bấm vào dòng để xem biểu đồ 12 tháng">
        <input
          type="month"
          aria-label="Chọn tháng KPI"
          value={period}
          onChange={(e) => e.target.value && setPeriod(e.target.value)}
          style={{ width: 'auto' }}
        />
      </PageHeader>

      {list.error && <ErrorBox message={list.error} />}
      <div className="card table-wrap">
        {list.loading && !list.data ? <TableSkeleton /> : (
          <div className="table-scroll"><table>
            <thead>
              <tr><th>Nhân viên</th><th className="right">Chỉ tiêu</th><th className="right">Thực tế</th><th style={{ width: 200 }}>Hoàn thành</th><th className="right">Cơ hội thắng</th><th className="right">Pipeline mở</th><th /></tr>
            </thead>
            <tbody>
              {list.data?.map((k) => (
                <tr key={k.employeeId} className="clickable" onClick={() => setYearly({ employeeId: k.employeeId, name: k.employeeName, year })}>
                  <td><strong>{k.employeeName}</strong></td>
                  <td className="right">{k.target > 0 ? money(k.target) : '—'}</td>
                  <td className="right">{money(k.actual)}</td>
                  <td>
                    <div className="progress"><div className={k.achievementPercent >= 100 ? 'ok' : ''} style={{ width: `${Math.min(k.achievementPercent, 100)}%` }} /></div>
                    <small className="muted num">{percent(k.achievementPercent)}</small>
                  </td>
                  <td className="right">{k.wonDeals}</td>
                  <td className="right">{money(k.openPipelineValue)} <span className="muted">({k.openOpportunities})</span></td>
                  <td className="right nowrap" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="btn small" onClick={() => setYearly({ employeeId: k.employeeId, name: k.employeeName, year })}>
                      12 tháng
                    </button>{' '}
                    {isManager && (
                      <button type="button" className="btn small primary" onClick={() => { setFormError(null); setTarget({ employeeId: k.employeeId, name: k.employeeName, amount: String(k.target || '') }) }}>
                        Đặt chỉ tiêu
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {list.data?.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty">
                    <EmptyState message="Chưa có dữ liệu KPI trong kỳ này." />
                  </td>
                </tr>
              )}
            </tbody>
          </table></div>
        )}
      </div>

      {target && (
        <Modal variant="dialog" title="Đặt chỉ tiêu doanh thu" subtitle={`${target.name}, tháng ${month}/${year}`} onClose={() => setTarget(null)}>
          <form onSubmit={(e) => void save(e)}>
            {formError && <ErrorBox message={formError} />}
            <Field label="Chỉ tiêu doanh thu (₫)">
              <input type="number" min={0} step="any" required autoFocus value={target.amount} onChange={(e) => setTarget({ ...target, amount: e.target.value })} />
            </Field>
            <div className="modal-foot">
              <button type="button" className="btn" onClick={() => setTarget(null)}>Huỷ</button>
              <button className="btn primary" disabled={saving}>{saving ? 'Đang lưu…' : 'Lưu'}</button>
            </div>
          </form>
        </Modal>
      )}

      {yearly && (
        <Modal wide title={`KPI 12 tháng — ${yearly.name}`} subtitle={`Năm ${yearly.year}`} onClose={() => setYearly(null)}>
          <div className="status-bar">
            <span className="muted">Chọn năm theo dõi:</span>
            <div className="inline-actions">
              <button type="button" className="btn small" onClick={() => setYearly({ ...yearly, year: yearly.year - 1 })}>‹ {yearly.year - 1}</button>
              <strong>{yearly.year}</strong>
              <button type="button" className="btn small" onClick={() => setYearly({ ...yearly, year: yearly.year + 1 })}>{yearly.year + 1} ›</button>
            </div>
          </div>

          {yearData.error && <ErrorBox message={yearData.error} />}
          {yearData.loading ? <Loading /> : (
            <>
              <div className="detail-stats">
                <div className="mini-stat"><div className="k">Tổng chỉ tiêu năm</div><div className="v">{compact(totalYearTarget)}</div></div>
                <div className="mini-stat"><div className="k">Tổng thực tế năm</div><div className="v">{compact(totalYearActual)}</div></div>
                <div className="mini-stat"><div className="k">Tỷ lệ hoàn thành</div><div className="v num">{percent(totalYearPct)}</div></div>
              </div>

              <div style={{ height: 240, marginBottom: 18 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={(yearData.data ?? []).map((m) => ({ ...m, label: `T${m.month}` }))}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} />
                    <YAxis tickFormatter={(v: number) => compact(v)} width={60} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => money(Number(v))} />
                    <Legend iconType="plainline" />
                    <Bar dataKey="actual" name="Thực tế" fill="var(--chart-accent)" radius={[4, 4, 0, 0]} maxBarSize={28} />
                    <Line dataKey="target" name="Chỉ tiêu" stroke="var(--chart-target)" strokeWidth={1.75} strokeDasharray="4 4" dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>

              <div className="items-box">
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Tháng</th><th className="right">Chỉ tiêu</th><th className="right">Thực tế</th><th style={{ width: 160 }}>Hoàn thành</th></tr></thead>
                    <tbody>
                      {(yearData.data ?? []).map((m) => (
                        <tr key={m.month}>
                          <td><strong>Tháng {m.month}</strong></td>
                          <td className="right">{m.target > 0 ? money(m.target) : '—'}</td>
                          <td className="right">{money(m.actual)}</td>
                          <td>
                            <div className="progress"><div className={m.achievementPercent >= 100 ? 'ok' : ''} style={{ width: `${Math.min(m.achievementPercent, 100)}%` }} /></div>
                            <small className="muted num">{percent(m.achievementPercent)}</small>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </Modal>
      )}
    </>
  )
}

import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api } from '../api/client'
import type { Dashboard as DashboardData } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Avatar, Badge, ErrorBox, Loading } from '../components/ui'
import { compact, dateTime, money, percent, signedPercent } from '../format'
import { useApi } from '../hooks'
import { activityTypeLabel, customerStatusLabel, sourceLabel, stageLabel } from '../labels'

function Stat({ label, value, sub, tone, accent, progress, progressNote }: {
  label: string
  value: string
  sub?: string
  tone?: 'up' | 'down'
  accent?: boolean
  progress?: number
  progressNote?: string
}) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className={`value num${accent ? ' accent' : ''}`}>{value}</div>
      {sub && <div className={`sub ${tone ?? 'muted'}`}>{sub}</div>}
      {progress !== undefined && (
        <div className="stat-progress">
          <div className="progress"><div className={progress >= 100 ? 'ok' : ''} style={{ width: `${Math.min(100, Math.max(0, progress))}%` }} /></div>
          {progressNote && <div className="stat-progress-note">{progressNote}</div>}
        </div>
      )}
    </div>
  )
}

export default function Dashboard() {
  const { isManager } = useAuth()
  const [activityTab, setActivityTab] = useState<'upcoming' | 'overdue'>('upcoming')
  const [period] = useState(() => {
    const now = new Date()
    return { month: now.getMonth() + 1, year: now.getFullYear() }
  })
  const { data, error, loading } = useApi((signal) => api<DashboardData>('/api/dashboard', { signal }), [])

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox message={error} />
  if (!data) return null

  const s = data.summary
  const growthTone = s.revenueGrowthPercent >= 0 ? 'up' : 'down'

  const sourceData = [...data.customersBySource]
    .map((x) => ({ source: x.source, label: sourceLabel[x.source], count: x.count }))
    .sort((a, b) => b.count - a.count)
  const maxSourceCount = Math.max(1, ...sourceData.map((x) => x.count))

  const stageData = data.pipelineByStage.map((x) => ({
    stage: x.stage,
    label: stageLabel[x.stage],
    amount: x.amount,
    count: x.count,
  }))
  const maxStageAmount = Math.max(1, ...stageData.map((x) => x.amount))

  const totalStatusCount = data.customersByStatus.reduce((sum, x) => sum + x.count, 0)
  const total12mRevenue = data.revenueByMonth.reduce((sum, m) => sum + m.revenue, 0)
  const firstMonth = data.revenueByMonth[0]?.month
  const lastMonth = data.revenueByMonth[data.revenueByMonth.length - 1]?.month
  const rangeLabel = firstMonth && lastMonth
    ? `T${firstMonth.slice(5)}/${firstMonth.slice(2, 4)} – T${lastMonth.slice(5)}/${lastMonth.slice(2, 4)}`
    : `${period.year}`

  const activityItems = activityTab === 'upcoming'
    ? data.upcomingActivities
    : (data.overdueActivities ?? [])

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Tổng quan tháng {period.month}/{period.year}
          </h1>
          <p>Đạt {percent(s.targetAchievementPercent)} chỉ tiêu tháng, {s.openOpportunities} cơ hội đang mở</p>
        </div>
        <div className="actions">
          <Link to="/reports" className="btn">Xem báo cáo</Link>
          <Link to="/pipeline" className="btn primary">Cơ hội bán hàng</Link>
        </div>
      </div>

      <div className="stats">
        <Stat
          label="Doanh thu tháng này"
          value={compact(s.revenueThisMonth)}
          sub={`${signedPercent(s.revenueGrowthPercent)} so với tháng trước`}
          tone={growthTone}
          accent
          progress={s.targetAchievementPercent}
          progressNote={`Đạt ${percent(s.targetAchievementPercent)} chỉ tiêu (${compact(s.targetThisMonth)})`}
        />
        <Stat
          label="Khách hàng"
          value={String(s.totalCustomers)}
          sub={s.newCustomersThisMonth > 0 ? `+${s.newCustomersThisMonth} mới trong tháng` : 'Hồ sơ đang quản lý'}
        />
        <Stat
          label="Pipeline đang mở"
          value={compact(s.pipelineValue)}
          sub={`${s.openOpportunities} cơ hội, dự kiến ${compact(s.weightedPipelineValue)}`}
        />
        <Stat
          label="Tỷ lệ thắng (12 tháng)"
          value={percent(s.winRatePercent)}
          sub={`${s.activeContracts} hợp đồng hiệu lực`}
        />
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="chart-summary">
            <div>
              <div className="muted" style={{ fontSize: 13 }}>Doanh thu 12 tháng so với chỉ tiêu</div>
              <div className="chart-big num">{compact(total12mRevenue)}</div>
            </div>
            <span className="muted num" style={{ fontSize: 12.5 }}>{rangeLabel}</span>
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={data.revenueByMonth} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="month"
                tickFormatter={(m: string) => `T${m.slice(5)}`}
                axisLine={false}
                tickLine={false}
                dy={6}
              />
              <YAxis
                tickFormatter={(v: number) => compact(v)}
                width={68}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip formatter={(v) => money(Number(v))} />
              <Legend iconType="plainline" />
              <Line
                type="linear"
                dataKey="revenue"
                name="Doanh thu"
                stroke="var(--chart-accent)"
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--chart-accent)', strokeWidth: 0 }}
                activeDot={{ r: 5, fill: 'var(--chart-accent)', stroke: 'var(--card)', strokeWidth: 2 }}
              />
              <Line
                type="linear"
                dataKey="target"
                name="Chỉ tiêu"
                stroke="var(--chart-target)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={{ r: 4, fill: 'var(--chart-target)' }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card card-stack">
          <div className="card-head">
            <h3>Pipeline theo giai đoạn</h3>
            <span className="muted num" style={{ fontSize: 12.5 }}>{s.openOpportunities} đang mở</span>
          </div>
          {stageData.length === 0 ? (
            <p className="muted">Chưa có cơ hội nào</p>
          ) : (
            <div className="bar-list">
              {stageData.map((row) => {
                const widthPct = Math.round((row.amount / maxStageAmount) * 100)
                return (
                  <div className="bar-item" key={row.stage}>
                    <div className="bar-item-head">
                      <span className="bar-item-label">
                        <span className={`status-dot stage-dot-${row.stage}`} />
                        {row.label}
                      </span>
                      <span className="bar-item-val num">
                        {row.count} cơ hội, {compact(row.amount)}
                      </span>
                    </div>
                    <div className="bar-track">
                      <div
                        className={`bar-fill${row.stage === 'Negotiation' || row.stage === 'Won' ? ' accent' : ' muted'}`}
                        style={{ width: `${Math.max(widthPct, row.amount > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="card-foot-summary">
            <div className="card-foot-metrics">
              <div>
                <div className="muted" style={{ fontSize: 12 }}>Tổng giá trị mở</div>
                <div className="num" style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{compact(s.pipelineValue)}</div>
              </div>
              <div className="right">
                <div className="muted" style={{ fontSize: 12 }}>Dự kiến theo xác suất</div>
                <div className="num" style={{ fontSize: 15, fontWeight: 600, color: 'var(--primary)', marginTop: 2 }}>{compact(s.weightedPipelineValue)}</div>
              </div>
            </div>
            <Link to="/pipeline" className="text-link">Mở bảng Kanban →</Link>
          </div>
        </div>
      </div>

      <div className="grid-3">
        <div className="card">
          <div className="card-head">
            <h3>Khách hàng theo nguồn</h3>
            <span className="muted num" style={{ fontSize: 12.5 }}>{s.totalCustomers} hồ sơ</span>
          </div>
          {sourceData.length === 0 ? (
            <p className="muted">Chưa có dữ liệu nguồn khách hàng</p>
          ) : (
            <div className="bar-list">
              {sourceData.map((row, idx) => {
                const pct = Math.round((row.count / maxSourceCount) * 100)
                return (
                  <div className="bar-item" key={row.source}>
                    <div className="bar-item-head">
                      <span className="bar-item-label">{row.label}</span>
                      <span className="bar-item-val num">{row.count}</span>
                    </div>
                    <div className="bar-track">
                      <div
                        className={`bar-fill${idx === 0 ? ' accent' : ' muted'}`}
                        style={{ width: `${Math.max(pct, row.count > 0 ? 4 : 0)}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {isManager ? (
          <div className="card">
            <div className="card-head">
              <h3>Top nhân viên tháng này</h3>
              <Link to="/kpi" className="text-link">Xem KPI</Link>
            </div>
            {data.topSalespeople.length === 0 ? (
              <p className="muted">Chưa có doanh thu trong tháng</p>
            ) : (
              <div className="list">
                {data.topSalespeople.map((p, i) => (
                  <div className="list-row" key={p.employeeId}>
                    <span className="cell-user">
                      <span className={`rank${i === 0 ? ' top1' : ''}`}>{i + 1}</span>
                      <Avatar name={p.name} size={28} />
                      <span>
                        <strong>{p.name}</strong>
                        <br />
                        <span className="muted" style={{ fontSize: 12 }}>{p.wonDeals} cơ hội thắng</span>
                      </span>
                    </span>
                    <span className="num" style={{ fontSize: 13, fontWeight: 500 }}>{compact(p.revenue)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="card">
            <div className="card-head">
              <h3>Khách hàng theo trạng thái</h3>
              <span className="muted num" style={{ fontSize: 12.5 }}>{totalStatusCount}</span>
            </div>
            {data.customersByStatus.length === 0 ? (
              <p className="muted">Chưa có khách hàng</p>
            ) : (
              <div className="list">
                {data.customersByStatus.map((row) => {
                  const pct = totalStatusCount > 0 ? Math.round((row.count / totalStatusCount) * 100) : 0
                  return (
                    <div className="list-row" key={row.status}>
                      <Badge value={row.status} label={customerStatusLabel[row.status]} />
                      <span className="nowrap num" style={{ fontSize: 13 }}>
                        {row.count} <span className="muted">({pct}%)</span>
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        <div className="card card-stack">
          <div className="card-head">
            <h3>Lịch chăm sóc</h3>
            <span className={s.overdueActivities > 0 ? 'down num' : 'muted num'} style={{ fontSize: 12.5 }}>
              {s.overdueActivities > 0 ? `${s.overdueActivities} quá hạn` : `${s.pendingActivities} việc`}
            </span>
          </div>
          <div className="tabs" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className={`tab${activityTab === 'upcoming' ? ' active' : ''}`}
              onClick={() => setActivityTab('upcoming')}
            >
              Sắp tới ({Math.max(0, s.pendingActivities - s.overdueActivities)})
            </button>
            <button
              type="button"
              className={`tab${activityTab === 'overdue' ? ' active' : ''}`}
              onClick={() => setActivityTab('overdue')}
            >
              Quá hạn ({s.overdueActivities})
            </button>
          </div>
          {activityItems.length === 0 ? (
            <p className="muted">
              {activityTab === 'upcoming' ? 'Không có lịch chăm sóc sắp tới' : 'Không có công việc quá hạn'}
            </p>
          ) : (
            <div className="list">
              {activityItems.slice(0, 6).map((a) => (
                <Link className="list-row" key={a.id} to={`/activities?open=${a.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span>
                    <strong style={{ fontSize: 13 }}>{a.subject}</strong>
                    <br />
                    <span className="muted" style={{ fontSize: 12 }}>
                      {activityTypeLabel[a.type]}{a.customerName ? `, ${a.customerName}` : ''}
                    </span>
                  </span>
                  <span className={a.isOverdue ? 'down nowrap num' : 'muted nowrap num'} style={{ fontSize: 12 }}>
                    {dateTime(a.dueDate)}
                  </span>
                </Link>
              ))}
            </div>
          )}
          <div style={{ marginTop: 'auto', paddingTop: 12 }}>
            <Link to="/activities" className="text-link">Xem toàn bộ lịch chăm sóc →</Link>
          </div>
        </div>
      </div>

      {isManager && data.customersByStatus.length > 0 && (
        <div className="card">
          <div className="card-head">
            <h3>Phân bố khách hàng theo trạng thái</h3>
            <span className="muted num" style={{ fontSize: 12.5 }}>{totalStatusCount} tổng</span>
          </div>
          <div className="detail-stats" style={{ marginBottom: 0 }}>
            {data.customersByStatus.map((row) => {
              const pct = totalStatusCount > 0 ? Math.round((row.count / totalStatusCount) * 100) : 0
              return (
                <div className="mini-stat" key={row.status}>
                  <div className="inline-actions" style={{ justifyContent: 'space-between' }}>
                    <Badge value={row.status} label={customerStatusLabel[row.status]} />
                    <span className="muted num" style={{ fontSize: 12 }}>{pct}%</span>
                  </div>
                  <div className="v num">{row.count}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

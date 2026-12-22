import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Area, CartesianGrid, ComposedChart, Legend, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api } from '../api/client'
import type { Dashboard as DashboardData } from '../api/types'
import { useAuth } from '../auth/useAuth'
import { Icon } from '../components/icons'
import { Avatar, Badge, ErrorBox, Loading } from '../components/ui'
import { compact, dateTime, money } from '../format'
import { useApi } from '../hooks'
import { activityTypeLabel, customerStatusLabel, sourceLabel, stageLabel } from '../labels'

function Stat({ label, value, sub, tone }: {
  label: string; value: string; sub?: string; tone?: 'up' | 'down'
}) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className="value num">{value}</div>
      {sub && <div className={`sub ${tone ?? 'muted'}`}>{sub}</div>}
    </div>
  )
}

export default function Dashboard() {
  const { isManager } = useAuth()
  const [period] = useState(() => {
    const now = new Date()
    return { month: now.getMonth() + 1, year: now.getFullYear() }
  })
  const { data, error, loading } = useApi(() => api<DashboardData>('/api/dashboard'), [])

  if (loading && !data) return <Loading />
  if (error) return <ErrorBox message={error} />
  if (!data) return null

  const s = data.summary
  const growthTone = s.revenueGrowthPercent >= 0 ? 'up' : 'down'
  const growthPrefix = s.revenueGrowthPercent >= 0 ? '+' : '-'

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
  const clampedTarget = Math.min(100, Math.max(0, s.targetAchievementPercent))
  const firstMonth = data.revenueByMonth[0]?.month
  const lastMonth = data.revenueByMonth[data.revenueByMonth.length - 1]?.month
  const rangeLabel = firstMonth && lastMonth ? `T${firstMonth.slice(5)}/${firstMonth.slice(2, 4)} – T${lastMonth.slice(5)}/${lastMonth.slice(2, 4)}` : `${period.year}`

  return (
    <>
      <div className="page-head">
        <div>
          <h1>
            Tháng {period.month} <span className="period-year">{period.year}</span>
          </h1>
          <p>Đạt {s.targetAchievementPercent}% chỉ tiêu tháng · {s.openOpportunities} cơ hội đang mở</p>
        </div>
        <div className="actions">
          <Link to="/reports" className="btn">
            <Icon name="barChart" size={16} /> Xem báo cáo
          </Link>
          <Link to="/pipeline" className="btn primary">
            <Icon name="trending" size={16} /> Cơ hội bán hàng
          </Link>
        </div>
      </div>

      <div className="stats-editorial">
        <div className="card stat stat-hero">
          <div className="stat-hero-body">
            <div className="label">Doanh thu tháng này</div>
            <div className="value serif num accent">{compact(s.revenueThisMonth)}</div>
            <div className={`sub ${growthTone}`}>
              {growthPrefix}{Math.abs(s.revenueGrowthPercent)}% so với tháng trước
            </div>
          </div>
          <div className="voucher-object" aria-hidden="true">
            <div className="voucher-top">
              <span className="voucher-tag">SỔ KỲ {String(period.month).padStart(2, '0')}/{String(period.year).slice(-2)}</span>
              <span className="voucher-seal">N</span>
            </div>
            <div className="voucher-metric">{s.targetAchievementPercent}% chỉ tiêu</div>
            <div className="voucher-rule"><span style={{ width: `${clampedTarget}%` }} /></div>
            <div className="voucher-foot">
              <span>Mục tiêu</span>
              <span>{compact(s.targetThisMonth)}</span>
            </div>
          </div>
        </div>

        <Stat
          label="Khách hàng"
          value={String(s.totalCustomers)}
          sub={s.newCustomersThisMonth > 0 ? `+${s.newCustomersThisMonth} mới trong tháng` : 'Hồ sơ đang quản lý'}
        />
        <Stat
          label="Pipeline đang mở"
          value={compact(s.pipelineValue)}
          sub={`${s.openOpportunities} cơ hội · dự kiến ${compact(s.weightedPipelineValue)}`}
        />
        <Stat
          label="Tỷ lệ thắng (12 tháng)"
          value={`${s.winRatePercent}%`}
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
            <span className="code">{rangeLabel}</span>
          </div>
          <ResponsiveContainer width="100%" height={300}>
            <ComposedChart data={data.revenueByMonth} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="spruceWash" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--chart-accent)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--chart-accent)" stopOpacity={0.01} />
                </linearGradient>
              </defs>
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
                width={64}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip formatter={(v) => money(Number(v))} />
              <Legend iconType="plainline" />
              <Area
                type="monotone"
                dataKey="revenue"
                name="Doanh thu"
                stroke="var(--chart-accent)"
                strokeWidth={2}
                fill="url(#spruceWash)"
                activeDot={{ r: 4, fill: 'var(--chart-accent)', stroke: 'var(--card)', strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="target"
                name="Chỉ tiêu"
                stroke="var(--chart-target)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                dot={false}
                activeDot={{ r: 3, fill: 'var(--chart-target)' }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div className="card card-stack">
          <div className="card-head">
            <h3>Pipeline theo giai đoạn</h3>
            <span className="muted mono" style={{ fontSize: 12 }}>{s.openOpportunities} mở</span>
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
                      <span className="bar-item-val">
                        {row.count} · {compact(row.amount)}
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
                <div className="mono" style={{ fontSize: 15, fontWeight: 500, marginTop: 2 }}>{compact(s.pipelineValue)}</div>
              </div>
              <div className="right">
                <div className="muted" style={{ fontSize: 12 }}>Dự kiến theo xác suất</div>
                <div className="mono" style={{ fontSize: 15, fontWeight: 500, color: 'var(--primary)', marginTop: 2 }}>{compact(s.weightedPipelineValue)}</div>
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
            <span className="muted mono" style={{ fontSize: 12 }}>{s.totalCustomers} hồ sơ</span>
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
                      <span className="bar-item-val">{row.count}</span>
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
              <Link to="/kpi" className="text-link">KPI</Link>
            </div>
            {data.topSalespeople.length === 0 ? (
              <p className="muted">Chưa có doanh thu trong tháng</p>
            ) : (
              <div className="list">
                {data.topSalespeople.map((p, i) => (
                  <div className="list-row" key={p.employeeId}>
                    <span className="cell-user">
                      <span className={`rank${i === 0 ? ' top1' : ''}`}>{String(i + 1).padStart(2, '0')}</span>
                      <Avatar name={p.name} size={28} />
                      <span>
                        <strong>{p.name}</strong>
                        <br />
                        <span className="muted" style={{ fontSize: 12 }}>{p.wonDeals} cơ hội thắng</span>
                      </span>
                    </span>
                    <span className="mono" style={{ fontSize: 13 }}>{compact(p.revenue)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="card">
            <div className="card-head">
              <h3>Khách hàng theo trạng thái</h3>
              <span className="muted mono" style={{ fontSize: 12 }}>{totalStatusCount}</span>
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
                      <span className="nowrap mono" style={{ fontSize: 13 }}>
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
            <h3>Lịch chăm sóc sắp tới</h3>
            <span className={s.overdueActivities > 0 ? 'down mono' : 'muted mono'} style={{ fontSize: 12 }}>
              {s.overdueActivities > 0 ? `${s.overdueActivities} quá hạn` : `${s.pendingActivities} việc`}
            </span>
          </div>
          {data.upcomingActivities.length === 0 ? (
            <p className="muted">Không có lịch chăm sóc sắp tới</p>
          ) : (
            <div className="list">
              {data.upcomingActivities.slice(0, 6).map((a) => (
                <div className="list-row" key={a.id}>
                  <span>
                    <strong style={{ fontSize: 13 }}>{a.subject}</strong>
                    <br />
                    <span className="muted" style={{ fontSize: 12 }}>
                      {activityTypeLabel[a.type]} · {a.customerName ?? '—'}
                    </span>
                  </span>
                  <span className={a.isOverdue ? 'down nowrap mono' : 'muted nowrap mono'} style={{ fontSize: 12 }}>
                    {dateTime(a.dueDate)}
                  </span>
                </div>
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
            <span className="muted mono" style={{ fontSize: 12 }}>{totalStatusCount} tổng</span>
          </div>
          <div className="detail-stats" style={{ marginBottom: 0 }}>
            {data.customersByStatus.map((row) => {
              const pct = totalStatusCount > 0 ? Math.round((row.count / totalStatusCount) * 100) : 0
              return (
                <div className="mini-stat" key={row.status}>
                  <div className="inline-actions" style={{ justifyContent: 'space-between' }}>
                    <Badge value={row.status} label={customerStatusLabel[row.status]} />
                    <span className="muted mono" style={{ fontSize: 12 }}>{pct}%</span>
                  </div>
                  <div className="v">{row.count}</div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </>
  )
}

import { useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { api, downloadFile, errorMessage } from '../api/client'
import type { ReportOverview } from '../api/types'
import { Icon } from '../components/icons'
import { Badge, ErrorBox, Loading, PageHeader } from '../components/ui'
import { useToast } from '../components/useToast'
import { compact, date, money, num, percent } from '../format'
import { useApi } from '../hooks'
import { stageLabel } from '../labels'

export default function Reports() {
  const toast = useToast()
  const [currentDate] = useState(() => {
    const now = new Date()
    return { year: now.getFullYear(), month: now.getMonth() + 1 }
  })
  const [year, setYear] = useState(currentDate.year)
  const [kpiMonth, setKpiMonth] = useState(currentDate.month)
  const [exporting, setExporting] = useState<string | null>(null)

  const report = useApi((signal) => api<ReportOverview>('/api/reports/overview', { query: { year }, signal }), [year])

  async function exportCsv(entity: 'customers' | 'opportunities' | 'quotes' | 'contracts' | 'kpi', label: string) {
    setExporting(entity)
    try {
      await downloadFile(`/api/reports/export/${entity}`, `${entity}.csv`, entity === 'kpi' ? { year, month: kpiMonth } : undefined)
      toast.success(`Đã xuất báo cáo ${label} (CSV/Excel).`)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setExporting(null)
    }
  }

  const d = report.data
  const maxCityCount = Math.max(1, ...(d?.byCity.map((c) => c.customerCount) ?? [1]))

  return (
    <>
      <PageHeader title="Báo cáo & Phân tích" subtitle="Tổng hợp hiệu suất kinh doanh, phễu chuyển đổi và xuất dữ liệu CSV UTF-8">
        <div className="inline-actions">
          <button type="button" className="btn small" aria-label={`Năm ${year - 1}`} onClick={() => setYear((y) => y - 1)}>‹ {year - 1}</button>
          <span className="num" style={{ minWidth: 48, textAlign: 'center', fontWeight: 600 }}>{year}</span>
          <button type="button" className="btn small" aria-label={`Năm ${year + 1}`} onClick={() => setYear((y) => y + 1)}>{year + 1} ›</button>
        </div>
      </PageHeader>

      <div className="card" style={{ marginBottom: 16 }}>
        <div className="inline-actions" style={{ justifyContent: 'space-between' }}>
          <div>
            <h3 style={{ marginBottom: 4 }}>Xuất dữ liệu báo cáo (CSV UTF-8)</h3>
            <span className="muted" style={{ fontSize: 13 }}>Định dạng UTF-8 BOM, mở trực tiếp trên Microsoft Excel không lỗi dấu tiếng Việt</span>
          </div>
          <div className="inline-actions">
            {([
              ['customers', 'Khách hàng'],
              ['opportunities', 'Cơ hội'],
              ['quotes', 'Báo giá'],
              ['contracts', 'Hợp đồng'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="btn small"
                disabled={exporting !== null}
                onClick={() => void exportCsv(key, label)}
              >
                <Icon name="download" size={14} /> {exporting === key ? 'Đang xuất…' : label}
              </button>
            ))}
            <select
              aria-label="Chọn tháng xuất KPI"
              style={{ width: 'auto', height: 32, fontSize: 12.5 }}
              value={kpiMonth}
              onChange={(e) => setKpiMonth(Number(e.target.value))}
            >
              {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                <option key={m} value={m}>Tháng {m}</option>
              ))}
            </select>
            <button
              type="button"
              className="btn small"
              disabled={exporting !== null}
              onClick={() => void exportCsv('kpi', `KPI tháng ${kpiMonth}/${year}`)}
            >
              <Icon name="download" size={14} /> {exporting === 'kpi' ? 'Đang xuất…' : `KPI T${kpiMonth}`}
            </button>
          </div>
        </div>
      </div>

      {report.error && <ErrorBox message={report.error} />}
      {report.loading ? <Loading /> : d && (
        <>
          <div className="stats">
            <div className="card stat">
              <div className="label">Doanh thu năm {d.year}</div>
              <div className="value num accent">{compact(d.totalRevenue)}</div>
              <div className="sub muted">Chỉ tiêu {compact(d.totalTarget)}, đạt {percent(d.achievementPercent)}</div>
            </div>
            <div className="card stat">
              <div className="label">Tỷ lệ chốt thắng</div>
              <div className="value num">{percent(d.winRatePercent)}</div>
              <div className="sub muted">{d.totalWonDeals} thắng, {d.totalLostDeals} thất bại</div>
            </div>
            <div className="card stat">
              <div className="label">Giá trị trung bình / cơ hội</div>
              <div className="value num">{compact(d.avgDealSize)}</div>
              <div className="sub muted">Tính trên {d.totalWonDeals} cơ hội thắng</div>
            </div>
            <div className="card stat">
              <div className="label">Hợp đồng đang hiệu lực</div>
              <div className="value num">{compact(d.activeContractsValue)}</div>
              <div className="sub muted">{d.expiringContracts.length} hợp đồng hết hạn trong 60 ngày</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3>Doanh thu &amp; Chỉ tiêu 12 tháng ({d.year})</h3>
              <ResponsiveContainer width="100%" height={300}>
                <ComposedChart data={d.monthlyPerformance.map((m) => ({ ...m, label: `T${m.month}` }))}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" axisLine={false} tickLine={false} dy={6} />
                  <YAxis tickFormatter={(v: number) => compact(v)} width={64} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v) => money(Number(v))} />
                  <Legend iconType="plainline" />
                  <Bar dataKey="revenue" name="Doanh thu" radius={[4, 4, 0, 0]} maxBarSize={32}>
                    {d.monthlyPerformance.map((m) => (
                      <Cell
                        key={m.month}
                        fill={d.year === currentDate.year && m.month === currentDate.month ? 'var(--chart-accent)' : 'var(--chart-neutral)'}
                      />
                    ))}
                  </Bar>
                  <Line
                    type="linear"
                    dataKey="target"
                    name="Chỉ tiêu"
                    stroke="var(--chart-target)"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>

            <div className="card">
              <h3>Phễu chuyển đổi cơ hội</h3>
              <div className="bar-list">
                {d.conversionFunnel.map((f) => (
                  <div className="bar-item" key={f.stage}>
                    <div className="bar-item-head">
                      <span className="bar-item-label">
                        <span className={`status-dot stage-dot-${f.stage}`} />
                        {stageLabel[f.stage]}
                      </span>
                      <span className="bar-item-val num">
                        {f.count} ({percent(f.sharePercent)}), {compact(f.amount)}
                      </span>
                    </div>
                    <div className="bar-track">
                      <div
                        className={`bar-fill${f.stage === 'Won' ? ' accent' : ' muted'}`}
                        style={{
                          width: `${Math.max(f.sharePercent, f.count > 0 ? 4 : 0)}%`,
                          background: f.stage === 'Lost' ? 'var(--red)' : undefined,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="grid-2">
            <div className="card">
              <h3>Doanh thu theo ngành nghề khách hàng</h3>
              {d.byIndustry.length === 0 ? <p className="muted">Chưa có dữ liệu</p> : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={d.byIndustry} layout="vertical" margin={{ top: 4, right: 16, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" tickFormatter={(v: number) => compact(v)} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="industry" width={104} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v) => money(Number(v))} />
                    <Bar dataKey="wonRevenue" name="Doanh thu thắng" fill="var(--chart-accent)" radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>

            <div className="card">
              <h3>Khách hàng theo khu vực</h3>
              {d.byCity.length === 0 ? <p className="muted">Chưa có dữ liệu</p> : (
                <div className="bar-list">
                  {d.byCity.map((c, idx) => (
                    <div className="bar-item" key={c.city}>
                      <div className="bar-item-head">
                        <span className="bar-item-label">{c.city}</span>
                        <span className="bar-item-val">{c.customerCount} khách hàng</span>
                      </div>
                      <div className="bar-track">
                        <div
                          className={`bar-fill${idx === 0 ? ' accent' : ' muted'}`}
                          style={{ width: `${Math.max(Math.round((c.customerCount / maxCityCount) * 100), 4)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid-2" style={{ marginBottom: 0 }}>
            <div className="card">
              <h3>Top sản phẩm &amp; dịch vụ</h3>
              {d.topProducts.length === 0 ? <p className="muted">Chưa có báo giá được chấp nhận</p> : (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th>Sản phẩm / Dịch vụ</th><th className="right">SL</th><th className="right">Doanh số</th></tr></thead>
                    <tbody>
                      {d.topProducts.map((p) => (
                        <tr key={p.productName}>
                          <td><strong>{p.productName}</strong></td>
                          <td className="right num">{num(p.totalQuantity)}</td>
                          <td className="right nowrap num">{money(p.totalRevenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="card">
              <h3>Hợp đồng hết hạn trong 60 ngày</h3>
              {d.expiringContracts.length === 0 ? <p className="muted">Không có hợp đồng nào sắp hết hạn</p> : (
                <div className="list">
                  {d.expiringContracts.map((c) => (
                    <Link className="list-row" key={c.id} to={`/contracts?open=${c.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span className="code">{c.code}</span>
                          <strong>{c.customerName}</strong>
                        </div>
                        <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>{c.title}, <span className="num">{money(c.value)}</span></div>
                      </div>
                      <div className="right nowrap">
                        <Badge value={c.daysRemaining <= 14 ? 'Terminated' : 'PendingSignature'} label={`Còn ${c.daysRemaining} ngày`} />
                        <div className="muted num" style={{ fontSize: 12, marginTop: 2 }}>{date(c.endDate)}</div>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}

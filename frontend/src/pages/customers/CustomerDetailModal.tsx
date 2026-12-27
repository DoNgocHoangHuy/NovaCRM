import type { Contact, CustomerOverview } from '../../api/types'
import { AttachmentsPanel } from '../../components/AttachmentsPanel'
import { Icon } from '../../components/icons'
import { NotesPanel } from '../../components/NotesPanel'
import { Badge, Modal } from '../../components/ui'
import { date, dateTime, money } from '../../format'
import {
  activityStatusLabel, activityTypeLabel, contractStatusLabel, customerStatusLabel,
  customerTypeLabel, localizeLabel, quoteStatusLabel, sourceLabel, stageLabel,
} from '../../labels'

export type CustomerDetailTab =
  | 'info'
  | 'timeline'
  | 'notes'
  | 'files'
  | 'contacts'
  | 'opportunities'
  | 'quotes'
  | 'contracts'
  | 'activities'

export function CustomerDetailModal({
  overview,
  tab,
  onTabChange,
  isManager,
  onClose,
  onEdit,
  onDelete,
  onNavigate,
  onReloadOverview,
  onAddContact,
  onEditContact,
  onDeleteContact,
}: {
  overview: CustomerOverview
  tab: CustomerDetailTab
  onTabChange: (tab: CustomerDetailTab) => void
  isManager: boolean
  onClose: () => void
  onEdit: (id: string) => void
  onDelete: (id: string, name: string) => void
  onNavigate: (url: string) => void
  onReloadOverview: (id: string) => void
  onAddContact: () => void
  onEditContact: (contact: Contact) => void
  onDeleteContact: (contact: Contact) => void
}) {
  const detail = overview.customer

  return (
    <Modal wide title={detail.name} subtitle={`${detail.code}, ${customerTypeLabel[detail.type]}`} onClose={onClose}>
      <div className="status-bar">
        <div className="inline-actions">
          <Badge value={detail.status} label={customerStatusLabel[detail.status]} />
          <span className="muted">Phụ trách: <strong>{detail.ownerName ?? 'Chưa gán'}</strong></span>
        </div>
        <div className="inline-actions">
          <button type="button" className="btn small primary" onClick={() => onEdit(detail.id)}>Chỉnh sửa</button>
          {isManager && (
            <button type="button" className="btn small danger" onClick={() => onDelete(detail.id, detail.name)}>Xoá</button>
          )}
        </div>
      </div>

      <div className="detail-stats">
        <div className="mini-stat"><div className="k">Doanh thu thắng</div><div className="v">{money(detail.totalWonRevenue)}</div></div>
        <div className="mini-stat"><div className="k">Cơ hội</div><div className="v">{detail.opportunityCount}</div></div>
        <div className="mini-stat"><div className="k">Báo giá</div><div className="v">{overview.quotes.length}</div></div>
        <div className="mini-stat"><div className="k">Hợp đồng</div><div className="v">{overview.contracts.length}</div></div>
      </div>

      <div className="tabs" style={{ overflowX: 'auto' }}>
        {([
          ['info', 'Thông tin'],
          ['timeline', `Dòng thời gian (${overview.timeline?.length ?? 0})`],
          ['notes', 'Ghi chú'],
          ['files', 'Tài liệu'],
          ['contacts', `Liên hệ (${detail.contacts.length})`],
          ['opportunities', `Cơ hội (${overview.opportunities.length})`],
          ['quotes', `Báo giá (${overview.quotes.length})`],
          ['contracts', `Hợp đồng (${overview.contracts.length})`],
          ['activities', `Chăm sóc (${overview.activities.length})`],
        ] as const).map(([key, label]) => (
          <button key={key} type="button" className={`tab nowrap${tab === key ? ' active' : ''}`} onClick={() => onTabChange(key)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'info' && (
        <div className="detail-grid">
          <div className="detail-item"><div className="k">Email</div><div className="v">{detail.email ?? '—'}</div></div>
          <div className="detail-item"><div className="k">Số điện thoại</div><div className="v">{detail.phone ?? '—'}</div></div>
          <div className="detail-item"><div className="k">Website</div><div className="v">{detail.website ?? '—'}</div></div>
          <div className="detail-item"><div className="k">Mã số thuế</div><div className="v">{detail.taxCode ?? '—'}</div></div>
          <div className="detail-item"><div className="k">Ngành nghề</div><div className="v">{detail.industry ?? '—'}</div></div>
          <div className="detail-item"><div className="k">Nguồn khách hàng</div><div className="v">{sourceLabel[detail.source]}</div></div>
          <div className="detail-item"><div className="k">Tỉnh / Thành phố</div><div className="v">{detail.city ?? '—'}</div></div>
          <div className="detail-item"><div className="k">Ngày tạo</div><div className="v">{date(detail.createdAt)}</div></div>
          <div className="detail-item span2"><div className="k">Địa chỉ</div><div className="v">{detail.address ?? '—'}</div></div>
          <div className="detail-item span2"><div className="k">Ghi chú</div><div className="v">{detail.notes ?? '—'}</div></div>
        </div>
      )}

      {tab === 'timeline' && (
        overview.timeline?.length ? (
          <div className="timeline">
            {overview.timeline.map((ev) => (
              <div key={ev.id} className="timeline-item">
                <div className="timeline-head">
                  <strong>{ev.title}</strong>
                  <div className="inline-actions">
                    {ev.badge && <Badge value={ev.badge} label={localizeLabel(ev.badge)} />}
                    <span className="muted" style={{ fontSize: 12 }}>{dateTime(ev.timestamp)}</span>
                  </div>
                </div>
                {ev.subtitle && <div className="muted" style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{ev.subtitle}</div>}
                <div className="inline-actions" style={{ justifyContent: 'space-between', marginTop: 6 }}>
                  <span className="muted" style={{ fontSize: 12 }}>{ev.author ? `Bởi ${ev.author}` : ''}</span>
                  {ev.link && (
                    <button type="button" className="btn small" onClick={() => onNavigate(ev.link!)}>
                      Mở bản ghi →
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : <div className="empty" style={{ padding: 24 }}>Chưa có sự kiện nào trên dòng thời gian.</div>
      )}

      {tab === 'notes' && (
        <NotesPanel entityType="Customer" entityId={detail.id} onChanged={() => onReloadOverview(detail.id)} />
      )}

      {tab === 'files' && (
        <AttachmentsPanel entityType="Customer" entityId={detail.id} category="CustomerDoc" />
      )}

      {tab === 'contacts' && (
        <div>
          <div className="section-head" style={{ marginTop: 0 }}>
            <h4>Danh sách người liên hệ</h4>
            <button type="button" className="btn small primary" onClick={onAddContact}>
              <Icon name="plus" size={14} /> Thêm liên hệ
            </button>
          </div>
          {detail.contacts.length === 0 ? <p className="muted">Chưa có người liên hệ nào.</p> : (
            <div className="contact-list">
              {detail.contacts.map((ct) => (
                <div className="contact-card" key={ct.id}>
                  <div>
                    <div className="inline-actions">
                      <strong>{ct.fullName}</strong>
                      {ct.isPrimary && <Badge value="Customer" label="Liên hệ chính" />}
                    </div>
                    <div className="meta">
                      {ct.position && <span>{ct.position}</span>}
                      {ct.phone && <span>SĐT: {ct.phone}</span>}
                      {ct.email && <span>Email: {ct.email}</span>}
                    </div>
                  </div>
                  <div className="inline-actions">
                    <button type="button" className="btn small" onClick={() => onEditContact(ct)}>Sửa</button>
                    <button type="button" className="btn small danger" onClick={() => onDeleteContact(ct)}>Xoá</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'opportunities' && (
        overview.opportunities.length === 0 ? <p className="muted">Khách hàng chưa có cơ hội bán hàng nào.</p> : (
          <div className="items-box"><div className="table-scroll"><table>
            <thead><tr><th>Mã</th><th>Cơ hội</th><th>Giai đoạn</th><th className="right">Giá trị</th><th>Dự kiến chốt</th></tr></thead>
            <tbody>
              {overview.opportunities.map((o) => (
                <tr key={o.id} className="clickable" onClick={() => onNavigate(`/pipeline?open=${o.id}`)}>
                  <td className="code nowrap">{o.code}</td>
                  <td><strong>{o.title}</strong></td>
                  <td><Badge value={o.stage} label={stageLabel[o.stage]} /></td>
                  <td className="right nowrap"><strong>{money(o.amount)}</strong></td>
                  <td className="nowrap">{date(o.expectedCloseDate)}</td>
                </tr>
              ))}
            </tbody>
          </table></div></div>
        )
      )}

      {tab === 'quotes' && (
        overview.quotes.length === 0 ? <p className="muted">Khách hàng chưa có báo giá nào.</p> : (
          <div className="items-box"><div className="table-scroll"><table>
            <thead><tr><th>Mã</th><th>Ngày lập</th><th>Hiệu lực đến</th><th className="right">Tổng tiền</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {overview.quotes.map((q) => (
                <tr key={q.id} className="clickable" onClick={() => onNavigate(`/quotes?open=${q.id}`)}>
                  <td className="code nowrap">{q.code}</td>
                  <td className="nowrap">{date(q.issueDate)}</td>
                  <td className="nowrap">{date(q.validUntil)}</td>
                  <td className="right nowrap"><strong>{money(q.total)}</strong></td>
                  <td><Badge value={q.status} label={quoteStatusLabel[q.status]} /></td>
                </tr>
              ))}
            </tbody>
          </table></div></div>
        )
      )}

      {tab === 'contracts' && (
        overview.contracts.length === 0 ? <p className="muted">Khách hàng chưa có hợp đồng nào.</p> : (
          <div className="items-box"><div className="table-scroll"><table>
            <thead><tr><th>Mã</th><th>Hợp đồng</th><th>Thời hạn</th><th className="right">Giá trị</th><th>Trạng thái</th></tr></thead>
            <tbody>
              {overview.contracts.map((c) => (
                <tr key={c.id} className="clickable" onClick={() => onNavigate(`/contracts?open=${c.id}`)}>
                  <td className="code nowrap">{c.code}</td>
                  <td><strong>{c.title}</strong></td>
                  <td className="nowrap">{date(c.startDate)} → {date(c.endDate)}</td>
                  <td className="right nowrap"><strong>{money(c.value)}</strong></td>
                  <td><Badge value={c.status} label={contractStatusLabel[c.status]} /></td>
                </tr>
              ))}
            </tbody>
          </table></div></div>
        )
      )}

      {tab === 'activities' && (
        overview.activities.length === 0 ? <p className="muted">Chưa có lịch sử chăm sóc nào.</p> : (
          <div className="list">
            {overview.activities.map((a) => (
              <div className="list-row" key={a.id} style={{ cursor: 'pointer' }} onClick={() => onNavigate(`/activities?open=${a.id}`)}>
                <div>
                  <strong>{a.subject}</strong>
                  <div className="muted">{activityTypeLabel[a.type]}, <span className={a.isOverdue ? 'down' : ''}>{dateTime(a.dueDate)}</span></div>
                </div>
                <Badge value={a.status} label={activityStatusLabel[a.status]} />
              </div>
            ))}
          </div>
        )
      )}
    </Modal>
  )
}

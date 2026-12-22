import type { ContractDetail, QuoteDetail } from '../api/types'
import { date, money } from '../format'
import { contractStatusLabel, quoteStatusLabel } from '../labels'

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín']
const UNITS = ['', ' nghìn', ' triệu', ' tỷ', ' nghìn tỷ']

function readTriple(n: number, full: boolean): string {
  const h = Math.floor(n / 100)
  const t = Math.floor((n % 100) / 10)
  const u = n % 10
  let s = ''
  if (h > 0 || full) {
    s += `${DIGITS[h]} trăm`
    if (t === 0 && u > 0) s += ' lẻ'
  }
  if (t > 1) {
    s += `${s ? ' ' : ''}${DIGITS[t]} mươi`
    if (u === 1) s += ' mốt'
    else if (u === 5) s += ' lăm'
    else if (u > 0) s += ` ${DIGITS[u]}`
  } else if (t === 1) {
    s += `${s ? ' ' : ''}mười`
    if (u === 5) s += ' lăm'
    else if (u > 0) s += ` ${DIGITS[u]}`
  } else if (u > 0) {
    s += `${s ? ' ' : ''}${DIGITS[u]}`
  }
  return s
}

/** Đọc số tiền VND thành chữ tiếng Việt chuẩn thương mại. */
export function moneyInWords(amount: number): string {
  const num = Math.round(Math.abs(amount))
  if (num === 0) return 'Không đồng'
  const groups: number[] = []
  let rem = num
  while (rem > 0) {
    groups.push(rem % 1000)
    rem = Math.floor(rem / 1000)
  }
  const parts: string[] = []
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] === 0) continue
    parts.push(`${readTriple(groups[i], i < groups.length - 1)}${UNITS[i] ?? ''}`)
  }
  const text = `${parts.join(' ').trim()} đồng`
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function esc(s: string | null | undefined): string {
  return (s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function openPrintWindow(title: string, bodyHtml: string) {
  const win = window.open('', '_blank', 'width=920,height=760')
  if (!win) {
    window.alert('Trình duyệt đã chặn cửa sổ in. Hãy cho phép popup để in tài liệu.')
    return
  }
  win.document.write(`<!doctype html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>${esc(title)}</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #171b2d; margin: 0; padding: 32px 40px; font-size: 13.5px; line-height: 1.5; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #4f46e5; padding-bottom: 16px; margin-bottom: 24px; }
    .company h2 { margin: 0 0 4px; color: #4f46e5; font-size: 20px; }
    .company p { margin: 0; color: #555; font-size: 12.5px; }
    .doc-meta { text-align: right; }
    .doc-meta h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: .02em; }
    .doc-meta p { margin: 2px 0; font-size: 12.5px; color: #444; }
    .info-box { display: grid; grid-template-columns: 1fr 1fr; gap: 12px 24px; background: #f8f9fc; border: 1px solid #e5e7eb; border-radius: 8px; padding: 14px 18px; margin-bottom: 22px; }
    .info-box .label { font-size: 11.5px; color: #666; text-transform: uppercase; font-weight: 600; }
    .info-box .val { font-weight: 600; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    th { background: #eef0ff; color: #171b2d; text-align: left; padding: 10px 12px; border: 1px solid #d9deea; font-size: 12px; text-transform: uppercase; }
    td { padding: 9px 12px; border: 1px solid #e5e7eb; }
    .r { text-align: right; } .c { text-align: center; }
    .totals { margin-left: auto; width: 320px; }
    .totals .row { display: flex; justify-content: space-between; padding: 5px 0; }
    .totals .grand { font-size: 16px; font-weight: 700; color: #4f46e5; border-top: 2px solid #4f46e5; padding-top: 8px; margin-top: 4px; }
    .words { margin-top: 12px; font-style: italic; color: #333; }
    .notes { margin-top: 16px; padding: 12px 16px; background: #fafbfd; border-left: 3px solid #4f46e5; }
    .signs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 48px; text-align: center; }
    .signs .role { font-weight: 700; text-transform: uppercase; }
    .signs .sub { font-size: 12px; color: #666; margin-bottom: 64px; }
    .toolbar { text-align: right; margin-bottom: 18px; }
    .toolbar button { background: #4f46e5; color: #fff; border: 0; padding: 9px 18px; border-radius: 8px; cursor: pointer; font-weight: 600; }
    @media print { .toolbar { display: none; } body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="toolbar"><button onclick="window.print()">In / Lưu PDF</button></div>
  ${bodyHtml}
</body>
</html>`)
  win.document.close()
  win.focus()
}

export function printQuote(q: QuoteDetail) {
  const rows = q.items.map((it, i) => `
    <tr>
      <td class="c">${i + 1}</td>
      <td>${esc(it.description)}</td>
      <td class="r">${it.quantity}</td>
      <td class="r">${esc(money(it.unitPrice))}</td>
      <td class="r">${it.discountPercent}%</td>
      <td class="r"><strong>${esc(money(it.lineTotal))}</strong></td>
    </tr>
  `).join('')

  openPrintWindow(`Báo giá ${q.code}`, `
    <div class="header">
      <div class="company">
        <h2>CÔNG TY GIẢI PHÁP CÔNG NGHỆ NOVACRM</h2>
        <p>Địa chỉ: TP. Đà Nẵng, Việt Nam</p>
        <p>Email: contact@novacrm.local · Hotline: 1900 8888</p>
      </div>
      <div class="doc-meta">
        <h1>BẢNG BÁO GIÁ</h1>
        <p>Số: <strong>${esc(q.code)}</strong></p>
        <p>Trạng thái: ${esc(quoteStatusLabel[q.status])}</p>
      </div>
    </div>

    <div class="info-box">
      <div><div class="label">Kính gửi khách hàng</div><div class="val">${esc(q.customerName)}</div></div>
      <div><div class="label">Ngày lập báo giá</div><div class="val">${esc(date(q.issueDate))}</div></div>
      <div><div class="label">Hiệu lực đến ngày</div><div class="val">${esc(date(q.validUntil))}</div></div>
      <div><div class="label">Thuế suất VAT</div><div class="val">${q.taxPercent}%</div></div>
    </div>

    <table>
      <thead>
        <tr>
          <th class="c" style="width:46px">STT</th>
          <th>Tên hàng hoá / Dịch vụ</th>
          <th class="r" style="width:70px">SL</th>
          <th class="r" style="width:130px">Đơn giá</th>
          <th class="r" style="width:70px">CK</th>
          <th class="r" style="width:140px">Thành tiền</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>

    <div class="totals">
      <div class="row"><span>Tạm tính:</span><span>${esc(money(q.subTotal))}</span></div>
      <div class="row"><span>Thuế VAT (${q.taxPercent}%):</span><span>${esc(money(q.taxAmount))}</span></div>
      <div class="row grand"><span>TỔNG CỘNG:</span><span>${esc(money(q.total))}</span></div>
    </div>

    <div class="words"><strong>Bằng chữ:</strong> ${esc(moneyInWords(q.total))}.</div>
    ${q.notes ? `<div class="notes"><strong>Ghi chú:</strong><br/>${esc(q.notes).replace(/\n/g, '<br/>')}</div>` : ''}

    <div class="signs">
      <div><div class="role">Đại diện khách hàng</div><div class="sub">(Ký, ghi rõ họ tên & đóng dấu)</div></div>
      <div><div class="role">Đại diện NovaCRM</div><div class="sub">(Ký, ghi rõ họ tên & đóng dấu)</div></div>
    </div>
  `)
}

export function printContract(c: ContractDetail) {
  openPrintWindow(`Hợp đồng ${c.code}`, `
    <div class="header">
      <div class="company">
        <h2>CÔNG TY GIẢI PHÁP CÔNG NGHỆ NOVACRM</h2>
        <p>Địa chỉ: TP. Đà Nẵng, Việt Nam</p>
        <p>Email: contact@novacrm.local · Hotline: 1900 8888</p>
      </div>
      <div class="doc-meta">
        <h1>HỢP ĐỒNG KINH TẾ</h1>
        <p>Số hợp đồng: <strong>${esc(c.code)}</strong></p>
        <p>Trạng thái: ${esc(contractStatusLabel[c.status])}</p>
      </div>
    </div>

    <div class="info-box">
      <div style="grid-column: span 2"><div class="label">Nội dung hợp đồng</div><div class="val">${esc(c.title)}</div></div>
      <div><div class="label">Bên A (Khách hàng)</div><div class="val">${esc(c.customerName)}</div></div>
      <div><div class="label">Bên B (Nhà cung cấp)</div><div class="val">Công ty Giải pháp Công nghệ NovaCRM</div></div>
      <div><div class="label">Ngày bắt đầu</div><div class="val">${esc(date(c.startDate))}</div></div>
      <div><div class="label">Ngày kết thúc</div><div class="val">${esc(date(c.endDate))}</div></div>
      <div><div class="label">Ngày ký kết</div><div class="val">${esc(date(c.signedDate))}</div></div>
      <div><div class="label">Giá trị hợp đồng</div><div class="val" style="color:#4f46e5;font-size:15px">${esc(money(c.value))}</div></div>
    </div>

    <div class="words"><strong>Giá trị bằng chữ:</strong> ${esc(moneyInWords(c.value))}.</div>
    ${c.paymentTerms ? `<div class="notes"><strong>Điều khoản thanh toán:</strong><br/>${esc(c.paymentTerms).replace(/\n/g, '<br/>')}</div>` : ''}
    ${c.notes ? `<div class="notes"><strong>Điều khoản bổ sung / Ghi chú:</strong><br/>${esc(c.notes).replace(/\n/g, '<br/>')}</div>` : ''}

    <div class="signs">
      <div><div class="role">Đại diện Bên A</div><div class="sub">(Ký, ghi rõ họ tên & đóng dấu)</div></div>
      <div><div class="role">Đại diện Bên B</div><div class="sub">(Ký, ghi rõ họ tên & đóng dấu)</div></div>
    </div>
  `)
}

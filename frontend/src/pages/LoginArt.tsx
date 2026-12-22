import { BrandMark } from '../components/icons'

export function LoginShowcase() {
  return (
    <section className="login-media" aria-hidden="true">
      <div className="login-media-dots" />
      <div className="login-media-glow" />

      <div className="login-media-head">
        <div className="login-media-brand">
          <BrandMark />
          <div className="brand-meta">
            <span className="brand-text">NovaCRM</span>
            <span className="brand-sub">Quản trị quan hệ khách hàng</span>
          </div>
        </div>

        <div className="login-media-copy">
          <h2>
            Theo dõi khách hàng, báo giá
            <br />
            và công nợ hợp đồng
          </h2>
          <p>Để không bỏ sót cuộc gọi hay đợt thu tiền nào</p>
        </div>
      </div>

      <div className="login-media-stage">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1000 620"
          className="login-media-svg"
          fontFamily="'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', sans-serif"
        >
          <defs>
            <filter id="loginBoardShadow" x="-15%" y="-15%" width="135%" height="145%">
              <feDropShadow dx="0" dy="24" stdDeviation="24" floodColor="#021412" floodOpacity="0.46" />
            </filter>
            <filter id="loginCardShadow" x="-15%" y="-15%" width="135%" height="150%">
              <feDropShadow dx="0" dy="16" stdDeviation="18" floodColor="#021412" floodOpacity="0.34" />
            </filter>
            <filter id="dealShadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#0f172a" floodOpacity="0.06" />
            </filter>
          </defs>

          {/* Nghiêng nhẹ -4.5° tại y=88 nên mép trên ở x=1000 là y ≈ 88 - 948*sin(4.5°) ≈ 13 > 0 (sát tiêu đề và không bị cắt) */}
          <g transform="translate(52 88) rotate(-4.5)">
            {/* Khung cửa sổ ứng dụng */}
            <rect
              x="0" y="0" width="1020" height="680" rx="20"
              fill="#f8fafc"
              stroke="rgba(255,255,255,0.65)" strokeWidth="1.5"
              filter="url(#loginBoardShadow)"
            />

            {/* Thanh tiêu đề cửa sổ */}
            <path d="M20 0 H1000 A20 20 0 0 1 1020 20 V64 H0 V20 A20 20 0 0 1 20 0 Z" fill="#ffffff" />
            <line x1="0" y1="64" x2="1020" y2="64" stroke="#e2e8f0" strokeWidth="1" />
            <text x="28" y="40" fontSize="20" fontWeight="700" fill="#0f172a">Cơ hội bán hàng</text>

            {/* Pill tóm tắt gọn trên thanh tiêu đề */}
            <rect x="224" y="21" width="104" height="26" rx="13" fill="#f1f5f9" />
            <text x="240" y="39" fontSize="12.5" fontWeight="600" fill="#475569">46 cơ hội</text>
            <rect x="336" y="21" width="112" height="26" rx="13" fill="#e6f4f2" />
            <text x="352" y="39" fontSize="12.5" fontWeight="600" fill="#0f766e">6,1 tỷ mở</text>

            {/* Cột 1: Tiếp cận */}
            <rect x="22" y="82" width="234" height="496" rx="14" fill="#eef2f6" />
            <circle cx="42" cy="108" r="5" fill="#64748b" />
            <text x="55" y="113" fontSize="14.5" fontWeight="600" fill="#0f172a">Tiếp cận</text>
            <text x="228" y="113" fontSize="12.5" fontWeight="600" fill="#64748b" textAnchor="end">3</text>

            <g filter="url(#dealShadow)">
              <rect x="32" y="130" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="46" y="158" fontSize="14.5" fontWeight="600" fill="#0f172a">VLXD Hoà Bình</text>
            <text x="46" y="186" fontSize="18" fontWeight="700" fill="#0f766e">86,5 triệu</text>
            <rect x="46" y="206" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="46" y="206" width="46" height="6" rx="3" fill="#64748b" />

            <g filter="url(#dealShadow)">
              <rect x="32" y="248" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="46" y="276" fontSize="14.5" fontWeight="600" fill="#0f172a">Nội thất Gỗ Việt</text>
            <text x="46" y="304" fontSize="18" fontWeight="700" fill="#0f766e">42,8 triệu</text>
            <rect x="46" y="324" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="46" y="324" width="46" height="6" rx="3" fill="#64748b" />

            <g filter="url(#dealShadow)">
              <rect x="32" y="366" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="46" y="394" fontSize="14.5" fontWeight="600" fill="#0f172a">Bao bì Sông Hàn</text>
            <text x="46" y="422" fontSize="18" fontWeight="700" fill="#0f766e">128,4 triệu</text>
            <rect x="46" y="442" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="46" y="442" width="46" height="6" rx="3" fill="#64748b" />

            {/* Cột 2: Đánh giá */}
            <rect x="270" y="82" width="234" height="496" rx="14" fill="#eef2f6" />
            <circle cx="290" cy="108" r="5" fill="#2563eb" />
            <text x="303" y="113" fontSize="14.5" fontWeight="600" fill="#0f172a">Đánh giá</text>
            <text x="476" y="113" fontSize="12.5" fontWeight="600" fill="#64748b" textAnchor="end">2</text>

            <g filter="url(#dealShadow)">
              <rect x="280" y="130" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="294" y="158" fontSize="14.5" fontWeight="600" fill="#0f172a">Logistics Cảng Xanh</text>
            <text x="294" y="186" fontSize="18" fontWeight="700" fill="#0f766e">215 triệu</text>
            <rect x="294" y="206" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="294" y="206" width="84" height="6" rx="3" fill="#2563eb" />

            <g filter="url(#dealShadow)">
              <rect x="280" y="248" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="294" y="276" fontSize="14.5" fontWeight="600" fill="#0f172a">Phòng khám Tâm Đức</text>
            <text x="294" y="304" fontSize="18" fontWeight="700" fill="#0f766e">64,5 triệu</text>
            <rect x="294" y="324" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="294" y="324" width="84" height="6" rx="3" fill="#2563eb" />

            {/* Cột 3: Báo giá */}
            <rect x="518" y="82" width="234" height="496" rx="14" fill="#eef2f6" />
            <circle cx="538" cy="108" r="5" fill="#d97706" />
            <text x="551" y="113" fontSize="14.5" fontWeight="600" fill="#0f172a">Báo giá</text>
            <text x="724" y="113" fontSize="12.5" fontWeight="600" fill="#64748b" textAnchor="end">2</text>

            <g filter="url(#dealShadow)">
              <rect x="528" y="130" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="542" y="158" fontSize="14.5" fontWeight="600" fill="#0f172a">Thực phẩm Đồng Xanh</text>
            <text x="542" y="186" fontSize="18" fontWeight="700" fill="#0f766e">340 triệu</text>
            <rect x="542" y="206" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="542" y="206" width="124" height="6" rx="3" fill="#d97706" />

            <g filter="url(#dealShadow)">
              <rect x="528" y="248" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="542" y="276" fontSize="14.5" fontWeight="600" fill="#0f172a">Cơ khí Tân Tiến</text>
            <text x="542" y="304" fontSize="18" fontWeight="700" fill="#0f766e">97,2 triệu</text>
            <rect x="542" y="324" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="542" y="324" width="124" height="6" rx="3" fill="#d97706" />

            {/* Cột 4: Đàm phán */}
            <rect x="766" y="82" width="234" height="496" rx="14" fill="#eef2f6" />
            <circle cx="786" cy="108" r="5" fill="#0f766e" />
            <text x="799" y="113" fontSize="14.5" fontWeight="600" fill="#0f172a">Đàm phán</text>
            <text x="972" y="113" fontSize="12.5" fontWeight="600" fill="#64748b" textAnchor="end">2</text>

            <g filter="url(#dealShadow)">
              <rect x="776" y="130" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="790" y="158" fontSize="14.5" fontWeight="600" fill="#0f172a">Thép Nam Việt</text>
            <text x="790" y="186" fontSize="18" fontWeight="700" fill="#0f766e">520 triệu</text>
            <rect x="790" y="206" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="790" y="206" width="160" height="6" rx="3" fill="#0f766e" />

            <g filter="url(#dealShadow)">
              <rect x="776" y="248" width="214" height="106" rx="10" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1" />
            </g>
            <text x="790" y="276" fontSize="14.5" fontWeight="600" fill="#0f172a">Y tế An Khang</text>
            <text x="790" y="304" fontSize="18" fontWeight="700" fill="#0f766e">73,5 triệu</text>
            <rect x="790" y="324" width="186" height="6" rx="3" fill="#e2e8f0" />
            <rect x="790" y="324" width="160" height="6" rx="3" fill="#0f766e" />
          </g>

          {/* Thẻ Chốt thắng nổi */}
          <g transform="translate(490 384) rotate(2.5)">
            <rect
              x="0" y="0" width="396" height="120" rx="16"
              fill="#ffffff"
              stroke="#e2e8f0" strokeWidth="1"
              filter="url(#loginCardShadow)"
            />
            <circle cx="58" cy="60" r="34" fill="#e6f4f2" />
            <circle cx="58" cy="60" r="27" fill="#0f766e" />
            <path d="M58 42L62.5 55.5L76 60L62.5 64.5L58 78L53.5 64.5L40 60L53.5 55.5Z" fill="#fbbf24" />
            <text x="110" y="46" fontSize="15" fontWeight="600" fill="#0f766e">Chốt thắng</text>
            <text x="110" y="80" fontSize="26" fontWeight="700" fill="#0f172a">480 triệu đồng</text>
            <text x="110" y="102" fontSize="12.5" fontWeight="500" fill="#64748b">Hợp đồng triển khai ERP, Minh Long</text>
          </g>
        </svg>
      </div>
    </section>
  )
}

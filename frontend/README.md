# NovaCRM — Frontend (React 19 + TypeScript + Vite 8)

Giao diện quản trị web của hệ thống **NovaCRM**, xây dựng trên **React 19**, **TypeScript**, **Vite 8**, **React Router 7**, **Recharts 3** và **SignalR** (`@microsoft/signalr`), với hệ thiết kế **Be Vietnam Pro + Xanh ngọc `#0f766e`** hỗ trợ đầy đủ **Light / Dark Mode** và responsive trên mobile.

## Yêu cầu & Chạy nhanh

**Yêu cầu**: Node.js 22+ và Backend NovaCRM đang chạy (mặc định tại `http://localhost:5273`).

```bash
cd frontend
npm install
npm run dev
# Mở trình duyệt tại http://localhost:5173
```

## Biến môi trường

| Biến | Mặc định (Dev) | Mặc định (Prod / Docker) | Mô tả |
|---|---|---|---|
| `VITE_API_URL` | `http://localhost:5273` | `""` (cùng origin qua Nginx proxy) | URL gốc của Backend API và SignalR Hub |
| `VITE_DEMO` | `true` (trong `.env.development`) | `false` | Chỉ bật nút chọn nhanh tài khoản demo trên trang Đăng nhập khi chạy demo/bảo vệ; khi `false`, thông tin demo không được đóng gói vào bundle production |

## Lệnh kiểm tra & Build

```bash
npm run lint          # Kiểm tra mã nguồn bằng Oxlint
npm test -- --run     # Chạy toàn bộ 18 unit & page integration tests (Vitest + RTL)
npm run build         # Kiểm tra TypeScript (tsc -b) và đóng gói production (Vite)
npm run preview       # Xem thử bản build production cục bộ
```

## Cấu trúc mã nguồn

```text
src/
├── api/          # HTTP client (AccessToken trong RAM, HttpOnly cookie refresh, RFC 5987 download, AbortSignal)
├── auth/         # AuthContext (applySession, refreshProfile), ProtectedRoute
├── components/   # Layout (Ctrl+K, Chuông thông báo, SignalR, Đổi mật khẩu, Avatar), Modal stack, FilterChips, TableSkeleton, EmptyState, NotesPanel, AttachmentsPanel, AsyncCombobox
├── pages/        # 12+ trang nghiệp vụ lazy-loaded (Dashboard, Customers, Pipeline, Quotes, Contracts, Activities, Products, Employees, Kpi, Reports, AuditLogs, RecycleBin, Login/Forgot/Reset)
├── realtime/     # Kết nối SignalR tự động làm mới token, tự kết nối lại và xử lý SessionRevoked
├── styles/       # CSS chia module: tokens, layout, controls, surfaces, features, login, responsive
├── test/         # Unit tests & Page integration tests (Vitest + React Testing Library)
└── utils/        # Mẫu in PDF Báo giá/Hợp đồng (đọc số tiền bằng chữ), định dạng tiền/phần trăm vi-VN
```

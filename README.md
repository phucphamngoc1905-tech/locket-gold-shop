# Locket Gold Store (Frontend + Backend riêng)

Website bán Locket Gold tích hợp **VietQR / PayOS / SePay** và kết nối trực tiếp tới Reseller API v1 của `https://triutheis.id.vn`, hỗ trợ lưu trữ **Supabase PostgreSQL**.

## Cấu trúc thư mục

- `backend/`: Node.js + Express API riêng (lưu `CTV_API_KEY` bảo mật trên server, quản lý đơn hàng, tạo mã VietQR/PayOS, duyệt đơn & gọi `POST /api/v1/dns/export`).
- `backend/sql/supabase_schema.sql`: Schema PostgreSQL sẵn sàng chạy trên Supabase SQL Editor (có bật RLS khóa public Data API).
- `frontend/`: React + Vite (trang bán hàng `/` với chọn gói, nhập username/link Locket, hiện mã VietQR & trang quản trị `/admin`).

## Kết nối Supabase PostgreSQL

1. Mở Supabase Dashboard → **Connect** → copy chuỗi kết nối PostgreSQL (`DATABASE_URL`).
   - Lưu ý: Trên gói Render Free (chỉ hỗ trợ IPv4), hãy ưu tiên dùng **Session Pooler** hoặc **Transaction Pooler** (`*.pooler.supabase.com`) thay vì direct host `db.<ref>.supabase.co` nếu gặp lỗi `ENETUNREACH`.
2. Dán `DATABASE_URL` vào `backend/.env` hoặc mục Environment trên Render.
3. Khi backend khởi động, hệ thống sẽ **tự động tạo bảng & seed gói mặc định** (hoặc bạn có thể chạy trước file `backend/sql/supabase_schema.sql` trong Supabase SQL Editor để bật thêm RLS).
   - Nếu không đặt `DATABASE_URL`, backend tự fallback về lưu file JSON trong `backend/data/`.

## Cách chạy local

### 1. Chạy Backend (cổng 4000)

```bash
cd backend
npm install
npm run dev
```

Cấu hình trong `backend/.env` (tham khảo `backend/.env.example`):
- `DATABASE_URL`: Chuỗi kết nối Supabase PostgreSQL (khuyến nghị)
- `TOKEN_SECRET`: Secret ký phiên đăng nhập khách (tùy chọn)
- `CTV_API_KEY`: API Key CTV của bạn
- `ADMIN_PASSWORD`: Mật khẩu đăng nhập `/admin` (hãy đổi khỏi mặc định)
- `BANK_ID`, `BANK_ACCOUNT`, `BANK_ACCOUNT_NAME`: Tài khoản nhận tiền VietQR
- `WEBHOOK_SECRET`, `PAYOS_*`: Tự động kích hoạt khi tiền về

### 2. Chạy Frontend (cổng 5173)

```bash
cd frontend
npm install
npm run dev
```

Mở trình duyệt:
- Trang bán hàng: `http://localhost:5173`
- Trang quản trị: `http://localhost:5173/admin`

## Webhook tự động duyệt đơn

- **SePay / Casso / SMS**: Trỏ về `POST /api/webhook/bank` (kèm header `Authorization: Apikey <WEBHOOK_SECRET>` hoặc `x-webhook-secret`).
- **PayOS**: Trỏ về `POST /api/webhook/payos` (tự động xác thực chữ ký HMAC-SHA256 bằng `PAYOS_CHECKSUM_KEY`).

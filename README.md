# Locket Gold Store (Frontend + Backend riêng)

Website bán Locket Gold tích hợp thanh toán **VietQR qua SePay**, kết nối trực tiếp tới Reseller API v1 của `https://triutheis.id.vn` và hỗ trợ lưu trữ **Supabase PostgreSQL**.

## Cấu trúc thư mục

- `backend/`: Node.js + Express API riêng (lưu `CTV_API_KEY` bảo mật trên server, quản lý đơn hàng, tạo mã VietQR, duyệt đơn & gọi `POST /api/v1/dns/export`).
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
- `DATABASE_URL`: Chuỗi kết nối Supabase PostgreSQL (bắt buộc trên production)
- `DATABASE_SSL_CA`: Nội dung PEM root certificate Supabase để xác minh TLS khi PostgreSQL báo lỗi chứng chỉ tự ký
- `TOKEN_SECRET`: Secret ngẫu nhiên ký phiên đăng nhập, tối thiểu 32 byte (bắt buộc trên production)
- `CTV_API_KEY`: API Key CTV của bạn (bắt buộc trên production để xác minh và kích hoạt gói)
- `CTV_LOW_BALANCE_THRESHOLD`: Ngưỡng lượt upstream còn lại để cảnh báo Discord (mặc định 10)
- `ADMIN_PASSWORD`: Mật khẩu đăng nhập `/admin`, tối thiểu 16 byte trên production
- `BANK_ID`, `BANK_ACCOUNT`, `BANK_ACCOUNT_NAME`: Tài khoản nhận tiền VietQR
- `WEBHOOK_SECRET`: API key webhook SePay để xác thực thông báo thanh toán

Production sẽ dừng khởi động nếu thiếu Supabase, API key reseller hoặc hai secret quản trị. Danh sách gói bán và gói CTV được đối chiếu với `GET /api/v1/packages` của upstream; nếu không xác minh được hoặc mã gói không khớp, shop tạm dừng nhận đơn và CTV không thể kích hoạt gói đó.

### 2. Chạy Frontend (cổng 5173)

```bash
cd frontend
npm install
npm run dev
```

Mở trình duyệt:
- Trang bán hàng: `http://localhost:5173`
- Trang quản trị: `http://localhost:5173/admin`
- Cổng CTV tách riêng: `http://localhost:5173/ctv` (đăng nhập bằng mã do admin cấp)

Khách đăng nhập bằng Google hoặc Email/SĐT cùng mật khẩu. Cổng đăng nhập OTP qua số điện thoại đã được gỡ.

## Webhook tự động duyệt đơn

- **SePay**: Trỏ webhook về `POST /api/webhook/bank`, kèm header `Authorization: Apikey <WEBHOOK_SECRET>` hoặc `x-webhook-secret`. Webhook tự đối soát đơn shop và nạp lượt CTV theo mã chuyển khoản.

Cảnh báo Discord số dư upstream dùng webhook đã cấu hình trong `/admin` hoặc `DISCORD_WEBHOOK_URL`. Khi phản hồi nâng cấp trả số lượt còn lại không vượt `CTV_LOW_BALANCE_THRESHOLD`, shop gửi cảnh báo; cảnh báo được giới hạn một lần mỗi 6 giờ cho đến khi số dư tăng lại trên ngưỡng.

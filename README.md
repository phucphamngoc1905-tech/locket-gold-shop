# Locket Gold Store (Frontend + Backend riêng)

Website bán Locket Gold tích hợp **VietQR** và kết nối trực tiếp tới Reseller API v1 của `https://triutheis.id.vn`.

## Cấu trúc thư mục

- `backend/`: Node.js + Express API riêng (lưu `CTV_API_KEY` bảo mật trên server, quản lý đơn hàng, tạo mã VietQR, duyệt đơn & gọi `POST /api/v1/dns/export`).
- `frontend/`: React + Vite (trang bán hàng `/` với chọn gói, nhập username/link Locket, hiện mã VietQR & trang quản trị `/admin`).

## Cách chạy

### 1. Chạy Backend (cổng 4000)

```bash
cd backend
npm install
npm run dev
```

Chỉnh cấu hình trong `backend/.env` (hoặc chỉnh trực tiếp trong mục **Cài đặt VietQR** ở `/admin`):
- `CTV_API_KEY`: API Key CTV của bạn
- `ADMIN_PASSWORD`: Mật khẩu đăng nhập `/admin` (mặc định `admin123`, hãy đổi lại)
- `BANK_ID`, `BANK_ACCOUNT`, `BANK_ACCOUNT_NAME`: Tài khoản nhận tiền VietQR

### 2. Chạy Frontend (cổng 5173)

```bash
cd frontend
npm install
npm run dev
```

Mở trình duyệt:
- Trang bán hàng: `http://localhost:5173`
- Trang quản trị: `http://localhost:5173/admin`

## Webhook tự động duyệt đơn (tùy chọn)

Nếu bạn dùng SePay hoặc Casso, trỏ webhook về `POST /api/webhook/bank` (kèm header `x-webhook-secret` nếu cấu hình `WEBHOOK_SECRET` trong `.env`). Khi có giao dịch chuyển khoản chứa mã đơn (`LGxxxxxx`) đủ số tiền, backend sẽ tự động gọi `POST /api/v1/dns/export` để kích hoạt cho khách.

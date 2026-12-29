import dotenv from 'dotenv';

dotenv.config();

export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || '',
  databaseSslCa: process.env.DATABASE_SSL_CA || '',
  tokenSecret: process.env.TOKEN_SECRET || '',
  frontendOrigin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  ctvBaseUrl: (process.env.CTV_BASE_URL || 'https://triutheis.id.vn').replace(/\/$/, ''),
  ctvApiKey: process.env.CTV_API_KEY || '',
  upstreamLowBalanceThreshold: Number.isFinite(Number(process.env.CTV_LOW_BALANCE_THRESHOLD || 10))
    ? Math.max(0, Number(process.env.CTV_LOW_BALANCE_THRESHOLD || 10))
    : 10,
  adminPassword: process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'admin123'),
  bank: {
    id: process.env.BANK_ID || 'MB',
    account: process.env.BANK_ACCOUNT || '',
    accountName: process.env.BANK_ACCOUNT_NAME || '',
  },
  webhookSecret: process.env.WEBHOOK_SECRET || '',
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
  firebaseApiKey:
    process.env.FIREBASE_API_KEY || 'AIzaSyDPy8KNhV9JvgaTXu_A-rf4VYSHHdqFHN0',
  discordWebhookUrl: process.env.DISCORD_WEBHOOK_URL || '',
};

/**
 * Giá bán lẻ mặc định cho khách (đồng bộ theo Bảng giá CTV trên triutheis.id.vn).
 * Có thể chỉnh sửa trực tiếp hoặc cập nhật qua trang /admin.
 */
export const DEFAULT_RETAIL_PACKAGES = [
  {
    packageId: 'trial',
    name: 'Gói dùng thử',
    badge: 'Miễn phí',
    days: 5,
    price: 0,
    originalPrice: 10000,
    features: ['Trải nghiệm đầy đủ Locket Gold', 'Hỗ trợ iOS & Android', 'Kích hoạt nhanh chóng'],
    active: true,
  },
  {
    packageId: '3_month',
    name: 'Locket Gold 3 Tháng',
    badge: 'Bán chạy',
    days: 90,
    price: 15000,
    originalPrice: 199000,
    features: ['Đầy đủ tính năng Gold & Photobooth', 'Không giới hạn AI & Filter', 'Hỗ trợ cài đặt 1-1'],
    active: true,
  },
  {
    packageId: 'ctv_pkg_1797701604',
    name: 'Locket Gold 6 Tháng',
    badge: 'Tiết kiệm',
    days: 180,
    price: 30000,
    originalPrice: 299000,
    features: ['Sử dụng ổn định 180 ngày', 'Cập nhật filter & nhãn dán mới', 'Bảo hành trọn gói'],
    active: true,
  },
  {
    packageId: '1_year',
    name: 'Locket Gold 1 Năm',
    badge: 'Ưu đãi lớn',
    days: 365,
    price: 50000,
    originalPrice: 399000,
    features: ['Trọn vẹn 365 ngày Locket Gold', 'Ưu tiên hỗ trợ kỹ thuật', 'Đổi máy miễn phí 1 lần'],
    active: true,
  },
  {
    packageId: 'lifetime',
    name: 'Locket Gold Vĩnh Viễn',
    badge: 'VIP Trọn Đời',
    days: null,
    price: 100000,
    originalPrice: 599000,
    features: ['Dùng vĩnh viễn không gia hạn', 'Mở khóa toàn bộ tính năng VIP', 'Hỗ trợ trọn đời'],
    active: true,
  },
];

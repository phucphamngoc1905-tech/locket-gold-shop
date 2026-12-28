-- Supabase PostgreSQL schema for Locket Gold Store
-- Run in Supabase SQL Editor (optional — backend also creates tables automatically on startup when DATABASE_URL is set).

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  identifier TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL DEFAULT 'local',
  firebase_uid TEXT,
  google_sub TEXT,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS packages (
  package_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT '',
  days INTEGER,
  price INTEGER NOT NULL DEFAULT 0,
  original_price INTEGER NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  order_code TEXT PRIMARY KEY,
  payos_order_code BIGINT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  raw_input TEXT NOT NULL DEFAULT '',
  package_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  days INTEGER,
  amount INTEGER NOT NULL DEFAULT 0,
  os TEXT NOT NULL DEFAULT 'ios',
  mitm_apps JSONB NOT NULL DEFAULT '[]'::jsonb,
  contact TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_payment',
  payment JSONB NOT NULL DEFAULT '{}'::jsonb,
  activation_result JSONB,
  activation_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  activated_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_username ON orders(LOWER(username));
CREATE INDEX IF NOT EXISTS idx_orders_payos_code ON orders(payos_order_code) WHERE payos_order_code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lock down Supabase public PostgREST Data API (anon/authenticated roles).
-- Backend connects directly via DATABASE_URL (postgres role), which bypasses RLS safely.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;

-- Default retail packages seed
INSERT INTO packages (package_id, name, badge, days, price, original_price, features, active, sort_order)
VALUES
  ('trial', 'Gói dùng thử', 'Miễn phí', 5, 0, 10000, '["Trải nghiệm đầy đủ Locket Gold","Hỗ trợ iOS & Android","Kích hoạt nhanh chóng"]'::jsonb, TRUE, 0),
  ('3_month', 'Locket Gold 3 Tháng', 'Bán chạy', 90, 15000, 199000, '["Đầy đủ tính năng Gold & Photobooth","Không giới hạn AI & Filter","Hỗ trợ cài đặt 1-1"]'::jsonb, TRUE, 1),
  ('ctv_pkg_1797701604', 'Locket Gold 6 Tháng', 'Tiết kiệm', 180, 30000, 299000, '["Sử dụng ổn định 180 ngày","Cập nhật filter & nhãn dán mới","Bảo hành trọn gói"]'::jsonb, TRUE, 2),
  ('1_year', 'Locket Gold 1 Năm', 'Ưu đãi lớn', 365, 50000, 399000, '["Trọn vẹn 365 ngày Locket Gold","Ưu tiên hỗ trợ kỹ thuật","Đổi máy miễn phí 1 lần"]'::jsonb, TRUE, 3),
  ('lifetime', 'Locket Gold Vĩnh Viễn', 'VIP Trọn Đời', NULL, 100000, 599000, '["Dùng vĩnh viễn không gia hạn","Mở khóa toàn bộ tính năng VIP","Hỗ trợ trọn đời"]'::jsonb, TRUE, 4)
ON CONFLICT (package_id) DO NOTHING;

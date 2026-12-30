-- Supabase PostgreSQL schema for Locket Gold Store
-- Run in Supabase SQL Editor (optional — backend also creates/migrates tables automatically on startup when DATABASE_URL is set).

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  identifier TEXT NOT NULL UNIQUE,
  provider TEXT NOT NULL DEFAULT 'local',
  firebase_uid TEXT,
  google_sub TEXT,
  password_hash TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS admin_collaborators (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  access_code_hash TEXT NOT NULL DEFAULT '',
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  credit_balance INTEGER NOT NULL DEFAULT 0,
  price_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
  customization JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  auth_version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS access_code_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS credit_balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS price_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS customization JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_admin_collaborators_active ON admin_collaborators(active);

CREATE TABLE IF NOT EXISTS packages (
  package_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  badge TEXT NOT NULL DEFAULT '',
  days INTEGER,
  price INTEGER NOT NULL DEFAULT 0,
  original_price INTEGER NOT NULL DEFAULT 0,
  cost_price INTEGER NOT NULL DEFAULT 0,
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS orders (
  order_code TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  username TEXT NOT NULL,
  raw_input TEXT NOT NULL DEFAULT '',
  package_id TEXT NOT NULL,
  package_name TEXT NOT NULL,
  days INTEGER,
  original_amount INTEGER NOT NULL DEFAULT 0,
  coupon_code TEXT,
  discount_amount INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0,
  cost_price INTEGER NOT NULL DEFAULT 0,
  os TEXT NOT NULL DEFAULT 'ios',
  mitm_apps JSONB NOT NULL DEFAULT '[]'::jsonb,
  contact TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_payment',
  payment JSONB NOT NULL DEFAULT '{}'::jsonb,
  activation_result JSONB,
  activation_error TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  activated_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  payment_expires_at TIMESTAMPTZ,
  revocation_requested_at TIMESTAMPTZ,
  revocation_request_note TEXT NOT NULL DEFAULT ''
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS collaborator_id TEXT REFERENCES admin_collaborators(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS credit_cost INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_orders_collaborator_id ON orders(collaborator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS collaborator_topups (
  order_code TEXT PRIMARY KEY,
  collaborator_id TEXT NOT NULL REFERENCES admin_collaborators(id) ON DELETE CASCADE,
  credits INTEGER NOT NULL CHECK (credits > 0),
  amount INTEGER NOT NULL CHECK (amount > 0),
  status TEXT NOT NULL DEFAULT 'pending_payment',
  payment JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ,
  payment_expires_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_collaborator_topups_owner ON collaborator_topups(collaborator_id, created_at DESC);

CREATE TABLE IF NOT EXISTS collaborator_credit_ledger (
  id TEXT PRIMARY KEY,
  collaborator_id TEXT NOT NULL REFERENCES admin_collaborators(id) ON DELETE CASCADE,
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference_id TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_collaborator_credit_ledger_owner ON collaborator_credit_ledger(collaborator_id, created_at DESC);

-- Safe migrations for existing deployments
ALTER TABLE packages ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS original_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS revocation_requested_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS revocation_request_note TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_username ON orders(LOWER(username));
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);

CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'fixed',
  platform TEXT NOT NULL DEFAULT 'all',
  package_id TEXT NOT NULL DEFAULT '',
  value INTEGER NOT NULL DEFAULT 0,
  max_discount INTEGER,
  min_amount INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'all';
ALTER TABLE coupons ADD COLUMN IF NOT EXISTS package_id TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS webhook_logs (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  order_code TEXT,
  amount INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_logs_created_at ON webhook_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_order_code ON webhook_logs(order_code) WHERE order_code IS NOT NULL;

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Lock down Supabase public PostgREST Data API (anon/authenticated roles).
-- Backend connects directly via DATABASE_URL (postgres role), which bypasses RLS safely.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_collaborators ENABLE ROW LEVEL SECURITY;
ALTER TABLE packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE collaborator_topups ENABLE ROW LEVEL SECURITY;
ALTER TABLE collaborator_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE users, admin_collaborators, packages, orders,
  collaborator_topups, collaborator_credit_ledger, coupons, webhook_logs, settings FROM PUBLIC;
DO $$
DECLARE
  role_name TEXT;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'REVOKE ALL PRIVILEGES ON TABLE users, admin_collaborators, packages, orders, collaborator_topups, collaborator_credit_ledger, coupons, webhook_logs, settings FROM %I',
        role_name
      );
    END IF;
  END LOOP;
  IF to_regprocedure('public.rls_auto_enable()') IS NOT NULL THEN
    EXECUTE 'REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC';
    FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
        EXECUTE format('REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM %I', role_name);
      END IF;
    END LOOP;
  END IF;
END $$;

-- Default retail packages seed
INSERT INTO packages (package_id, name, badge, days, price, original_price, cost_price, features, active, sort_order)
VALUES
  ('trial', 'Gói dùng thử', 'Miễn phí', 5, 0, 10000, 0, '["Trải nghiệm đầy đủ Locket Gold","Hỗ trợ iOS & Android","Kích hoạt nhanh chóng"]'::jsonb, TRUE, 0),
  ('3_month', 'Locket Gold 3 Tháng', 'Bán chạy', 90, 15000, 199000, 0, '["Đầy đủ tính năng Gold & Photobooth","Không giới hạn AI & Filter","Hỗ trợ cài đặt 1-1"]'::jsonb, TRUE, 1),
  ('ctv_pkg_1797701604', 'Locket Gold 6 Tháng', 'Tiết kiệm', 180, 30000, 299000, 0, '["Sử dụng ổn định 180 ngày","Cập nhật filter & nhãn dán mới","Bảo hành trọn gói"]'::jsonb, TRUE, 2),
  ('1_year', 'Locket Gold 1 Năm', 'Ưu đãi lớn', 365, 50000, 399000, 0, '["Trọn vẹn 365 ngày Locket Gold","Ưu tiên hỗ trợ kỹ thuật","Đổi máy miễn phí 1 lần"]'::jsonb, TRUE, 3),
  ('lifetime', 'Locket Gold Vĩnh Viễn', 'VIP Trọn Đời', NULL, 100000, 599000, 0, '["Dùng vĩnh viễn không gia hạn","Mở khóa toàn bộ tính năng VIP","Hỗ trợ trọn đời"]'::jsonb, TRUE, 4)
ON CONFLICT (package_id) DO NOTHING;

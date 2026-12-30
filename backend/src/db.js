import pg from 'pg';
import { config, DEFAULT_RETAIL_PACKAGES } from './config.js';

const { Pool } = pg;

let pool = null;
let initialized = false;

export function buildPoolConfig(databaseUrl) {
  const connectionUrl = new URL(databaseUrl);
  const host = connectionUrl.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(host);
  const sslMode = String(connectionUrl.searchParams.get('sslmode') || '').toLowerCase();
  if (!isLocal && ['disable', 'allow', 'prefer', 'no-verify'].includes(sslMode)) {
    throw new Error('Kết nối PostgreSQL từ xa phải xác minh chứng chỉ TLS; bỏ sslmode không an toàn khỏi DATABASE_URL.');
  }
  if (!isLocal) connectionUrl.searchParams.delete('sslmode');

  return {
    connectionString: connectionUrl.toString(),
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(isLocal
      ? {}
      : {
          ssl: {
            rejectUnauthorized: true,
            ...(config.databaseSslCa ? { ca: config.databaseSslCa } : {}),
          },
        }),
  };
}

export function isDatabaseConfigured() {
  return Boolean(config.databaseUrl);
}

export function getPool() {
  if (!config.databaseUrl) return null;
  if (!pool) {
    pool = new Pool(buildPoolConfig(config.databaseUrl));
    pool.on('error', (err) => {
      console.error('[DB] Unexpected PostgreSQL pool error:', err.message);
    });
  }
  return pool;
}

export const SCHEMA_SQL = `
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
  last_login_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ
);
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS access_code_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS credit_balance INTEGER NOT NULL DEFAULT 0;
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS price_overrides JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS customization JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE admin_collaborators ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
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

ALTER TABLE packages ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS original_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_code TEXT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount_amount INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cost_price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS revocation_requested_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS revocation_request_note TEXT NOT NULL DEFAULT '';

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
`;

export async function initDatabase() {
  if (!config.databaseUrl) {
    console.log('[DB] DATABASE_URL not set — using local JSON file storage.');
    return { mode: 'json' };
  }
  if (initialized) return { mode: 'postgres' };

  const p = getPool();
  await p.query(SCHEMA_SQL);

  const { rows } = await p.query('SELECT COUNT(*)::int AS count FROM packages');
  if (rows[0].count === 0) {
    for (let i = 0; i < DEFAULT_RETAIL_PACKAGES.length; i += 1) {
      const pkg = DEFAULT_RETAIL_PACKAGES[i];
      await p.query(
        `INSERT INTO packages (package_id, name, badge, days, price, original_price, cost_price, features, active, sort_order)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
         ON CONFLICT (package_id) DO NOTHING`,
        [
          pkg.packageId,
          pkg.name,
          pkg.badge || '',
          pkg.days,
          Number(pkg.price || 0),
          Number(pkg.originalPrice || 0),
          Number(pkg.costPrice || 0),
          JSON.stringify(pkg.features || []),
          Boolean(pkg.active),
          i,
        ]
      );
    }
  }

  const defaultSettings = {
    shopName: 'Locket Gold Store',
    bankId: config.bank.id,
    bankAccount: config.bank.account,
    bankAccountName: config.bank.accountName,
    supportZalo: '',
    googleClientId: config.googleClientId,
    webhookSecret: config.webhookSecret,
    discordWebhookUrl: config.discordWebhookUrl || '',
    orderExpireMinutes: 60,
    warrantyNote: 'Bảo hành đầy đủ theo thời hạn gói. Hỗ trợ tải lại hồ sơ miễn phí khi đổi máy.',
  };

  await p.query(
    `INSERT INTO settings (key, value)
     VALUES ('shop', $1::jsonb)
     ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify(defaultSettings)]
  );

  initialized = true;
  console.log('[DB] Connected to PostgreSQL and verified schema.');
  return { mode: 'postgres' };
}

export async function closeDatabase() {
  if (pool) {
    await pool.end();
    pool = null;
    initialized = false;
  }
}

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, DEFAULT_RETAIL_PACKAGES } from './config.js';
import { getPool, isDatabaseConfigured } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const ORDERS_FILE = path.join(DATA_DIR, 'orders.json');
const PACKAGES_FILE = path.join(DATA_DIR, 'packages.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const USERS_FILE = path.join(DATA_DIR, 'users.json');

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function readJson(filePath, fallback) {
  ensureDataDir();
  if (!fs.existsSync(filePath)) {
    writeJson(filePath, fallback);
    return structuredClone(fallback);
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return structuredClone(fallback);
  }
}

function writeJson(filePath, data) {
  ensureDataDir();
  const tmpFile = `${filePath}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, filePath);
}

function defaultSettingsObj() {
  return {
    shopName: 'Locket Gold Store',
    bankId: config.bank.id,
    bankAccount: config.bank.account,
    bankAccountName: config.bank.accountName,
    supportZalo: '',
    googleClientId: config.googleClientId,
    webhookSecret: config.webhookSecret,
    payosClientId: config.payos.clientId,
    payosApiKey: config.payos.apiKey,
    payosChecksumKey: config.payos.checksumKey,
  };
}

function toIso(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function mapOrderRow(row) {
  if (!row) return null;
  return {
    orderCode: row.order_code,
    payosOrderCode: row.payos_order_code !== null && row.payos_order_code !== undefined
      ? Number(row.payos_order_code)
      : null,
    userId: row.user_id || null,
    username: row.username,
    rawInput: row.raw_input || '',
    packageId: row.package_id,
    packageName: row.package_name,
    days: row.days === null || row.days === undefined ? null : Number(row.days),
    amount: Number(row.amount || 0),
    os: row.os || 'ios',
    mitmApps: Array.isArray(row.mitm_apps) ? row.mitm_apps : [],
    contact: row.contact || '',
    note: row.note || '',
    status: row.status,
    payment: row.payment || {},
    activationResult: row.activation_result ?? null,
    activationError: row.activation_error ?? null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    activatedAt: toIso(row.activated_at),
  };
}

function mapPackageRow(row) {
  if (!row) return null;
  return {
    packageId: row.package_id,
    name: row.name,
    badge: row.badge || '',
    days: row.days === null || row.days === undefined ? null : Number(row.days),
    price: Number(row.price || 0),
    originalPrice: Number(row.original_price || 0),
    features: Array.isArray(row.features) ? row.features : [],
    active: Boolean(row.active),
  };
}

function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    identifier: row.identifier,
    provider: row.provider || 'local',
    firebaseUid: row.firebase_uid || '',
    googleSub: row.google_sub || '',
    phoneVerified: Boolean(row.phone_verified),
    passwordHash: row.password_hash || '',
    createdAt: toIso(row.created_at),
  };
}

export async function getOrders() {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM orders ORDER BY created_at DESC');
    return rows.map(mapOrderRow);
  }
  return readJson(ORDERS_FILE, []);
}

export async function getOrdersByUserId(userId) {
  if (!userId) return [];
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC',
      [userId]
    );
    return rows.map(mapOrderRow);
  }
  return readJson(ORDERS_FILE, []).filter((o) => o.userId === userId);
}

export async function saveOrders(orders) {
  if (isDatabaseConfigured()) {
    const p = getPool();
    for (const o of orders) {
      await p.query(
        `INSERT INTO orders (
          order_code, payos_order_code, user_id, username, raw_input, package_id, package_name,
          days, amount, os, mitm_apps, contact, note, status, payment,
          activation_result, activation_error, created_at, updated_at, activated_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7,
          $8, $9, $10, $11::jsonb, $12, $13, $14, $15::jsonb,
          $16::jsonb, $17, $18, $19, $20
        )
        ON CONFLICT (order_code) DO UPDATE SET
          status = EXCLUDED.status,
          activation_result = EXCLUDED.activation_result,
          activation_error = EXCLUDED.activation_error,
          updated_at = EXCLUDED.updated_at,
          activated_at = EXCLUDED.activated_at`,
        [
          o.orderCode,
          o.payosOrderCode ?? null,
          o.userId ?? null,
          o.username,
          o.rawInput || '',
          o.packageId,
          o.packageName,
          o.days ?? null,
          Number(o.amount || 0),
          o.os || 'ios',
          JSON.stringify(o.mitmApps || []),
          o.contact || '',
          o.note || '',
          o.status,
          JSON.stringify(o.payment || {}),
          o.activationResult !== null && o.activationResult !== undefined
            ? JSON.stringify(o.activationResult)
            : null,
          o.activationError ?? null,
          o.createdAt || new Date().toISOString(),
          o.updatedAt || new Date().toISOString(),
          o.activatedAt ?? null,
        ]
      );
    }
    return;
  }
  writeJson(ORDERS_FILE, orders);
}

export async function findOrderByCode(orderCode) {
  const normalized = String(orderCode || '').trim().toUpperCase();
  if (!normalized) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM orders WHERE order_code = $1 LIMIT 1', [
      normalized,
    ]);
    return mapOrderRow(rows[0]);
  }
  return readJson(ORDERS_FILE, []).find((o) => o.orderCode === normalized) || null;
}

export async function findOrderByPayosCode(payosOrderCode) {
  const num = Number(payosOrderCode);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM orders WHERE payos_order_code = $1 LIMIT 1',
      [num]
    );
    return mapOrderRow(rows[0]);
  }
  return (
    readJson(ORDERS_FILE, []).find(
      (o) => o.payosOrderCode && Number(o.payosOrderCode) === num
    ) || null
  );
}

export async function hasUsedFreeTrial({ userId, username, excludeOrderCode = '' }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  const excluded = String(excludeOrderCode || '').trim().toUpperCase();

  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `SELECT 1 FROM orders
       WHERE package_id = 'trial'
         AND status IN ('activated', 'pending_payment')
         AND ($1 = '' OR order_code <> $1)
         AND (
           ($2 <> '' AND user_id = $2)
           OR ($3 <> '' AND LOWER(username) = $3)
         )
       LIMIT 1`,
      [excluded, userId || '', cleanUser]
    );
    return rows.length > 0;
  }

  return readJson(ORDERS_FILE, []).some((o) => {
    if (o.packageId !== 'trial') return false;
    if (o.status !== 'activated' && o.status !== 'pending_payment') return false;
    if (excluded && o.orderCode === excluded) return false;
    const sameUser = Boolean(userId && o.userId === userId);
    const sameLocket = Boolean(cleanUser && String(o.username || '').toLowerCase() === cleanUser);
    return sameUser || sameLocket;
  });
}

export async function createOrder(order) {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `INSERT INTO orders (
        order_code, payos_order_code, user_id, username, raw_input, package_id, package_name,
        days, amount, os, mitm_apps, contact, note, status, payment,
        activation_result, activation_error, created_at, updated_at, activated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7,
        $8, $9, $10, $11::jsonb, $12, $13, $14, $15::jsonb,
        $16::jsonb, $17, $18, $19, $20
      ) RETURNING *`,
      [
        order.orderCode,
        order.payosOrderCode ?? null,
        order.userId ?? null,
        order.username,
        order.rawInput || '',
        order.packageId,
        order.packageName,
        order.days ?? null,
        Number(order.amount || 0),
        order.os || 'ios',
        JSON.stringify(order.mitmApps || []),
        order.contact || '',
        order.note || '',
        order.status || 'pending_payment',
        JSON.stringify(order.payment || {}),
        order.activationResult !== null && order.activationResult !== undefined
          ? JSON.stringify(order.activationResult)
          : null,
        order.activationError ?? null,
        order.createdAt || new Date().toISOString(),
        order.updatedAt || new Date().toISOString(),
        order.activatedAt ?? null,
      ]
    );
    return mapOrderRow(rows[0]);
  }

  const orders = readJson(ORDERS_FILE, []);
  orders.unshift(order);
  writeJson(ORDERS_FILE, orders);
  return order;
}

export async function updateOrder(orderCode, patch) {
  const normalized = String(orderCode || '').trim().toUpperCase();
  const updatedAt = new Date().toISOString();

  if (isDatabaseConfigured()) {
    const fields = [];
    const values = [];
    let idx = 1;

    const columnMap = {
      status: ['status', (v) => v],
      payment: ['payment', (v) => JSON.stringify(v || {}), '::jsonb'],
      activationResult: [
        'activation_result',
        (v) => (v === null || v === undefined ? null : JSON.stringify(v)),
        '::jsonb',
      ],
      activationError: ['activation_error', (v) => v ?? null],
      activatedAt: ['activated_at', (v) => v ?? null],
      note: ['note', (v) => String(v || '')],
      contact: ['contact', (v) => String(v || '')],
    };

    for (const [key, [col, transform, cast = '']] of Object.entries(columnMap)) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        fields.push(`${col} = $${idx}${cast}`);
        values.push(transform(patch[key]));
        idx += 1;
      }
    }

    fields.push(`updated_at = $${idx}`);
    values.push(updatedAt);
    idx += 1;

    values.push(normalized);
    const { rows } = await getPool().query(
      `UPDATE orders SET ${fields.join(', ')} WHERE order_code = $${idx} RETURNING *`,
      values
    );
    return mapOrderRow(rows[0]);
  }

  const orders = readJson(ORDERS_FILE, []);
  const idx = orders.findIndex((o) => o.orderCode === normalized);
  if (idx === -1) return null;
  orders[idx] = { ...orders[idx], ...patch, updatedAt };
  writeJson(ORDERS_FILE, orders);
  return orders[idx];
}

export async function getRetailPackages() {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM packages ORDER BY sort_order ASC, package_id ASC'
    );
    return rows.length > 0 ? rows.map(mapPackageRow) : structuredClone(DEFAULT_RETAIL_PACKAGES);
  }
  return readJson(PACKAGES_FILE, DEFAULT_RETAIL_PACKAGES);
}

export async function saveRetailPackages(packages) {
  if (isDatabaseConfigured()) {
    const p = getPool();
    for (let i = 0; i < packages.length; i += 1) {
      const pkg = packages[i];
      await p.query(
        `INSERT INTO packages (package_id, name, badge, days, price, original_price, features, active, sort_order, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, NOW())
         ON CONFLICT (package_id) DO UPDATE SET
           name = EXCLUDED.name,
           badge = EXCLUDED.badge,
           days = EXCLUDED.days,
           price = EXCLUDED.price,
           original_price = EXCLUDED.original_price,
           features = EXCLUDED.features,
           active = EXCLUDED.active,
           sort_order = EXCLUDED.sort_order,
           updated_at = NOW()`,
        [
          pkg.packageId,
          pkg.name,
          pkg.badge || '',
          pkg.days ?? null,
          Number(pkg.price || 0),
          Number(pkg.originalPrice || 0),
          JSON.stringify(pkg.features || []),
          Boolean(pkg.active),
          i,
        ]
      );
    }
    return;
  }
  writeJson(PACKAGES_FILE, packages);
}

export async function getSettings() {
  const defaults = defaultSettingsObj();
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query("SELECT value FROM settings WHERE key = 'shop' LIMIT 1");
    return { ...defaults, ...(rows[0]?.value || {}) };
  }
  return { ...defaults, ...readJson(SETTINGS_FILE, defaults) };
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  if (isDatabaseConfigured()) {
    await getPool().query(
      `INSERT INTO settings (key, value, updated_at)
       VALUES ('shop', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(next)]
    );
    return next;
  }
  writeJson(SETTINGS_FILE, next);
  return next;
}

export async function getUsers() {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM users ORDER BY created_at DESC');
    return rows.map(mapUserRow);
  }
  return readJson(USERS_FILE, []);
}

export async function findUserByIdentifier(identifier) {
  const norm = String(identifier || '').trim().toLowerCase();
  if (!norm) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM users WHERE LOWER(identifier) = $1 LIMIT 1',
      [norm]
    );
    return mapUserRow(rows[0]);
  }
  return readJson(USERS_FILE, []).find((u) => u.identifier === norm) || null;
}

export async function findUserById(id) {
  if (!id) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM users WHERE id = $1 LIMIT 1', [id]);
    return mapUserRow(rows[0]);
  }
  return readJson(USERS_FILE, []).find((u) => u.id === id) || null;
}

export async function createUser(user) {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `INSERT INTO users (id, name, identifier, provider, firebase_uid, google_sub, phone_verified, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        user.id,
        user.name,
        String(user.identifier || '').trim().toLowerCase(),
        user.provider || 'local',
        user.firebaseUid || null,
        user.googleSub || null,
        Boolean(user.phoneVerified),
        user.passwordHash || '',
        user.createdAt || new Date().toISOString(),
      ]
    );
    return mapUserRow(rows[0]);
  }

  const users = readJson(USERS_FILE, []);
  users.push(user);
  writeJson(USERS_FILE, users);
  return user;
}

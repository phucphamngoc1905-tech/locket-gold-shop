import crypto from 'node:crypto';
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
const COLLABORATORS_FILE = path.join(DATA_DIR, 'collaborators.json');
const COUPONS_FILE = path.join(DATA_DIR, 'coupons.json');
const WEBHOOK_LOGS_FILE = path.join(DATA_DIR, 'webhook_logs.json');
const COLLABORATOR_TOPUPS_FILE = path.join(DATA_DIR, 'collaborator_topups.json');
const COLLABORATOR_LEDGER_FILE = path.join(DATA_DIR, 'collaborator_credit_ledger.json');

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
    discordWebhookUrl: config.discordWebhookUrl || '',
    orderExpireMinutes: 60,
    warrantyNote: 'Bảo hành đầy đủ theo thời hạn gói. Hỗ trợ tải lại hồ sơ miễn phí khi đổi máy.',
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
    userId: row.user_id || null,
    username: row.username,
    rawInput: row.raw_input || '',
    packageId: row.package_id,
    packageName: row.package_name,
    days: row.days === null || row.days === undefined ? null : Number(row.days),
    originalAmount: Number(row.original_amount ?? row.amount ?? 0),
    couponCode: row.coupon_code || null,
    discountAmount: Number(row.discount_amount || 0),
    amount: Number(row.amount || 0),
    costPrice: Number(row.cost_price || 0),
    os: row.os || 'ios',
    mitmApps: Array.isArray(row.mitm_apps) ? row.mitm_apps : [],
    contact: row.contact || '',
    note: row.note || '',
    status: row.status,
    payment: row.payment || {},
    activationResult: row.activation_result ?? null,
    activationError: row.activation_error ?? null,
    retryCount: Number(row.retry_count || 0),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    paidAt: toIso(row.paid_at),
    activatedAt: toIso(row.activated_at),
    expiresAt: toIso(row.expires_at),
    paymentExpiresAt: toIso(row.payment_expires_at),
    revocationRequestedAt: toIso(row.revocation_requested_at),
    revocationRequestNote: row.revocation_request_note || '',
    collaboratorId: row.collaborator_id || null,
    creditCost: Number(row.credit_cost || 0),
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
    costPrice: Number(row.cost_price || 0),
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
    passwordHash: row.password_hash || '',
    createdAt: toIso(row.created_at),
  };
}

function mapCollaboratorRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    accessCodeHash: row.access_code_hash || '',
    permissions: Array.isArray(row.permissions) ? row.permissions : [],
    creditBalance: Number(row.credit_balance || 0),
    priceOverrides: row.price_overrides && typeof row.price_overrides === 'object' ? row.price_overrides : {},
    customization: row.customization && typeof row.customization === 'object' ? row.customization : {},
    active: Boolean(row.active),
    authVersion: Number(row.auth_version || 1),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    lastLoginAt: toIso(row.last_login_at),
    deletedAt: toIso(row.deleted_at),
  };
}

function mapCollaboratorTopupRow(row) {
  if (!row) return null;
  return {
    orderCode: row.order_code,
    collaboratorId: row.collaborator_id,
    credits: Number(row.credits || 0),
    amount: Number(row.amount || 0),
    status: row.status,
    payment: row.payment || {},
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    paidAt: toIso(row.paid_at),
    paymentExpiresAt: toIso(row.payment_expires_at),
  };
}

function mapCouponRow(row) {
  if (!row) return null;
  return {
    code: row.code,
    type: row.type || 'fixed',
    platform: ['ios', 'android'].includes(String(row.platform || '').toLowerCase())
      ? String(row.platform).toLowerCase()
      : 'all',
    packageId: String(row.package_id || ''),
    value: Number(row.value || 0),
    maxDiscount:
      row.max_discount === null || row.max_discount === undefined ? null : Number(row.max_discount),
    minAmount: Number(row.min_amount || 0),
    maxUses: row.max_uses === null || row.max_uses === undefined ? null : Number(row.max_uses),
    usedCount: Number(row.used_count || 0),
    expiresAt: toIso(row.expires_at),
    active: Boolean(row.active),
    createdAt: toIso(row.created_at),
  };
}

function mapWebhookLogRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    provider: row.provider,
    orderCode: row.order_code || null,
    amount: Number(row.amount || 0),
    status: row.status,
    message: row.message || '',
    payload: row.payload || {},
    createdAt: toIso(row.created_at),
  };
}

export async function expireStaleOrders() {
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  if (isDatabaseConfigured()) {
    const { rowCount } = await getPool().query(
      `UPDATE orders
       SET status = 'expired',
           activation_error = COALESCE(activation_error, 'Đơn hàng hết hạn thanh toán'),
           updated_at = NOW()
       WHERE status = 'pending_payment'
         AND amount > 0
         AND payment_expires_at IS NOT NULL
         AND payment_expires_at <= NOW()`
    );
    const topups = await getPool().query(
      `UPDATE collaborator_topups
       SET status = 'expired', updated_at = NOW()
       WHERE status = 'pending_payment'
         AND payment_expires_at IS NOT NULL
         AND payment_expires_at <= NOW()`
    );
    return (rowCount || 0) + (topups.rowCount || 0);
  }

  const orders = readJson(ORDERS_FILE, []);
  let changed = 0;
  for (const o of orders) {
    if (
      o.status === 'pending_payment' &&
      Number(o.amount || 0) > 0 &&
      o.paymentExpiresAt &&
      new Date(o.paymentExpiresAt).getTime() <= nowMs
    ) {
      o.status = 'expired';
      o.activationError = o.activationError || 'Đơn hàng hết hạn thanh toán';
      o.updatedAt = nowIso;
      changed += 1;
    }
  }
  if (changed > 0) writeJson(ORDERS_FILE, orders);
  const topups = readJson(COLLABORATOR_TOPUPS_FILE, []);
  let expiredTopups = 0;
  for (const topup of topups) {
    if (topup.status === 'pending_payment' && topup.paymentExpiresAt && new Date(topup.paymentExpiresAt).getTime() <= nowMs) {
      topup.status = 'expired';
      topup.updatedAt = nowIso;
      expiredTopups += 1;
    }
  }
  if (expiredTopups > 0) writeJson(COLLABORATOR_TOPUPS_FILE, topups);
  return changed + expiredTopups;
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

export async function getOrdersByCollaboratorId(collaboratorId) {
  if (!collaboratorId) return [];
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM orders WHERE collaborator_id = $1 ORDER BY created_at DESC',
      [collaboratorId]
    );
    return rows.map(mapOrderRow);
  }
  return readJson(ORDERS_FILE, []).filter((order) => order.collaboratorId === collaboratorId);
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

export async function requestOrderRevocation(orderCode, collaboratorId, note = '') {
  const normalized = String(orderCode || '').trim().toUpperCase();
  if (!normalized || !collaboratorId) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `UPDATE orders
       SET revocation_requested_at = NOW(), revocation_request_note = $3, updated_at = NOW()
       WHERE order_code = $1 AND collaborator_id = $2 AND status = 'activated'
         AND revocation_requested_at IS NULL
       RETURNING *`,
      [normalized, collaboratorId, String(note || '').slice(0, 500)]
    );
    return mapOrderRow(rows[0]);
  }
  const orders = readJson(ORDERS_FILE, []);
  const order = orders.find((item) => item.orderCode === normalized && item.collaboratorId === collaboratorId);
  if (!order || order.status !== 'activated' || order.revocationRequestedAt) return null;
  order.revocationRequestedAt = new Date().toISOString();
  order.revocationRequestNote = String(note || '').slice(0, 500);
  order.updatedAt = new Date().toISOString();
  writeJson(ORDERS_FILE, orders);
  return order;
}

export async function createCollaboratorTopup(topup) {
  const normalized = {
    ...topup,
    status: topup.status || 'pending_payment',
    payment: topup.payment || {},
    createdAt: topup.createdAt || new Date().toISOString(),
    updatedAt: topup.updatedAt || new Date().toISOString(),
  };
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `INSERT INTO collaborator_topups
       (order_code, collaborator_id, credits, amount, status, payment, created_at, updated_at, payment_expires_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9) RETURNING *`,
      [normalized.orderCode, normalized.collaboratorId, normalized.credits,
        normalized.amount, normalized.status, JSON.stringify(normalized.payment), normalized.createdAt,
        normalized.updatedAt, normalized.paymentExpiresAt ?? null]
    );
    return mapCollaboratorTopupRow(rows[0]);
  }
  const topups = readJson(COLLABORATOR_TOPUPS_FILE, []);
  topups.unshift(normalized);
  writeJson(COLLABORATOR_TOPUPS_FILE, topups);
  return normalized;
}

export async function findCollaboratorTopupByCode(orderCode) {
  const normalized = String(orderCode || '').trim().toUpperCase();
  if (!normalized) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM collaborator_topups WHERE order_code = $1 LIMIT 1', [normalized]);
    return mapCollaboratorTopupRow(rows[0]);
  }
  return readJson(COLLABORATOR_TOPUPS_FILE, []).find((item) => item.orderCode === normalized) || null;
}

export async function updateCollaboratorTopup(orderCode, patch) {
  const normalized = String(orderCode || '').trim().toUpperCase();
  if (isDatabaseConfigured()) {
    const fields = [];
    const values = [];
    const allowed = {
      payment: ['payment', (value) => JSON.stringify(value || {}), '::jsonb'],
      status: ['status', (value) => String(value)],
      paidAt: ['paid_at', (value) => value ?? null],
      paymentExpiresAt: ['payment_expires_at', (value) => value ?? null],
    };
    for (const [key, [column, transform, cast = '']] of Object.entries(allowed)) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) {
        values.push(transform(patch[key]));
        fields.push(`${column} = $${values.length}${cast}`);
      }
    }
    if (!fields.length) return findCollaboratorTopupByCode(normalized);
    values.push(normalized);
    const { rows } = await getPool().query(
      `UPDATE collaborator_topups SET ${fields.join(', ')}, updated_at = NOW() WHERE order_code = $${values.length} RETURNING *`,
      values
    );
    return mapCollaboratorTopupRow(rows[0]);
  }
  const topups = readJson(COLLABORATOR_TOPUPS_FILE, []);
  const idx = topups.findIndex((item) => item.orderCode === normalized);
  if (idx < 0) return null;
  topups[idx] = { ...topups[idx], ...patch, updatedAt: new Date().toISOString() };
  writeJson(COLLABORATOR_TOPUPS_FILE, topups);
  return topups[idx];
}

export async function cancelCollaboratorTopup(orderCode, collaboratorId) {
  const normalized = String(orderCode || '').trim().toUpperCase();
  if (!normalized || !collaboratorId) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `UPDATE collaborator_topups SET status = 'cancelled', updated_at = NOW()
       WHERE order_code = $1 AND collaborator_id = $2 AND status = 'pending_payment'
       RETURNING *`,
      [normalized, collaboratorId]
    );
    return mapCollaboratorTopupRow(rows[0]);
  }
  const topups = readJson(COLLABORATOR_TOPUPS_FILE, []);
  const idx = topups.findIndex((item) => item.orderCode === normalized && item.collaboratorId === collaboratorId && item.status === 'pending_payment');
  if (idx < 0) return null;
  topups[idx] = { ...topups[idx], status: 'cancelled', updatedAt: new Date().toISOString() };
  writeJson(COLLABORATOR_TOPUPS_FILE, topups);
  return topups[idx];
}

export async function getCollaboratorTopups(collaboratorId) {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM collaborator_topups WHERE collaborator_id = $1 ORDER BY created_at DESC', [collaboratorId]
    );
    return rows.map(mapCollaboratorTopupRow);
  }
  return readJson(COLLABORATOR_TOPUPS_FILE, []).filter((item) => item.collaboratorId === collaboratorId);
}

export async function changeCollaboratorCredits({ collaboratorId, delta, reason, referenceId }) {
  const change = Math.trunc(Number(delta));
  if (!collaboratorId || !Number.isFinite(change) || change === 0 || !referenceId) {
    throw new Error('Giao dịch lượt CTV không hợp lệ.');
  }
  if (isDatabaseConfigured()) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const { rows: collaboratorRows } = await client.query(
        'SELECT credit_balance FROM admin_collaborators WHERE id = $1 FOR UPDATE', [collaboratorId]
      );
      if (!collaboratorRows[0]) throw new Error('Không tìm thấy tài khoản CTV.');
      const currentBalance = Number(collaboratorRows[0].credit_balance || 0);
      const { rows: ledgerRows } = await client.query(
        `INSERT INTO collaborator_credit_ledger (id, collaborator_id, delta, reason, reference_id)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (reference_id) DO NOTHING RETURNING id`,
        [`led_${crypto.randomBytes(8).toString('hex')}`, collaboratorId, change, String(reason || ''), referenceId]
      );
      if (!ledgerRows.length) {
        await client.query('ROLLBACK');
        return { duplicate: true, balance: currentBalance };
      }
      const nextBalance = currentBalance + change;
      if (nextBalance < 0) {
        await client.query('ROLLBACK');
        const error = new Error('Số lượt CTV không đủ để kích hoạt gói này.');
        error.code = 'INSUFFICIENT_CREDITS';
        throw error;
      }
      await client.query('UPDATE admin_collaborators SET credit_balance = $2 WHERE id = $1', [collaboratorId, nextBalance]);
      await client.query('COMMIT');
      return { duplicate: false, balance: nextBalance };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  const ledger = readJson(COLLABORATOR_LEDGER_FILE, []);
  if (ledger.some((entry) => entry.referenceId === referenceId)) {
    const existing = readJson(COLLABORATORS_FILE, []).find((item) => item.id === collaboratorId);
    return { duplicate: true, balance: Number(existing?.creditBalance || 0) };
  }
  const collaborators = readJson(COLLABORATORS_FILE, []);
  const idx = collaborators.findIndex((item) => item.id === collaboratorId);
  if (idx < 0) throw new Error('Không tìm thấy tài khoản CTV.');
  const nextBalance = Number(collaborators[idx].creditBalance || 0) + change;
  if (nextBalance < 0) {
    const error = new Error('Số lượt CTV không đủ để kích hoạt gói này.');
    error.code = 'INSUFFICIENT_CREDITS';
    throw error;
  }
  collaborators[idx] = { ...collaborators[idx], creditBalance: nextBalance, updatedAt: new Date().toISOString() };
  ledger.unshift({ id: `led_${crypto.randomBytes(8).toString('hex')}`, collaboratorId, delta: change, reason, referenceId, createdAt: new Date().toISOString() });
  writeJson(COLLABORATORS_FILE, collaborators);
  writeJson(COLLABORATOR_LEDGER_FILE, ledger);
  return { duplicate: false, balance: nextBalance };
}

export async function completeCollaboratorTopup(orderCode, amount, provider = 'payment') {
  const normalized = String(orderCode || '').trim().toUpperCase();
  const receivedAmount = Number(amount);
  if (!Number.isFinite(receivedAmount) || receivedAmount <= 0) {
    return { ok: false, reason: 'Invalid payment amount', topup: null };
  }
  if (isDatabaseConfigured()) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query('SELECT * FROM collaborator_topups WHERE order_code = $1 FOR UPDATE', [normalized]);
      const row = rows[0];
      if (!row || receivedAmount < Number(row.amount)) {
        await client.query('ROLLBACK');
        return { ok: false, reason: row ? 'Insufficient amount' : 'Topup not found', topup: row ? mapCollaboratorTopupRow(row) : null };
      }
      if (row.status === 'paid') {
        await client.query('ROLLBACK');
        return { ok: true, duplicate: true, topup: mapCollaboratorTopupRow(row) };
      }
      const { rows: ledgerRows } = await client.query(
        `INSERT INTO collaborator_credit_ledger (id, collaborator_id, delta, reason, reference_id)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (reference_id) DO NOTHING RETURNING id`,
        [`led_${crypto.randomBytes(8).toString('hex')}`, row.collaborator_id, Number(row.credits), `Nạp lượt qua ${provider}`, `topup:${normalized}`]
      );
      if (ledgerRows.length) {
        await client.query('UPDATE admin_collaborators SET credit_balance = credit_balance + $2 WHERE id = $1', [row.collaborator_id, Number(row.credits)]);
      }
      const { rows: updatedRows } = await client.query(
        `UPDATE collaborator_topups SET status = 'paid', paid_at = NOW(), updated_at = NOW() WHERE order_code = $1 RETURNING *`, [normalized]
      );
      await client.query('COMMIT');
      return { ok: true, duplicate: !ledgerRows.length, topup: mapCollaboratorTopupRow(updatedRows[0]) };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  const topup = await findCollaboratorTopupByCode(normalized);
  if (!topup || receivedAmount < Number(topup.amount)) return { ok: false, reason: topup ? 'Insufficient amount' : 'Topup not found', topup };
  if (topup.status === 'paid') return { ok: true, duplicate: true, topup };
  await changeCollaboratorCredits({ collaboratorId: topup.collaboratorId, delta: topup.credits, reason: `Nạp lượt qua ${provider}`, referenceId: `topup:${normalized}` });
  const updated = await updateCollaboratorTopup(normalized, { status: 'paid', paidAt: new Date().toISOString() });
  return { ok: true, duplicate: false, topup: updated };
}

export async function hasUsedFreeTrial({ username }) {
  const cleanUser = String(username || '').trim().toLowerCase();
  if (!cleanUser) return false;

  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `SELECT 1 FROM orders
       WHERE package_id = 'trial'
         AND LOWER(username) = $1
       LIMIT 1`,
      [cleanUser]
    );
    return rows.length > 0;
  }

  return readJson(ORDERS_FILE, []).some((o) => {
    if (o.packageId !== 'trial') return false;
    return String(o.username || '').trim().toLowerCase() === cleanUser;
  });
}

function isFinitePackage(days) {
  return days !== null && days !== undefined && Number(days) > 0;
}

function isPlanCurrentlyBlocking(order, now = Date.now()) {
  if (order.status === 'paid_pending_activation') return true;
  if (order.status === 'pending_payment') {
    return !order.paymentExpiresAt || new Date(order.paymentExpiresAt).getTime() > now;
  }
  if (order.status !== 'activated') return false;
  if (!isFinitePackage(order.days) || !order.expiresAt) return true;

  const expiryTime = new Date(order.expiresAt).getTime();
  return !Number.isFinite(expiryTime) || expiryTime > now;
}

function summarizeActivePlanLimits(activeOrders) {
  const finiteDays = activeOrders
    .map((order) => Number(order.days))
    .filter((days) => Number.isFinite(days) && days > 0);
  return {
    hasActivePlan: activeOrders.length > 0,
    hasLifetime: activeOrders.some((order) => !isFinitePackage(order.days)),
    maxDays: finiteDays.length > 0 ? Math.max(...finiteDays) : 0,
  };
}

function summarizePlanLimits(orders) {
  return summarizeActivePlanLimits(orders.filter((order) => isPlanCurrentlyBlocking(order)));
}

async function getLocketPlanLimitsFromQueryable(queryable, cleanUsername) {
  const { rows } = await queryable.query(
    `SELECT days
     FROM orders
     WHERE LOWER(username) = $1
       AND (
         status = 'paid_pending_activation'
         OR (
           status = 'pending_payment'
           AND (payment_expires_at IS NULL OR payment_expires_at > NOW())
         )
         OR (
           status = 'activated'
           AND (
             COALESCE(days, 0) <= 0
             OR expires_at IS NULL
             OR expires_at > NOW()
           )
         )
       )`,
    [cleanUsername]
  );
  return summarizeActivePlanLimits(rows);
}

export async function getLocketPlanLimits({ username }) {
  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!cleanUsername) return { hasActivePlan: false, hasLifetime: false, maxDays: 0 };

  if (isDatabaseConfigured()) {
    return getLocketPlanLimitsFromQueryable(getPool(), cleanUsername);
  }

  const orders = readJson(ORDERS_FILE, []).filter(
    (order) => String(order.username || '').trim().toLowerCase() === cleanUsername
  );
  return summarizePlanLimits(orders);
}

export class OrderRestrictionError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'OrderRestrictionError';
    this.code = code;
  }
}

async function enforceOrderRestrictions(queryable, order) {
  const cleanUsername = String(order.username || '').trim().toLowerCase();
  if (!cleanUsername) return;

  if (order.packageId === 'trial') {
    const { rows } = await queryable.query(
      `SELECT 1 FROM orders
       WHERE package_id = 'trial' AND LOWER(username) = $1
       LIMIT 1`,
      [cleanUsername]
    );
    if (rows.length > 0) {
      throw new OrderRestrictionError(
        'TRIAL_ALREADY_USED',
        'Tài khoản Locket này đã sử dụng gói dùng thử. Mỗi tài khoản Locket chỉ được đăng ký gói dùng thử một lần.'
      );
    }
  }

  if (isFinitePackage(order.days)) {
    const limits = await getLocketPlanLimitsFromQueryable(queryable, cleanUsername);
    if (limits.hasLifetime || limits.maxDays > Number(order.days)) {
      throw new OrderRestrictionError(
        'PACKAGE_DURATION_RESTRICTION',
        limits.hasLifetime
          ? 'Tài khoản Locket này đang có gói vĩnh viễn, nên không thể đăng ký gói có thời hạn.'
          : `Tài khoản Locket này đang có gói ${limits.maxDays} ngày, nên không thể đăng ký gói có thời hạn ngắn hơn.`
      );
    }
  }
}

export async function createOrder(order) {
  if (isDatabaseConfigured()) {
    const client = await getPool().connect();
    try {
      await client.query('BEGIN');
      const cleanUsername = String(order.username || '').trim().toLowerCase();
      if (cleanUsername) {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [cleanUsername]);
      }
      await enforceOrderRestrictions(client, order);

      const { rows } = await client.query(
        `INSERT INTO orders (
          order_code, user_id, username, raw_input, package_id, package_name,
          days, original_amount, coupon_code, discount_amount, amount, cost_price,
          os, mitm_apps, contact, note, status, payment,
          activation_result, activation_error, retry_count, collaborator_id, credit_cost,
          created_at, updated_at, paid_at, activated_at, expires_at, payment_expires_at
        ) VALUES (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, $14::jsonb, $15, $16, $17, $18::jsonb,
          $19::jsonb, $20, $21, $22, $23,
          $24, $25, $26, $27, $28, $29
        ) RETURNING *`,
        [
          order.orderCode,
          order.userId ?? null,
          order.username,
          order.rawInput || '',
          order.packageId,
          order.packageName,
          order.days ?? null,
          Number(order.originalAmount ?? order.amount ?? 0),
          order.couponCode || null,
          Number(order.discountAmount || 0),
          Number(order.amount || 0),
          Number(order.costPrice || 0),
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
          Number(order.retryCount || 0),
          order.collaboratorId || null,
          Number(order.creditCost || 0),
          order.createdAt || new Date().toISOString(),
          order.updatedAt || new Date().toISOString(),
          order.paidAt ?? null,
          order.activatedAt ?? null,
          order.expiresAt ?? null,
          order.paymentExpiresAt ?? null,
        ]
      );
      await client.query('COMMIT');
      return mapOrderRow(rows[0]);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  const orders = readJson(ORDERS_FILE, []);
  const cleanUsername = String(order.username || '').trim().toLowerCase();
  const currentLimits = summarizePlanLimits(
    orders.filter((entry) => String(entry.username || '').trim().toLowerCase() === cleanUsername)
  );
  if (
    order.packageId === 'trial' &&
    orders.some(
      (entry) =>
        entry.packageId === 'trial' &&
        String(entry.username || '').trim().toLowerCase() === cleanUsername
    )
  ) {
    throw new OrderRestrictionError(
      'TRIAL_ALREADY_USED',
      'Tài khoản Locket này đã sử dụng gói dùng thử. Mỗi tài khoản Locket chỉ được đăng ký gói dùng thử một lần.'
    );
  }
  if (
    isFinitePackage(order.days) &&
    (currentLimits.hasLifetime || currentLimits.maxDays > Number(order.days))
  ) {
    throw new OrderRestrictionError(
      'PACKAGE_DURATION_RESTRICTION',
      currentLimits.hasLifetime
        ? 'Tài khoản Locket này đang có gói vĩnh viễn, nên không thể đăng ký gói có thời hạn.'
        : `Tài khoản Locket này đang có gói ${currentLimits.maxDays} ngày, nên không thể đăng ký gói có thời hạn ngắn hơn.`
    );
  }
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
      retryCount: ['retry_count', (v) => Number(v || 0)],
      paidAt: ['paid_at', (v) => v ?? null],
      activatedAt: ['activated_at', (v) => v ?? null],
      expiresAt: ['expires_at', (v) => v ?? null],
      paymentExpiresAt: ['payment_expires_at', (v) => v ?? null],
      note: ['note', (v) => String(v || '')],
      contact: ['contact', (v) => String(v || '')],
      costPrice: ['cost_price', (v) => Number(v || 0)],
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
  return readJson(PACKAGES_FILE, DEFAULT_RETAIL_PACKAGES).map((p) => ({
    ...p,
    costPrice: Number(p.costPrice || 0),
  }));
}

export async function saveRetailPackages(packages) {
  if (isDatabaseConfigured()) {
    const p = getPool();
    for (let i = 0; i < packages.length; i += 1) {
      const pkg = packages[i];
      await p.query(
        `INSERT INTO packages (package_id, name, badge, days, price, original_price, cost_price, features, active, sort_order, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10, NOW())
         ON CONFLICT (package_id) DO UPDATE SET
           name = EXCLUDED.name,
           badge = EXCLUDED.badge,
           days = EXCLUDED.days,
           price = EXCLUDED.price,
           original_price = EXCLUDED.original_price,
           cost_price = EXCLUDED.cost_price,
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
          Number(pkg.costPrice || 0),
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
  let settings;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query("SELECT value FROM settings WHERE key = 'shop' LIMIT 1");
    settings = { ...defaults, ...(rows[0]?.value || {}) };
  } else {
    settings = { ...defaults, ...readJson(SETTINGS_FILE, defaults) };
  }
  return Object.fromEntries(Object.keys(defaults).map((key) => [key, settings[key]]));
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
      `INSERT INTO users (id, name, identifier, provider, firebase_uid, google_sub, password_hash, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        user.id,
        user.name,
        String(user.identifier || '').trim().toLowerCase(),
        user.provider || 'local',
        user.firebaseUid || null,
        user.googleSub || null,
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

export async function getCollaborators() {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM admin_collaborators WHERE deleted_at IS NULL ORDER BY created_at DESC'
    );
    return rows.map(mapCollaboratorRow);
  }
  return readJson(COLLABORATORS_FILE, []).filter((item) => !item.deletedAt);
}

export async function findCollaboratorById(id) {
  if (!id) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      'SELECT * FROM admin_collaborators WHERE id = $1 AND deleted_at IS NULL LIMIT 1',
      [id]
    );
    return mapCollaboratorRow(rows[0]);
  }
  return readJson(COLLABORATORS_FILE, []).find((item) => item.id === id && !item.deletedAt) || null;
}

export async function deleteCollaborator(id) {
  const normalizedId = String(id || '').trim();
  if (!normalizedId) return false;
  if (isDatabaseConfigured()) {
    const { rowCount } = await getPool().query(
      `UPDATE admin_collaborators
       SET deleted_at = NOW(), active = FALSE, permissions = '[]'::jsonb,
           access_code_hash = '', auth_version = auth_version + 1, updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL`,
      [normalizedId]
    );
    return rowCount > 0;
  }
  const collaborators = readJson(COLLABORATORS_FILE, []);
  const index = collaborators.findIndex((item) => item.id === normalizedId && !item.deletedAt);
  if (index < 0) return false;
  collaborators[index] = {
    ...collaborators[index],
    active: false,
    permissions: [],
    accessCodeHash: '',
    authVersion: Number(collaborators[index].authVersion || 1) + 1,
    deletedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  writeJson(COLLABORATORS_FILE, collaborators);
  return true;
}

export async function createCollaborator(collaborator) {
  const normalized = {
    ...collaborator,
    username: String(collaborator.username || collaborator.id || '').trim().toLowerCase(),
    permissions: Array.isArray(collaborator.permissions) ? collaborator.permissions : [],
    creditBalance: Number(collaborator.creditBalance || 0),
    priceOverrides: collaborator.priceOverrides || {},
    customization: collaborator.customization || {},
    active: collaborator.active !== false,
    authVersion: 1,
  };
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `INSERT INTO admin_collaborators (
        id, username, display_name, password_hash, access_code_hash, permissions, active, auth_version,
        created_at, updated_at, last_login_at
      ) VALUES ($1, $2, $3, '', $4, $5::jsonb, $6, 1, $7, $7, NULL)
      RETURNING *`,
      [
        normalized.id,
        normalized.username,
        normalized.displayName,
        normalized.accessCodeHash,
        JSON.stringify(normalized.permissions),
        normalized.active,
        normalized.createdAt || new Date().toISOString(),
      ]
    );
    return mapCollaboratorRow(rows[0]);
  }
  const collaborators = readJson(COLLABORATORS_FILE, []);
  if (collaborators.some((item) => item.username === normalized.username)) {
    const error = new Error('Collaborator username already exists.');
    error.code = '23505';
    throw error;
  }
  collaborators.unshift(normalized);
  writeJson(COLLABORATORS_FILE, collaborators);
  return normalized;
}

export async function updateCollaborator(id, patch) {
  const normalizedId = String(id || '').trim();
  if (!normalizedId) return null;
  if (isDatabaseConfigured()) {
    const fields = [];
    const values = [];
    let index = 1;
    const columnMap = {
      displayName: ['display_name', (value) => String(value || '').trim()],
      accessCodeHash: ['access_code_hash', (value) => String(value || '')],
      permissions: ['permissions', (value) => JSON.stringify(Array.isArray(value) ? value : []), '::jsonb'],
      priceOverrides: ['price_overrides', (value) => JSON.stringify(value && typeof value === 'object' ? value : {}), '::jsonb'],
      customization: ['customization', (value) => JSON.stringify(value && typeof value === 'object' ? value : {}), '::jsonb'],
      active: ['active', (value) => Boolean(value)],
    };
    for (const [key, [column, transform, cast = '']] of Object.entries(columnMap)) {
      if (!Object.prototype.hasOwnProperty.call(patch, key)) continue;
      values.push(transform(patch[key]));
      fields.push(`${column} = $${index}${cast}`);
      index += 1;
    }
    if (fields.length === 0) return findCollaboratorById(normalizedId);
    values.push(normalizedId);
    const securityChange = ['accessCodeHash', 'permissions', 'active'].some((key) =>
      Object.prototype.hasOwnProperty.call(patch, key)
    );
    const { rows } = await getPool().query(
      `UPDATE admin_collaborators
       SET ${fields.join(', ')}${securityChange ? ', auth_version = auth_version + 1' : ''}, updated_at = NOW()
       WHERE id = $${index}
       RETURNING *`,
      values
    );
    return mapCollaboratorRow(rows[0]);
  }

  const collaborators = readJson(COLLABORATORS_FILE, []);
  const index = collaborators.findIndex((item) => item.id === normalizedId);
  if (index < 0) return null;
  collaborators[index] = {
    ...collaborators[index],
    ...patch,
    authVersion: Number(collaborators[index].authVersion || 1) +
      (['accessCodeHash', 'permissions', 'active'].some((key) => Object.prototype.hasOwnProperty.call(patch, key)) ? 1 : 0),
    updatedAt: new Date().toISOString(),
  };
  writeJson(COLLABORATORS_FILE, collaborators);
  return collaborators[index];
}

export async function recordCollaboratorLogin(id) {
  const normalizedId = String(id || '').trim();
  if (!normalizedId) return null;
  const now = new Date().toISOString();
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `UPDATE admin_collaborators SET last_login_at = NOW()
       WHERE id = $1 AND active = TRUE RETURNING *`,
      [normalizedId]
    );
    return mapCollaboratorRow(rows[0]);
  }
  const collaborators = readJson(COLLABORATORS_FILE, []);
  const index = collaborators.findIndex((item) => item.id === normalizedId && item.active);
  if (index < 0) return null;
  collaborators[index] = { ...collaborators[index], lastLoginAt: now };
  writeJson(COLLABORATORS_FILE, collaborators);
  return collaborators[index];
}

// ---------- Coupons ----------

export async function getCoupons() {
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM coupons ORDER BY created_at DESC');
    return rows.map(mapCouponRow);
  }
  return readJson(COUPONS_FILE, []);
}

export async function findCouponByCode(code) {
  const norm = String(code || '').trim().toUpperCase();
  if (!norm) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query('SELECT * FROM coupons WHERE code = $1 LIMIT 1', [norm]);
    return mapCouponRow(rows[0]);
  }
  return readJson(COUPONS_FILE, []).find((c) => c.code === norm) || null;
}

export async function upsertCoupon(coupon) {
  const norm = String(coupon.code || '').trim().toUpperCase();
  const normalized = {
    code: norm,
    type: coupon.type === 'percent' ? 'percent' : 'fixed',
    platform: ['ios', 'android'].includes(String(coupon.platform || '').toLowerCase())
      ? String(coupon.platform).toLowerCase()
      : 'all',
    packageId: String(coupon.packageId || '').trim(),
    value: Math.max(0, Math.round(Number(coupon.value || 0))),
    maxDiscount:
      coupon.maxDiscount === null || coupon.maxDiscount === '' || coupon.maxDiscount === undefined
        ? null
        : Math.max(0, Math.round(Number(coupon.maxDiscount))),
    minAmount: Math.max(0, Math.round(Number(coupon.minAmount || 0))),
    maxUses:
      coupon.maxUses === null || coupon.maxUses === '' || coupon.maxUses === undefined
        ? null
        : Math.max(1, Math.round(Number(coupon.maxUses))),
    usedCount: Math.max(0, Math.round(Number(coupon.usedCount || 0))),
    expiresAt: coupon.expiresAt ? new Date(coupon.expiresAt).toISOString() : null,
    active: coupon.active !== undefined ? Boolean(coupon.active) : true,
    createdAt: coupon.createdAt || new Date().toISOString(),
  };

  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `INSERT INTO coupons (code, type, platform, package_id, value, max_discount, min_amount, max_uses, used_count, expires_at, active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT (code) DO UPDATE SET
         type = EXCLUDED.type,
         platform = EXCLUDED.platform,
         package_id = EXCLUDED.package_id,
         value = EXCLUDED.value,
         max_discount = EXCLUDED.max_discount,
         min_amount = EXCLUDED.min_amount,
         max_uses = EXCLUDED.max_uses,
         expires_at = EXCLUDED.expires_at,
         active = EXCLUDED.active
       RETURNING *`,
      [
        normalized.code,
        normalized.type,
        normalized.platform,
        normalized.packageId,
        normalized.value,
        normalized.maxDiscount,
        normalized.minAmount,
        normalized.maxUses,
        normalized.usedCount,
        normalized.expiresAt,
        normalized.active,
        normalized.createdAt,
      ]
    );
    return mapCouponRow(rows[0]);
  }

  const coupons = readJson(COUPONS_FILE, []);
  const idx = coupons.findIndex((c) => c.code === norm);
  if (idx === -1) {
    coupons.unshift(normalized);
  } else {
    coupons[idx] = { ...coupons[idx], ...normalized, usedCount: coupons[idx].usedCount || 0 };
  }
  writeJson(COUPONS_FILE, coupons);
  return idx === -1 ? normalized : coupons[idx];
}

export async function incrementCouponUsage(code) {
  const norm = String(code || '').trim().toUpperCase();
  if (!norm) return null;
  if (isDatabaseConfigured()) {
    const { rows } = await getPool().query(
      `UPDATE coupons
       SET used_count = used_count + 1
       WHERE code = $1
         AND active = TRUE
         AND (max_uses IS NULL OR used_count < max_uses)
         AND (expires_at IS NULL OR expires_at > NOW())
       RETURNING *`,
      [norm]
    );
    return mapCouponRow(rows[0]);
  }
  const coupons = readJson(COUPONS_FILE, []);
  const idx = coupons.findIndex((c) => c.code === norm);
  if (idx === -1) return null;
  const c = coupons[idx];
  if (!c.active) return null;
  if (c.maxUses !== null && c.maxUses !== undefined && c.usedCount >= c.maxUses) return null;
  if (c.expiresAt && new Date(c.expiresAt).getTime() <= Date.now()) return null;
  coupons[idx] = { ...c, usedCount: Number(c.usedCount || 0) + 1 };
  writeJson(COUPONS_FILE, coupons);
  return coupons[idx];
}

export async function decrementCouponUsage(code) {
  const norm = String(code || '').trim().toUpperCase();
  if (!norm) return false;
  if (isDatabaseConfigured()) {
    const { rowCount } = await getPool().query(
      `UPDATE coupons
       SET used_count = GREATEST(used_count - 1, 0)
       WHERE code = $1 AND used_count > 0`,
      [norm]
    );
    return rowCount > 0;
  }
  const coupons = readJson(COUPONS_FILE, []);
  const idx = coupons.findIndex((coupon) => coupon.code === norm);
  if (idx < 0 || Number(coupons[idx].usedCount || 0) <= 0) return false;
  coupons[idx] = { ...coupons[idx], usedCount: Number(coupons[idx].usedCount || 0) - 1 };
  writeJson(COUPONS_FILE, coupons);
  return true;
}

export async function deleteCoupon(code) {
  const norm = String(code || '').trim().toUpperCase();
  if (isDatabaseConfigured()) {
    const { rowCount } = await getPool().query('DELETE FROM coupons WHERE code = $1', [norm]);
    return rowCount > 0;
  }
  const coupons = readJson(COUPONS_FILE, []);
  const next = coupons.filter((c) => c.code !== norm);
  if (next.length === coupons.length) return false;
  writeJson(COUPONS_FILE, next);
  return true;
}

// ---------- Webhook Logs ----------

export async function addWebhookLog({ provider, orderCode = null, amount = 0, status, message = '', payload = {} }) {
  const entry = {
    id: `wh_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    provider: String(provider || 'bank'),
    orderCode: orderCode ? String(orderCode).toUpperCase() : null,
    amount: Number(amount || 0),
    status: String(status || 'ignored'),
    message: String(message || '').slice(0, 500),
    payload: payload && typeof payload === 'object' ? payload : {},
    createdAt: new Date().toISOString(),
  };

  if (isDatabaseConfigured()) {
    try {
      await getPool().query(
        `INSERT INTO webhook_logs (id, provider, order_code, amount, status, message, payload, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
        [
          entry.id,
          entry.provider,
          entry.orderCode,
          entry.amount,
          entry.status,
          entry.message,
          JSON.stringify(entry.payload),
          entry.createdAt,
        ]
      );
    } catch {
      // Never break webhook response if audit logging fails
    }
    return entry;
  }

  const logs = readJson(WEBHOOK_LOGS_FILE, []);
  logs.unshift(entry);
  if (logs.length > 300) logs.length = 300;
  writeJson(WEBHOOK_LOGS_FILE, logs);
  return entry;
}

export async function getWebhookLogs({ limit = 100, status = '', orderCode = '' } = {}) {
  const safeLimit = Math.min(Math.max(1, Number(limit || 100)), 300);
  const normStatus = String(status || '').trim();
  const normCode = String(orderCode || '').trim().toUpperCase();

  if (isDatabaseConfigured()) {
    const conds = [];
    const vals = [];
    if (normStatus) {
      vals.push(normStatus);
      conds.push(`status = $${vals.length}`);
    }
    if (normCode) {
      vals.push(`%${normCode}%`);
      conds.push(`UPPER(COALESCE(order_code, '')) LIKE $${vals.length}`);
    }
    vals.push(safeLimit);
    const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const { rows } = await getPool().query(
      `SELECT * FROM webhook_logs ${where} ORDER BY created_at DESC LIMIT $${vals.length}`,
      vals
    );
    return rows.map(mapWebhookLogRow);
  }

  let logs = readJson(WEBHOOK_LOGS_FILE, []);
  if (normStatus) logs = logs.filter((l) => l.status === normStatus);
  if (normCode) logs = logs.filter((l) => String(l.orderCode || '').toUpperCase().includes(normCode));
  return logs.slice(0, safeLimit);
}

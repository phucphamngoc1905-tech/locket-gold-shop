import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import { closeDatabase, initDatabase, isDatabaseConfigured } from './db.js';
import { sendAdminAlert } from './notify.js';
import {
  addWebhookLog,
  changeCollaboratorCredits,
  completeCollaboratorTopup,
  createCollaborator,
  createCollaboratorTopup,
  createOrder,
  createUser,
  decrementCouponUsage,
  deleteCoupon,
  expireStaleOrders,
  findCouponByCode,
  findCollaboratorById,
  findCollaboratorTopupByCode,
  findCollaboratorTopupByPayosCode,
  findOrderByCode,
  findOrderByPayosCode,
  findUserById,
  findUserByIdentifier,
  getCoupons,
  getCollaborators,
  getCollaboratorTopups,
  getOrders,
  getOrdersByCollaboratorId,
  getOrdersByUserId,
  getLocketPlanLimits,
  getRetailPackages,
  getSettings,
  getWebhookLogs,
  hasUsedFreeTrial,
  incrementCouponUsage,
  recordCollaboratorLogin,
  saveRetailPackages,
  saveSettings,
  updateCollaborator,
  updateCollaboratorTopup,
  updateOrder,
  upsertCoupon,
} from './store.js';
import {
  activateLocketGold,
  fetchUpstreamPackages,
  lookupLocketProfile,
  normalizeLocketUsername,
} from './ctvClient.js';
import { createPayosPaymentLink, verifyPayosWebhookSignature } from './payos.js';

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const allowedOrigins = config.frontendOrigin
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors((req, cb) => {
    const origin = req.headers.origin;
    if (!origin || allowedOrigins.includes(origin)) {
      return cb(null, { origin: true });
    }
    try {
      const originHost = new URL(origin).host;
      const reqHost = req.headers['x-forwarded-host'] || req.headers.host || '';
      if (originHost && reqHost && originHost === reqHost) {
        return cb(null, { origin: true });
      }
    } catch {
      // Invalid Origin header
    }
    return cb(new Error('Origin not allowed by CORS'));
  })
);
app.use(express.json({ limit: '100kb' }));

/**
 * In-memory rate limiter theo IP để chống brute-force và spam.
 */
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    if (hits.size > 5000) {
      for (const [k, v] of hits.entries()) {
        if (now > v.resetAt) hits.delete(k);
      }
    }
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const record = hits.get(ip);
    if (!record || now > record.resetAt) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count += 1;
    if (record.count > max) {
      return res.status(429).json({ error: message || 'Quá nhiều yêu cầu, vui lòng thử lại sau.' });
    }
    return next();
  };
}

const generalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 120,
  message: 'Bạn thao tác quá nhanh, vui lòng đợi 1 phút.',
});

const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Quá nhiều lần thử đăng nhập. Vui lòng thử lại sau 15 phút.',
});

const lookupLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: 30,
  message: 'Kiểm tra tài khoản quá nhanh, vui lòng đợi giây lát.',
});

const orderLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 15,
  message: 'Bạn tạo đơn quá nhanh, vui lòng thử lại sau vài phút.',
});

app.use('/api/', generalLimiter);

const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateOrderCode() {
  return `LG${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function formatVndServer(val) {
  return `${Number(val || 0).toLocaleString('vi-VN')} đ`;
}

const TOKEN_SECRET =
  config.tokenSecret ||
  crypto
    .createHash('sha256')
    .update(config.adminPassword || 'locket-gold-secret')
    .digest('hex');

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ADMIN_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
const COLLABORATOR_PERMISSIONS = new Set([
  'orders.read',
  'orders.manage',
  'orders.finance',
  'orders.export',
  'packages.manage',
  'coupons.manage',
  'webhooks.read',
  'ctv.overview',
  'ctv.activate',
  'ctv.customers',
  'ctv.topup',
  'ctv.pricing',
  'ctv.leaderboard',
  'ctv.customize',
  'ctv.api',
  'ctv.account',
]);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function createCollaboratorAccessCode() {
  return `CTV-${crypto.randomBytes(24).toString('base64url')}`;
}

function signToken(claims, ttlMs) {
  const now = Date.now();
  const payload = Buffer.from(
    JSON.stringify({ ...claims, iat: now, exp: now + ttlMs })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp && Date.now() > Number(data.exp)) return null;
    return data;
  } catch {
    return null;
  }
}

function signUserToken(user) {
  return signToken({ id: user.id, identifier: user.identifier, role: 'user' }, TOKEN_TTL_MS);
}

function signAdminToken() {
  const pwTag = crypto.createHash('sha256').update(config.adminPassword).digest('hex').slice(0, 12);
  return signToken({ role: 'admin', pwTag }, ADMIN_TOKEN_TTL_MS);
}

function signCollaboratorToken(collaborator) {
  return signToken(
    {
      role: 'collaborator',
      collaboratorId: collaborator.id,
      authVersion: collaborator.authVersion,
    },
    ADMIN_TOKEN_TTL_MS
  );
}

function verifyAdminToken(token) {
  const data = verifyToken(token);
  if (!data || data.role !== 'admin') return false;
  const expectedTag = crypto
    .createHash('sha256')
    .update(config.adminPassword)
    .digest('hex')
    .slice(0, 12);
  return safeEqual(data.pwTag, expectedTag);
}

async function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const data = verifyToken(auth.slice(7).trim());
  if (!data || data.role === 'admin' || !data.id) return null;
  return await findUserById(data.id);
}

function buildVietQrUrl({ bankId, bankAccount, bankAccountName, amount, orderCode }) {
  if (!bankId || !bankAccount || amount <= 0) return null;
  const params = new URLSearchParams({
    amount: String(amount),
    addInfo: orderCode,
    accountName: bankAccountName || '',
  });
  return `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(bankAccount)}-compact2.png?${params.toString()}`;
}

function requireAdmin(req, res, next) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  if (bearer && verifyAdminToken(bearer)) {
    return next();
  }

  // Hỗ trợ header x-admin-password cho script/CLI
  const headerPw = req.headers['x-admin-password'] || bearer;
  if (headerPw && safeEqual(headerPw, config.adminPassword)) {
    return next();
  }

  return res.status(401).json({ error: 'Phiên quản trị hết hạn hoặc sai mật khẩu.' });
}

function hasStaffPermission(principal, permission) {
  if (principal?.role === 'admin') return true;
  const permissions = new Set(principal?.permissions || []);
  if (permissions.has(permission)) return true;
  const impliedPermissions = {
    'orders.read': ['orders.manage', 'orders.finance', 'orders.export'],
    'packages.read': ['packages.manage'],
    'coupons.read': ['coupons.manage'],
  };
  return (impliedPermissions[permission] || []).some((item) => permissions.has(item));
}

function publicCollaborator(collaborator) {
  return {
    id: collaborator.id,
    displayName: collaborator.displayName,
    permissions: collaborator.permissions || [],
    creditBalance: Number(collaborator.creditBalance || 0),
    priceOverrides: collaborator.priceOverrides || {},
    customization: collaborator.customization || {},
    active: Boolean(collaborator.active),
    createdAt: collaborator.createdAt,
    updatedAt: collaborator.updatedAt,
    lastLoginAt: collaborator.lastLoginAt || null,
  };
}

async function resolveAdminPrincipal(req) {
  const bearer = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7).trim()
    : '';
  if (bearer && verifyAdminToken(bearer)) {
    return { role: 'admin', displayName: 'Admin', permissions: ['*'] };
  }

  const headerPw = req.headers['x-admin-password'] || bearer;
  if (headerPw && safeEqual(headerPw, config.adminPassword)) {
    return { role: 'admin', displayName: 'Admin', permissions: ['*'] };
  }

  const token = verifyToken(bearer);
  if (!token || token.role !== 'collaborator' || !token.collaboratorId) return null;
  const collaborator = await findCollaboratorById(token.collaboratorId);
  if (
    !collaborator ||
    !collaborator.active ||
    Number(token.authVersion) !== Number(collaborator.authVersion)
  ) {
    return null;
  }
  return {
    role: 'collaborator',
    id: collaborator.id,
    displayName: collaborator.displayName,
    permissions: collaborator.permissions || [],
    creditBalance: Number(collaborator.creditBalance || 0),
  };
}

function requireStaff(permission = '') {
  return asyncHandler(async (req, res, next) => {
    const principal = await resolveAdminPrincipal(req);
    if (!principal) {
      return res.status(401).json({ error: 'Phiên quản trị hết hạn hoặc không hợp lệ.' });
    }
    if (permission && !hasStaffPermission(principal, permission)) {
      return res.status(403).json({ error: 'Tài khoản cộng tác viên chưa được cấp quyền này.' });
    }
    req.adminPrincipal = principal;
    return next();
  });
}

function requireCollaborator(permission = '') {
  return [
    requireStaff(permission),
    (req, res, next) => {
      if (req.adminPrincipal?.role !== 'collaborator') {
        return res.status(403).json({ error: 'Tính năng này chỉ dành cho tài khoản CTV.' });
      }
      return next();
    },
  ];
}

function evaluateCoupon(coupon, originalAmount) {
  if (!coupon || !coupon.active) {
    return { valid: false, reason: 'Mã giảm giá không tồn tại hoặc đã tạm tắt.' };
  }
  if (coupon.expiresAt && new Date(coupon.expiresAt).getTime() <= Date.now()) {
    return { valid: false, reason: 'Mã giảm giá đã hết hạn.' };
  }
  if (coupon.maxUses !== null && coupon.maxUses !== undefined && coupon.usedCount >= coupon.maxUses) {
    return { valid: false, reason: 'Mã giảm giá đã hết lượt sử dụng.' };
  }
  if (originalAmount <= 0) {
    return { valid: false, reason: 'Mã giảm giá không áp dụng cho gói miễn phí.' };
  }
  if (originalAmount < Number(coupon.minAmount || 0)) {
    return {
      valid: false,
      reason: `Đơn tối thiểu ${formatVndServer(coupon.minAmount)} để dùng mã này.`,
    };
  }

  let discount = 0;
  if (coupon.type === 'percent') {
    discount = Math.round((originalAmount * Math.min(100, Math.max(0, coupon.value))) / 100);
    if (coupon.maxDiscount !== null && coupon.maxDiscount !== undefined && coupon.maxDiscount > 0) {
      discount = Math.min(discount, coupon.maxDiscount);
    }
  } else {
    discount = Math.max(0, Math.round(coupon.value));
  }
  discount = Math.min(discount, originalAmount);

  return {
    valid: true,
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    discountAmount: discount,
    originalAmount,
    finalAmount: Math.max(0, originalAmount - discount),
  };
}

function computeOrderExpiry(activatedAtIso, days) {
  if (days === null || days === undefined || Number(days) <= 0) return null;
  const base = new Date(activatedAtIso).getTime();
  return new Date(base + Number(days) * 24 * 60 * 60 * 1000).toISOString();
}

function csvCell(val) {
  const s = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

function summarizePayload(body) {
  if (!body || typeof body !== 'object') return {};
  const clone = { ...body };
  delete clone.signature;
  const text = JSON.stringify(clone);
  if (text.length <= 1500) return clone;
  return { truncated: true, preview: text.slice(0, 1500) };
}

function notifyAdminAsync(settings, payload) {
  const url = settings?.discordWebhookUrl || config.discordWebhookUrl || '';
  if (!url) return;
  sendAdminAlert({ webhookUrl: url, ...payload }).catch(() => {});
}

// ---------- Public Endpoints ----------

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'locket-gold-shop-backend',
    storage: isDatabaseConfigured() ? 'postgres' : 'json',
  });
});

app.get(
  '/api/locket/check',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    const input = String(req.query.input || '').trim();
    if (!input) {
      return res.status(400).json({ valid: false, error: 'Vui lòng nhập link hoặc username Locket.' });
    }
    const result = await lookupLocketProfile(input);
    return res.json(result);
  })
);

app.post(
  '/api/coupons/validate',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    const { code, packageId } = req.body || {};
    const normCode = String(code || '').trim().toUpperCase();
    if (!normCode) {
      return res.status(400).json({ valid: false, error: 'Vui lòng nhập mã giảm giá.' });
    }
    const packages = await getRetailPackages();
    const pkg = packages.find((p) => p.packageId === packageId && p.active);
    if (!pkg) {
      return res.status(400).json({ valid: false, error: 'Gói không hợp lệ.' });
    }
    const coupon = await findCouponByCode(normCode);
    const result = evaluateCoupon(coupon, Number(pkg.price || 0));
    if (!result.valid) {
      return res.status(400).json({ valid: false, error: result.reason });
    }
    return res.json(result);
  })
);

// ---------- Auth Endpoints ----------

app.post(
  '/api/auth/register',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { name, identifier, password } = req.body || {};
    const cleanName = String(name || '').trim();
    const cleanId = String(identifier || '').trim().toLowerCase();
    const cleanPw = String(password || '');

    if (cleanName.length < 2) {
      return res.status(400).json({ error: 'Vui lòng nhập họ tên (ít nhất 2 ký tự).' });
    }
    if (cleanId.length < 4) {
      return res.status(400).json({ error: 'Vui lòng nhập Email hoặc Số điện thoại hợp lệ.' });
    }
    if (cleanPw.length < 6) {
      return res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
    }
    if (await findUserByIdentifier(cleanId)) {
      return res.status(409).json({ error: 'Email hoặc SĐT này đã được đăng ký.' });
    }

    const user = await createUser({
      id: `usr_${crypto.randomBytes(6).toString('hex')}`,
      name: cleanName,
      identifier: cleanId,
      provider: 'local',
      passwordHash: hashPassword(cleanPw),
      createdAt: new Date().toISOString(),
    });

    const token = signUserToken(user);
    return res.status(201).json({
      token,
      user: { id: user.id, name: user.name, identifier: user.identifier },
    });
  })
);

app.post(
  '/api/auth/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { identifier, password } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();
    const user = await findUserByIdentifier(cleanId);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Email/SĐT hoặc mật khẩu không đúng.' });
    }
    const token = signUserToken(user);
    return res.json({
      token,
      user: { id: user.id, name: user.name, identifier: user.identifier },
    });
  })
);

const otpStore = new Map();

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+84')) digits = `0${digits.slice(3)}`;
  if (digits.startsWith('84') && digits.length >= 11) digits = `0${digits.slice(2)}`;
  return digits;
}

app.get(
  '/api/auth/config',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    const googleClientId = settings.googleClientId || config.googleClientId || '';
    const smsEnabled = Boolean(config.esms.apiKey && config.esms.secretKey);
    res.json({
      firebaseEnabled: Boolean(config.firebaseApiKey),
      googleEnabled: Boolean(googleClientId),
      googleClientId,
      smsEnabled,
    });
  })
);

app.post(
  '/api/auth/firebase',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { idToken, name = '' } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ error: 'Thiếu Firebase ID token.' });
    }

    try {
      const lookupRes = await fetch(
        `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(config.firebaseApiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
          signal: AbortSignal.timeout(8000),
        }
      );
      const data = await lookupRes.json().catch(() => ({}));
      const fbUser = data?.users?.[0];
      if (!lookupRes.ok || !fbUser) {
        return res.status(401).json({ error: 'Xác thực Firebase thất bại hoặc token hết hạn.' });
      }

      const identifier = (
        fbUser.email ||
        (fbUser.phoneNumber ? normalizePhone(fbUser.phoneNumber) : '') ||
        fbUser.localId
      )
        .trim()
        .toLowerCase();

      const displayName =
        String(name || '').trim() ||
        fbUser.displayName ||
        (fbUser.email ? fbUser.email.split('@')[0] : `Khách ${identifier.slice(-4)}`);

      let user = await findUserByIdentifier(identifier);
      if (!user) {
        user = await createUser({
          id: `usr_${crypto.randomBytes(6).toString('hex')}`,
          name: displayName,
          identifier,
          provider: fbUser.phoneNumber ? 'firebase_phone' : 'firebase_google',
          firebaseUid: fbUser.localId,
          phoneVerified: Boolean(fbUser.phoneNumber),
          passwordHash: '',
          createdAt: new Date().toISOString(),
        });
      }

      const token = signUserToken(user);
      return res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          identifier: user.identifier,
          provider: user.provider,
          phoneVerified: Boolean(user.phoneVerified),
        },
      });
    } catch {
      return res.status(502).json({ error: 'Không thể kết nối máy chủ xác thực Firebase.' });
    }
  })
);

app.post(
  '/api/auth/google',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { idToken } = req.body || {};
    const settings = await getSettings();
    const expectedClientId = settings.googleClientId || config.googleClientId || '';

    if (!expectedClientId) {
      return res.status(503).json({
        error: 'Chưa cấu hình Google Client ID (vào /admin -> Cài đặt hoặc biến GOOGLE_CLIENT_ID).',
      });
    }
    if (!idToken) {
      return res.status(400).json({ error: 'Thiếu Google ID token.' });
    }

    try {
      const verifyRes = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
        { signal: AbortSignal.timeout(8000) }
      );
      const payload = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok || payload.aud !== expectedClientId || payload.email_verified !== 'true') {
        return res.status(401).json({ error: 'Xác thực Google thất bại hoặc token không hợp lệ.' });
      }

      const email = String(payload.email || '').trim().toLowerCase();
      let user = await findUserByIdentifier(email);
      if (!user) {
        user = await createUser({
          id: `usr_${crypto.randomBytes(6).toString('hex')}`,
          name: String(payload.name || email.split('@')[0]),
          identifier: email,
          provider: 'google',
          googleSub: payload.sub,
          phoneVerified: false,
          passwordHash: '',
          createdAt: new Date().toISOString(),
        });
      }

      const token = signUserToken(user);
      return res.json({
        token,
        user: {
          id: user.id,
          name: user.name,
          identifier: user.identifier,
          provider: user.provider || 'local',
          phoneVerified: Boolean(user.phoneVerified),
        },
      });
    } catch {
      return res.status(502).json({ error: 'Không thể kết nối máy chủ xác thực Google.' });
    }
  })
);

app.post(
  '/api/auth/phone/send-otp',
  authLimiter,
  asyncHandler(async (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    if (!/^0[35789]\d{8}$/.test(phone)) {
      return res.status(400).json({ error: 'Số điện thoại Việt Nam không hợp lệ (VD: 09xxxxxxxx).' });
    }

    if (!config.esms.apiKey || !config.esms.secretKey) {
      return res.status(503).json({
        error:
          'Chưa cấu hình dịch vụ SMS OTP (ESMS_API_KEY / ESMS_SECRET_KEY) trên server. Vui lòng dùng Đăng nhập Google hoặc Email/Mật khẩu.',
      });
    }

    const existing = otpStore.get(phone);
    if (existing && Date.now() - existing.sentAt < 45_000) {
      return res.status(429).json({ error: 'Vui lòng chờ 45 giây trước khi gửi lại mã OTP.' });
    }

    const otp = String(crypto.randomInt(100000, 999999));
    otpStore.set(phone, {
      otp,
      expiresAt: Date.now() + 5 * 60 * 1000,
      sentAt: Date.now(),
      attempts: 0,
    });

    try {
      const smsRes = await fetch(
        'https://rest.esms.vn/MainService.svc/json/SendMultipleMessage_V4_post_json/',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ApiKey: config.esms.apiKey,
            SecretKey: config.esms.secretKey,
            Phone: phone,
            Content: `Ma xac thuc Locket Gold Store cua ban la: ${otp}. Hieu luc 5 phut.`,
            SmsType: '2',
            Brandname: config.esms.brandname,
          }),
          signal: AbortSignal.timeout(10000),
        }
      );
      const smsData = await smsRes.json().catch(() => ({}));
      if (!smsRes.ok || String(smsData.CodeResult) !== '100') {
        otpStore.delete(phone);
        return res.status(502).json({ error: smsData.ErrorMessage || 'Gửi SMS OTP thất bại.' });
      }
      return res.json({ ok: true, message: 'Đã gửi mã OTP về số điện thoại của bạn.' });
    } catch {
      otpStore.delete(phone);
      return res.status(502).json({ error: 'Không thể kết nối cổng gửi SMS.' });
    }
  })
);

app.post(
  '/api/auth/phone/verify-otp',
  authLimiter,
  asyncHandler(async (req, res) => {
    const phone = normalizePhone(req.body?.phone);
    const otp = String(req.body?.otp || '').trim();
    const cleanName = String(req.body?.name || '').trim();

    const record = otpStore.get(phone);
    if (!record || Date.now() > record.expiresAt) {
      otpStore.delete(phone);
      return res.status(400).json({ error: 'Mã OTP đã hết hạn hoặc chưa được gửi.' });
    }
    if (record.attempts >= 5) {
      otpStore.delete(phone);
      return res.status(429).json({ error: 'Nhập sai quá 5 lần. Vui lòng gửi lại mã OTP mới.' });
    }
    if (!safeEqual(record.otp, otp)) {
      record.attempts += 1;
      return res.status(401).json({ error: 'Mã OTP không chính xác.' });
    }

    otpStore.delete(phone);
    let user = await findUserByIdentifier(phone);
    if (!user) {
      user = await createUser({
        id: `usr_${crypto.randomBytes(6).toString('hex')}`,
        name: cleanName.length >= 2 ? cleanName : `Khách ${phone.slice(-4)}`,
        identifier: phone,
        provider: 'phone',
        phoneVerified: true,
        passwordHash: '',
        createdAt: new Date().toISOString(),
      });
    }

    const token = signUserToken(user);
    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        identifier: user.identifier,
        provider: user.provider || 'phone',
        phoneVerified: true,
      },
    });
  })
);

app.get(
  '/api/auth/me',
  asyncHandler(async (req, res) => {
    const user = await getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Chưa đăng nhập.' });
    }
    await expireStaleOrders();
    const orders = await getOrdersByUserId(user.id);
    return res.json({
      user: { id: user.id, name: user.name, identifier: user.identifier },
      orders,
    });
  })
);

app.get(
  '/api/shop-info',
  asyncHandler(async (_req, res) => {
    const settings = await getSettings();
    res.json({
      shopName: settings.shopName,
      supportZalo: settings.supportZalo,
      orderExpireMinutes: Number(settings.orderExpireMinutes || 60),
      warrantyNote: settings.warrantyNote || '',
    });
  })
);

app.get(
  '/api/packages',
  asyncHandler(async (_req, res) => {
    const localPackages = (await getRetailPackages())
      .filter((p) => p.active)
      .map(({ costPrice: _hidden, ...pub }) => pub);
    try {
      const upstream = await fetchUpstreamPackages();
      const upstreamIds = new Set(upstream.map((p) => p.packageId));
      const merged = localPackages.filter(
        (p) => upstreamIds.size === 0 || upstreamIds.has(p.packageId)
      );
      return res.json({ packages: merged, synced: true });
    } catch {
      return res.json({ packages: localPackages, synced: false });
    }
  })
);

app.get(
  '/api/orders/eligibility',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    const authUser = await getAuthUser(req);
    if (!authUser) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập để kiểm tra điều kiện đăng ký gói.' });
    }

    const username = normalizeLocketUsername(req.query.username);
    if (!username || !/^[a-zA-Z0-9._]{2,40}$/.test(username)) {
      return res.status(400).json({ error: 'Vui lòng nhập username Locket hợp lệ.' });
    }

    await expireStaleOrders();
    const [trialUsed, planLimits] = await Promise.all([
      hasUsedFreeTrial({ username }),
      getLocketPlanLimits({ username }),
    ]);
    return res.json({
      eligibility: {
        username: username.toLowerCase(),
        trialUsed,
        lifetimeOrder: planLimits.hasLifetime,
        maxActiveDays: planLimits.maxDays,
      },
    });
  })
);

// ---------- Orders ----------

const VALID_MITM_APPS = new Set([
  'locket',
  'youtube',
  'spotify',
  'soundcloud',
  'duolingo',
  'alight_motion',
  'picsart',
  'truecaller',
  'wink',
]);

app.post(
  '/api/orders',
  orderLimiter,
  asyncHandler(async (req, res) => {
    const authUser = await getAuthUser(req);
    if (!authUser) {
      return res.status(401).json({
        error: 'Vui lòng đăng nhập hoặc đăng ký tài khoản trước khi đặt mua Locket Gold.',
      });
    }

    await expireStaleOrders();

    const {
      locketInput,
      packageId,
      os = 'ios',
      mitmApps = ['locket'],
      contact = '',
      note = '',
      couponCode = '',
    } = req.body || {};

    const username = normalizeLocketUsername(locketInput);
    if (!username || username.length < 2 || !/^[a-zA-Z0-9._]{2,40}$/.test(username)) {
      return res.status(400).json({ error: 'Vui lòng nhập username hoặc link Locket hợp lệ.' });
    }

    const packages = await getRetailPackages();
    const pkg = packages.find((p) => p.packageId === packageId && p.active);
    if (!pkg) {
      return res.status(400).json({ error: 'Gói Locket Gold không hợp lệ hoặc đã tạm ẩn.' });
    }

    const originalAmount = Number(pkg.price || 0);

    // Trial is limited per Locket username, while other packages remain available after trial.
    if (pkg.packageId === 'trial' && await hasUsedFreeTrial({ username })) {
      return res.status(409).json({
        error: 'Tài khoản Locket này đã sử dụng gói dùng thử. Mỗi tài khoản Locket chỉ được đăng ký gói dùng thử một lần.',
      });
    }

    if (Number(pkg.days || 0) > 0) {
      const planLimits = await getLocketPlanLimits({ username });
      if (planLimits.hasLifetime || planLimits.maxDays > Number(pkg.days)) {
        return res.status(409).json({
          error: planLimits.hasLifetime
            ? 'Tài khoản Locket này đang có gói vĩnh viễn, nên không thể đăng ký gói có thời hạn.'
            : `Tài khoản Locket này đang có gói ${planLimits.maxDays} ngày, nên không thể đăng ký gói có thời hạn ngắn hơn.`,
        });
      }
    }

    // Áp dụng mã giảm giá (nếu có)
    let appliedCouponCode = null;
    let discountAmount = 0;
    let finalAmount = originalAmount;

    if (String(couponCode || '').trim()) {
      const coupon = await findCouponByCode(couponCode);
      const check = evaluateCoupon(coupon, originalAmount);
      if (!check.valid) {
        return res.status(400).json({ error: check.reason });
      }
      const consumed = await incrementCouponUsage(check.code);
      if (!consumed) {
        return res.status(400).json({ error: 'Mã giảm giá vừa hết lượt hoặc đã ngừng hoạt động.' });
      }
      appliedCouponCode = check.code;
      discountAmount = check.discountAmount;
      finalAmount = check.finalAmount;
    }

    const normalizedOs = os === 'android' ? 'android' : 'ios';
    const normalizedMitmApps =
      normalizedOs === 'ios'
        ? Array.from(
            new Set([
              'locket',
              ...(Array.isArray(mitmApps) ? mitmApps.filter((a) => VALID_MITM_APPS.has(a)) : []),
            ])
          )
        : [];
    const orderCode = generateOrderCode();
    const payosOrderCode = Number(`${Date.now().toString().slice(-7)}${crypto.randomInt(10, 99)}`);
    const settings = await getSettings();
    const expireMinutes = Math.max(5, Math.min(1440, Number(settings.orderExpireMinutes || 60)));

    let qrUrl = buildVietQrUrl({
      bankId: settings.bankId,
      bankAccount: settings.bankAccount,
      bankAccountName: settings.bankAccountName,
      amount: finalAmount,
      orderCode,
    });
    let checkoutUrl = '';

    const payosClientId = settings.payosClientId || config.payos.clientId;
    const payosApiKey = settings.payosApiKey || config.payos.apiKey;
    const payosChecksumKey = settings.payosChecksumKey || config.payos.checksumKey;

    if (finalAmount > 0 && payosClientId && payosApiKey && payosChecksumKey) {
      try {
        const origin = `${req.protocol}://${req.get('host')}`;
        const payosData = await createPayosPaymentLink({
          clientId: payosClientId,
          apiKey: payosApiKey,
          checksumKey: payosChecksumKey,
          orderCodeNum: payosOrderCode,
          amount: finalAmount,
          description: orderCode,
          returnUrl: `${origin}/?order=${orderCode}`,
          cancelUrl: `${origin}/?order=${orderCode}`,
        });
        checkoutUrl = payosData.checkoutUrl || '';
        if (payosData.qrCode) {
          qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(payosData.qrCode)}`;
        }
      } catch {
        // Fallback sang VietQR nếu PayOS tạm lỗi
      }
    }

    const nowMs = Date.now();
    const now = new Date(nowMs).toISOString();
    const paymentExpiresAt =
      finalAmount > 0 ? new Date(nowMs + expireMinutes * 60 * 1000).toISOString() : null;

    const order = {
      orderCode,
      payosOrderCode,
      userId: authUser.id,
      username,
      rawInput: String(locketInput || '').trim(),
      packageId: pkg.packageId,
      packageName: pkg.name,
      days: pkg.days,
      originalAmount,
      couponCode: appliedCouponCode,
      discountAmount,
      amount: finalAmount,
      costPrice: Number(pkg.costPrice || 0),
      os: normalizedOs,
      mitmApps: normalizedMitmApps,
      contact: String(contact || '').trim(),
      note: String(note || '').trim(),
      status: 'pending_payment',
      payment: {
        bankId: settings.bankId,
        bankAccount: settings.bankAccount,
        bankAccountName: settings.bankAccountName,
        transferContent: orderCode,
        qrUrl,
        checkoutUrl,
      },
      activationResult: null,
      activationError: null,
      retryCount: 0,
      createdAt: now,
      updatedAt: now,
      paidAt: finalAmount === 0 ? now : null,
      activatedAt: null,
      expiresAt: null,
      paymentExpiresAt,
    };

    try {
      await createOrder(order);
    } catch (err) {
      if (appliedCouponCode) {
        await decrementCouponUsage(appliedCouponCode).catch((couponErr) => {
          console.error('[COUPON] Failed to roll back usage after order restriction:', couponErr.message);
        });
      }
      if (err?.code === 'TRIAL_ALREADY_USED' || err?.code === 'PACKAGE_DURATION_RESTRICTION') {
        return res.status(409).json({ error: err.message });
      }
      throw err;
    }

    notifyAdminAsync(settings, {
      title: `🛒 Đơn hàng mới #${order.orderCode}`,
      color: 0xf5c451,
      description: `Khách **${authUser.name}** vừa tạo đơn cho **@${order.username}**.`,
      fields: [
        { name: 'Gói', value: `${order.packageName} (${order.os.toUpperCase()})`, inline: true },
        { name: 'Số tiền', value: formatVndServer(order.amount), inline: true },
        ...(order.couponCode
          ? [{ name: 'Voucher', value: `${order.couponCode} (-${formatVndServer(order.discountAmount)})`, inline: true }]
          : []),
      ],
    });

    // Đơn 0đ (dùng thử hoặc voucher 100%): tự động kích hoạt ngay
    if (finalAmount === 0) {
      try {
        const activated = await processOrderActivation(order, {
          adminNote: appliedCouponCode
            ? `Auto-activated via 100% coupon ${appliedCouponCode}`
            : 'Auto-activated free trial',
          paid: true,
        });
        return res.status(201).json({ order: activated });
      } catch (err) {
        return res.status(201).json({
          order: await findOrderByCode(order.orderCode),
          warning: err.message,
        });
      }
    }

    return res.status(201).json({ order });
  })
);

app.get(
  '/api/orders/:orderCode',
  lookupLimiter,
  asyncHandler(async (req, res) => {
    await expireStaleOrders();
    const order = await findOrderByCode(req.params.orderCode);
    if (!order) {
      return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    }
    const authUser = await getAuthUser(req);
    const isOwner = Boolean(authUser && order.userId && authUser.id === order.userId);
    const safeOrder = isOwner
      ? { ...order, costPrice: undefined }
      : {
          ...order,
          userId: null,
          rawInput: '',
          contact: order.contact ? '***' : '',
          note: '',
          costPrice: undefined,
        };
    return res.json({ order: safeOrder });
  })
);

// ---------- Order Activation Engine ----------

const activatingOrders = new Set();

async function processOrderActivation(order, options = {}) {
  const { adminNote = '', paid = false, source = 'manual' } =
    typeof options === 'string' ? { adminNote: options } : options;

  if (order.status === 'activated') {
    return order;
  }

  const code = order.orderCode;
  if (activatingOrders.has(code)) {
    throw new Error('Đơn hàng đang được xử lý kích hoạt, vui lòng đợi giây lát.');
  }

  activatingOrders.add(code);
  const settings = await getSettings();
  try {
    const latest = await findOrderByCode(code);
    if (latest?.status === 'activated') {
      return latest;
    }

    if (Number(order.days || 0) > 0) {
      const planLimits = await getLocketPlanLimits({ username: order.username });
      if (planLimits.hasLifetime || planLimits.maxDays > Number(order.days)) {
        throw new Error(
          planLimits.hasLifetime
            ? 'Tài khoản Locket này đang có gói vĩnh viễn, nên không thể kích hoạt gói có thời hạn.'
            : `Tài khoản Locket này đang có gói ${planLimits.maxDays} ngày, nên không thể kích hoạt gói có thời hạn ngắn hơn.`
        );
      }
    }

    const paidAt = latest?.paidAt || (paid ? new Date().toISOString() : null);

    const combinedNote = [
      order.os ? `OS:${order.os}` : '',
      order.mitmApps?.length ? `MITM:${order.mitmApps.join(',')}` : '',
      order.contact ? `LH:${order.contact}` : '',
      order.couponCode ? `VC:${order.couponCode}` : '',
      order.note || adminNote || `Don:${order.orderCode}`,
    ]
      .filter(Boolean)
      .join(' | ');

    const result = await activateLocketGold({
      username: order.username,
      packageId: order.packageId,
      note: combinedNote,
    });

    const activatedAt = new Date().toISOString();
    const expiresAt = computeOrderExpiry(activatedAt, order.days);

    const updated = await updateOrder(code, {
      status: 'activated',
      activationResult: result,
      activationError: null,
      paidAt,
      activatedAt,
      expiresAt,
    });

    notifyAdminAsync(settings, {
      title: `✅ Kích hoạt thành công #${updated.orderCode}`,
      color: 0x22c55e,
      description: `Đã nâng cấp Locket Gold cho **@${updated.username}** (${source}).`,
      fields: [
        { name: 'Gói', value: updated.packageName, inline: true },
        { name: 'Doanh thu', value: formatVndServer(updated.amount), inline: true },
        {
          name: 'Hạn gói',
          value: updated.expiresAt ? new Date(updated.expiresAt).toLocaleDateString('vi-VN') : 'Vĩnh viễn',
          inline: true,
        },
      ],
    });

    return updated;
  } catch (err) {
    const latest = await findOrderByCode(code);
    const nextRetry = Number(latest?.retryCount || 0) + 1;
    const isPaid = Boolean(paid || latest?.paidAt || latest?.status === 'paid_pending_activation');
    const nextStatus = isPaid ? 'paid_pending_activation' : 'failed';

    await updateOrder(code, {
      status: nextStatus,
      paidAt: latest?.paidAt || (paid ? new Date().toISOString() : null),
      retryCount: nextRetry,
      activationError: err.message,
    });

    notifyAdminAsync(settings, {
      title: isPaid ? `🚨 ĐÃ NHẬN TIỀN nhưng lỗi kích hoạt #${code}` : `❌ Lỗi kích hoạt #${code}`,
      color: 0xef4444,
      description: `Tài khoản **@${order.username}** (lần thử ${nextRetry}).\nLỗi: \`${err.message}\``,
      fields: [
        { name: 'Trạng thái', value: nextStatus, inline: true },
        { name: 'Nguồn', value: source, inline: true },
        { name: 'Số tiền', value: formatVndServer(order.amount), inline: true },
      ],
    });

    throw err;
  } finally {
    activatingOrders.delete(code);
  }
}

// ---------- Admin Endpoints ----------

app.post(
  '/api/admin/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { password } = req.body || {};
    if (!password || !safeEqual(password, config.adminPassword)) {
      return res.status(401).json({ error: 'Mật khẩu quản trị không đúng.' });
    }
    return res.json({
      ok: true,
      token: signAdminToken(),
      principal: { role: 'admin', displayName: 'Admin', permissions: ['*'] },
    });
  })
);

app.post(
  '/api/ctv/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const accessCode = String(req.body?.accessCode || '').trim();
    const collaborators = await getCollaborators();
    const collaborator = collaborators.find(
      (item) => item.active && item.accessCodeHash && verifyPassword(accessCode, item.accessCodeHash)
    );
    if (!collaborator) {
      return res.status(401).json({ error: 'Mã truy cập không đúng hoặc tài khoản đã bị khóa.' });
    }
    const loggedInCollaborator = await recordCollaboratorLogin(collaborator.id);
    if (!loggedInCollaborator) {
      return res.status(401).json({ error: 'Tài khoản cộng tác viên đang bị khóa.' });
    }
    return res.json({
      ok: true,
      token: signCollaboratorToken(loggedInCollaborator),
      principal: {
        role: 'collaborator',
        id: loggedInCollaborator.id,
        displayName: loggedInCollaborator.displayName,
        permissions: loggedInCollaborator.permissions || [],
      },
    });
  })
);

app.get('/api/admin/me', requireStaff(), (req, res) => {
  return res.json({ principal: req.adminPrincipal });
});

app.get('/api/ctv/me', requireStaff(), (req, res) => {
  if (req.adminPrincipal.role !== 'collaborator') {
    return res.status(403).json({ error: 'Endpoint này chỉ dành cho cộng tác viên.' });
  }
  return res.json({ principal: req.adminPrincipal });
});

function ctvCreditCost(pkg) {
  if (pkg.packageId === 'trial') return 0;
  if (pkg.days === null || pkg.days === undefined) return 3;
  if (Number(pkg.days) <= 90) return 1;
  if (Number(pkg.days) <= 365) return 2;
  return 3;
}

function ctvTopupUnitPrice(credits) {
  if (credits >= 100) return 2500;
  if (credits >= 70) return 3000;
  if (credits >= 50) return 3500;
  if (credits >= 30) return 4000;
  if (credits >= 10) return 4500;
  return 5000;
}

app.get(
  '/api/ctv/dashboard',
  ...requireCollaborator('ctv.overview'),
  asyncHandler(async (req, res) => {
    const orders = await getOrdersByCollaboratorId(req.adminPrincipal.id);
    const activated = orders.filter((order) => order.status === 'activated');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const recentStart = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const daily = Array.from({ length: 7 }, (_, offset) => {
      const date = new Date(Date.now() - (6 - offset) * 24 * 60 * 60 * 1000);
      date.setHours(0, 0, 0, 0);
      const end = date.getTime() + 24 * 60 * 60 * 1000;
      const dayOrders = activated.filter((order) => {
        const time = new Date(order.activatedAt || order.createdAt).getTime();
        return time >= date.getTime() && time < end;
      });
      return { date: date.toISOString().slice(0, 10), count: dayOrders.length, revenue: dayOrders.reduce((sum, order) => sum + Number(order.amount || 0), 0) };
    });
    const uniqueCustomers = new Set(activated.map((order) => String(order.username || '').toLowerCase()));
    return res.json({
      summary: {
        creditBalance: Number(req.adminPrincipal.creditBalance || 0),
        totalActivations: activated.length,
        customers: uniqueCustomers.size,
        revenue: activated.reduce((sum, order) => sum + Number(order.amount || 0), 0),
        activationsToday: activated.filter((order) => new Date(order.activatedAt || order.createdAt).getTime() >= today.getTime()).length,
        activations7d: activated.filter((order) => new Date(order.activatedAt || order.createdAt).getTime() >= recentStart).length,
        failed: orders.filter((order) => order.status === 'failed' || order.status === 'paid_pending_activation').length,
        pending: orders.filter((order) => order.status === 'pending_payment').length,
      },
      daily,
    });
  })
);

app.get(
  '/api/ctv/packages',
  ...requireCollaborator('ctv.activate'),
  asyncHandler(async (req, res) => {
    const collaborator = await findCollaboratorById(req.adminPrincipal.id);
    const packages = (await getRetailPackages()).filter((pkg) => pkg.active).map((pkg) => ({
      ...pkg,
      retailPrice: Number(collaborator.priceOverrides?.[pkg.packageId] ?? pkg.price),
      creditCost: ctvCreditCost(pkg),
    }));
    const recentActivations = (await getOrdersByCollaboratorId(collaborator.id)).slice(0, 10);
    return res.json({ packages, creditBalance: Number(collaborator.creditBalance || 0), recentActivations });
  })
);

app.post(
  '/api/ctv/activations',
  ...requireCollaborator('ctv.activate'),
  orderLimiter,
  asyncHandler(async (req, res) => {
    const input = String(req.body?.locketInput || req.body?.username || '').trim();
    const username = normalizeLocketUsername(input);
    if (!/^[a-zA-Z0-9._]{2,40}$/.test(username)) {
      return res.status(400).json({ error: 'Username hoặc link Locket chưa hợp lệ.' });
    }
    const packages = (await getRetailPackages()).filter((pkg) => pkg.active);
    const pkg = packages.find((item) => item.packageId === String(req.body?.packageId || ''));
    if (!pkg) return res.status(400).json({ error: 'Gói kích hoạt không hợp lệ.' });
    const collaborator = await findCollaboratorById(req.adminPrincipal.id);
    const creditCost = ctvCreditCost(pkg);
    const retailPrice = Math.max(0, Math.round(Number(collaborator.priceOverrides?.[pkg.packageId] ?? pkg.price)));
    const orderCode = generateOrderCode();
    const now = new Date().toISOString();
    const order = {
      orderCode,
      username,
      rawInput: input,
      packageId: pkg.packageId,
      packageName: pkg.name,
      days: pkg.days,
      originalAmount: retailPrice,
      amount: retailPrice,
      costPrice: 0,
      os: req.body?.os === 'android' ? 'android' : 'ios',
      mitmApps: Array.isArray(req.body?.mitmApps) ? req.body.mitmApps.filter((item) => VALID_MITM_APPS.has(item)) : [],
      contact: String(req.body?.contact || '').trim().slice(0, 120),
      note: String(req.body?.note || '').trim().slice(0, 500),
      status: 'paid_pending_activation',
      payment: { method: 'ctv-credit' },
      retryCount: 0,
      paidAt: now,
      collaboratorId: collaborator.id,
      creditCost,
      createdAt: now,
      updatedAt: now,
    };

    let debited = false;
    try {
      if (creditCost > 0) {
        await changeCollaboratorCredits({
          collaboratorId: collaborator.id,
          delta: -creditCost,
          reason: `Kích hoạt ${pkg.name} cho @${username}`,
          referenceId: `activation:${orderCode}`,
        });
        debited = true;
      }
      await createOrder(order);
      try {
        const activated = await processOrderActivation(order, { paid: true, source: `ctv:${collaborator.id}` });
        return res.status(201).json({ order: activated, creditCost, creditBalance: Number(collaborator.creditBalance || 0) - creditCost });
      } catch (error) {
        if (debited) {
          await changeCollaboratorCredits({
            collaboratorId: collaborator.id,
            delta: creditCost,
            reason: `Hoàn lượt do kích hoạt thất bại ${orderCode}`,
            referenceId: `activation-refund:${orderCode}`,
          });
        }
        return res.status(502).json({ error: error.message || 'Kích hoạt thất bại.', order: await findOrderByCode(orderCode), creditsRefunded: debited });
      }
    } catch (error) {
      if (debited) {
        await changeCollaboratorCredits({
          collaboratorId: collaborator.id,
          delta: creditCost,
          reason: `Hoàn lượt do không tạo được đơn ${orderCode}`,
          referenceId: `activation-refund:${orderCode}`,
        }).catch(() => {});
      }
      if (error?.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: error.message });
      if (error?.code === 'TRIAL_ALREADY_USED' || error?.code === 'PACKAGE_DURATION_RESTRICTION') {
        return res.status(409).json({ error: error.message });
      }
      throw error;
    }
  })
);

const ctvRetryLocks = new Set();

app.post(
  '/api/ctv/activations/:orderCode/retry',
  ...requireCollaborator('ctv.activate'),
  asyncHandler(async (req, res) => {
    const order = await findOrderByCode(req.params.orderCode);
    if (!order || order.collaboratorId !== req.adminPrincipal.id) return res.status(404).json({ error: 'Không tìm thấy đơn kích hoạt của bạn.' });
    if (order.status === 'activated') return res.json({ order, alreadyActivated: true });
    if (!['failed', 'paid_pending_activation'].includes(order.status)) return res.status(409).json({ error: 'Đơn chưa ở trạng thái có thể thử lại.' });
    if (ctvRetryLocks.has(order.orderCode)) return res.status(409).json({ error: 'Đơn đang được xử lý, vui lòng đợi.' });
    ctvRetryLocks.add(order.orderCode);
    const creditCost = Number(order.creditCost || 0);
    const attempt = Number(order.retryCount || 0) + 1;
    let debited = false;
    try {
      if (creditCost > 0) {
        await changeCollaboratorCredits({
          collaboratorId: req.adminPrincipal.id,
          delta: -creditCost,
          reason: `Thử lại ${order.packageName} cho @${order.username}`,
          referenceId: `activation-retry:${order.orderCode}:${attempt}`,
        });
        debited = true;
      }
      const activated = await processOrderActivation(order, { paid: true, source: `ctv-retry:${req.adminPrincipal.id}` });
      return res.json({ order: activated, creditCost });
    } catch (error) {
      if (debited) {
        await changeCollaboratorCredits({
          collaboratorId: req.adminPrincipal.id,
          delta: creditCost,
          reason: `Hoàn lượt do thử lại thất bại ${order.orderCode}`,
          referenceId: `activation-retry-refund:${order.orderCode}:${attempt}`,
        });
      }
      if (error?.code === 'INSUFFICIENT_CREDITS') return res.status(402).json({ error: error.message });
      return res.status(502).json({ error: error.message || 'Thử kích hoạt lại thất bại.', order: await findOrderByCode(order.orderCode), creditsRefunded: debited });
    } finally {
      ctvRetryLocks.delete(order.orderCode);
    }
  })
);

app.get(
  '/api/ctv/customers',
  ...requireCollaborator('ctv.customers'),
  asyncHandler(async (req, res) => {
    const orders = await getOrdersByCollaboratorId(req.adminPrincipal.id);
    const latestByUsername = new Map();
    for (const order of orders) {
      const key = String(order.username || '').toLowerCase();
      const existing = latestByUsername.get(key);
      if (!existing || new Date(order.createdAt).getTime() > new Date(existing.createdAt).getTime()) latestByUsername.set(key, order);
    }
    const customers = [...latestByUsername.values()].map((order) => ({
      username: order.username,
      packageName: order.packageName,
      status: order.status,
      activatedAt: order.activatedAt,
      expiresAt: order.expiresAt,
      orderCode: order.orderCode,
      os: order.os,
      activationError: order.activationError,
      ordersCount: orders.filter((item) => String(item.username || '').toLowerCase() === String(order.username || '').toLowerCase()).length,
    }));
    return res.json({ customers: customers.sort((a, b) => String(b.activatedAt || '').localeCompare(String(a.activatedAt || ''))) });
  })
);

app.get(
  '/api/ctv/topups',
  ...requireCollaborator('ctv.topup'),
  asyncHandler(async (req, res) => {
    const collaborator = await findCollaboratorById(req.adminPrincipal.id);
    return res.json({ creditBalance: Number(collaborator.creditBalance || 0), topups: await getCollaboratorTopups(collaborator.id) });
  })
);

app.post(
  '/api/ctv/topups',
  ...requireCollaborator('ctv.topup'),
  orderLimiter,
  asyncHandler(async (req, res) => {
    const credits = Number(req.body?.credits);
    if (!Number.isInteger(credits) || credits < 1 || credits > 10000) {
      return res.status(400).json({ error: 'Số lượt nạp phải từ 1 đến 10.000.' });
    }
    const unitPrice = ctvTopupUnitPrice(credits);
    const amount = credits * unitPrice;
    const orderCode = `CTV${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const payosOrderCode = Number(`${Date.now().toString().slice(-7)}${crypto.randomInt(10, 99)}`);
    const settings = await getSettings();
    const expireMinutes = Math.max(5, Math.min(1440, Number(settings.orderExpireMinutes || 60)));
    const now = new Date();
    const paymentExpiresAt = new Date(now.getTime() + expireMinutes * 60 * 1000).toISOString();
    let qrUrl = buildVietQrUrl({ bankId: settings.bankId, bankAccount: settings.bankAccount, bankAccountName: settings.bankAccountName, amount, orderCode });
    let checkoutUrl = '';
    const clientId = settings.payosClientId || config.payos.clientId;
    const apiKey = settings.payosApiKey || config.payos.apiKey;
    const checksumKey = settings.payosChecksumKey || config.payos.checksumKey;
    const payosConfigured = Boolean(clientId && apiKey && checksumKey);
    let topup = await createCollaboratorTopup({
      orderCode, payosOrderCode: payosConfigured ? payosOrderCode : null, collaboratorId: req.adminPrincipal.id, credits, amount,
      status: 'pending_payment', payment: { bankId: settings.bankId, bankAccount: settings.bankAccount, bankAccountName: settings.bankAccountName, qrUrl, checkoutUrl, transferContent: orderCode },
      createdAt: now.toISOString(), updatedAt: now.toISOString(), paymentExpiresAt,
    });
    if (payosConfigured) {
      try {
        const origin = `${req.protocol}://${req.get('host')}`;
        const payment = await createPayosPaymentLink({
          clientId, apiKey, checksumKey, orderCodeNum: payosOrderCode, amount,
          description: orderCode, returnUrl: `${origin}/ctv?topup=${orderCode}`, cancelUrl: `${origin}/ctv?topup=${orderCode}`,
        });
        checkoutUrl = payment.checkoutUrl || '';
        if (payment.qrCode) qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(payment.qrCode)}`;
        topup = await updateCollaboratorTopup(orderCode, {
          payment: { ...topup.payment, qrUrl, checkoutUrl },
          payosOrderCode,
        });
      } catch {
        // Keep VietQR as fallback when PayOS is unavailable.
        topup = await updateCollaboratorTopup(orderCode, {
          payment: { ...topup.payment, qrUrl, checkoutUrl: '' },
          payosOrderCode: null,
        });
      }
    }
    return res.status(201).json({ topup, unitPrice, qrUrl, checkoutUrl, expiresAt: paymentExpiresAt });
  })
);

app.get(
  '/api/ctv/pricing',
  ...requireCollaborator('ctv.pricing'),
  asyncHandler(async (req, res) => {
    const collaborator = await findCollaboratorById(req.adminPrincipal.id);
    const packages = (await getRetailPackages()).map((pkg) => ({ ...pkg, retailPrice: Number(collaborator.priceOverrides?.[pkg.packageId] ?? pkg.price) }));
    return res.json({ packages });
  })
);

app.put(
  '/api/ctv/pricing',
  ...requireCollaborator('ctv.pricing'),
  asyncHandler(async (req, res) => {
    const overrides = req.body?.priceOverrides;
    if (!overrides || typeof overrides !== 'object' || Array.isArray(overrides)) return res.status(400).json({ error: 'Bảng giá không hợp lệ.' });
    const packages = await getRetailPackages();
    const next = {};
    for (const [packageId, rawPrice] of Object.entries(overrides)) {
      if (!packages.some((pkg) => pkg.packageId === packageId)) continue;
      const price = Number(rawPrice);
      if (!Number.isInteger(price) || price < 0 || price > 100000000) return res.status(400).json({ error: `Giá gói ${packageId} không hợp lệ.` });
      next[packageId] = price;
    }
    const collaborator = await updateCollaborator(req.adminPrincipal.id, { priceOverrides: next });
    return res.json({ priceOverrides: collaborator.priceOverrides || {} });
  })
);

app.get(
  '/api/ctv/leaderboard',
  ...requireCollaborator('ctv.leaderboard'),
  asyncHandler(async (req, res) => {
    const period = String(req.query.period || '30d');
    const cutoff = period === 'all' ? 0 : Date.now() - (period === '7d' ? 7 : 30) * 24 * 60 * 60 * 1000;
    const allOrders = await getOrders();
    const totals = new Map();
    for (const order of allOrders) {
      if (!order.collaboratorId || order.status !== 'activated') continue;
      if (new Date(order.activatedAt || order.createdAt).getTime() < cutoff) continue;
      const current = totals.get(order.collaboratorId) || { count: 0, customers: new Set(), revenue: 0 };
      current.count += 1;
      current.customers.add(String(order.username || '').toLowerCase());
      current.revenue += Number(order.amount || 0);
      totals.set(order.collaboratorId, current);
    }
    const rows = [...totals.entries()].map(([id, value]) => {
      return { id, name: id === req.adminPrincipal.id ? req.adminPrincipal.displayName : `CTV ${id.slice(-4).toUpperCase()}`, count: value.count, customers: value.customers.size, revenue: id === req.adminPrincipal.id ? value.revenue : undefined, own: id === req.adminPrincipal.id };
    }).sort((a, b) => b.count - a.count);
    rows.forEach((row, index) => { row.rank = index + 1; });
    return res.json({ leaderboard: rows, own: rows.find((row) => row.own) || null, period });
  })
);

app.get(
  '/api/ctv/customization',
  ...requireCollaborator('ctv.customize'),
  asyncHandler(async (req, res) => {
    const collaborator = await findCollaboratorById(req.adminPrincipal.id);
    return res.json({ customization: collaborator.customization || {} });
  })
);

app.put(
  '/api/ctv/customization',
  ...requireCollaborator('ctv.customize'),
  asyncHandler(async (req, res) => {
    const source = req.body?.customization;
    if (!source || typeof source !== 'object' || Array.isArray(source)) return res.status(400).json({ error: 'Cấu hình không hợp lệ.' });
    let widgetUrl = '';
    if (source.widgetUrl) {
      try {
        const parsedUrl = new URL(String(source.widgetUrl).trim());
        if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('scheme');
        widgetUrl = parsedUrl.toString().slice(0, 1000);
      } catch {
        return res.status(400).json({ error: 'Liên kết widget phải là URL HTTP hoặc HTTPS hợp lệ.' });
      }
    }
    const customization = {
      caption: String(source.caption || '').trim().slice(0, 300),
      widgetTitle: String(source.widgetTitle || '').trim().slice(0, 100),
      widgetUrl,
      widgetPlacement: ['top', 'bottom', 'left', 'right'].includes(source.widgetPlacement) ? source.widgetPlacement : 'bottom',
      filterSort: ['newest', 'popular', 'name'].includes(source.filterSort) ? source.filterSort : 'newest',
      stickerNotes: String(source.stickerNotes || '').trim().slice(0, 500),
      photoboothNotes: String(source.photoboothNotes || '').trim().slice(0, 500),
      notificationText: String(source.notificationText || '').trim().slice(0, 300),
    };
    const collaborator = await updateCollaborator(req.adminPrincipal.id, { customization });
    return res.json({ customization: collaborator.customization });
  })
);

app.get(
  '/api/ctv/account',
  ...requireCollaborator('ctv.account'),
  asyncHandler(async (req, res) => {
    const collaborator = await findCollaboratorById(req.adminPrincipal.id);
    return res.json({ account: publicCollaborator(collaborator) });
  })
);

app.get(
  '/api/admin/collaborators',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const collaborators = (await getCollaborators()).map(publicCollaborator);
    return res.json({ collaborators });
  })
);

app.post(
  '/api/admin/collaborators',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const displayName = String(req.body?.displayName || '').trim();
    const permissions = req.body?.permissions;
    if (!displayName || displayName.length > 80) {
      return res.status(400).json({ error: 'Tên hiển thị bắt buộc và tối đa 80 ký tự.' });
    }
    if (
      !Array.isArray(permissions) ||
      permissions.length === 0 ||
      permissions.some((permission) => !COLLABORATOR_PERMISSIONS.has(permission))
    ) {
      return res.status(400).json({ error: 'Chọn ít nhất một quyền hợp lệ cho cộng tác viên.' });
    }

    try {
      const id = `ctv_${crypto.randomBytes(8).toString('hex')}`;
      const accessCode = createCollaboratorAccessCode();
      const collaborator = await createCollaborator({
        id,
        username: id,
        displayName,
        accessCodeHash: hashPassword(accessCode),
        permissions: [...new Set(permissions)],
        active: true,
        createdAt: new Date().toISOString(),
      });
      return res.status(201).json({ collaborator: publicCollaborator(collaborator), accessCode });
    } catch (err) {
      throw err;
    }
  })
);

app.patch(
  '/api/admin/collaborators/:id',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await findCollaboratorById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản cộng tác viên.' });
    }

    const patch = {};
    if (req.body?.displayName !== undefined) {
      const displayName = String(req.body.displayName || '').trim();
      if (!displayName || displayName.length > 80) {
        return res.status(400).json({ error: 'Tên hiển thị bắt buộc và tối đa 80 ký tự.' });
      }
      patch.displayName = displayName;
    }
    if (req.body?.permissions !== undefined) {
      const permissions = req.body.permissions;
      if (
        !Array.isArray(permissions) ||
        permissions.some((permission) => !COLLABORATOR_PERMISSIONS.has(permission))
      ) {
        return res.status(400).json({ error: 'Danh sách quyền cộng tác viên không hợp lệ.' });
      }
      patch.permissions = [...new Set(permissions)];
    }
    if (req.body?.active !== undefined) {
      if (typeof req.body.active !== 'boolean') {
        return res.status(400).json({ error: 'Trạng thái tài khoản không hợp lệ.' });
      }
      patch.active = req.body.active;
    }
    if (Object.keys(patch).length === 0) {
      return res.status(400).json({ error: 'Không có thay đổi để lưu.' });
    }

    const collaborator = await updateCollaborator(existing.id, patch);
    return res.json({ collaborator: publicCollaborator(collaborator) });
  })
);

app.post(
  '/api/admin/collaborators/:id/access-code',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const existing = await findCollaboratorById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản cộng tác viên.' });
    }
    const accessCode = createCollaboratorAccessCode();
    const collaborator = await updateCollaborator(existing.id, {
      accessCodeHash: hashPassword(accessCode),
    });
    return res.json({ collaborator: publicCollaborator(collaborator), accessCode });
  })
);

function filterOrdersList(allOrders, { statusFilter = '', q = '', from = '', to = '' }) {
  let orders = allOrders;
  if (statusFilter) {
    orders = orders.filter((o) => o.status === statusFilter);
  }
  if (q) {
    const needle = q.toLowerCase();
    orders = orders.filter(
      (o) =>
        String(o.orderCode || '').toLowerCase().includes(needle) ||
        String(o.username || '').toLowerCase().includes(needle) ||
        String(o.contact || '').toLowerCase().includes(needle) ||
        String(o.couponCode || '').toLowerCase().includes(needle)
    );
  }
  if (from) {
    const fromMs = new Date(`${from}T00:00:00`).getTime();
    if (Number.isFinite(fromMs)) {
      orders = orders.filter((o) => new Date(o.createdAt).getTime() >= fromMs);
    }
  }
  if (to) {
    const toMs = new Date(`${to}T23:59:59.999`).getTime();
    if (Number.isFinite(toMs)) {
      orders = orders.filter((o) => new Date(o.createdAt).getTime() <= toMs);
    }
  }
  return orders;
}

function scopeStaffOrders(principal, orders) {
  return principal?.role === 'collaborator'
    ? orders.filter((order) => order.collaboratorId === principal.id)
    : orders;
}

function staffCanManageOrder(principal, order) {
  return principal?.role === 'admin';
}

app.get(
  '/api/admin/orders',
  requireStaff('orders.read'),
  asyncHandler(async (req, res) => {
    await expireStaleOrders();
    const statusFilter = String(req.query.status || '').trim();
    const q = String(req.query.q || '').trim();
    const from = String(req.query.from || '').trim();
    const to = String(req.query.to || '').trim();

    const allOrders = scopeStaffOrders(req.adminPrincipal, await getOrders());
    const orders = filterOrdersList(allOrders, { statusFilter, q, from, to });

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const sevenDaysAgo = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const thirtyDaysAgo = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    const activatedOrders = allOrders.filter((o) => o.status === 'activated');
    const revenue = activatedOrders.reduce((s, o) => s + Number(o.amount || 0), 0);
    const cost = activatedOrders.reduce((s, o) => s + Number(o.costPrice || 0), 0);

    const todayActivated = activatedOrders.filter(
      (o) => new Date(o.activatedAt || o.createdAt).getTime() >= startOfToday
    );
    const revenueToday = todayActivated.reduce((s, o) => s + Number(o.amount || 0), 0);
    const profitToday = todayActivated.reduce(
      (s, o) => s + (Number(o.amount || 0) - Number(o.costPrice || 0)),
      0
    );
    const revenue7d = activatedOrders
      .filter((o) => new Date(o.activatedAt || o.createdAt).getTime() >= sevenDaysAgo)
      .reduce((s, o) => s + Number(o.amount || 0), 0);
    const revenue30d = activatedOrders
      .filter((o) => new Date(o.activatedAt || o.createdAt).getTime() >= thirtyDaysAgo)
      .reduce((s, o) => s + Number(o.amount || 0), 0);

    const summary = {
      total: allOrders.length,
      pending_payment: allOrders.filter((o) => o.status === 'pending_payment').length,
      paid_pending_activation: allOrders.filter((o) => o.status === 'paid_pending_activation').length,
      activated: activatedOrders.length,
      failed: allOrders.filter((o) => o.status === 'failed').length,
      cancelled: allOrders.filter((o) => o.status === 'cancelled').length,
      expired: allOrders.filter((o) => o.status === 'expired').length,
      revenue,
      cost,
      profit: revenue - cost,
      revenueToday,
      profitToday,
      revenue7d,
      revenue30d,
    };

    const canSeeFinancials = hasStaffPermission(req.adminPrincipal, 'orders.finance');
    const ordersWithoutPaymentDetails =
      req.adminPrincipal.role === 'admin'
        ? orders
        : orders.map(({ payment, ...order }) => order);
    if (!canSeeFinancials) {
      const safeOrders = ordersWithoutPaymentDetails.map(
        ({ originalAmount, discountAmount, amount, costPrice, ...order }) => order
      );
      const safeSummary = {
        total: summary.total,
        pending_payment: summary.pending_payment,
        paid_pending_activation: summary.paid_pending_activation,
        activated: summary.activated,
        failed: summary.failed,
        cancelled: summary.cancelled,
        expired: summary.expired,
      };
      return res.json({ orders: safeOrders, summary: safeSummary });
    }
    return res.json({ orders: ordersWithoutPaymentDetails, summary });
  })
);

app.get(
  '/api/admin/orders/export',
  requireStaff('orders.export'),
  asyncHandler(async (req, res) => {
    const allOrders = scopeStaffOrders(req.adminPrincipal, await getOrders());
    const orders = filterOrdersList(allOrders, {
      statusFilter: String(req.query.status || '').trim(),
      q: String(req.query.q || '').trim(),
      from: String(req.query.from || '').trim(),
      to: String(req.query.to || '').trim(),
    });

    const header = [
      'Ma don',
      'Thoi gian tao',
      'Username Locket',
      'Goi',
      'OS',
      'MITM Apps',
      'Gia goc (VND)',
      'Ma giam gia',
      'Giam (VND)',
      'Thuc thu (VND)',
      'Gia von (VND)',
      'Loi nhuan (VND)',
      'Lien he',
      'Trang thai',
      'So lan retry',
      'Han goi',
      'Loi',
    ];

    const lines = [header.map(csvCell).join(',')];
    for (const o of orders) {
      const profit = Number(o.amount || 0) - Number(o.costPrice || 0);
      lines.push(
        [
          o.orderCode,
          o.createdAt,
          o.username,
          o.packageName,
          o.os,
          (o.mitmApps || []).join(';'),
          o.originalAmount ?? o.amount,
          o.couponCode || '',
          o.discountAmount || 0,
          o.amount,
          o.costPrice || 0,
          o.status === 'activated' ? profit : 0,
          o.contact || '',
          o.status,
          o.retryCount || 0,
          o.expiresAt || (o.days ? '' : 'Vinh vien'),
          o.activationError || '',
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const csv = `\uFEFF${lines.join('\r\n')}`;
    const filename = `locket-gold-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.send(csv);
  })
);

app.post(
  '/api/admin/orders/:orderCode/approve',
  requireStaff('orders.manage'),
  asyncHandler(async (req, res) => {
    const order = await findOrderByCode(req.params.orderCode);
    if (!order) {
      return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    }
    if (!staffCanManageOrder(req.adminPrincipal, order)) return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    if (order.status === 'activated') {
      return res.json({ order, alreadyActivated: true });
    }

    try {
      const updated = await processOrderActivation(order, {
        adminNote: req.body?.note || '',
        paid: true,
        source: 'admin-approve',
      });
      return res.json({ order: updated });
    } catch (err) {
      return res.status(502).json({
        error: err.message || 'Kích hoạt thất bại trên hệ thống CTV.',
        details: err.payload || null,
      });
    }
  })
);

app.post(
  '/api/admin/orders/:orderCode/retry',
  requireStaff('orders.manage'),
  asyncHandler(async (req, res) => {
    const order = await findOrderByCode(req.params.orderCode);
    if (!order) {
      return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    }
    if (!staffCanManageOrder(req.adminPrincipal, order)) return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    if (order.status === 'activated') {
      return res.json({ order, alreadyActivated: true });
    }
    try {
      const updated = await processOrderActivation(order, {
        adminNote: req.body?.note || 'Manual retry by Admin',
        paid: Boolean(order.paidAt || order.status === 'paid_pending_activation'),
        source: 'admin-retry',
      });
      return res.json({ order: updated });
    } catch (err) {
      return res.status(502).json({
        error: err.message || 'Thử kích hoạt lại thất bại.',
      });
    }
  })
);

app.post(
  '/api/admin/orders/:orderCode/reject',
  requireStaff('orders.manage'),
  asyncHandler(async (req, res) => {
    const order = await findOrderByCode(req.params.orderCode);
    if (!order) {
      return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    }
    if (!staffCanManageOrder(req.adminPrincipal, order)) return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
    if (order.status === 'activated') {
      return res.status(400).json({ error: 'Đơn đã kích hoạt, không thể hủy.' });
    }

    const updated = await updateOrder(order.orderCode, {
      status: 'cancelled',
      activationError: req.body?.reason || 'Đã hủy bởi quản trị viên',
    });
    return res.json({ order: updated });
  })
);

app.get(
  '/api/admin/packages',
  requireStaff('packages.read'),
  asyncHandler(async (_req, res) => {
    res.json({ packages: await getRetailPackages() });
  })
);

app.put(
  '/api/admin/packages/:packageId',
  requireStaff('packages.manage'),
  asyncHandler(async (req, res) => {
    const { packageId } = req.params;
    const packages = await getRetailPackages();
    const idx = packages.findIndex((p) => p.packageId === packageId);
    if (idx === -1) {
      return res.status(404).json({ error: 'Không tìm thấy gói.' });
    }

    const { name, badge, price, originalPrice, costPrice, active } = req.body || {};
    packages[idx] = {
      ...packages[idx],
      ...(name !== undefined ? { name: String(name) } : {}),
      ...(badge !== undefined ? { badge: String(badge) } : {}),
      ...(price !== undefined ? { price: Math.max(0, Number(price)) } : {}),
      ...(originalPrice !== undefined ? { originalPrice: Math.max(0, Number(originalPrice)) } : {}),
      ...(costPrice !== undefined ? { costPrice: Math.max(0, Number(costPrice)) } : {}),
      ...(active !== undefined ? { active: Boolean(active) } : {}),
    };

    await saveRetailPackages(packages);
    return res.json({ package: packages[idx] });
  })
);

// Admin Coupons CRUD
app.get(
  '/api/admin/coupons',
  requireStaff('coupons.read'),
  asyncHandler(async (_req, res) => {
    res.json({ coupons: await getCoupons() });
  })
);

app.post(
  '/api/admin/coupons',
  requireStaff('coupons.manage'),
  asyncHandler(async (req, res) => {
    const code = String(req.body?.code || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 3 || code.length > 24) {
      return res.status(400).json({ error: 'Mã giảm giá gồm 3–24 ký tự chữ, số, gạch ngang.' });
    }
    const coupon = await upsertCoupon({ ...req.body, code });
    return res.status(201).json({ coupon });
  })
);

app.put(
  '/api/admin/coupons/:code',
  requireStaff('coupons.manage'),
  asyncHandler(async (req, res) => {
    const existing = await findCouponByCode(req.params.code);
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy mã giảm giá.' });
    }
    const coupon = await upsertCoupon({ ...existing, ...req.body, code: existing.code });
    return res.json({ coupon });
  })
);

app.delete(
  '/api/admin/coupons/:code',
  requireStaff('coupons.manage'),
  asyncHandler(async (req, res) => {
    const deleted = await deleteCoupon(req.params.code);
    if (!deleted) {
      return res.status(404).json({ error: 'Không tìm thấy mã giảm giá.' });
    }
    return res.json({ ok: true });
  })
);

// Admin Webhook Logs
app.get(
  '/api/admin/webhook-logs',
  requireStaff('webhooks.read'),
  asyncHandler(async (req, res) => {
    const logs = await getWebhookLogs({
      limit: req.query.limit || 100,
      status: req.query.status || '',
      orderCode: req.query.orderCode || '',
    });
    return res.json({ logs });
  })
);

app.get(
  '/api/admin/settings',
  requireAdmin,
  asyncHandler(async (_req, res) => {
    res.json({ settings: await getSettings() });
  })
);

app.put(
  '/api/admin/settings',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const {
      shopName,
      bankId,
      bankAccount,
      bankAccountName,
      supportZalo,
      googleClientId,
      webhookSecret,
      payosClientId,
      payosApiKey,
      payosChecksumKey,
      discordWebhookUrl,
      orderExpireMinutes,
      warrantyNote,
    } = req.body || {};
    const settings = await saveSettings({
      ...(shopName !== undefined ? { shopName: String(shopName).trim() } : {}),
      ...(bankId !== undefined ? { bankId: String(bankId).trim().toUpperCase() } : {}),
      ...(bankAccount !== undefined ? { bankAccount: String(bankAccount).trim() } : {}),
      ...(bankAccountName !== undefined
        ? { bankAccountName: String(bankAccountName).trim().toUpperCase() }
        : {}),
      ...(supportZalo !== undefined ? { supportZalo: String(supportZalo).trim() } : {}),
      ...(googleClientId !== undefined ? { googleClientId: String(googleClientId).trim() } : {}),
      ...(webhookSecret !== undefined ? { webhookSecret: String(webhookSecret).trim() } : {}),
      ...(payosClientId !== undefined ? { payosClientId: String(payosClientId).trim() } : {}),
      ...(payosApiKey !== undefined ? { payosApiKey: String(payosApiKey).trim() } : {}),
      ...(payosChecksumKey !== undefined ? { payosChecksumKey: String(payosChecksumKey).trim() } : {}),
      ...(discordWebhookUrl !== undefined
        ? { discordWebhookUrl: String(discordWebhookUrl).trim() }
        : {}),
      ...(orderExpireMinutes !== undefined
        ? { orderExpireMinutes: Math.max(5, Math.min(1440, Number(orderExpireMinutes || 60))) }
        : {}),
      ...(warrantyNote !== undefined ? { warrantyNote: String(warrantyNote).trim() } : {}),
    });
    return res.json({ settings });
  })
);

app.post(
  '/api/admin/settings/test-alert',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    const webhookUrl = String(req.body?.discordWebhookUrl || settings.discordWebhookUrl || '').trim();
    if (!webhookUrl) {
      return res.status(400).json({ error: 'Vui lòng nhập Discord/Webhook URL trước.' });
    }
    const ok = await sendAdminAlert({
      webhookUrl,
      title: '🔔 Kiểm tra thông báo Locket Gold Store',
      color: 0xf5c451,
      description: 'Kết nối webhook thông báo thành công! Bạn sẽ nhận cảnh báo đơn mới và lỗi kích hoạt tại đây.',
    });
    if (!ok) {
      return res.status(502).json({ error: 'Gửi thông báo thử thất bại. Kiểm tra lại URL webhook.' });
    }
    return res.json({ ok: true });
  })
);

// ---------- Payment Webhooks ----------

app.post(
  '/api/webhook/payos',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    const checksumKey = settings.payosChecksumKey || config.payos.checksumKey || '';

    if (checksumKey && !verifyPayosWebhookSignature(req.body, checksumKey)) {
      await addWebhookLog({
        provider: 'payos',
        status: 'rejected',
        message: 'Invalid PayOS webhook signature',
        payload: summarizePayload(req.body),
      });
      return res.status(401).json({ error: 'Invalid PayOS webhook signature' });
    }

    const data = req.body?.data;
    if (!data || (req.body?.code !== '00' && req.body?.success !== true)) {
      await addWebhookLog({
        provider: 'payos',
        status: 'ignored',
        message: 'Non-success PayOS webhook event',
        payload: summarizePayload(req.body),
      });
      return res.json({ ok: true, ignored: true });
    }

    const numericCode = Number(data.orderCode);
    const amount = Number(data.amount || 0);
    const desc = String(data.description || '').toUpperCase();
    const match = desc.match(/\b(?:LG[A-F0-9]{6}|CTV[A-F0-9]{6})\b/);

    const order =
      (await findOrderByPayosCode(numericCode)) ||
      (match ? await findOrderByCode(match[0]) : null);

    const collaboratorTopup =
      !order && (await findCollaboratorTopupByPayosCode(numericCode)) ||
      (!order && match ? await findCollaboratorTopupByCode(match[0]) : null);

    if (collaboratorTopup) {
      const completed = await completeCollaboratorTopup(collaboratorTopup.orderCode, amount, 'PayOS');
      await addWebhookLog({
        provider: 'payos',
        orderCode: collaboratorTopup.orderCode,
        amount,
        status: completed.ok ? (completed.duplicate ? 'duplicate' : 'credited') : 'ignored',
        message: completed.ok ? `Đã cộng ${collaboratorTopup.credits} lượt cho CTV.` : completed.reason,
        payload: summarizePayload(req.body),
      });
      return res.json({ ok: true, credited: completed.ok, duplicate: Boolean(completed.duplicate), orderCode: collaboratorTopup.orderCode });
    }

    if (!order || order.status === 'activated') {
      await addWebhookLog({
        provider: 'payos',
        orderCode: order?.orderCode || match?.[0] || null,
        amount,
        status: 'ignored',
        message: order ? 'Order already activated' : 'Order not found',
        payload: summarizePayload(req.body),
      });
      return res.json({ ok: true, ignored: true });
    }

    if (amount < order.amount) {
      await addWebhookLog({
        provider: 'payos',
        orderCode: order.orderCode,
        amount,
        status: 'ignored',
        message: `Insufficient amount (${amount} < ${order.amount})`,
        payload: summarizePayload(req.body),
      });
      return res.json({ ok: true, ignored: true, reason: 'Insufficient amount' });
    }

    try {
      const updated = await processOrderActivation(order, {
        adminNote: 'Auto-approved via PayOS webhook',
        paid: true,
        source: 'payos',
      });
      await addWebhookLog({
        provider: 'payos',
        orderCode: updated.orderCode,
        amount,
        status: 'activated',
        message: 'Activated successfully via PayOS',
        payload: summarizePayload(req.body),
      });
      return res.json({ ok: true, orderCode: updated.orderCode, activated: true });
    } catch (err) {
      await addWebhookLog({
        provider: 'payos',
        orderCode: order.orderCode,
        amount,
        status: 'paid_retry',
        message: `Paid via PayOS, activation failed: ${err.message}`,
        payload: summarizePayload(req.body),
      });
      return res.status(502).json({ ok: false, error: err.message, paidPendingRetry: true });
    }
  })
);

function parseAmountFromBankText(rawText) {
  const text = String(rawText || '');
  const patterns = [
    /\+\s*([0-9][0-9.,]{2,})\s*(?:VND|VNĐ|Đ|D)?/i,
    /([0-9][0-9.,]{3,})\s*(?:VND|VNĐ|Đ)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m && m[1]) {
      const val = Number(m[1].replace(/[.,]/g, ''));
      if (Number.isFinite(val) && val > 0) return val;
    }
  }
  return 0;
}

app.post(
  '/api/webhook/bank',
  asyncHandler(async (req, res) => {
    const settings = await getSettings();
    const expectedSecret = settings.webhookSecret || config.webhookSecret || '';
    if (expectedSecret) {
      const authHeader = String(req.headers.authorization || '');
      const apiKeyToken = authHeader.startsWith('Apikey ') ? authHeader.slice(7).trim() : '';
      const provided =
        req.headers['x-webhook-secret'] ||
        req.headers['secure-token'] ||
        apiKeyToken ||
        req.query.secret;
      if (!provided || !safeEqual(provided, expectedSecret)) {
        await addWebhookLog({
          provider: 'bank',
          status: 'rejected',
          message: 'Invalid webhook secret',
          payload: summarizePayload(req.body),
        });
        return res.status(401).json({ error: 'Invalid webhook secret' });
      }
    }

    const txList = Array.isArray(req.body?.data) ? req.body.data : [req.body || {}];
    const results = [];

    for (const tx of txList) {
      const provider = tx.gateway ? `sepay:${String(tx.gateway).toLowerCase()}` : 'bank';

      if (tx.transferType && String(tx.transferType).toLowerCase() !== 'in') {
        await addWebhookLog({
          provider,
          status: 'ignored',
          message: 'Outgoing transfer ignored',
          payload: summarizePayload(tx),
        });
        results.push({ ignored: true, reason: 'Outgoing transfer ignored' });
        continue;
      }

      const rawText = [
        tx.code,
        tx.content,
        tx.description,
        tx.transaction_content,
        tx.text,
        tx.rawText,
      ]
        .filter(Boolean)
        .join(' ');
      const upperText = rawText.toUpperCase();

      if (/-\s*[0-9][0-9.,]{2,}\s*(?:VND|VNĐ|Đ)/i.test(rawText) && !/\+\s*[0-9]/.test(rawText)) {
        await addWebhookLog({
          provider,
          status: 'ignored',
          message: 'Outgoing SMS/Zalo ignored',
          payload: summarizePayload(tx),
        });
        results.push({ ignored: true, reason: 'Outgoing SMS/Zalo ignored' });
        continue;
      }

      const amount = Number(tx.transferAmount ?? tx.amount ?? 0) || parseAmountFromBankText(rawText);
      const match = upperText.match(/\b(?:LG[A-F0-9]{6}|CTV[A-F0-9]{6})\b/);
      if (!match) {
        await addWebhookLog({
          provider,
          amount,
          status: 'ignored',
          message: 'No LGxxxxxx or CTVxxxxxx order code found in transfer content',
          payload: summarizePayload(tx),
        });
        results.push({ ignored: true, reason: 'No order code found' });
        continue;
      }

      const collaboratorTopup = match[0].startsWith('CTV') ? await findCollaboratorTopupByCode(match[0]) : null;
      if (collaboratorTopup) {
        const completed = await completeCollaboratorTopup(collaboratorTopup.orderCode, amount, provider);
        await addWebhookLog({
          provider,
          orderCode: collaboratorTopup.orderCode,
          amount,
          status: completed.ok ? (completed.duplicate ? 'duplicate' : 'credited') : 'ignored',
          message: completed.ok ? `Đã cộng ${collaboratorTopup.credits} lượt cho CTV.` : completed.reason,
          payload: summarizePayload(tx),
        });
        results.push({ orderCode: collaboratorTopup.orderCode, credited: completed.ok, duplicate: Boolean(completed.duplicate) });
        continue;
      }

      const order = await findOrderByCode(match[0]);
      if (!order || order.status === 'activated') {
        await addWebhookLog({
          provider,
          orderCode: match[0],
          amount,
          status: 'ignored',
          message: order ? 'Order already activated' : 'Order not found',
          payload: summarizePayload(tx),
        });
        results.push({
          orderCode: match[0],
          ignored: true,
          reason: 'Order missing or already activated',
        });
        continue;
      }

      if (amount < order.amount) {
        await addWebhookLog({
          provider,
          orderCode: order.orderCode,
          amount,
          status: 'ignored',
          message: `Insufficient transfer amount (${amount} < ${order.amount})`,
          payload: summarizePayload(tx),
        });
        results.push({
          orderCode: order.orderCode,
          ignored: true,
          reason: 'Insufficient transfer amount',
        });
        continue;
      }

      try {
        const updated = await processOrderActivation(order, {
          adminNote: 'Auto-approved via bank webhook',
          paid: true,
          source: provider,
        });
        await addWebhookLog({
          provider,
          orderCode: updated.orderCode,
          amount,
          status: 'activated',
          message: 'Activated successfully via bank webhook',
          payload: summarizePayload(tx),
        });
        results.push({ orderCode: updated.orderCode, activated: true });
      } catch (err) {
        await addWebhookLog({
          provider,
          orderCode: order.orderCode,
          amount,
          status: 'paid_retry',
          message: `Paid via bank webhook, activation failed: ${err.message}`,
          payload: summarizePayload(tx),
        });
        results.push({
          orderCode: order.orderCode,
          activated: false,
          paidPendingRetry: true,
          error: err.message,
        });
      }
    }

    return res.json({ ok: true, results });
  })
);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

// JSON error handler
app.use((err, _req, res, _next) => {
  if (err?.message === 'Origin not allowed by CORS') {
    return res.status(403).json({ error: 'Origin không được phép truy cập.' });
  }
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Dữ liệu JSON không hợp lệ.' });
  }
  console.error('[SERVER] Unhandled error:', err);
  return res.status(500).json({ error: 'Lỗi máy chủ nội bộ. Vui lòng thử lại sau.' });
});

async function start() {
  try {
    await initDatabase();
    await expireStaleOrders();
  } catch (err) {
    console.error('[DB] Failed to initialize PostgreSQL:', err.message);
    process.exit(1);
  }

  const expiryTimer = setInterval(() => {
    expireStaleOrders().catch((err) => {
      console.error('[EXPIRY] Failed to expire stale orders:', err.message);
    });
  }, 60_000);
  expiryTimer.unref();

  const server = app.listen(config.port, () => {
    console.log(`Locket Gold backend listening on http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    clearInterval(expiryTimer);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

start();

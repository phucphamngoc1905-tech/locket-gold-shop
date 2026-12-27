import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import {
  createOrder,
  createUser,
  findOrderByCode,
  findUserById,
  findUserByIdentifier,
  getOrders,
  getRetailPackages,
  getSettings,
  saveRetailPackages,
  saveSettings,
  updateOrder,
} from './store.js';
import {
  activateLocketGold,
  fetchUpstreamPackages,
  lookupLocketProfile,
  normalizeLocketUsername,
} from './ctvClient.js';
import { createPayosPaymentLink, verifyPayosWebhookSignature } from './payos.js';
import {
  answerCallbackQuery,
  deriveTelegramSecret,
  editMessageText,
  formatApproveRequestHtml,
  formatOrderInfoHtml,
  formatPaymentConfirmHtml,
  registerTelegramWebhook,
  sendTelegramMessage,
} from './telegram.js';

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
  cors({
    origin(origin, cb) {
      // Cho phép same-origin / server-to-server (không có Origin header) hoặc origin trong danh sách
      if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV === 'production') {
        return cb(null, true);
      }
      return cb(new Error('Origin not allowed by CORS'));
    },
  })
);
app.use(express.json({ limit: '100kb' }));

/**
 * In-memory rate limiter theo IP để chống brute-force và spam.
 */
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || 'unknown';
    const now = Date.now();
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

app.use('/api/', generalLimiter);

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function generateOrderCode() {
  return `LG${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

const TOKEN_SECRET = crypto
  .createHash('sha256')
  .update(config.adminPassword || 'locket-gold-secret')
  .digest('hex');

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  return crypto.timingSafeEqual(Buffer.from(key, 'hex'), derived);
}

function signUserToken(user) {
  const payload = Buffer.from(
    JSON.stringify({ id: user.id, identifier: user.identifier, iat: Date.now() })
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function getAuthUser(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  const token = auth.slice(7).trim();
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return findUserById(data.id);
  } catch {
    return null;
  }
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
  const headerPw =
    req.headers['x-admin-password'] ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : '');

  if (!headerPw || !safeEqual(headerPw, config.adminPassword)) {
    return res.status(401).json({ error: 'Sai mật khẩu quản trị hoặc chưa đăng nhập' });
  }
  return next();
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'locket-gold-shop-backend' });
});

app.get('/api/locket/check', lookupLimiter, async (req, res) => {
  const input = String(req.query.input || '').trim();
  if (!input) {
    return res.status(400).json({ valid: false, error: 'Vui lòng nhập link hoặc username Locket.' });
  }
  const result = await lookupLocketProfile(input);
  return res.json(result);
});

app.post('/api/auth/register', authLimiter, (req, res) => {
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
  if (findUserByIdentifier(cleanId)) {
    return res.status(409).json({ error: 'Email hoặc SĐT này đã được đăng ký.' });
  }

  const user = createUser({
    id: `usr_${crypto.randomBytes(6).toString('hex')}`,
    name: cleanName,
    identifier: cleanId,
    passwordHash: hashPassword(cleanPw),
    createdAt: new Date().toISOString(),
  });

  const token = signUserToken(user);
  return res.status(201).json({
    token,
    user: { id: user.id, name: user.name, identifier: user.identifier },
  });
});

app.post('/api/auth/login', authLimiter, (req, res) => {
  const { identifier, password } = req.body || {};
  const cleanId = String(identifier || '').trim().toLowerCase();
  const user = findUserByIdentifier(cleanId);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Email/SĐT hoặc mật khẩu không đúng.' });
  }
  const token = signUserToken(user);
  return res.json({
    token,
    user: { id: user.id, name: user.name, identifier: user.identifier },
  });
});

const otpStore = new Map();

function normalizePhone(raw) {
  let digits = String(raw || '').replace(/[^\d+]/g, '');
  if (digits.startsWith('+84')) digits = `0${digits.slice(3)}`;
  if (digits.startsWith('84') && digits.length >= 11) digits = `0${digits.slice(2)}`;
  return digits;
}

app.get('/api/auth/config', (_req, res) => {
  const settings = getSettings();
  const googleClientId = settings.googleClientId || config.googleClientId || '';
  const smsEnabled = Boolean(config.esms.apiKey && config.esms.secretKey);
  res.json({
    firebaseEnabled: Boolean(config.firebaseApiKey),
    googleEnabled: Boolean(googleClientId),
    googleClientId,
    smsEnabled,
  });
});

app.post('/api/auth/firebase', authLimiter, async (req, res) => {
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

    let user = findUserByIdentifier(identifier);
    if (!user) {
      user = createUser({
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
});

app.post('/api/auth/google', async (req, res) => {
  const { idToken } = req.body || {};
  const settings = getSettings();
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
    let user = findUserByIdentifier(email);
    if (!user) {
      user = createUser({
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
});

app.post('/api/auth/phone/send-otp', async (req, res) => {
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
});

app.post('/api/auth/phone/verify-otp', (req, res) => {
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
  if (record.otp !== otp) {
    record.attempts += 1;
    return res.status(401).json({ error: 'Mã OTP không chính xác.' });
  }

  otpStore.delete(phone);
  let user = findUserByIdentifier(phone);
  if (!user) {
    user = createUser({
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
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Chưa đăng nhập.' });
  }
  const orders = getOrders().filter((o) => o.userId === user.id);
  return res.json({
    user: { id: user.id, name: user.name, identifier: user.identifier },
    orders,
  });
});

app.get('/api/shop-info', (_req, res) => {
  const settings = getSettings();
  res.json({
    shopName: settings.shopName,
    supportZalo: settings.supportZalo,
  });
});

app.get('/api/packages', async (_req, res) => {
  const localPackages = getRetailPackages().filter((p) => p.active);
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
});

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

app.post('/api/orders', async (req, res) => {
  const authUser = getAuthUser(req);
  if (!authUser) {
    return res.status(401).json({
      error: 'Vui lòng đăng nhập hoặc đăng ký tài khoản trước khi đặt mua Locket Gold.',
    });
  }

  const {
    locketInput,
    packageId,
    os = 'ios',
    mitmApps = ['locket'],
    contact = '',
    note = '',
  } = req.body || {};

  const username = normalizeLocketUsername(locketInput);
  if (!username || username.length < 2) {
    return res.status(400).json({ error: 'Vui lòng nhập username hoặc link Locket hợp lệ.' });
  }

  const packages = getRetailPackages();
  const pkg = packages.find((p) => p.packageId === packageId && p.active);
  if (!pkg) {
    return res.status(400).json({ error: 'Gói Locket Gold không hợp lệ hoặc đã tạm ẩn.' });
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
  const settings = getSettings();
  let qrUrl = buildVietQrUrl({
    bankId: settings.bankId,
    bankAccount: settings.bankAccount,
    bankAccountName: settings.bankAccountName,
    amount: pkg.price,
    orderCode,
  });
  let checkoutUrl = '';

  const payosClientId = settings.payosClientId || config.payos.clientId;
  const payosApiKey = settings.payosApiKey || config.payos.apiKey;
  const payosChecksumKey = settings.payosChecksumKey || config.payos.checksumKey;

  if (pkg.price > 0 && payosClientId && payosApiKey && payosChecksumKey) {
    try {
      const origin = `${req.protocol}://${req.get('host')}`;
      const payosData = await createPayosPaymentLink({
        clientId: payosClientId,
        apiKey: payosApiKey,
        checksumKey: payosChecksumKey,
        orderCodeNum: payosOrderCode,
        amount: pkg.price,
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

  const now = new Date().toISOString();
  const order = {
    orderCode,
    payosOrderCode,
    userId: authUser.id,
    username,
    rawInput: String(locketInput || '').trim(),
    packageId: pkg.packageId,
    packageName: pkg.name,
    days: pkg.days,
    amount: pkg.price,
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
    createdAt: now,
    updatedAt: now,
    activatedAt: null,
  };

  createOrder(order);

  // Gửi thông tin đơn mới sang Nhóm Telegram 1 (Nhận thông tin) & Nhóm 3 (Duyệt nâng cấp)
  const tg = getTelegramConfig();
  if (tg.botToken) {
    if (tg.orderChatId) {
      sendTelegramMessage(tg.botToken, tg.orderChatId, formatOrderInfoHtml(order)).catch(() => {});
    }
    if (pkg.price > 0 && tg.approveChatId) {
      sendTelegramMessage(tg.botToken, tg.approveChatId, formatApproveRequestHtml(order), {
        reply_markup: {
          inline_keyboard: [
            [
              { text: '✅ Duyệt & Kích hoạt', callback_data: `approve:${order.orderCode}` },
              { text: '❌ Hủy đơn', callback_data: `reject:${order.orderCode}` },
            ],
          ],
        },
      }).catch(() => {});
    }
  }

  // Gói dùng thử 0đ (không có chuyển khoản): tự động kích hoạt ngay (tối đa 1 lần/tài khoản)
  if (pkg.price === 0) {
    const alreadyTried = getOrders().some(
      (o) =>
        o.orderCode !== order.orderCode &&
        o.userId === authUser.id &&
        o.packageId === 'trial' &&
        o.status === 'activated'
    );
    if (alreadyTried) {
      updateOrder(order.orderCode, {
        status: 'cancelled',
        activationError: 'Mỗi tài khoản chỉ được dùng thử miễn phí 1 lần.',
      });
      return res.status(400).json({ error: 'Mỗi tài khoản chỉ được dùng thử miễn phí 1 lần.' });
    }
    try {
      const activated = await processOrderActivation(order, 'Auto-activated free trial');
      return res.status(201).json({ order: activated });
    } catch (err) {
      return res.status(201).json({ order: findOrderByCode(order.orderCode), warning: err.message });
    }
  }

  return res.status(201).json({ order });
});

app.get('/api/orders/:orderCode', lookupLimiter, (req, res) => {
  const order = findOrderByCode(req.params.orderCode);
  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  }
  const authUser = getAuthUser(req);
  const isOwner = Boolean(authUser && order.userId && authUser.id === order.userId);
  const safeOrder = isOwner
    ? order
    : {
        ...order,
        contact: order.contact ? '***' : '',
        note: '',
      };
  return res.json({ order: safeOrder });
});

app.post('/api/admin/login', authLimiter, (req, res) => {
  const { password } = req.body || {};
  if (!password || !safeEqual(password, config.adminPassword)) {
    return res.status(401).json({ error: 'Mật khẩu quản trị không đúng.' });
  }
  return res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const statusFilter = String(req.query.status || '').trim();
  const allOrders = getOrders();
  const orders = statusFilter
    ? allOrders.filter((o) => o.status === statusFilter)
    : allOrders;

  const summary = {
    total: allOrders.length,
    pending_payment: allOrders.filter((o) => o.status === 'pending_payment').length,
    activated: allOrders.filter((o) => o.status === 'activated').length,
    failed: allOrders.filter((o) => o.status === 'failed').length,
    cancelled: allOrders.filter((o) => o.status === 'cancelled').length,
    revenue: allOrders
      .filter((o) => o.status === 'activated')
      .reduce((sum, o) => sum + Number(o.amount || 0), 0),
  };

  return res.json({ orders, summary });
});

function getTelegramConfig() {
  const settings = getSettings();
  return {
    botToken: settings.telegramBotToken || config.telegram.botToken || '',
    orderChatId: settings.telegramOrderChatId || config.telegram.orderChatId || '',
    paymentChatId: settings.telegramPaymentChatId || config.telegram.paymentChatId || '',
    approveChatId: settings.telegramApproveChatId || config.telegram.approveChatId || '',
  };
}

async function processOrderActivation(order, adminNote = '') {
  if (order.status === 'activated') {
    return order;
  }

  const combinedNote = [
    order.os ? `OS:${order.os}` : '',
    order.mitmApps?.length ? `MITM:${order.mitmApps.join(',')}` : '',
    order.contact ? `LH:${order.contact}` : '',
    order.note || adminNote || `Don:${order.orderCode}`,
  ]
    .filter(Boolean)
    .join(' | ');

  try {
    const result = await activateLocketGold({
      username: order.username,
      packageId: order.packageId,
      note: combinedNote,
    });

    const updated = updateOrder(order.orderCode, {
      status: 'activated',
      activationResult: result,
      activationError: null,
      activatedAt: new Date().toISOString(),
    });

    const tg = getTelegramConfig();
    if (tg.botToken && tg.paymentChatId) {
      sendTelegramMessage(
        tg.botToken,
        tg.paymentChatId,
        formatPaymentConfirmHtml(updated, adminNote || 'Đã duyệt kích hoạt')
      ).catch(() => {});
    }

    return updated;
  } catch (err) {
    updateOrder(order.orderCode, {
      status: 'failed',
      activationError: err.message,
    });
    throw err;
  }
}

app.post('/api/admin/orders/:orderCode/approve', requireAdmin, async (req, res) => {
  const order = findOrderByCode(req.params.orderCode);
  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  }
  if (order.status === 'activated') {
    return res.json({ order, alreadyActivated: true });
  }

  try {
    const updated = await processOrderActivation(order, req.body?.note);
    return res.json({ order: updated });
  } catch (err) {
    return res.status(502).json({
      error: err.message || 'Kích hoạt thất bại trên hệ thống CTV.',
      details: err.payload || null,
    });
  }
});

app.post('/api/admin/orders/:orderCode/reject', requireAdmin, (req, res) => {
  const order = findOrderByCode(req.params.orderCode);
  if (!order) {
    return res.status(404).json({ error: 'Không tìm thấy đơn hàng.' });
  }
  if (order.status === 'activated') {
    return res.status(400).json({ error: 'Đơn đã kích hoạt, không thể hủy.' });
  }

  const updated = updateOrder(order.orderCode, {
    status: 'cancelled',
    activationError: req.body?.reason || 'Đã hủy bởi quản trị viên',
  });
  return res.json({ order: updated });
});

app.get('/api/admin/packages', requireAdmin, (_req, res) => {
  res.json({ packages: getRetailPackages() });
});

app.put('/api/admin/packages/:packageId', requireAdmin, (req, res) => {
  const { packageId } = req.params;
  const packages = getRetailPackages();
  const idx = packages.findIndex((p) => p.packageId === packageId);
  if (idx === -1) {
    return res.status(404).json({ error: 'Không tìm thấy gói.' });
  }

  const { name, badge, price, originalPrice, active } = req.body || {};
  packages[idx] = {
    ...packages[idx],
    ...(name !== undefined ? { name: String(name) } : {}),
    ...(badge !== undefined ? { badge: String(badge) } : {}),
    ...(price !== undefined ? { price: Math.max(0, Number(price)) } : {}),
    ...(originalPrice !== undefined ? { originalPrice: Math.max(0, Number(originalPrice)) } : {}),
    ...(active !== undefined ? { active: Boolean(active) } : {}),
  };

  saveRetailPackages(packages);
  return res.json({ package: packages[idx] });
});

app.get('/api/admin/settings', requireAdmin, (_req, res) => {
  res.json({ settings: getSettings() });
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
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
    telegramBotToken,
    telegramOrderChatId,
    telegramPaymentChatId,
    telegramApproveChatId,
  } = req.body || {};
  const settings = saveSettings({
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
    ...(telegramBotToken !== undefined ? { telegramBotToken: String(telegramBotToken).trim() } : {}),
    ...(telegramOrderChatId !== undefined
      ? { telegramOrderChatId: String(telegramOrderChatId).trim() }
      : {}),
    ...(telegramPaymentChatId !== undefined
      ? { telegramPaymentChatId: String(telegramPaymentChatId).trim() }
      : {}),
    ...(telegramApproveChatId !== undefined
      ? { telegramApproveChatId: String(telegramApproveChatId).trim() }
      : {}),
  });

  let telegramWebhookStatus = '';
  const activeToken = settings.telegramBotToken || config.telegram.botToken;
  if (activeToken) {
    try {
      const origin = `${req.protocol}://${req.get('host')}`;
      if (origin.startsWith('https://')) {
        await registerTelegramWebhook(
          activeToken,
          `${origin}/api/webhook/telegram`,
          deriveTelegramSecret(activeToken)
        );
        telegramWebhookStatus = 'registered';
      }
    } catch (err) {
      telegramWebhookStatus = err.message;
    }
  }

  return res.json({ settings, telegramWebhookStatus });
});

app.post('/api/admin/telegram/test', requireAdmin, async (_req, res) => {
  const tg = getTelegramConfig();
  if (!tg.botToken) {
    return res.status(400).json({ error: 'Vui lòng nhập Telegram Bot Token và Lưu cấu hình trước.' });
  }
  const results = {};
  for (const [label, chatId, msg] of [
    ['order', tg.orderChatId, '🛒 [TEST] Nhóm 1: Nhận thông tin đơn mới đã kết nối!'],
    ['payment', tg.paymentChatId, '💰 [TEST] Nhóm 2: Nhận xác nhận tiền về đã kết nối!'],
    ['approve', tg.approveChatId, '⚡ [TEST] Nhóm 3: Duyệt nâng cấp đã kết nối!'],
  ]) {
    if (!chatId) {
      results[label] = 'skipped (chưa nhập Chat ID)';
      continue;
    }
    try {
      await sendTelegramMessage(tg.botToken, chatId, msg);
      results[label] = 'ok';
    } catch (err) {
      results[label] = `error: ${err.message}`;
    }
  }
  return res.json({ ok: true, results });
});

/**
 * Webhook xử lý nút bấm Duyệt / Hủy trong Nhóm Telegram 3 (Duyệt nâng cấp).
 */
app.post('/api/webhook/telegram', async (req, res) => {
  const tg = getTelegramConfig();
  if (!tg.botToken) {
    return res.json({ ok: true });
  }

  const secretHeader = req.headers['x-telegram-bot-api-secret-token'];
  if (secretHeader && !safeEqual(secretHeader, deriveTelegramSecret(tg.botToken))) {
    return res.status(401).json({ error: 'Invalid Telegram secret token' });
  }

  const cb = req.body?.callback_query;
  if (!cb) {
    return res.json({ ok: true });
  }

  const chatId = String(cb.message?.chat?.id || '');
  if (tg.approveChatId && chatId !== String(tg.approveChatId).trim()) {
    await answerCallbackQuery(tg.botToken, cb.id, 'Nhóm này không có quyền duyệt đơn.').catch(
      () => {}
    );
    return res.json({ ok: true });
  }

  const [action, orderCode] = String(cb.data || '').split(':');
  const order = findOrderByCode(orderCode);
  if (!order) {
    await answerCallbackQuery(tg.botToken, cb.id, 'Không tìm thấy đơn hàng.').catch(() => {});
    return res.json({ ok: true });
  }

  const actor = cb.from?.username ? `@${cb.from.username}` : cb.from?.first_name || 'Admin';

  if (action === 'approve') {
    if (order.status === 'activated') {
      await answerCallbackQuery(tg.botToken, cb.id, 'Đơn này đã được kích hoạt trước đó.').catch(
        () => {}
      );
      return res.json({ ok: true });
    }
    try {
      const updated = await processOrderActivation(order, `Duyệt qua Telegram (${actor})`);
      await answerCallbackQuery(tg.botToken, cb.id, `Đã kích hoạt #${order.orderCode}!`).catch(
        () => {}
      );
      await editMessageText(
        tg.botToken,
        chatId,
        cb.message.message_id,
        `✅ <b>ĐÃ DUYỆT & KÍCH HOẠT #${updated.orderCode}</b>\n👤 Locket: @${updated.username}\n📦 Gói: ${updated.packageName}\n👮 Duyệt bởi: ${actor}`
      ).catch(() => {});
    } catch (err) {
      await answerCallbackQuery(tg.botToken, cb.id, `Lỗi: ${err.message}`).catch(() => {});
    }
  } else if (action === 'reject') {
    if (order.status === 'activated') {
      await answerCallbackQuery(tg.botToken, cb.id, 'Đơn đã kích hoạt, không thể hủy.').catch(
        () => {}
      );
      return res.json({ ok: true });
    }
    updateOrder(order.orderCode, {
      status: 'cancelled',
      activationError: `Đã hủy qua Telegram (${actor})`,
    });
    await answerCallbackQuery(tg.botToken, cb.id, `Đã hủy #${order.orderCode}`).catch(() => {});
    await editMessageText(
      tg.botToken,
      chatId,
      cb.message.message_id,
      `❌ <b>ĐÃ HỦY ĐƠN #${order.orderCode}</b>\n👤 Locket: @${order.username}\n👮 Hủy bởi: ${actor}`
    ).catch(() => {});
  }

  return res.json({ ok: true });
});

/**
 * Webhook chính thức của PayOS (tự động xác thực chữ ký HMAC-SHA256 và nâng cấp ngay).
 */
app.post('/api/webhook/payos', async (req, res) => {
  const settings = getSettings();
  const checksumKey = settings.payosChecksumKey || config.payos.checksumKey || '';

  if (checksumKey && !verifyPayosWebhookSignature(req.body, checksumKey)) {
    return res.status(401).json({ error: 'Invalid PayOS webhook signature' });
  }

  const data = req.body?.data;
  if (!data || (req.body?.code !== '00' && req.body?.success !== true)) {
    return res.json({ ok: true, ignored: true });
  }

  const numericCode = Number(data.orderCode);
  const desc = String(data.description || '').toUpperCase();
  const match = desc.match(/\bLG[A-F0-9]{6}\b/);

  const order =
    getOrders().find((o) => o.payosOrderCode && Number(o.payosOrderCode) === numericCode) ||
    (match ? findOrderByCode(match[0]) : null);

  if (!order || order.status === 'activated') {
    return res.json({ ok: true, ignored: true });
  }

  if (Number(data.amount || 0) < order.amount) {
    return res.json({ ok: true, ignored: true, reason: 'Insufficient amount' });
  }

  try {
    const updated = await processOrderActivation(order, 'Auto-approved via PayOS webhook');
    return res.json({ ok: true, orderCode: updated.orderCode, activated: true });
  } catch (err) {
    return res.status(502).json({ ok: false, error: err.message });
  }
});

function parseAmountFromBankText(rawText) {
  const text = String(rawText || '');
  // Hỗ trợ các định dạng Techcombank SMS/Zalo: "+15,000 VND", "VND +30,000", "+ 50.000 đ", "So tien GD:+100,000"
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

/**
 * Webhook tự động duyệt & nâng cấp khi nhận chuyển khoản (tương thích SePay, Casso, SMS/Zalo Shortcuts & MacroDroid).
 */
app.post('/api/webhook/bank', async (req, res) => {
  const settings = getSettings();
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
      return res.status(401).json({ error: 'Invalid webhook secret' });
    }
  }

  // Casso gửi mảng data[], SePay / Shortcuts / MacroDroid gửi object phẳng
  const txList = Array.isArray(req.body?.data) ? req.body.data : [req.body || {}];
  const results = [];

  for (const tx of txList) {
    if (tx.transferType && String(tx.transferType).toLowerCase() !== 'in') {
      results.push({ ignored: true, reason: 'Outgoing transfer ignored' });
      continue;
    }

    const rawText = String(
      tx.text || tx.rawText || tx.code || tx.content || tx.description || tx.transaction_content || ''
    );
    const upperText = rawText.toUpperCase();

    // Bỏ qua nếu là tin nhắn trừ tiền (VD: "-15,000 VND" mà không có "+")
    if (/-\s*[0-9][0-9.,]{2,}\s*(?:VND|VNĐ|Đ)/i.test(rawText) && !/\+\s*[0-9]/.test(rawText)) {
      results.push({ ignored: true, reason: 'Outgoing SMS/Zalo ignored' });
      continue;
    }

    const amount = Number(tx.transferAmount ?? tx.amount ?? 0) || parseAmountFromBankText(rawText);

    const match = upperText.match(/\bLG[A-F0-9]{6}\b/);
    if (!match) {
      results.push({ ignored: true, reason: 'No order code found' });
      continue;
    }

    const order = findOrderByCode(match[0]);
    if (!order || order.status === 'activated') {
      results.push({ orderCode: match[0], ignored: true, reason: 'Order missing or already activated' });
      continue;
    }

    if (amount < order.amount) {
      results.push({ orderCode: order.orderCode, ignored: true, reason: 'Insufficient transfer amount' });
      continue;
    }

    try {
      const updated = await processOrderActivation(order, 'Auto-approved via bank webhook');
      results.push({ orderCode: updated.orderCode, activated: true });
    } catch (err) {
      results.push({ orderCode: order.orderCode, activated: false, error: err.message });
    }
  }

  return res.json({ ok: true, results });
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIST = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(FRONTEND_DIST)) {
  app.use(express.static(FRONTEND_DIST));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    return res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
  });
}

app.listen(config.port, () => {
  console.log(`Locket Gold backend listening on http://localhost:${config.port}`);
});

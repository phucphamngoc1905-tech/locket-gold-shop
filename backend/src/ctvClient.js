import { config } from './config.js';

/**
 * Chuẩn hóa username Locket từ link https://locket.cam/<username> hoặc chuỗi nhập tay.
 */
export function normalizeLocketUsername(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';

  if (raw.includes('locket.cam')) {
    try {
      const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      const url = new URL(withProto);
      const firstSegment = url.pathname.split('/').filter(Boolean)[0] || '';
      return firstSegment.replace(/^@/, '').trim();
    } catch {
      // Fallback nếu URL không hợp lệ
    }
  }

  return raw.replace(/^@/, '').split(/[/?#\s]/)[0].trim();
}

/**
 * Kiểm tra tài khoản Locket công khai qua https://locket.cam/<username> và lấy avatar.
 */
export async function lookupLocketProfile(input) {
  const username = normalizeLocketUsername(input);
  if (!username || !/^[a-zA-Z0-9._]{2,40}$/.test(username)) {
    return { valid: false, username: '', reason: 'Username Locket chỉ gồm chữ, số, dấu chấm hoặc gạch dưới (2–40 ký tự).' };
  }

  try {
    const res = await fetch(`https://locket.cam/${encodeURIComponent(username)}`, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (res.status === 404) {
      return {
        valid: false,
        username,
        reason: `Không tìm thấy tài khoản @${username} trên Locket.`,
      };
    }

    if (!res.ok) {
      return { valid: true, username, avatarUrl: '', initials: username.slice(0, 2).toUpperCase() };
    }

    const html = await res.text();
    const imgMatch = html.match(/class="profile-pic-img"\s+src="([^"]+)"/i);
    const initialsMatch = html.match(/class="profile-pic-initials"[^>]*>([^<]+)</i);
    const avatarUrl = imgMatch?.[1] ? imgMatch[1].replace(/&amp;/g, '&') : '';
    const initials = initialsMatch?.[1]?.trim() || username.slice(0, 2).toUpperCase();

    return {
      valid: true,
      username,
      avatarUrl,
      initials,
      profileUrl: `https://locket.cam/${username}`,
    };
  } catch {
    return {
      valid: true,
      username,
      avatarUrl: '',
      initials: username.slice(0, 2).toUpperCase(),
      unverified: true,
    };
  }
}

function buildHeaders() {
  if (!config.ctvApiKey) {
    throw new Error('Thiếu cấu hình CTV_API_KEY trong backend/.env');
  }
  return {
    'Content-Type': 'application/json',
    'X-API-KEY': config.ctvApiKey,
  };
}

/**
 * Lấy danh sách gói đang hoạt động từ Reseller API v1 của triutheis.id.vn.
 */
export async function fetchUpstreamPackages() {
  const res = await fetch(`${config.ctvBaseUrl}/api/v1/packages`, {
    method: 'GET',
    headers: buildHeaders(),
    signal: AbortSignal.timeout(10000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data?.message || data?.error || data?.detail || `Upstream HTTP ${res.status}`);
    error.status = res.status;
    error.payload = data;
    throw error;
  }
  const packages = Array.isArray(data?.packages)
    ? data.packages
    : Array.isArray(data?.data?.packages)
      ? data.data.packages
      : null;
  if (!packages) throw new Error('Upstream không trả về danh sách gói hợp lệ.');
  return packages;
}

/**
 * Gửi yêu cầu kích hoạt / xuất hồ sơ DNS Locket Gold lên triutheis.id.vn.
 */
export async function activateLocketGold({ username, packageId, note = '' }) {
  const res = await fetch(`${config.ctvBaseUrl}/api/v1/dns/export`, {
    method: 'POST',
    headers: buildHeaders(),
    body: JSON.stringify({
      username,
      packageId,
      note,
    }),
    signal: AbortSignal.timeout(20000),
  });

  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }

  if (!res.ok || data?.success === false || data?.error) {
    const errMsg = data?.message || data?.error || data?.detail || `Lỗi từ hệ thống reseller (HTTP ${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data;
}

/**
 * Create the same platform-specific install/download link exposed by the upstream CTV portal.
 * This endpoint is public in the reseller portal and deliberately does not use the reseller API key.
 */
export async function createUpstreamShortLink({ username, uid = '', platform, apps = [] }) {
  const isAndroid = platform === 'android';
  let resolvedUid = String(uid || '').trim();
  if (!resolvedUid) {
    const lookupRes = await fetch(`${config.ctvBaseUrl}/api/public/check-user`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: username }),
      signal: AbortSignal.timeout(12000),
    });
    const lookupData = await lookupRes.json().catch(() => ({}));
    resolvedUid = String(lookupData?.user?.uid || lookupData?.data?.user?.uid || '').trim();
    if (!lookupRes.ok || !resolvedUid) {
      throw new Error(lookupData?.detail || lookupData?.error || 'Reseller không tìm thấy UID Locket để tạo link cài đặt.');
    }
  }

  const res = await fetch(`${config.ctvBaseUrl}/api/public/short-link`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(isAndroid
      ? { platform: 'android', username, uid: resolvedUid }
      : { platform: 'ios', apps: apps.join(','), username, uid: resolvedUid }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data?.url !== 'string' || !/^https?:\/\//i.test(data.url)) {
    throw new Error(data?.detail || data?.error || `Reseller không tạo được link ${isAndroid ? 'Android' : 'iOS'} (HTTP ${res.status}).`);
  }
  return data;
}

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
    throw new Error(data?.message || data?.error || `Upstream HTTP ${res.status}`);
  }
  return Array.isArray(data?.packages) ? data.packages : [];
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
    const errMsg = data?.message || data?.error || `Lỗi từ hệ thống CTV (HTTP ${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.payload = data;
    throw err;
  }

  return data;
}

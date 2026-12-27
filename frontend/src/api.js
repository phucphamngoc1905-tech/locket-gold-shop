const API_BASE = import.meta.env.VITE_API_URL || '';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`);
  }
  return data;
}

export const api = {
  getShopInfo: () => request('/api/shop-info'),
  getAuthConfig: () => request('/api/auth/config'),
  getPackages: () => request('/api/packages'),
  checkLocketProfile: (input) =>
    request(`/api/locket/check?input=${encodeURIComponent(input)}`),
  register: (payload) =>
    request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  googleLogin: (idToken) =>
    request('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  firebaseLogin: (idToken, name = '') =>
    request('/api/auth/firebase', {
      method: 'POST',
      body: JSON.stringify({ idToken, name }),
    }),
  sendPhoneOtp: (phone) =>
    request('/api/auth/phone/send-otp', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),
  verifyPhoneOtp: (payload) =>
    request('/api/auth/phone/verify-otp', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getMe: (token) =>
    request('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    }),
  createOrder: (payload, token = '') =>
    request('/api/orders', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: JSON.stringify(payload),
    }),
  getOrder: (orderCode) => request(`/api/orders/${encodeURIComponent(orderCode)}`),

  adminLogin: (password) =>
    request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  adminGetOrders: (password, status = '') =>
    request(`/api/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`, {
      headers: { 'x-admin-password': password },
    }),
  adminApproveOrder: (password, orderCode, note = '') =>
    request(`/api/admin/orders/${encodeURIComponent(orderCode)}/approve`, {
      method: 'POST',
      headers: { 'x-admin-password': password },
      body: JSON.stringify({ note }),
    }),
  adminRejectOrder: (password, orderCode, reason = '') =>
    request(`/api/admin/orders/${encodeURIComponent(orderCode)}/reject`, {
      method: 'POST',
      headers: { 'x-admin-password': password },
      body: JSON.stringify({ reason }),
    }),
  adminGetPackages: (password) =>
    request('/api/admin/packages', {
      headers: { 'x-admin-password': password },
    }),
  adminUpdatePackage: (password, packageId, payload) =>
    request(`/api/admin/packages/${encodeURIComponent(packageId)}`, {
      method: 'PUT',
      headers: { 'x-admin-password': password },
      body: JSON.stringify(payload),
    }),
  adminGetSettings: (password) =>
    request('/api/admin/settings', {
      headers: { 'x-admin-password': password },
    }),
  adminUpdateSettings: (password, payload) =>
    request('/api/admin/settings', {
      method: 'PUT',
      headers: { 'x-admin-password': password },
      body: JSON.stringify(payload),
    }),
  adminTestTelegram: (password) =>
    request('/api/admin/telegram/test', {
      method: 'POST',
      headers: { 'x-admin-password': password },
    }),
};

export function formatVnd(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')} đ`;
}

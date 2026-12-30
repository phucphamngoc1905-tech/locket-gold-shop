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
    const err = new Error(data?.error || `HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function adminHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

function buildQuery(params = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      sp.set(k, String(v).trim());
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export const api = {
  getShopInfo: () => request('/api/shop-info'),
  getPackages: () => request('/api/packages'),
  getOrderEligibility: (username, token = '') =>
    request(`/api/orders/eligibility?username=${encodeURIComponent(username)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),
  checkLocketProfile: (input) =>
    request(`/api/locket/check?input=${encodeURIComponent(input)}`),
  validateCoupon: (code, packageId, os = 'ios') =>
    request('/api/coupons/validate', {
      method: 'POST',
      body: JSON.stringify({ code, packageId, os }),
    }),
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
  firebaseLogin: (idToken) =>
    request('/api/auth/firebase', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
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
  getOrder: (orderCode, token = '') =>
    request(`/api/orders/${encodeURIComponent(orderCode)}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }),

  adminLogin: (password) =>
    request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  collaboratorLogin: (accessCode) =>
    request('/api/ctv/login', {
      method: 'POST',
      body: JSON.stringify({ accessCode }),
    }),
  adminGetMe: (token) =>
    request('/api/admin/me', {
      headers: adminHeaders(token),
    }),
  collaboratorGetMe: (token) =>
    request('/api/ctv/me', {
      headers: adminHeaders(token),
    }),
  ctvGetDashboard: (token) => request('/api/ctv/dashboard', { headers: adminHeaders(token) }),
  ctvGetPackages: (token) => request('/api/ctv/packages', { headers: adminHeaders(token) }),
  ctvActivate: (token, payload) => request('/api/ctv/activations', {
    method: 'POST', headers: adminHeaders(token), body: JSON.stringify(payload),
  }),
  ctvRetryActivation: (token, orderCode) => request(`/api/ctv/activations/${encodeURIComponent(orderCode)}/retry`, {
    method: 'POST', headers: adminHeaders(token), body: JSON.stringify({}),
  }),
  ctvRenewActivation: (token, orderCode) => request(`/api/ctv/activations/${encodeURIComponent(orderCode)}/renew`, {
    method: 'POST', headers: adminHeaders(token), body: JSON.stringify({}),
  }),
  ctvRequestRevocation: (token, orderCode, note = '') => request(`/api/ctv/activations/${encodeURIComponent(orderCode)}/revoke-request`, {
    method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ note }),
  }),
  ctvGetCustomers: (token) => request('/api/ctv/customers', { headers: adminHeaders(token) }),
  ctvGetTopups: (token) => request('/api/ctv/topups', { headers: adminHeaders(token) }),
  ctvCreateTopup: (token, credits) => request('/api/ctv/topups', {
    method: 'POST', headers: adminHeaders(token), body: JSON.stringify({ credits }),
  }),
  ctvCancelTopup: (token, orderCode) => request(`/api/ctv/topups/${encodeURIComponent(orderCode)}/cancel`, {
    method: 'POST', headers: adminHeaders(token), body: JSON.stringify({}),
  }),
  ctvGetPricing: (token) => request('/api/ctv/pricing', { headers: adminHeaders(token) }),
  ctvSavePricing: (token, priceOverrides) => request('/api/ctv/pricing', {
    method: 'PUT', headers: adminHeaders(token), body: JSON.stringify({ priceOverrides }),
  }),
  ctvGetLeaderboard: (token, period = '30d') => request(`/api/ctv/leaderboard?period=${encodeURIComponent(period)}`, { headers: adminHeaders(token) }),
  ctvGetCustomization: (token) => request('/api/ctv/customization', { headers: adminHeaders(token) }),
  ctvSaveCustomization: (token, customization) => request('/api/ctv/customization', {
    method: 'PUT', headers: adminHeaders(token), body: JSON.stringify({ customization }),
  }),
  ctvGetAccount: (token) => request('/api/ctv/account', { headers: adminHeaders(token) }),
  adminGetCollaborators: (token) =>
    request('/api/admin/collaborators', {
      headers: adminHeaders(token),
    }),
  adminCreateCollaborator: (token, payload) =>
    request('/api/admin/collaborators', {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify(payload),
    }),
  adminRotateCollaboratorCode: (token, collaboratorId) =>
    request(`/api/admin/collaborators/${encodeURIComponent(collaboratorId)}/access-code`, {
      method: 'POST',
      headers: adminHeaders(token),
    }),
  adminUpdateCollaborator: (token, collaboratorId, payload) =>
    request(`/api/admin/collaborators/${encodeURIComponent(collaboratorId)}`, {
      method: 'PATCH',
      headers: adminHeaders(token),
      body: JSON.stringify(payload),
    }),
  adminDeleteCollaborator: (token, collaboratorId) =>
    request(`/api/admin/collaborators/${encodeURIComponent(collaboratorId)}`, {
      method: 'DELETE',
      headers: adminHeaders(token),
    }),
  adminGetOrders: (token, filters = {}) => {
    const query = typeof filters === 'string' ? { status: filters } : filters;
    return request(`/api/admin/orders${buildQuery(query)}`, {
      headers: adminHeaders(token),
    });
  },
  adminExportOrdersCsv: async (token, filters = {}) => {
    const res = await fetch(`${API_BASE}/api/admin/orders/export${buildQuery(filters)}`, {
      headers: adminHeaders(token),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data?.error || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.blob();
  },
  adminApproveOrder: (token, orderCode, note = '') =>
    request(`/api/admin/orders/${encodeURIComponent(orderCode)}/approve`, {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ note }),
    }),
  adminRetryOrder: (token, orderCode, note = '') =>
    request(`/api/admin/orders/${encodeURIComponent(orderCode)}/retry`, {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ note }),
    }),
  adminRejectOrder: (token, orderCode, reason = '') =>
    request(`/api/admin/orders/${encodeURIComponent(orderCode)}/reject`, {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ reason }),
    }),
  adminGetPackages: (token) =>
    request('/api/admin/packages', {
      headers: adminHeaders(token),
    }),
  adminUpdatePackage: (token, packageId, payload) =>
    request(`/api/admin/packages/${encodeURIComponent(packageId)}`, {
      method: 'PUT',
      headers: adminHeaders(token),
      body: JSON.stringify(payload),
    }),
  adminGetCoupons: (token) =>
    request('/api/admin/coupons', {
      headers: adminHeaders(token),
    }),
  adminSaveCoupon: (token, payload) =>
    request('/api/admin/coupons', {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify(payload),
    }),
  adminUpdateCoupon: (token, code, payload) =>
    request(`/api/admin/coupons/${encodeURIComponent(code)}`, {
      method: 'PUT',
      headers: adminHeaders(token),
      body: JSON.stringify(payload),
    }),
  adminDeleteCoupon: (token, code) =>
    request(`/api/admin/coupons/${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: adminHeaders(token),
    }),
  adminGetWebhookLogs: (token, filters = {}) =>
    request(`/api/admin/webhook-logs${buildQuery(filters)}`, {
      headers: adminHeaders(token),
    }),
  adminGetSettings: (token) =>
    request('/api/admin/settings', {
      headers: adminHeaders(token),
    }),
  adminUpdateSettings: (token, payload) =>
    request('/api/admin/settings', {
      method: 'PUT',
      headers: adminHeaders(token),
      body: JSON.stringify(payload),
    }),
  adminTestAlert: (token, discordWebhookUrl = '') =>
    request('/api/admin/settings/test-alert', {
      method: 'POST',
      headers: adminHeaders(token),
      body: JSON.stringify({ discordWebhookUrl }),
    }),
};

export function formatVnd(amount) {
  return `${Number(amount || 0).toLocaleString('vi-VN')} đ`;
}

export function getWarrantyInfo(order) {
  if (!order || order.status !== 'activated') return null;
  if (!order.days || !order.expiresAt) {
    return { lifetime: true, expired: false, daysLeft: null, label: 'Vĩnh viễn' };
  }
  const diffMs = new Date(order.expiresAt).getTime() - Date.now();
  const daysLeft = Math.ceil(diffMs / (24 * 60 * 60 * 1000));
  if (daysLeft <= 0) {
    return { lifetime: false, expired: true, daysLeft: 0, label: 'Đã hết hạn' };
  }
  return { lifetime: false, expired: false, daysLeft, label: `Còn ${daysLeft} ngày` };
}

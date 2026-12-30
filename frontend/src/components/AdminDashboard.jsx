import { useEffect, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Download,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Settings,
  Tag,
  Ticket,
  Trash2,
  UserPlus,
  Users,
  Webhook,
  XCircle,
} from 'lucide-react';
import { api, formatVnd } from '../api';

const EMPTY_COUPON = {
  code: '',
  type: 'fixed',
  platform: 'all',
  packageId: '',
  value: 5000,
  maxDiscount: '',
  minAmount: 0,
  maxUses: '',
  expiresAt: '',
  active: true,
};

const COLLABORATOR_PERMISSION_OPTIONS = [
  {
    id: 'ctv.overview',
    label: 'Tổng quan CTV',
    description: 'Xem lượt kích hoạt, khách, doanh thu và biểu đồ 7 ngày.',
  },
  {
    id: 'ctv.activate',
    label: 'Kích hoạt gói',
    description: 'Kích hoạt gói mới hoặc gia hạn bằng lượt CTV.',
  },
  {
    id: 'ctv.customers',
    label: 'Khách hàng',
    description: 'Xem khách, link hồ sơ và gửi yêu cầu thu hồi cho Admin qua Discord.',
  },
  {
    id: 'ctv.topup',
    label: 'Nạp lượt',
    description: 'Tạo mã QR/SePay và xem lịch sử cộng lượt.',
  },
  {
    id: 'ctv.pricing',
    label: 'Giá bán riêng',
    description: 'Tùy chỉnh giá niêm yết cho khách của tài khoản CTV này.',
  },
  {
    id: 'ctv.leaderboard',
    label: 'Bảng xếp hạng',
    description: 'Xem số lượt kích hoạt và thứ hạng CTV, tên người khác được ẩn.',
  },
  {
    id: 'ctv.customize',
    label: 'Tùy chỉnh nội dung',
    description: 'Lưu lời nhắn, tên widget, thứ tự filter, sticker, photobooth và thông báo.',
  },
  {
    id: 'ctv.api',
    label: 'Tài liệu API',
    description: 'Xem hướng dẫn kết nối API của cổng CTV.',
  },
  {
    id: 'ctv.account',
    label: 'Tài khoản CTV',
    description: 'Xem trạng thái tài khoản và số dư lượt.',
  },
];

const DEFAULT_CTV_PERMISSIONS = [
  'ctv.overview', 'ctv.activate', 'ctv.customers', 'ctv.topup', 'ctv.pricing',
  'ctv.leaderboard', 'ctv.customize', 'ctv.api', 'ctv.account',
];

function hasPermission(principal, permission) {
  if (principal?.role === 'admin') return true;
  const permissions = new Set(principal?.permissions || []);
  return permissions.has(permission);
}

function firstAllowedTab(principal) {
  if (hasPermission(principal, 'orders.read')) return 'orders';
  if (hasPermission(principal, 'packages.read')) return 'packages';
  if (hasPermission(principal, 'coupons.read')) return 'coupons';
  if (hasPermission(principal, 'webhooks.read')) return 'webhooks';
  if (principal?.role === 'admin') return 'settings';
  return 'orders';
}

export default function AdminDashboard({ mode = 'admin' }) {
  const isCollaboratorPortal = mode === 'collaborator';
  const tokenStorageKey = isCollaboratorPortal ? 'lg_ctv_token' : 'lg_admin_token';
  const [token, setToken] = useState(() => sessionStorage.getItem(tokenStorageKey) || '');
  const [pwInput, setPwInput] = useState('');
  const [authed, setAuthed] = useState(Boolean(sessionStorage.getItem(tokenStorageKey)));
  const [principal, setPrincipal] = useState(null);

  const [tab, setTab] = useState('orders');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQ, setSearchQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({});
  const [packages, setPackages] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [couponForm, setCouponForm] = useState(EMPTY_COUPON);
  const [webhookLogs, setWebhookLogs] = useState([]);
  const [whStatus, setWhStatus] = useState('');
  const [whOrderCode, setWhOrderCode] = useState('');
  const [settings, setSettings] = useState(null);
  const [collaborators, setCollaborators] = useState([]);
  const [collaboratorForm, setCollaboratorForm] = useState({
    displayName: '',
    permissions: DEFAULT_CTV_PERMISSIONS,
  });
  const [collaboratorEdits, setCollaboratorEdits] = useState({});
  const [issuedAccessCode, setIssuedAccessCode] = useState(null);

  const [loading, setLoading] = useState(false);
  const [busyCode, setBusyCode] = useState('');
  const [testingAlert, setTestingAlert] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  async function loadAll(tok = token, actor = principal) {
    if (!tok || !actor) return;
    setLoading(true);
    try {
      const requests = [];
      if (hasPermission(actor, 'orders.read')) {
        requests.push(['orders', api.adminGetOrders(tok, {
          status: statusFilter,
          q: searchQ,
          from: dateFrom,
          to: dateTo,
        })]);
      }
      if (hasPermission(actor, 'packages.read')) requests.push(['packages', api.adminGetPackages(tok)]);
      if (hasPermission(actor, 'coupons.read')) requests.push(['coupons', api.adminGetCoupons(tok)]);
      if (hasPermission(actor, 'webhooks.read')) {
        requests.push(['webhooks', api.adminGetWebhookLogs(tok, { status: whStatus, orderCode: whOrderCode })]);
      }
      if (actor.role === 'admin') {
        requests.push(['settings', api.adminGetSettings(tok)]);
        requests.push(['collaborators', api.adminGetCollaborators(tok)]);
      }
      const results = await Promise.all(
        requests.map(async ([key, promise]) => [key, await promise])
      );
      for (const [key, data] of results) {
        if (key === 'orders') {
          setOrders(data.orders || []);
          setSummary(data.summary || {});
        } else if (key === 'packages') {
          setPackages(data.packages || []);
        } else if (key === 'coupons') {
          setCoupons(data.coupons || []);
        } else if (key === 'webhooks') {
          setWebhookLogs(data.logs || []);
        } else if (key === 'settings') {
          setSettings(data.settings || {});
        } else if (key === 'collaborators') {
          const list = data.collaborators || [];
          setCollaborators(list);
          setCollaboratorEdits(
            Object.fromEntries(
              list.map((collaborator) => [
                collaborator.id,
                {
                  displayName: collaborator.displayName || '',
                  active: collaborator.active,
                  permissions: collaborator.permissions || [],
                },
              ])
            )
          );
        }
      }
    } catch (err) {
      if (err.status === 401 || err.message.includes('hết hạn') || err.message.includes('mật khẩu')) {
        handleLogout();
      }
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!token) {
      setPrincipal(null);
      return undefined;
    }
    let cancelled = false;
    const getPrincipal = isCollaboratorPortal ? api.collaboratorGetMe : api.adminGetMe;
    getPrincipal(token)
      .then((data) => {
        if (cancelled) return;
        setPrincipal(data.principal || null);
        setTab(firstAllowedTab(data.principal));
      })
      .catch(() => {
        if (!cancelled) handleLogout();
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  useEffect(() => {
    if (authed && principal) loadAll(token, principal);
  }, [authed, token, principal, statusFilter, whStatus]);

  async function handleLogin(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    try {
      const data = isCollaboratorPortal
        ? await api.collaboratorLogin(pwInput)
        : await api.adminLogin(pwInput);
      const adminToken = data.token;
      sessionStorage.removeItem('lg_admin_pw');
      sessionStorage.setItem(tokenStorageKey, adminToken);
      setToken(adminToken);
      setPrincipal(data.principal || null);
      setTab(firstAllowedTab(data.principal));
      setPwInput('');
      setAuthed(true);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  function handleLogout() {
    sessionStorage.removeItem(tokenStorageKey);
    sessionStorage.removeItem('lg_admin_pw');
    setToken('');
    setPrincipal(null);
    setAuthed(false);
  }

  function updateCollaboratorDraft(id, patch) {
    setCollaboratorEdits((current) => ({
      ...current,
      [id]: { ...(current[id] || {}), ...patch },
    }));
  }

  function toggleCollaboratorPermission(id, permission) {
    const current = collaboratorEdits[id] || { permissions: [] };
    const permissions = new Set(current.permissions || []);
    if (permissions.has(permission)) permissions.delete(permission);
    else permissions.add(permission);
    updateCollaboratorDraft(id, { permissions: [...permissions] });
  }

  function toggleNewCollaboratorPermission(permission) {
    const permissions = new Set(collaboratorForm.permissions);
    if (permissions.has(permission)) permissions.delete(permission);
    else permissions.add(permission);
    setCollaboratorForm({ ...collaboratorForm, permissions: [...permissions] });
  }

  async function createNewCollaborator(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    try {
      const result = await api.adminCreateCollaborator(token, collaboratorForm);
      setIssuedAccessCode({ displayName: result.collaborator.displayName, accessCode: result.accessCode });
      setCollaboratorForm({ displayName: '', permissions: DEFAULT_CTV_PERMISSIONS });
      setMessage({ type: 'success', text: 'Đã tạo CTV. Hãy gửi mã truy cập hiển thị bên dưới cho người này.' });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function saveCollaborator(id) {
    const draft = collaboratorEdits[id];
    if (!draft) return;
    setBusyCode(id);
    setMessage({ type: '', text: '' });
    try {
      await api.adminUpdateCollaborator(token, id, {
        displayName: draft.displayName,
        active: Boolean(draft.active),
        permissions: draft.permissions || [],
      });
      setMessage({ type: 'success', text: 'Đã cập nhật quyền cộng tác viên.' });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyCode('');
    }
  }

  async function rotateCollaboratorCode(collaborator) {
    setBusyCode(collaborator.id);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.adminRotateCollaboratorCode(token, collaborator.id);
      setIssuedAccessCode({ displayName: collaborator.displayName, accessCode: result.accessCode });
      setMessage({ type: 'success', text: 'Mã mới đã tạo; mã cũ không còn đăng nhập được.' });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyCode('');
    }
  }

  async function removeCollaborator(collaborator) {
    const confirmed = window.confirm(
      `Xóa tài khoản CTV “${collaborator.displayName}”? Người này sẽ bị đăng xuất và không thể đăng nhập lại. Đơn hàng và lịch sử giao dịch vẫn được giữ để đối soát.`
    );
    if (!confirmed) return;
    setBusyCode(collaborator.id);
    setMessage({ type: '', text: '' });
    try {
      await api.adminDeleteCollaborator(token, collaborator.id);
      setMessage({ type: 'success', text: `Đã xóa quyền truy cập của CTV ${collaborator.displayName}.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyCode('');
    }
  }

  async function copyIssuedAccessCode() {
    if (!issuedAccessCode?.accessCode) return;
    try {
      await navigator.clipboard.writeText(issuedAccessCode.accessCode);
      setMessage({ type: 'success', text: 'Đã sao chép mã truy cập.' });
    } catch {
      setMessage({ type: 'error', text: 'Không thể sao chép tự động. Hãy chọn và sao chép mã.' });
    }
  }

  async function approveOrder(orderCode) {
    setBusyCode(orderCode);
    setMessage({ type: '', text: '' });
    try {
      await api.adminApproveOrder(token, orderCode);
      setMessage({
        type: 'success',
        text: `Đã duyệt đơn ${orderCode} và kích hoạt thành công!`,
      });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: `Lỗi duyệt đơn ${orderCode}: ${err.message}` });
      await loadAll();
    } finally {
      setBusyCode('');
    }
  }

  async function retryOrder(orderCode) {
    setBusyCode(orderCode);
    setMessage({ type: '', text: '' });
    try {
      await api.adminRetryOrder(token, orderCode);
      setMessage({
        type: 'success',
        text: `Đã kích hoạt lại đơn ${orderCode} thành công!`,
      });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: `Thử lại đơn ${orderCode} thất bại: ${err.message}` });
      await loadAll();
    } finally {
      setBusyCode('');
    }
  }

  async function rejectOrder(orderCode) {
    setBusyCode(orderCode);
    setMessage({ type: '', text: '' });
    try {
      await api.adminRejectOrder(token, orderCode, 'Hủy bởi Admin');
      setMessage({ type: 'success', text: `Đã hủy đơn ${orderCode}.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyCode('');
    }
  }

  async function exportCsv() {
    setMessage({ type: '', text: '' });
    try {
      const blob = await api.adminExportOrdersCsv(token, {
        status: statusFilter,
        q: searchQ,
        from: dateFrom,
        to: dateTo,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `locket-gold-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function savePackage(pkg) {
    setMessage({ type: '', text: '' });
    try {
      await api.adminUpdatePackage(token, pkg.packageId, pkg);
      setMessage({ type: 'success', text: `Đã cập nhật gói ${pkg.name}.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function saveCoupon(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    try {
      await api.adminSaveCoupon(token, couponForm);
      setMessage({ type: 'success', text: `Đã lưu mã giảm giá ${couponForm.code.toUpperCase()}.` });
      setCouponForm(EMPTY_COUPON);
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function toggleCoupon(coupon) {
    setMessage({ type: '', text: '' });
    try {
      await api.adminUpdateCoupon(token, coupon.code, { active: !coupon.active });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function removeCoupon(code) {
    setMessage({ type: '', text: '' });
    try {
      await api.adminDeleteCoupon(token, code);
      setMessage({ type: 'success', text: `Đã xóa mã ${code}.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function saveShopSettings(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    try {
      await api.adminUpdateSettings(token, settings);
      setMessage({ type: 'success', text: 'Đã lưu cấu hình cửa hàng, VietQR, SePay & thông báo.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function testAlert() {
    setTestingAlert(true);
    setMessage({ type: '', text: '' });
    try {
      await api.adminTestAlert(token, settings?.discordWebhookUrl || '');
      setMessage({ type: 'success', text: 'Đã gửi thông báo thử thành công!' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setTestingAlert(false);
    }
  }

  if (!authed) {
    return (
      <div className="container" style={{ maxWidth: 440, paddingTop: 64 }}>
        <form className="card" onSubmit={handleLogin}>
          <h2 className="section-title">
            <Lock size={18} color="#ffcb2b" /> {isCollaboratorPortal ? 'Đăng nhập Cổng CTV' : 'Đăng nhập Admin'}
          </h2>
          {message.text && <div className="alert alert-error">{message.text}</div>}
          <div className="field">
            <label>{isCollaboratorPortal ? 'Mã truy cập do Admin cấp' : 'Mật khẩu Admin'}</label>
            <input
              type="password"
              className="input"
              required
              autoComplete="off"
              placeholder={isCollaboratorPortal ? 'CTV-••••••••••••••••' : 'Nhập mật khẩu Admin...'}
              value={pwInput}
              onChange={(e) => setPwInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-gold" style={{ width: '100%' }}>
            Đăng nhập
          </button>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: 'var(--muted)' }}>
            {isCollaboratorPortal
              ? 'Mỗi mã CTV do Admin tạo có thể bị thu hồi hoặc cấp lại bất cứ lúc nào.'
              : 'Phiên đăng nhập Admin sử dụng token ký số có thời hạn 24 giờ.'}
          </p>
        </form>
      </div>
    );
  }

  if (!principal) {
    return <div className="container" style={{ paddingTop: 48 }}>Đang xác thực phiên quản trị...</div>;
  }

  return (
    <div className="container" style={{ paddingTop: 28, paddingBottom: 56 }}>
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <h1 style={{ margin: 0, fontSize: 24 }}>
          {isCollaboratorPortal ? `Cổng cộng tác viên · ${principal.displayName}` : 'Quản trị Locket Gold Store'}
        </h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {hasPermission(principal, 'orders.read') && (
            <button
              className={`btn ${tab === 'orders' ? 'btn-gold' : ''}`}
              onClick={() => setTab('orders')}
            >
              Đơn hàng ({summary.total || 0})
            </button>
          )}
          {hasPermission(principal, 'packages.read') && (
            <button
              className={`btn ${tab === 'packages' ? 'btn-gold' : ''}`}
              onClick={() => setTab('packages')}
            >
              <Tag size={15} /> Bảng giá
            </button>
          )}
          {hasPermission(principal, 'coupons.read') && (
            <button
              className={`btn ${tab === 'coupons' ? 'btn-gold' : ''}`}
              onClick={() => setTab('coupons')}
            >
              <Ticket size={15} /> Voucher ({coupons.length})
            </button>
          )}
          {hasPermission(principal, 'webhooks.read') && (
            <button
              className={`btn ${tab === 'webhooks' ? 'btn-gold' : ''}`}
              onClick={() => setTab('webhooks')}
            >
              <Webhook size={15} /> Nhật ký Webhook
            </button>
          )}
          {principal.role === 'admin' && (
            <>
              <button
                className={`btn ${tab === 'collaborators' ? 'btn-gold' : ''}`}
                onClick={() => setTab('collaborators')}
              >
                <Users size={15} /> Cộng tác viên ({collaborators.length})
              </button>
              <button
                className={`btn ${tab === 'settings' ? 'btn-gold' : ''}`}
                onClick={() => setTab('settings')}
              >
                <Settings size={15} /> Cài đặt
              </button>
            </>
          )}
          <button className="btn" onClick={() => loadAll()} disabled={loading}>
            <RefreshCw size={15} /> Làm mới
          </button>
          <button className="btn btn-danger" onClick={handleLogout}>
            <LogOut size={15} /> Thoát
          </button>
        </div>
      </div>

      {message.text && (
        <div className={`alert ${message.type === 'error' ? 'alert-error' : 'alert-success'}`}>
          {message.text}
        </div>
      )}

      {hasPermission(principal, 'orders.finance') && <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Chờ thanh toán / Hết hạn</div>
          <div className="stat-value" style={{ color: '#fbbf24' }}>
            {summary.pending_payment || 0}
          </div>
          <div className="stats-sub">Hết hạn: {summary.expired || 0} • Hủy: {summary.cancelled || 0}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Cần Retry (đã thu) / Lỗi</div>
          <div className="stat-value" style={{ color: '#fb923c' }}>
            {summary.paid_pending_activation || 0}
          </div>
          <div className="stats-sub">Lỗi chưa thu: {summary.failed || 0}</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Đã kích hoạt</div>
          <div className="stat-value" style={{ color: '#4ade80' }}>
            {summary.activated || 0}
          </div>
          <div className="stats-sub">
            7 ngày: {formatVnd(summary.revenue7d || 0)} • 30 ngày: {formatVnd(summary.revenue30d || 0)}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Doanh thu / Lợi nhuận</div>
          <div className="stat-value" style={{ color: 'var(--gold-strong)', fontSize: 19 }}>
            {formatVnd(summary.revenue || 0)}
          </div>
          <div className="stats-sub">
            Lãi ròng: <strong style={{ color: '#4ade80' }}>{formatVnd(summary.profit || 0)}</strong> (Vốn:{' '}
            {formatVnd(summary.cost || 0)}) • Hôm nay: {formatVnd(summary.revenueToday || 0)}
          </div>
        </div>
      </div>}

      {tab === 'orders' && hasPermission(principal, 'orders.read') && (
        <div className="card">
          <div className="admin-toolbar">
            <h2 className="section-title" style={{ margin: 0, marginRight: 'auto' }}>
              Danh sách đơn hàng
            </h2>
            {hasPermission(principal, 'orders.export') && (
              <button type="button" className="btn" onClick={exportCsv}>
                <Download size={15} /> Xuất CSV
              </button>
            )}
          </div>

          <form
            className="admin-toolbar"
            onSubmit={(e) => {
              e.preventDefault();
              loadAll();
            }}
          >
            <input
              className="input"
              style={{ flex: 1, minWidth: 200 }}
              placeholder="Tìm mã đơn, @username, SĐT, mã voucher..."
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
            />
            <select
              className="input"
              style={{ width: 200 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="pending_payment">Chờ thanh toán</option>
              <option value="paid_pending_activation">Đã thu • Cần Retry</option>
              <option value="activated">Đã kích hoạt</option>
              <option value="failed">Lỗi kích hoạt</option>
              <option value="expired">Hết hạn thanh toán</option>
              <option value="cancelled">Đã hủy</option>
            </select>
            <input
              type="date"
              className="input"
              style={{ width: 150 }}
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="Từ ngày"
            />
            <input
              type="date"
              className="input"
              style={{ width: 150 }}
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="Đến ngày"
            />
            <button type="submit" className="btn btn-gold">
              <Search size={14} /> Lọc
            </button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách Locket</th>
                  <th>Gói / OS</th>
                  {hasPermission(principal, 'orders.finance') && <th>Thu / Lãi</th>}
                  <th>Liên hệ</th>
                  <th>Trạng thái</th>
                  {hasPermission(principal, 'orders.manage') && <th>Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={5 + Number(hasPermission(principal, 'orders.finance')) + Number(hasPermission(principal, 'orders.manage'))} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      Không có đơn hàng nào khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => {
                    const orderProfit = Number(o.amount || 0) - Number(o.costPrice || 0);
                    return (
                      <tr key={o.orderCode}>
                        <td>
                          <strong>{o.orderCode}</strong>
                          <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                            {new Date(o.createdAt).toLocaleString('vi-VN')}
                          </div>
                        </td>
                        <td>
                          <strong>@{o.username}</strong>
                          {o.note && (
                            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{o.note}</div>
                          )}
                        </td>
                        <td>
                          {o.packageName}
                          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                            {o.os?.toUpperCase()}
                            {o.mitmApps?.length ? ` • ${o.mitmApps.length} app MITM` : ''}
                          </div>
                          {o.expiresAt && (
                            <div style={{ fontSize: 11.5, color: '#86efac' }}>
                              Hạn: {new Date(o.expiresAt).toLocaleDateString('vi-VN')}
                            </div>
                          )}
                        </td>
                        {hasPermission(principal, 'orders.finance') && <td>
                          <strong>{formatVnd(o.amount)}</strong>
                          {o.couponCode && (
                            <div style={{ fontSize: 11.5, color: 'var(--gold-strong)' }}>
                              {o.couponCode} (-{formatVnd(o.discountAmount)})
                            </div>
                          )}
                          {o.status === 'activated' && (
                            <div style={{ fontSize: 11.5, color: '#4ade80' }}>
                              Lãi: {formatVnd(orderProfit)}
                            </div>
                          )}
                        </td>}
                        <td>{o.contact || '—'}</td>
                        <td>
                          <span className={`status-badge status-${o.status}`}>{o.status}</span>
                          {o.retryCount > 0 && (
                            <div style={{ fontSize: 11, color: '#fb923c', marginTop: 2 }}>
                              Retry: {o.retryCount}
                            </div>
                          )}
                          {o.activationError && (
                            <div style={{ fontSize: 11.5, color: '#f87171', marginTop: 4 }}>
                              {o.activationError}
                            </div>
                          )}
                        </td>
                        {hasPermission(principal, 'orders.manage') && <td>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {(o.status === 'paid_pending_activation' || o.status === 'failed') && (
                              <button
                                className="btn btn-gold"
                                style={{ padding: '6px 10px', fontSize: 12 }}
                                disabled={busyCode === o.orderCode}
                                onClick={() => retryOrder(o.orderCode)}
                              >
                                <RotateCcw size={13} />
                                {busyCode === o.orderCode ? 'Đang thử...' : 'Thử lại'}
                              </button>
                            )}
                            {o.status === 'pending_payment' && (
                              <button
                                className="btn btn-success"
                                style={{ padding: '6px 10px', fontSize: 12 }}
                                disabled={busyCode === o.orderCode}
                                onClick={() => approveOrder(o.orderCode)}
                              >
                                <CheckCircle2 size={13} />
                                {busyCode === o.orderCode ? 'Đang gửi...' : 'Duyệt & KH'}
                              </button>
                            )}
                            {o.status !== 'activated' &&
                              o.status !== 'cancelled' &&
                              o.status !== 'expired' && (
                                <button
                                  className="btn btn-danger"
                                  style={{ padding: '6px 10px', fontSize: 12 }}
                                  disabled={busyCode === o.orderCode}
                                  onClick={() => rejectOrder(o.orderCode)}
                                >
                                  <XCircle size={13} /> Hủy
                                </button>
                              )}
                          </div>
                        </td>}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'packages' && hasPermission(principal, 'packages.read') && (
        <div className="card">
          <h2 className="section-title">Chỉnh sửa giá bán lẻ & giá vốn CTV</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID gói</th>
                  <th>Tên hiển thị</th>
                  <th>Badge</th>
                  <th>Giá bán (VNĐ)</th>
                  <th>Giá gốc</th>
                  <th>Giá vốn CTV</th>
                  <th>Hiển thị</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {packages.map((pkg, idx) => (
                  <tr key={pkg.packageId}>
                    <td>
                      <code>{pkg.packageId}</code>
                    </td>
                    <td>
                      <input
                        className="input"
                        value={pkg.name}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...pkg, name: e.target.value };
                          setPackages(next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        className="input"
                        value={pkg.badge || ''}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...pkg, badge: e.target.value };
                          setPackages(next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className="input"
                        value={pkg.price}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...pkg, price: Number(e.target.value) };
                          setPackages(next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className="input"
                        value={pkg.originalPrice || 0}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...pkg, originalPrice: Number(e.target.value) };
                          setPackages(next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        type="number"
                        className="input"
                        value={pkg.costPrice || 0}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...pkg, costPrice: Number(e.target.value) };
                          setPackages(next);
                        }}
                      />
                    </td>
                    <td>
                      <input
                        type="checkbox"
                        checked={Boolean(pkg.active)}
                        onChange={(e) => {
                          const next = [...packages];
                          next[idx] = { ...pkg, active: e.target.checked };
                          setPackages(next);
                        }}
                      />
                    </td>
                    <td>
                      <button className="btn btn-gold" onClick={() => savePackage(pkg)}>
                        <Save size={14} /> Lưu
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'coupons' && hasPermission(principal, 'coupons.read') && (
        <div className="layout-grid" style={{ gridTemplateColumns: '1fr 1.5fr' }}>
          <form className="card" onSubmit={saveCoupon}>
            <h2 className="section-title">
              <Plus size={16} color="#ffd266" /> Tạo / Cập nhật mã giảm giá
            </h2>
            <div className="field">
              <label>Mã Voucher *</label>
              <input
                className="input mono"
                required
                placeholder="VD: GIAM10K, SALE20"
                value={couponForm.code}
                onChange={(e) =>
                  setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })
                }
              />
            </div>
            <div className="field">
              <label>Áp dụng cho thiết bị</label>
              <select
                className="input"
                value={couponForm.platform || 'all'}
                onChange={(e) => setCouponForm({ ...couponForm, platform: e.target.value })}
              >
                <option value="all">iOS và Android</option>
                <option value="ios">Chỉ iOS</option>
                <option value="android">Chỉ Android</option>
              </select>
            </div>
            <div className="field">
              <label>Chỉ áp dụng cho gói *</label>
              <select
                className="input"
                required
                value={couponForm.packageId || ''}
                onChange={(e) => setCouponForm({ ...couponForm, packageId: e.target.value })}
              >
                <option value="" disabled>Chọn một gói duy nhất</option>
                {packages.map((pkg) => (
                  <option key={pkg.packageId} value={pkg.packageId}>
                    {pkg.name}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field">
                <label>Loại giảm</label>
                <select
                  className="input"
                  value={couponForm.type}
                  onChange={(e) => setCouponForm({ ...couponForm, type: e.target.value })}
                >
                  <option value="fixed">Số tiền (VNĐ)</option>
                  <option value="percent">Phần trăm (%)</option>
                </select>
              </div>
              <div className="field">
                <label>Giá trị *</label>
                <input
                  type="number"
                  min={1}
                  className="input"
                  required
                  value={couponForm.value}
                  onChange={(e) => setCouponForm({ ...couponForm, value: Number(e.target.value) })}
                />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field">
                <label>Giảm tối đa (nếu %)</label>
                <input
                  type="number"
                  className="input"
                  placeholder="Không giới hạn"
                  value={couponForm.maxDiscount}
                  onChange={(e) => setCouponForm({ ...couponForm, maxDiscount: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Đơn tối thiểu (VNĐ)</label>
                <input
                  type="number"
                  className="input"
                  value={couponForm.minAmount}
                  onChange={(e) =>
                    setCouponForm({ ...couponForm, minAmount: Number(e.target.value) })
                  }
                />
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div className="field">
                <label>Giới hạn lượt dùng</label>
                <input
                  type="number"
                  className="input"
                  placeholder="Không giới hạn"
                  value={couponForm.maxUses}
                  onChange={(e) => setCouponForm({ ...couponForm, maxUses: e.target.value })}
                />
              </div>
              <div className="field">
                <label>Hạn sử dụng</label>
                <input
                  type="date"
                  className="input"
                  value={couponForm.expiresAt}
                  onChange={(e) => setCouponForm({ ...couponForm, expiresAt: e.target.value })}
                />
              </div>
            </div>
            <button type="submit" className="btn btn-gold" style={{ width: '100%' }}>
              <Save size={14} /> Lưu mã giảm giá
            </button>
          </form>

          <div className="card">
            <h2 className="section-title">Danh sách Voucher</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Thiết bị</th>
                    <th>Gói</th>
                    <th>Mức giảm</th>
                    <th>Lượt dùng</th>
                    <th>Hạn</th>
                    <th>Trạng thái</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {coupons.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                        Chưa có mã giảm giá nào.
                      </td>
                    </tr>
                  ) : (
                    coupons.map((c) => (
                      <tr key={c.code}>
                        <td>
                          <strong className="mono">{c.code}</strong>
                        </td>
                        <td>{c.platform === 'ios' ? 'iOS' : c.platform === 'android' ? 'Android' : 'iOS + Android'}</td>
                        <td>{packages.find((pkg) => pkg.packageId === c.packageId)?.name || 'Mọi gói · mã cũ'}</td>
                        <td>
                          {c.type === 'percent' ? `${c.value}%` : formatVnd(c.value)}
                          {c.maxDiscount ? (
                            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                              Tối đa {formatVnd(c.maxDiscount)}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          {c.usedCount || 0} / {c.maxUses ?? '∞'}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('vi-VN') : 'Vô hạn'}
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`mitm-mini-btn ${c.active ? 'btn-success' : ''}`}
                            onClick={() => toggleCoupon(c)}
                          >
                            {c.active ? 'Đang bật' : 'Tạm tắt'}
                          </button>
                        </td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-danger"
                            style={{ padding: '6px 10px' }}
                            onClick={() => removeCoupon(c.code)}
                            title="Xóa mã"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'webhooks' && hasPermission(principal, 'webhooks.read') && (
        <div className="card">
          <form
            className="admin-toolbar"
            onSubmit={(e) => {
              e.preventDefault();
              loadAll();
            }}
          >
            <h2 className="section-title" style={{ margin: 0, marginRight: 'auto' }}>
              Nhật ký Webhook (100 gần nhất)
            </h2>
            <input
              className="input mono"
              style={{ width: 170 }}
              placeholder="Lọc mã LG..."
              value={whOrderCode}
              onChange={(e) => setWhOrderCode(e.target.value)}
            />
            <select
              className="input"
              style={{ width: 170 }}
              value={whStatus}
              onChange={(e) => setWhStatus(e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="activated">Đã kích hoạt</option>
              <option value="paid_retry">Đã thu • Lỗi CTV</option>
              <option value="ignored">Bỏ qua</option>
              <option value="rejected">Từ chối (sai secret)</option>
            </select>
            <button type="submit" className="btn btn-gold">
              <Search size={14} /> Lọc
            </button>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Nguồn</th>
                  <th>Mã đơn</th>
                  <th>Số tiền</th>
                  <th>Trạng thái</th>
                  <th>Nội dung</th>
                </tr>
              </thead>
              <tbody>
                {webhookLogs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      Chưa có nhật ký webhook nào.
                    </td>
                  </tr>
                ) : (
                  webhookLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                        {new Date(log.createdAt).toLocaleString('vi-VN')}
                      </td>
                      <td className="mono" style={{ fontSize: 12 }}>
                        {log.provider}
                      </td>
                      <td className="mono">{log.orderCode || '—'}</td>
                      <td>{log.amount ? formatVnd(log.amount) : '—'}</td>
                      <td>
                        <span className={`status-badge status-${log.status}`}>{log.status}</span>
                      </td>
                      <td style={{ fontSize: 12.5 }}>
                        {log.message}
                        <details style={{ marginTop: 4 }}>
                          <summary style={{ cursor: 'pointer', color: 'var(--muted)', fontSize: 11.5 }}>
                            Xem payload
                          </summary>
                          <div className="code-block" style={{ marginTop: 4, fontSize: 11 }}>
                            {JSON.stringify(log.payload, null, 2)}
                          </div>
                        </details>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'collaborators' && principal.role === 'admin' && (
        <div className="layout-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', alignItems: 'start' }}>
          <form className="card" onSubmit={createNewCollaborator}>
            <h2 className="section-title"><UserPlus size={17} color="#ffd266" /> Thêm cộng tác viên</h2>
            <p style={{ marginTop: -4, color: 'var(--muted)', fontSize: 13 }}>
              Sau khi tạo, Admin nhận một mã CTV duy nhất để gửi cho cộng tác viên.
            </p>
            <div className="field">
              <label>Tên hiển thị</label>
              <input className="input" required maxLength={80} value={collaboratorForm.displayName} onChange={(e) => setCollaboratorForm({ ...collaboratorForm, displayName: e.target.value })} />
            </div>
            <div className="field">
              <label>Quyền truy cập</label>
              <div style={{ display: 'grid', gap: 10, marginTop: 8 }}>
                {COLLABORATOR_PERMISSION_OPTIONS.map((option) => (
                  <label key={option.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, cursor: 'pointer' }}>
                    <input type="checkbox" checked={collaboratorForm.permissions.includes(option.id)} onChange={() => toggleNewCollaboratorPermission(option.id)} style={{ marginTop: 3 }} />
                    <span><strong>{option.label}</strong><span style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>{option.description}</span></span>
                  </label>
                ))}
              </div>
            </div>
            <div className="alert" style={{ fontSize: 12, color: 'var(--muted)' }}>
              <ShieldCheck size={14} style={{ verticalAlign: 'text-bottom' }} /> Cài đặt cửa hàng, thông tin thanh toán, secret webhook và quản lý tài khoản chỉ dành cho Admin.
            </div>
            <button type="submit" className="btn btn-gold" style={{ width: '100%' }}><UserPlus size={15} /> Tạo tài khoản</button>
            {issuedAccessCode && (
              <div className="alert alert-success" style={{ marginTop: 14 }}>
                <strong>Mã truy cập mới · {issuedAccessCode.displayName}</strong>
                <div className="mono" style={{ margin: '8px 0', padding: 10, borderRadius: 8, background: 'var(--bg-soft)', wordBreak: 'break-all', color: 'var(--gold-strong)' }}>{issuedAccessCode.accessCode}</div>
                <button type="button" className="btn" onClick={copyIssuedAccessCode}>Sao chép mã</button>
                <div style={{ marginTop: 7, fontSize: 12 }}>Mã chỉ hiện ở đây một lần. Lưu lại hoặc gửi riêng cho cộng tác viên.</div>
              </div>
            )}
          </form>

          <div className="card">
            <h2 className="section-title"><Users size={17} /> Tài khoản cộng tác viên</h2>
            {collaborators.length === 0 ? (
              <p style={{ color: 'var(--muted)' }}>Chưa có tài khoản cộng tác viên.</p>
            ) : (
              <div style={{ display: 'grid', gap: 14 }}>
                {collaborators.map((collaborator) => {
                  const draft = collaboratorEdits[collaborator.id] || { displayName: collaborator.displayName, active: collaborator.active, permissions: collaborator.permissions || [] };
                  return (
                    <details key={collaborator.id} style={{ border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
                      <summary style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 13, cursor: 'pointer', background: 'var(--bg-soft)' }}>
                        <div><strong>{collaborator.displayName}</strong><div style={{ color: 'var(--muted)', fontSize: 12 }}>Số dư: {collaborator.creditBalance || 0} lượt · Mã: {collaborator.id}</div></div>
                        <span className={`status-badge ${collaborator.active ? 'status-activated' : 'status-cancelled'}`}>{collaborator.active ? 'Đang hoạt động' : 'Đã khóa'}</span>
                      </summary>
                      <div style={{ padding: 14, borderTop: '1px solid var(--border)' }}>
                        <div style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 12 }}>Đăng nhập gần nhất: {collaborator.lastLoginAt ? new Date(collaborator.lastLoginAt).toLocaleString('vi-VN') : 'Chưa đăng nhập'}</div>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', marginBottom: 14 }}><input type="checkbox" checked={Boolean(draft.active)} onChange={(e) => updateCollaboratorDraft(collaborator.id, { active: e.target.checked })} /> Tài khoản đang hoạt động</label>
                        <div className="field">
                          <label>Tên hiển thị</label>
                          <input className="input" maxLength={80} value={draft.displayName || ''} onChange={(e) => updateCollaboratorDraft(collaborator.id, { displayName: e.target.value })} />
                        </div>
                        <div className="field">
                          <label>Quyền truy cập</label>
                          <div style={{ display: 'grid', gap: 10, marginTop: 8 }}>
                            {COLLABORATOR_PERMISSION_OPTIONS.map((option) => (
                              <label key={option.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 9, cursor: 'pointer' }}>
                                <input type="checkbox" checked={(draft.permissions || []).includes(option.id)} onChange={() => toggleCollaboratorPermission(collaborator.id, option.id)} style={{ marginTop: 3 }} />
                                <span><strong>{option.label}</strong><span style={{ display: 'block', color: 'var(--muted)', fontSize: 12 }}>{option.description}</span></span>
                              </label>
                            ))}
                          </div>
                        </div>
                        <button type="button" className="btn btn-gold" disabled={busyCode === collaborator.id} onClick={() => saveCollaborator(collaborator.id)}><Save size={14} /> {busyCode === collaborator.id ? 'Đang lưu...' : 'Lưu quyền & tài khoản'}</button>
                        <button type="button" className="btn" style={{ marginLeft: 8 }} disabled={busyCode === collaborator.id} onClick={() => rotateCollaboratorCode(collaborator)}><RefreshCw size={14} /> Tạo mã truy cập mới</button>
                        <button type="button" className="btn" style={{ marginLeft: 8, color: '#fca5a5', borderColor: 'rgba(239, 68, 68, 0.35)' }} disabled={busyCode === collaborator.id} onClick={() => removeCollaborator(collaborator)}><Trash2 size={14} /> Xóa CTV</button>
                      </div>
                    </details>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'settings' && principal.role === 'admin' && settings && (
        <form className="card" onSubmit={saveShopSettings} style={{ maxWidth: 600 }}>
          <h2 className="section-title">Cấu hình tài khoản, VietQR, SePay & Thông báo</h2>
          <div className="field">
            <label>Tên Shop</label>
            <input
              className="input"
              value={settings.shopName || ''}
              onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field">
              <label>Mã Ngân hàng VietQR (MB, VCB, TCB...)</label>
              <input
                className="input"
                value={settings.bankId || ''}
                onChange={(e) => setSettings({ ...settings, bankId: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Số tài khoản ngân hàng</label>
              <input
                className="input"
                value={settings.bankAccount || ''}
                onChange={(e) => setSettings({ ...settings, bankAccount: e.target.value })}
              />
            </div>
          </div>
          <div className="field">
            <label>Tên chủ tài khoản (không dấu)</label>
            <input
              className="input"
              value={settings.bankAccountName || ''}
              onChange={(e) => setSettings({ ...settings, bankAccountName: e.target.value })}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="field">
              <label>Link Zalo hỗ trợ (tùy chọn)</label>
              <input
                className="input"
                placeholder="https://zalo.me/..."
                value={settings.supportZalo || ''}
                onChange={(e) => setSettings({ ...settings, supportZalo: e.target.value })}
              />
            </div>
            <div className="field">
              <label>Tự động hết hạn đơn chờ (phút)</label>
              <input
                type="number"
                min={5}
                max={1440}
                className="input"
                value={settings.orderExpireMinutes ?? 60}
                onChange={(e) =>
                  setSettings({ ...settings, orderExpireMinutes: Number(e.target.value) })
                }
              />
            </div>
          </div>
          <div className="field">
            <label>Ghi chú chính sách bảo hành (hiển thị cho khách)</label>
            <textarea
              className="input"
              rows={2}
              value={settings.warrantyNote || ''}
              onChange={(e) => setSettings({ ...settings, warrantyNote: e.target.value })}
            />
          </div>
          <div className="field">
            <label>
              <Bell size={13} style={{ verticalAlign: 'text-bottom' }} /> Discord / Custom Webhook
              URL (thông báo đơn mới & lỗi CTV)
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="input mono"
                placeholder="https://discord.com/api/webhooks/..."
                value={settings.discordWebhookUrl || ''}
                onChange={(e) => setSettings({ ...settings, discordWebhookUrl: e.target.value })}
              />
              <button
                type="button"
                className="btn"
                style={{ whiteSpace: 'nowrap' }}
                disabled={testingAlert}
                onClick={testAlert}
              >
                {testingAlert ? '...' : 'Gửi thử'}
              </button>
            </div>
          </div>
          <div className="field">
            <label>Google Client ID (tùy chọn)</label>
            <input
              className="input"
              placeholder="1234567890-xxxx.apps.googleusercontent.com"
              value={settings.googleClientId || ''}
              onChange={(e) => setSettings({ ...settings, googleClientId: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Webhook Secret (SePay API Key)</label>
            <input
              className="input mono"
              placeholder="Nhập API Key từ my.sepay.vn (tùy chọn)..."
              value={settings.webhookSecret || ''}
              onChange={(e) => setSettings({ ...settings, webhookSecret: e.target.value })}
            />
          </div>
          <div
            className="alert"
            style={{
              background: 'var(--bg-soft)',
              border: '1px solid var(--border)',
              color: 'var(--muted)',
              fontSize: 12.5,
            }}
          >
            <strong style={{ color: 'var(--text)' }}>Webhook SePay / Casso:</strong>
            <div className="mono" style={{ marginTop: 4, color: 'var(--gold-strong)', wordBreak: 'break-all' }}>
              {window.location.origin}/api/webhook/bank
            </div>
          </div>
          <button type="submit" className="btn btn-gold">
            <Save size={15} /> Lưu cấu hình
          </button>
        </form>
      )}
    </div>
  );
}

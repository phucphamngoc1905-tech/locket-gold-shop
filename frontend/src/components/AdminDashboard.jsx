import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Lock,
  LogOut,
  RefreshCw,
  Save,
  Settings,
  Tag,
  XCircle,
} from 'lucide-react';
import { api, formatVnd } from '../api';

export default function AdminDashboard() {
  const [password, setPassword] = useState(() => sessionStorage.getItem('lg_admin_pw') || '');
  const [pwInput, setPwInput] = useState('');
  const [authed, setAuthed] = useState(Boolean(sessionStorage.getItem('lg_admin_pw')));

  const [tab, setTab] = useState('orders');
  const [statusFilter, setStatusFilter] = useState('');
  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({});
  const [packages, setPackages] = useState([]);
  const [settings, setSettings] = useState(null);

  const [loading, setLoading] = useState(false);
  const [busyCode, setBusyCode] = useState('');
  const [message, setMessage] = useState({ type: '', text: '' });

  async function loadAll(pw = password) {
    setLoading(true);
    try {
      const [ordersData, pkgsData, settingsData] = await Promise.all([
        api.adminGetOrders(pw, statusFilter),
        api.adminGetPackages(pw),
        api.adminGetSettings(pw),
      ]);
      setOrders(ordersData.orders || []);
      setSummary(ordersData.summary || {});
      setPackages(pkgsData.packages || []);
      setSettings(settingsData.settings || {});
    } catch (err) {
      if (err.message.includes('401') || err.message.includes('mật khẩu')) {
        handleLogout();
      }
      setMessage({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (authed) {
      loadAll();
    }
  }, [authed, statusFilter]);

  async function handleLogin(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    try {
      await api.adminLogin(pwInput);
      sessionStorage.setItem('lg_admin_pw', pwInput);
      setPassword(pwInput);
      setAuthed(true);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  function handleLogout() {
    sessionStorage.removeItem('lg_admin_pw');
    setPassword('');
    setAuthed(false);
  }

  async function approveOrder(orderCode) {
    setBusyCode(orderCode);
    setMessage({ type: '', text: '' });
    try {
      await api.adminApproveOrder(password, orderCode);
      setMessage({
        type: 'success',
        text: `Đã duyệt đơn ${orderCode} và kích hoạt thành công trên triutheis.id.vn!`,
      });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: `Lỗi duyệt đơn ${orderCode}: ${err.message}` });
      await loadAll();
    } finally {
      setBusyCode('');
    }
  }

  async function rejectOrder(orderCode) {
    setBusyCode(orderCode);
    setMessage({ type: '', text: '' });
    try {
      await api.adminRejectOrder(password, orderCode, 'Hủy bởi Admin');
      setMessage({ type: 'success', text: `Đã hủy đơn ${orderCode}.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    } finally {
      setBusyCode('');
    }
  }

  async function savePackage(pkg) {
    setMessage({ type: '', text: '' });
    try {
      await api.adminUpdatePackage(password, pkg.packageId, pkg);
      setMessage({ type: 'success', text: `Đã cập nhật gói ${pkg.name}.` });
      await loadAll();
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function saveShopSettings(e) {
    e.preventDefault();
    setMessage({ type: '', text: '' });
    try {
      const data = await api.adminUpdateSettings(password, settings);
      const whNote = data.telegramWebhookStatus
        ? ` (Telegram Webhook: ${data.telegramWebhookStatus})`
        : '';
      setMessage({ type: 'success', text: `Đã lưu cấu hình VietQR & Bot${whNote}.` });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  async function testTelegramGroups() {
    setMessage({ type: '', text: '' });
    try {
      const data = await api.adminTestTelegram(password);
      setMessage({
        type: 'success',
        text: `Kết quả gửi thử Telegram: ${JSON.stringify(data.results)}`,
      });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
  }

  if (!authed) {
    return (
      <div className="container" style={{ maxWidth: 420, paddingTop: 64 }}>
        <form className="card" onSubmit={handleLogin}>
          <h2 className="section-title">
            <Lock size={18} color="#ffcb2b" /> Đăng nhập Quản trị viên
          </h2>
          {message.text && <div className="alert alert-error">{message.text}</div>}
          <div className="field">
            <label>Mật khẩu Admin (ADMIN_PASSWORD)</label>
            <input
              type="password"
              className="input"
              required
              placeholder="Nhập mật khẩu..."
              value={pwInput}
              onChange={(e) => setPwInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn btn-gold" style={{ width: '100%' }}>
            Đăng nhập
          </button>
        </form>
      </div>
    );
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
        <h1 style={{ margin: 0, fontSize: 24 }}>Quản trị Locket Gold Store</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            className={`btn ${tab === 'orders' ? 'btn-gold' : ''}`}
            onClick={() => setTab('orders')}
          >
            Đơn hàng ({summary.total || 0})
          </button>
          <button
            className={`btn ${tab === 'packages' ? 'btn-gold' : ''}`}
            onClick={() => setTab('packages')}
          >
            <Tag size={15} /> Bảng giá
          </button>
          <button
            className={`btn ${tab === 'settings' ? 'btn-gold' : ''}`}
            onClick={() => setTab('settings')}
          >
            <Settings size={15} /> Cài đặt VietQR
          </button>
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

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Chờ thanh toán</div>
          <div className="stat-value" style={{ color: '#fbbf24' }}>
            {summary.pending_payment || 0}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Đã kích hoạt</div>
          <div className="stat-value" style={{ color: '#4ade80' }}>
            {summary.activated || 0}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Lỗi kích hoạt</div>
          <div className="stat-value" style={{ color: '#f87171' }}>
            {summary.failed || 0}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Doanh thu đã duyệt</div>
          <div className="stat-value" style={{ color: 'var(--gold-strong)' }}>
            {formatVnd(summary.revenue || 0)}
          </div>
        </div>
      </div>

      {tab === 'orders' && (
        <div className="card">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 14,
              gap: 10,
              flexWrap: 'wrap',
            }}
          >
            <h2 className="section-title" style={{ margin: 0 }}>
              Danh sách đơn hàng
            </h2>
            <select
              className="input"
              style={{ width: 200 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="pending_payment">Chờ thanh toán</option>
              <option value="activated">Đã kích hoạt</option>
              <option value="failed">Lỗi kích hoạt</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách Locket</th>
                  <th>Gói / OS</th>
                  <th>Số tiền</th>
                  <th>Liên hệ</th>
                  <th>Trạng thái</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', color: 'var(--muted)' }}>
                      Chưa có đơn hàng nào.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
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
                          {o.mitmApps?.length ? ` • ${o.mitmApps.length} app MITM (${o.mitmApps.join(', ')})` : ''}
                        </div>
                      </td>
                      <td>
                        <strong>{formatVnd(o.amount)}</strong>
                      </td>
                      <td>{o.contact || '—'}</td>
                      <td>
                        <span className={`status-badge status-${o.status}`}>{o.status}</span>
                        {o.activationError && (
                          <div style={{ fontSize: 11.5, color: '#f87171', marginTop: 4 }}>
                            {o.activationError}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {o.status !== 'activated' && o.status !== 'cancelled' && (
                            <>
                              <button
                                className="btn btn-success"
                                style={{ padding: '6px 10px', fontSize: 12.5 }}
                                disabled={busyCode === o.orderCode}
                                onClick={() => approveOrder(o.orderCode)}
                              >
                                <CheckCircle2 size={14} />
                                {busyCode === o.orderCode ? 'Đang gửi...' : 'Duyệt & Kích hoạt'}
                              </button>
                              <button
                                className="btn btn-danger"
                                style={{ padding: '6px 10px', fontSize: 12.5 }}
                                disabled={busyCode === o.orderCode}
                                onClick={() => rejectOrder(o.orderCode)}
                              >
                                <XCircle size={14} /> Hủy
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'packages' && (
        <div className="card">
          <h2 className="section-title">Chỉnh sửa giá bán lẻ cho khách</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID gói</th>
                  <th>Tên hiển thị</th>
                  <th>Badge</th>
                  <th>Giá bán (VNĐ)</th>
                  <th>Giá gốc</th>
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

      {tab === 'settings' && settings && (
        <form className="card" onSubmit={saveShopSettings} style={{ maxWidth: 560 }}>
          <h2 className="section-title">Cấu hình tài khoản nhận VietQR</h2>
          <div className="field">
            <label>Tên Shop</label>
            <input
              className="input"
              value={settings.shopName || ''}
              onChange={(e) => setSettings({ ...settings, shopName: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Mã Ngân hàng VietQR (VD: MB, VCB, TCB, ACB, BIDV, TPB...)</label>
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
          <div className="field">
            <label>Tên chủ tài khoản (không dấu)</label>
            <input
              className="input"
              value={settings.bankAccountName || ''}
              onChange={(e) => setSettings({ ...settings, bankAccountName: e.target.value })}
            />
          </div>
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
            <label>Google Client ID (tùy chọn)</label>
            <input
              className="input"
              placeholder="1234567890-xxxx.apps.googleusercontent.com"
              value={settings.googleClientId || ''}
              onChange={(e) => setSettings({ ...settings, googleClientId: e.target.value })}
            />
          </div>
          <div className="field">
            <label>PayOS Client ID</label>
            <input
              className="input mono"
              placeholder="Client ID từ my.payos.vn..."
              value={settings.payosClientId || ''}
              onChange={(e) => setSettings({ ...settings, payosClientId: e.target.value })}
            />
          </div>
          <div className="field">
            <label>PayOS API Key</label>
            <input
              className="input mono"
              placeholder="API Key từ my.payos.vn..."
              value={settings.payosApiKey || ''}
              onChange={(e) => setSettings({ ...settings, payosApiKey: e.target.value })}
            />
          </div>
          <div className="field">
            <label>PayOS Checksum Key</label>
            <input
              className="input mono"
              placeholder="Checksum Key từ my.payos.vn..."
              value={settings.payosChecksumKey || ''}
              onChange={(e) => setSettings({ ...settings, payosChecksumKey: e.target.value })}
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
            <strong style={{ color: 'var(--text)' }}>Webhook PayOS (miễn phí, tự động 100%):</strong>
            <div className="mono" style={{ marginTop: 6, color: 'var(--gold-strong)', wordBreak: 'break-all' }}>
              {window.location.origin}/api/webhook/payos
            </div>
            <div style={{ marginTop: 6 }}>
              Dán URL này vào mục Webhook trong Kênh thanh toán trên PayOS. Khi khách quét QR trả
              tiền xong, hệ thống tự động nâng cấp Locket Gold và hiện link tải ngay.
            </div>
          </div>
          <div className="field">
            <label>Telegram Bot Token (từ @BotFather)</label>
            <input
              className="input mono"
              placeholder="123456789:AAH..."
              value={settings.telegramBotToken || ''}
              onChange={(e) => setSettings({ ...settings, telegramBotToken: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Nhóm 1 — Chat ID Nhận thông tin đơn mới</label>
            <input
              className="input mono"
              placeholder="-100..."
              value={settings.telegramOrderChatId || ''}
              onChange={(e) => setSettings({ ...settings, telegramOrderChatId: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Nhóm 2 — Chat ID Nhận xác nhận tiền về</label>
            <input
              className="input mono"
              placeholder="-100..."
              value={settings.telegramPaymentChatId || ''}
              onChange={(e) => setSettings({ ...settings, telegramPaymentChatId: e.target.value })}
            />
          </div>
          <div className="field">
            <label>Nhóm 3 — Chat ID Duyệt nâng cấp (có nút Duyệt / Hủy)</label>
            <input
              className="input mono"
              placeholder="-100..."
              value={settings.telegramApproveChatId || ''}
              onChange={(e) => setSettings({ ...settings, telegramApproveChatId: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="submit" className="btn btn-gold">
              <Save size={15} /> Lưu cấu hình
            </button>
            <button type="button" className="btn" onClick={testTelegramGroups}>
              Gửi tin nhắn thử 3 nhóm Telegram
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

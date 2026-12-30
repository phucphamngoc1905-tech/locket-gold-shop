import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, BarChart3, CheckCircle2, CircleDollarSign, Clipboard, CreditCard, ExternalLink,
  KeyRound, LogOut, PackageCheck, RefreshCw, Save, Search, Settings2, Shield,
  Sparkles, Users,
} from 'lucide-react';
import { api, formatVnd } from '../api';

const TOKEN_KEY = 'lg_ctv_token';
const PERMISSION_TABS = [
  ['ctv.overview', 'overview', 'Tổng quan', BarChart3],
  ['ctv.activate', 'activate', 'Kích hoạt', PackageCheck],
  ['ctv.customers', 'customers', 'Khách hàng', Users],
  ['ctv.topup', 'topup', 'Nạp lượt', CreditCard],
  ['ctv.pricing', 'pricing', 'Giá bán', CircleDollarSign],
  ['ctv.leaderboard', 'leaderboard', 'Xếp hạng', Activity],
  ['ctv.customize', 'customize', 'Tùy chỉnh', Settings2],
  ['ctv.api', 'api', 'API', KeyRound],
  ['ctv.account', 'account', 'Tài khoản', Shield],
];

const MITM_APP_OPTIONS = [
  ['locket', 'Locket'],
  ['youtube', 'YouTube'],
  ['spotify', 'Spotify'],
  ['soundcloud', 'SoundCloud'],
  ['duolingo', 'Duolingo'],
  ['alight_motion', 'Alight Motion'],
  ['picsart', 'Picsart'],
  ['truecaller', 'Truecaller'],
  ['wink', 'Wink'],
];

const TOPUP_PRICE_TIERS = [
  ['1–9 lượt', 6000],
  ['10–29 lượt', 5500],
  ['30–49 lượt', 5000],
  ['50–69 lượt', 4500],
  ['70–99 lượt', 4000],
  ['100 lượt trở lên', 3500],
];

function topupUnitPrice(credits) {
  if (credits >= 100) return 3500;
  if (credits >= 70) return 4000;
  if (credits >= 50) return 4500;
  if (credits >= 30) return 5000;
  if (credits >= 10) return 5500;
  return 6000;
}

const EMPTY_CUSTOMIZATION = {
  caption: '', widgetTitle: '', widgetUrl: '', widgetPlacement: 'bottom', filterSort: 'newest',
  stickerNotes: '', photoboothNotes: '', notificationText: '',
};

function Panel({ title, subtitle, action, children, style }) {
  return (
    <section className="card" style={{ padding: 20, ...style }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <h2 className="section-title" style={{ marginBottom: subtitle ? 5 : 0 }}>{title}</h2>
          {subtitle && <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13 }}>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Empty({ children = 'Chưa có dữ liệu.' }) {
  return <div style={{ textAlign: 'center', color: 'var(--muted)', padding: '28px 12px' }}>{children}</div>;
}

export default function CollaboratorPortal() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) || '');
  const [accessCode, setAccessCode] = useState('');
  const [principal, setPrincipal] = useState(null);
  const [tab, setTab] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [dashboard, setDashboard] = useState(null);
  const [packages, setPackages] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [topups, setTopups] = useState([]);
  const [pricing, setPricing] = useState({});
  const [leaderboard, setLeaderboard] = useState([]);
  const [rankPeriod, setRankPeriod] = useState('30d');
  const [customization, setCustomization] = useState(EMPTY_CUSTOMIZATION);
  const [account, setAccount] = useState(null);
  const [username, setUsername] = useState('');
  const [profile, setProfile] = useState(null);
  const [packageId, setPackageId] = useState('');
  const [os, setOs] = useState('ios');
  const [mitmApps, setMitmApps] = useState(['locket']);
  const [activationNote, setActivationNote] = useState('');
  const [recentActivations, setRecentActivations] = useState([]);
  const [customerQuery, setCustomerQuery] = useState('');
  const [customerStatus, setCustomerStatus] = useState('');
  const [customerPage, setCustomerPage] = useState(1);
  const [topupCredits, setTopupCredits] = useState(10);
  const [payment, setPayment] = useState(null);
  const [topupQuery, setTopupQuery] = useState('');

  const permissionSet = useMemo(() => new Set(principal?.permissions || []), [principal]);
  const visibleTabs = useMemo(() => PERMISSION_TABS.filter(([permission]) => permissionSet.has(permission)), [permissionSet]);

  const setError = (error) => setMessage({ type: 'error', text: error?.message || 'Đã xảy ra lỗi.' });

  const loadCurrent = useCallback(async (activeToken, activePrincipal, extra = {}) => {
    if (!activeToken || !activePrincipal) return;
    const allowed = new Set(activePrincipal.permissions || []);
    const jobs = [];
    if (allowed.has('ctv.overview')) jobs.push(['dashboard', api.ctvGetDashboard(activeToken)]);
    if (allowed.has('ctv.activate')) jobs.push(['packages', api.ctvGetPackages(activeToken)]);
    if (allowed.has('ctv.customers')) jobs.push(['customers', api.ctvGetCustomers(activeToken)]);
    if (allowed.has('ctv.topup')) jobs.push(['topups', api.ctvGetTopups(activeToken)]);
    if (allowed.has('ctv.pricing')) jobs.push(['pricing', api.ctvGetPricing(activeToken)]);
    if (allowed.has('ctv.leaderboard')) jobs.push(['leaderboard', api.ctvGetLeaderboard(activeToken, extra.period || '30d')]);
    if (allowed.has('ctv.customize')) jobs.push(['customization', api.ctvGetCustomization(activeToken)]);
    if (allowed.has('ctv.account')) jobs.push(['account', api.ctvGetAccount(activeToken)]);
    setLoading(true);
    try {
      const results = await Promise.allSettled(jobs.map(([, promise]) => promise));
      for (let index = 0; index < results.length; index += 1) {
        const key = jobs[index][0];
        const result = results[index];
        if (result.status !== 'fulfilled') {
          if (key === 'packages') {
            setPackages([]);
            setPackageId('');
            setMessage({ type: 'error', text: result.reason?.message || 'Không thể xác minh danh sách gói upstream.' });
          }
          continue;
        }
        const data = result.value;
        if (key === 'dashboard') setDashboard(data);
        if (key === 'packages') {
          const availablePackages = Array.isArray(data.packages) ? data.packages : [];
          setPackages(availablePackages);
          setPackageId((current) => availablePackages.some((pkg) => pkg.packageId === current)
            ? current
            : (availablePackages[0]?.packageId || ''));
          setRecentActivations(data.recentActivations || []);
          if (!availablePackages.length) {
            setMessage({ type: 'error', text: 'Hiện chưa có gói nào được xác minh là khả dụng trên hệ thống nâng cấp.' });
          }
        }
        if (key === 'customers') setCustomers(data.customers || []);
        if (key === 'topups') setTopups(data.topups || []);
        if (key === 'pricing') setPricing(Object.fromEntries((data.packages || []).map((pkg) => [pkg.packageId, pkg.retailPrice])));
        if (key === 'leaderboard') setLeaderboard(data.leaderboard || []);
        if (key === 'customization') setCustomization({ ...EMPTY_CUSTOMIZATION, ...(data.customization || {}) });
        if (key === 'account') setAccount(data.account || null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const authenticate = useCallback(async (activeToken) => {
    try {
      const result = await api.collaboratorGetMe(activeToken);
      const current = result.principal;
      setPrincipal(current);
      setTab((oldTab) => oldTab && current.permissions?.some((permission) => PERMISSION_TABS.some(([item, id]) => item === permission && id === oldTab))
        ? oldTab : (PERMISSION_TABS.find(([permission]) => current.permissions?.includes(permission))?.[1] || 'account'));
      await loadCurrent(activeToken, current);
    } catch {
      sessionStorage.removeItem(TOKEN_KEY);
      setToken('');
      setPrincipal(null);
    }
  }, [loadCurrent]);

  useEffect(() => {
    if (token) authenticate(token);
  }, [token, authenticate]);

  async function handleLogin(event) {
    event.preventDefault();
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.collaboratorLogin(accessCode.trim());
      sessionStorage.setItem(TOKEN_KEY, result.token);
      setToken(result.token);
      setAccessCode('');
      setMessage({ type: 'success', text: 'Đăng nhập cổng CTV thành công.' });
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    sessionStorage.removeItem(TOKEN_KEY);
    setToken('');
    setPrincipal(null);
    setTab('');
  }

  async function refresh() {
    if (!token || !principal) return;
    setMessage({ type: '', text: '' });
    try {
      await loadCurrent(token, principal, { period: rankPeriod });
    } catch (error) { setError(error); }
  }

  async function checkProfile(event) {
    event?.preventDefault();
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.checkLocketProfile(username.trim());
      setProfile(result);
      if (!result.valid) setMessage({ type: 'error', text: result.reason || 'Không tìm thấy tài khoản Locket.' });
      else setUsername(result.username || username);
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }

  async function activate(event) {
    event.preventDefault();
    const selectedPackageId = packages.some((pkg) => pkg.packageId === packageId)
      ? packageId
      : packages[0]?.packageId;
    if (!selectedPackageId) {
      setMessage({ type: 'error', text: 'Chưa có gói nào được xác minh khả dụng để kích hoạt.' });
      return;
    }
    if (!profile?.valid) {
      setMessage({ type: 'error', text: 'Hãy kiểm tra tài khoản Locket trước khi kích hoạt.' });
      return;
    }
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.ctvActivate(token, { locketInput: username, packageId: selectedPackageId, os, mitmApps: os === 'ios' ? mitmApps : [], note: activationNote });
      setRecentActivations((items) => [result.order, ...items]);
      setMessage({ type: 'success', text: `Đã kích hoạt @${result.order.username}. Đã dùng ${result.creditCost} lượt.` });
      setActivationNote('');
      await loadCurrent(token, principal);
    } catch (error) {
      setError(error);
      await loadCurrent(token, principal);
    } finally { setBusy(false); }
  }

  async function retryActivation(orderCode) {
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.ctvRetryActivation(token, orderCode);
      setRecentActivations((items) => [result.order, ...items.filter((item) => item.orderCode !== orderCode)]);
      setMessage({ type: 'success', text: `Đã kích hoạt lại @${result.order.username}.` });
      await loadCurrent(token, principal);
    } catch (error) {
      setError(error);
      await loadCurrent(token, principal);
    } finally { setBusy(false); }
  }

  async function renewActivation(order) {
    const cost = Number(packages.find((item) => item.packageId === order.packageId)?.creditCost || 0);
    if (!window.confirm(`Gia hạn ${order.packageName} cho @${order.username} bằng ${cost} lượt CTV?`)) return;
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.ctvRenewActivation(token, order.orderCode);
      setRecentActivations((items) => [result.order, ...items]);
      setMessage({ type: 'success', text: `Đã gia hạn @${result.order.username}, trừ ${result.creditCost} lượt CTV.` });
      await loadCurrent(token, principal);
    } catch (error) {
      setError(error);
      await loadCurrent(token, principal);
    } finally { setBusy(false); }
  }

  async function requestRevocation(order) {
    if (order.revocationRequestedAt) return;
    const note = window.prompt(`Lý do yêu cầu thu hồi hồ sơ của @${order.username} (có thể để trống):`, '') ?? null;
    if (note === null) return;
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.ctvRequestRevocation(token, order.orderCode, note.trim());
      setMessage({ type: 'success', text: result.discordConfigured ? 'Đã gửi yêu cầu thu hồi cho Admin qua Discord.' : 'Đã ghi nhận yêu cầu. Admin cần cấu hình Discord webhook để nhận thông báo.' });
      await loadCurrent(token, principal);
    } catch (error) {
      setError(error);
      await loadCurrent(token, principal);
    } finally { setBusy(false); }
  }

  async function createTopup(event) {
    event.preventDefault();
    setBusy(true);
    setMessage({ type: '', text: '' });
    try {
      const result = await api.ctvCreateTopup(token, Number(topupCredits));
      setPayment(result);
      setMessage({ type: 'success', text: `Đã tạo mã nạp ${result.topup.orderCode}. Webhook sẽ tự cộng lượt sau khi thanh toán.` });
      await loadCurrent(token, principal);
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }

  async function cancelTopup(orderCode) {
    if (!window.confirm(`Hủy mã nạp ${orderCode}? Sau khi hủy, mã này không thể dùng để nạp lượt.`)) return;
    setBusy(true);
    try {
      await api.ctvCancelTopup(token, orderCode);
      if (payment?.topup?.orderCode === orderCode) setPayment(null);
      setMessage({ type: 'success', text: `Đã hủy mã nạp ${orderCode}.` });
      await loadCurrent(token, principal);
    } catch (error) {
      setError(error);
      await loadCurrent(token, principal);
    } finally { setBusy(false); }
  }

  async function savePricing(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.ctvSavePricing(token, pricing);
      setMessage({ type: 'success', text: 'Đã lưu bảng giá CTV riêng.' });
      await loadCurrent(token, principal);
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }

  async function saveCustomization(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.ctvSaveCustomization(token, customization);
      setMessage({ type: 'success', text: 'Đã lưu nội dung tùy chỉnh.' });
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }

  async function changePeriod(period) {
    setRankPeriod(period);
    if (!token) return;
    try {
      const data = await api.ctvGetLeaderboard(token, period);
      setLeaderboard(data.leaderboard || []);
    } catch (error) { setError(error); }
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ type: 'success', text: 'Đã sao chép.' });
    } catch { setMessage({ type: 'error', text: 'Không thể sao chép tự động.' }); }
  }

  if (!token || !principal) {
    return (
      <div className="container" style={{ maxWidth: 470, paddingTop: 64, paddingBottom: 56 }}>
        <form className="card" onSubmit={handleLogin}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}><KeyRound size={19} color="#ffcb2b" /><h2 className="section-title" style={{ margin: 0 }}>Đăng nhập cổng CTV</h2></div>
          <p style={{ color: 'var(--muted)', fontSize: 13, marginTop: 10 }}>Dùng chuỗi truy cập do Admin cấp. Cổng này được tách riêng với trang quản trị.</p>
          {message.text && <div className={`alert ${message.type === 'error' ? 'alert-error' : 'alert-success'}`}>{message.text}</div>}
          <div className="field"><label>Mã truy cập CTV</label><input className="input" type="password" autoComplete="off" required value={accessCode} onChange={(event) => setAccessCode(event.target.value)} placeholder="CTV-••••••••••••••••" /></div>
          <button className="btn btn-gold" type="submit" style={{ width: '100%' }} disabled={busy}>{busy ? 'Đang đăng nhập...' : 'Đăng nhập'}</button>
          <p style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 0 }}>Mã CTV có thể được Admin thu hồi hoặc cấp lại.</p>
        </form>
      </div>
    );
  }

  const selectedPackage = packages.find((pkg) => pkg.packageId === packageId) || packages[0];
  const creditBalance = dashboard?.summary?.creditBalance ?? account?.creditBalance ?? principal.creditBalance ?? 0;
  const filteredCustomers = customers.filter((customer) => {
    const matchesQuery = `${customer.username} ${customer.packageName} ${customer.orderCode}`.toLowerCase().includes(customerQuery.toLowerCase());
    const isExpired = customer.expiresAt && new Date(customer.expiresAt).getTime() <= Date.now();
    const status = isExpired ? 'expired' : customer.status;
    return matchesQuery && (!customerStatus || customerStatus === status);
  });
  const sortedCustomers = [...filteredCustomers].sort((a, b) => {
    if (customization.filterSort === 'name') return String(a.username).localeCompare(String(b.username));
    if (customization.filterSort === 'popular') return Number(b.ordersCount || 0) - Number(a.ordersCount || 0);
    return String(b.activatedAt || b.createdAt || '').localeCompare(String(a.activatedAt || a.createdAt || ''));
  });
  const customerPageCount = Math.max(1, Math.ceil(filteredCustomers.length / 10));
  const visibleCustomers = sortedCustomers.slice((customerPage - 1) * 10, customerPage * 10);
  const filteredTopups = topups.filter((item) => `${item.orderCode} ${item.status}`.toLowerCase().includes(topupQuery.toLowerCase()));
  const inputStyle = { width: '100%', minWidth: 0, boxSizing: 'border-box' };
  const currentTabLabel = visibleTabs.find((item) => item[1] === tab)?.[2] || 'Cổng CTV';

  return (
    <div className="container" style={{ paddingTop: 22, paddingBottom: 60 }}>
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <p style={{ color: 'var(--gold-strong)', margin: '0 0 4px', fontSize: 12, letterSpacing: '.12em', textTransform: 'uppercase' }}>Khu vực cộng tác viên</p>
          <h1 style={{ margin: 0, fontSize: 25 }}>Xin chào, {principal.displayName}</h1>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div className="card" style={{ padding: '9px 13px', display: 'flex', alignItems: 'center', gap: 8 }}><Sparkles size={16} color="#ffcb2b" /><strong>{creditBalance} lượt</strong></div>
          <button className="btn" onClick={refresh} disabled={loading}><RefreshCw size={15} /> Làm mới</button>
          <button className="btn btn-danger" onClick={logout}><LogOut size={15} /> Thoát</button>
        </div>
      </header>
      <nav className="card" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: 10, marginBottom: 18 }}>
        {visibleTabs.map(([permission, id, label, Icon]) => <button key={permission} className={`btn ${tab === id ? 'btn-gold' : ''}`} onClick={() => setTab(id)}><Icon size={15} /> {label}</button>)}
      </nav>
      {message.text && <div className={`alert ${message.type === 'error' ? 'alert-error' : 'alert-success'}`}>{message.text}</div>}
      {permissionSet.has('ctv.customize') && customization.notificationText && <div className="alert alert-success" style={{ marginBottom: 16 }}><Sparkles size={15} style={{ verticalAlign: 'text-bottom', marginRight: 7 }} />{customization.notificationText}</div>}

      {tab === 'overview' && permissionSet.has('ctv.overview') && <div style={{ display: 'grid', gap: 16 }}>
        <div className="stats-grid">
          {[
            ['Lượt còn lại', `${creditBalance}`, 'Có thể dùng để kích hoạt'],
            ['Khách đã kích hoạt', dashboard?.summary?.customers || 0, 'Tài khoản Locket riêng biệt'],
            ['Lượt kích hoạt', dashboard?.summary?.totalActivations || 0, `${dashboard?.summary?.activations7d || 0} trong 7 ngày`],
            ['Doanh thu ghi nhận', formatVnd(dashboard?.summary?.revenue || 0), `${dashboard?.summary?.activationsToday || 0} lượt hôm nay`],
          ].map(([label, value, sub]) => <div className="stat-card" key={label}><div className="stat-label">{label}</div><div className="stat-value">{value}</div><div className="stats-sub">{sub}</div></div>)}
        </div>
        <Panel title="Hoạt động 7 ngày" subtitle="Số lượt kích hoạt thành công theo ngày">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(25px, 1fr))', alignItems: 'end', gap: 10, minHeight: 170 }}>
            {(dashboard?.daily || []).map((day) => {
              const maximum = Math.max(1, ...(dashboard?.daily || []).map((item) => item.count));
              return <div key={day.date} style={{ textAlign: 'center', display: 'grid', alignContent: 'end', height: '100%', gap: 6 }}><strong style={{ fontSize: 12 }}>{day.count}</strong><div title={formatVnd(day.revenue)} style={{ height: `${Math.max(7, (day.count / maximum) * 115)}px`, background: 'linear-gradient(180deg, #ffdc77, #d8a928)', borderRadius: '7px 7px 3px 3px' }} /><span style={{ color: 'var(--muted)', fontSize: 10 }}>{new Date(`${day.date}T00:00:00`).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</span></div>;
            })}
          </div>
          {(dashboard?.summary?.failed || dashboard?.summary?.pending) ? <div style={{ marginTop: 14, color: 'var(--muted)', fontSize: 13 }}>Đơn cần chú ý: {dashboard.summary.failed || 0} lỗi · {dashboard.summary.pending || 0} đang chờ</div> : null}
        </Panel>
        <Panel title="Việc cần nhớ" subtitle="Nhắc nhanh để theo dõi phiên CTV">
          <div style={{ display: 'grid', gap: 10, color: 'var(--muted)', fontSize: 13 }}><div>• Kiểm tra username Locket trước khi trừ lượt.</div><div>• Chia sẻ mã chuyển khoản đúng với khách nạp lượt.</div><div>• Xem hạn sử dụng và trạng thái kích hoạt trong mục Khách hàng.</div></div>
        </Panel>
      </div>}

      {tab === 'activate' && permissionSet.has('ctv.activate') && <div className="layout-grid" style={{ gridTemplateColumns: ['top', 'bottom'].includes(customization.widgetPlacement) ? '1fr' : 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))', alignItems: 'start' }}>
        <Panel title="Kích hoạt Locket Gold" subtitle="Mỗi lượt sẽ bị trừ sau khi gửi kích hoạt; lỗi từ hệ thống sẽ hoàn lượt tự động.">
          <form onSubmit={activate}>
            <div className="field"><label>Link hoặc username Locket</label><div style={{ display: 'flex', gap: 8 }}><input className="input" required style={inputStyle} value={username} onChange={(event) => { setUsername(event.target.value); setProfile(null); }} placeholder="https://locket.cam/username" /><button className="btn" type="button" onClick={checkProfile} disabled={busy}><Search size={15} /> Kiểm tra</button></div></div>
            {profile?.valid && <div className="alert alert-success" style={{ display: 'flex', alignItems: 'center', gap: 9 }}>{profile.avatarUrl && <img src={profile.avatarUrl} alt="" style={{ width: 34, height: 34, borderRadius: 99 }} />}<span><strong>@{profile.username}</strong><small style={{ display: 'block' }}>Tài khoản Locket đã được kiểm tra</small></span></div>}
            <div className="field"><label>Gói</label><select className="input" required value={packageId || packages[0]?.packageId || ''} onChange={(event) => setPackageId(event.target.value)}>{packages.map((pkg) => <option key={pkg.packageId} value={pkg.packageId}>{pkg.name} · {pkg.creditCost} lượt</option>)}</select></div>
            <div className="field"><label>Hệ điều hành</label><select className="input" value={os} onChange={(event) => setOs(event.target.value)}><option value="ios">iOS</option><option value="android">Android</option></select></div>
            {os === 'ios' && <div className="field">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <label style={{ margin: 0 }}>App hỗ trợ MITM</label>
                <button type="button" className="btn" style={{ padding: '6px 10px', fontSize: 12 }} onClick={() => setMitmApps(mitmApps.length === MITM_APP_OPTIONS.length ? [] : MITM_APP_OPTIONS.map(([value]) => value))}>
                  {mitmApps.length === MITM_APP_OPTIONS.length ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                {MITM_APP_OPTIONS.map(([value, label]) => <label key={value} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 9, cursor: 'pointer' }}>
                  <input type="checkbox" checked={mitmApps.includes(value)} onChange={(event) => setMitmApps((current) => event.target.checked ? [...new Set([...current, value])] : current.filter((item) => item !== value))} />
                  {label}
                </label>)}
              </div>
              <small style={{ color: 'var(--muted)' }}>Đã chọn {mitmApps.length} ứng dụng.</small>
            </div>}
            <div className="field"><label>Ghi chú</label><textarea className="input" rows={3} maxLength={500} value={activationNote} onChange={(event) => setActivationNote(event.target.value)} placeholder="Ghi chú nội bộ hoặc hướng dẫn cho khách" /></div>
            <div className="alert" style={{ color: 'var(--muted)', fontSize: 13 }}>Số lượt cần để nâng cấp khách: <strong style={{ color: 'var(--text)' }}>{selectedPackage?.creditCost || 0} lượt</strong></div>
            <button className="btn btn-gold" type="submit" style={{ width: '100%' }} disabled={busy || !packages.length}>{busy ? 'Đang kích hoạt...' : 'Kích hoạt tài khoản'}</button>
          </form>
        </Panel>
        <Panel style={{ order: ['top', 'left'].includes(customization.widgetPlacement) ? -1 : 1 }} title={customization.widgetTitle || 'Kích hoạt gần đây'} subtitle={customization.caption || 'Liên kết hồ sơ và nội dung hướng dẫn gửi cho khách.'}>
          <div style={{ display: 'grid', gap: 10 }}>{recentActivations.length ? recentActivations.map((order) => <div key={order.orderCode} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 12 }}>
            <a href={`https://locket.cam/${encodeURIComponent(order.username)}`} target="_blank" rel="noreferrer" style={{ color: 'var(--gold-strong)', fontWeight: 700 }}>@{order.username}</a>
            <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 4 }}>{order.packageName} · {order.status} · {order.orderCode}</div>
            {order.status === 'activated' && (order.activationLinks?.length ? <div style={{ display: 'grid', gap: 7, marginTop: 10 }}>{order.activationLinks.map((link, index) => <a key={`${order.orderCode}-${index}`} href={link.url} target="_blank" rel="noreferrer" className="btn btn-gold" style={{ justifyContent: 'space-between' }}>{link.label || 'Mở link hồ sơ'} <ExternalLink size={14} /></a>)}</div> : <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 8 }}>Hệ thống nâng cấp chưa trả link hồ sơ cho đơn này.</div>)}
            {order.status === 'activated' && Number(order.days) > 0 && order.packageId !== 'trial' && <button className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={() => renewActivation(order)}><RefreshCw size={14} /> Gia hạn · {packages.find((item) => item.packageId === order.packageId)?.creditCost || 0} lượt</button>}
            {order.status === 'activated' && permissionSet.has('ctv.customers') && <button className="btn" style={{ margin: '8px 0 0 8px' }} disabled={busy || Boolean(order.revocationRequestedAt)} onClick={() => requestRevocation(order)}>{order.revocationRequestedAt ? 'Đã báo Admin thu hồi' : 'Yêu cầu thu hồi hồ sơ'}</button>}
            {['failed', 'paid_pending_activation'].includes(order.status) && <button className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={() => retryActivation(order.orderCode)}><RefreshCw size={14} /> Thử lại · {order.creditCost || 0} lượt</button>}
          </div>) : <Empty>Chưa có kích hoạt.</Empty>}
            {customization.widgetUrl && <a href={customization.widgetUrl} target="_blank" rel="noreferrer" className="btn">Mở khung widget đã cấu hình</a>}
            {customization.stickerNotes && <div className="alert" style={{ margin: 0, color: 'var(--muted)', fontSize: 12 }}><strong>Sticker:</strong> {customization.stickerNotes}</div>}
            {customization.photoboothNotes && <div className="alert" style={{ margin: 0, color: 'var(--muted)', fontSize: 12 }}><strong>Photobooth:</strong> {customization.photoboothNotes}</div>}
          </div>
        </Panel>
      </div>}

      {tab === 'customers' && permissionSet.has('ctv.customers') && <Panel title="Lịch sử kích hoạt" subtitle="Mỗi dòng là một đơn do bạn kích hoạt; các link chỉ hiển thị cho tài khoản CTV này.">
        <div style={{ display: 'flex', gap: 10, alignItems: 'end', flexWrap: 'wrap' }}><div className="field" style={{ flex: '1 1 220px' }}><label>Tìm kiếm</label><input className="input" value={customerQuery} onChange={(event) => { setCustomerQuery(event.target.value); setCustomerPage(1); }} placeholder="Username, gói hoặc mã đơn" /></div><div className="field" style={{ width: 190 }}><label>Trạng thái</label><select className="input" value={customerStatus} onChange={(event) => { setCustomerStatus(event.target.value); setCustomerPage(1); }}><option value="">Tất cả</option><option value="activated">Đang dùng</option><option value="expired">Hết hạn</option><option value="failed">Lỗi kích hoạt</option><option value="paid_pending_activation">Chờ xử lý</option></select></div></div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Khách</th><th>Gói</th><th>Trạng thái</th><th>Ngày kích hoạt</th><th>Hạn sử dụng</th><th>Link hồ sơ</th><th>Mã đơn</th><th>Tác vụ</th></tr></thead><tbody>{visibleCustomers.map((customer) => { const expired = customer.expiresAt && new Date(customer.expiresAt).getTime() <= Date.now(); const status = expired ? 'expired' : customer.status; const cost = packages.find((item) => item.packageId === customer.packageId)?.creditCost || 0; return <tr key={customer.orderCode}><td><a href={`https://locket.cam/${encodeURIComponent(customer.username)}`} target="_blank" rel="noreferrer">@{customer.username}</a></td><td>{customer.packageName}</td><td><span className={`status-badge status-${status}`}>{status}</span>{customer.activationError && <div style={{ color: '#ef7777', fontSize: 11, maxWidth: 230 }}>{customer.activationError}</div>}{customer.revocationRequestedAt && <div style={{ color: 'var(--muted)', fontSize: 11 }}>Đã gửi yêu cầu thu hồi Admin</div>}</td><td>{customer.activatedAt ? new Date(customer.activatedAt).toLocaleDateString('vi-VN') : '—'}</td><td>{customer.expiresAt ? new Date(customer.expiresAt).toLocaleDateString('vi-VN') : (customer.status === 'activated' ? 'Vĩnh viễn' : '—')}</td><td>{customer.activationLinks?.length ? <div style={{ display: 'grid', gap: 6 }}>{customer.activationLinks.map((link, index) => <a key={`${customer.orderCode}-${index}`} href={link.url} target="_blank" rel="noreferrer" className="btn btn-gold" style={{ padding: '7px 9px', fontSize: 11, justifyContent: 'space-between' }}>{link.label || 'Mở link'} <ExternalLink size={13} /></a>)}</div> : '—'}</td><td className="mono">{customer.orderCode}</td><td style={{ display: 'grid', gap: 6 }}>{customer.status === 'activated' && Number(customer.days) > 0 && customer.packageId !== 'trial' && <button className="btn" disabled={busy} onClick={() => renewActivation(customer)}><RefreshCw size={13} /> Gia hạn · {cost} lượt</button>}{customer.status === 'activated' && <button className="btn" disabled={busy || Boolean(customer.revocationRequestedAt)} onClick={() => requestRevocation(customer)}>{customer.revocationRequestedAt ? 'Đã báo Admin' : 'Yêu cầu thu hồi'}</button>}{customer.status !== 'activated' && '—'}</td></tr>; })}</tbody></table></div>
        {!filteredCustomers.length && <Empty>Không tìm thấy đơn kích hoạt.</Empty>}
        {filteredCustomers.length > 10 && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 12 }}><span style={{ color: 'var(--muted)', fontSize: 12 }}>{filteredCustomers.length} đơn · Trang {customerPage}/{customerPageCount}</span><div style={{ display: 'flex', gap: 8 }}><button className="btn" disabled={customerPage <= 1} onClick={() => setCustomerPage((page) => page - 1)}>Trước</button><button className="btn" disabled={customerPage >= customerPageCount} onClick={() => setCustomerPage((page) => page + 1)}>Sau</button></div></div>}
      </Panel>}

      {tab === 'topup' && permissionSet.has('ctv.topup') && <div className="layout-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', alignItems: 'start' }}>
        <Panel title="Nạp lượt qua QR / SePay" subtitle="Mã nạp có hiệu lực 20 phút. Nếu chưa chuyển tiền, bạn có thể chủ động hủy mã; quá hạn hệ thống tự hủy.">
          <div className="table-wrap" style={{ marginBottom: 16 }}><table className="data-table"><thead><tr><th>Số lượt nạp một lần</th><th>Đơn giá mỗi lượt</th></tr></thead><tbody>{TOPUP_PRICE_TIERS.map(([range, price]) => <tr key={range}><td>{range}</td><td>{formatVnd(price)}</td></tr>)}</tbody></table></div>
          <form onSubmit={createTopup}>
            <div className="field"><label>Số lượt</label><input className="input" type="number" min="1" max="10000" required value={topupCredits} onChange={(event) => setTopupCredits(event.target.value)} /></div>
            <div style={{ display: 'grid', gap: 7, padding: 13, borderRadius: 10, background: 'var(--bg-soft)', marginBottom: 14, fontSize: 13 }}><span>Đơn giá theo bậc: <strong>{formatVnd(topupUnitPrice(Number(topupCredits)))} / lượt</strong></span><span>Tổng thanh toán: <strong style={{ color: 'var(--gold-strong)', fontSize: 17 }}>{formatVnd(Number(topupCredits) * topupUnitPrice(Number(topupCredits)))}</strong></span></div>
            <button className="btn btn-gold" type="submit" disabled={busy} style={{ width: '100%' }}>Tạo mã nạp</button>
          </form>
          {payment && <div style={{ marginTop: 16, padding: 14, border: '1px solid var(--border)', borderRadius: 12, textAlign: 'center' }}><strong>Mã chuyển khoản: <span className="mono">{payment.topup.orderCode}</span></strong>{payment.qrUrl && <img src={payment.qrUrl} alt="QR thanh toán" style={{ display: 'block', width: 230, maxWidth: '100%', margin: '12px auto', borderRadius: 10 }} />}<p style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 8 }}>Quét QR hoặc chuyển đúng số tiền, giữ nguyên nội dung để SePay đối soát và tự cộng lượt. Hạn thanh toán: {new Date(payment.expiresAt).toLocaleString('vi-VN')}.</p><button className="btn" disabled={busy} onClick={() => cancelTopup(payment.topup.orderCode)}>Hủy mã nạp</button></div>}
        </Panel>
        <Panel title="Lịch sử nạp" subtitle={`Số dư hiện tại: ${creditBalance} lượt`}>
          <div className="field"><label>Tìm mã / trạng thái</label><input className="input" value={topupQuery} onChange={(event) => setTopupQuery(event.target.value)} placeholder="CTVxxxxxx" /></div>
          <div style={{ display: 'grid', gap: 9 }}>{filteredTopups.map((item) => <div key={item.orderCode} style={{ padding: 12, border: '1px solid var(--border)', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}><div><strong className="mono">{item.orderCode}</strong><div style={{ color: 'var(--muted)', fontSize: 12 }}>{new Date(item.createdAt).toLocaleString('vi-VN')} · {item.credits} lượt</div>{item.status === 'pending_payment' && item.paymentExpiresAt && <div style={{ color: 'var(--muted)', fontSize: 12 }}>Hết hạn: {new Date(item.paymentExpiresAt).toLocaleString('vi-VN')}</div>}</div><div style={{ textAlign: 'right' }}><strong>{formatVnd(item.amount)}</strong><div><span className={`status-badge status-${item.status}`}>{item.status === 'pending_payment' ? 'Chờ thanh toán' : item.status === 'paid' ? 'Đã nạp' : item.status === 'expired' ? 'Hết hạn' : item.status === 'cancelled' ? 'Đã hủy' : item.status}</span></div>{item.status === 'pending_payment' && <button className="btn" style={{ marginTop: 7 }} disabled={busy} onClick={() => cancelTopup(item.orderCode)}>Hủy mã nạp</button>}</div></div>)}</div>
          {!filteredTopups.length && <Empty>Chưa có lần nạp nào.</Empty>}
        </Panel>
      </div>}

      {tab === 'pricing' && permissionSet.has('ctv.pricing') && <Panel title="Bảng giá riêng của bạn" subtitle="Các mức giá này chỉ áp dụng cho giao dịch của CTV và không đổi giá chung trên shop.">
        <form onSubmit={savePricing}><div style={{ display: 'grid', gap: 10 }}>{packages.map((pkg) => <div key={pkg.packageId} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1fr) minmax(130px, 210px)', gap: 12, alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}><div><strong>{pkg.name}</strong><div style={{ color: 'var(--muted)', fontSize: 12 }}>Giá shop: {formatVnd(pkg.price)}</div></div><div className="field" style={{ margin: 0 }}><label>Giá niêm yết (đ)</label><input className="input" type="number" min="0" step="1000" value={pricing[pkg.packageId] ?? pkg.price} onChange={(event) => setPricing((values) => ({ ...values, [pkg.packageId]: event.target.value }))} /></div></div>)}</div><button className="btn btn-gold" type="submit" disabled={busy} style={{ marginTop: 16 }}><Save size={15} /> Lưu bảng giá</button></form>
      </Panel>}

      {tab === 'leaderboard' && permissionSet.has('ctv.leaderboard') && <Panel title="Bảng xếp hạng CTV" subtitle="Xếp theo lượt kích hoạt thành công trong khoảng thời gian đã chọn.">
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>{[['7d', '7 ngày'], ['30d', '30 ngày'], ['all', 'Tất cả']].map(([value, label]) => <button key={value} className={`btn ${rankPeriod === value ? 'btn-gold' : ''}`} onClick={() => changePeriod(value)}>{label}</button>)}</div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Hạng</th><th>Cộng tác viên</th><th>Khách mới</th><th>Lượt kích hoạt</th><th>Doanh thu của bạn</th></tr></thead><tbody>{leaderboard.map((row) => <tr key={row.id} style={row.own ? { background: 'rgba(244,196,76,.08)' } : undefined}><td>#{row.rank}</td><td><strong>{row.name}</strong>{row.own && <span style={{ color: 'var(--gold-strong)', marginLeft: 6 }}>Bạn</span>}</td><td>{row.customers}</td><td>{row.count}</td><td>{row.own ? formatVnd(row.revenue || 0) : '—'}</td></tr>)}</tbody></table></div>
        {!leaderboard.length && <Empty>Chưa có lượt kích hoạt trong khoảng này.</Empty>}
      </Panel>}

      {tab === 'customize' && permissionSet.has('ctv.customize') && <Panel title="Nội dung và giao diện" subtitle="Lưu cấu hình riêng cho trang/luồng hỗ trợ khách của bạn.">
        <form onSubmit={saveCustomization} className="layout-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' }}>
          <div className="field"><label>Lời nhắn / caption</label><textarea className="input" rows={3} value={customization.caption} onChange={(event) => setCustomization({ ...customization, caption: event.target.value })} maxLength={300} /></div>
          <div className="field"><label>Tên khung widget</label><input className="input" value={customization.widgetTitle} onChange={(event) => setCustomization({ ...customization, widgetTitle: event.target.value })} maxLength={100} /></div>
          <div className="field"><label>Ảnh hoặc URL widget</label><input className="input" type="url" value={customization.widgetUrl} onChange={(event) => setCustomization({ ...customization, widgetUrl: event.target.value })} placeholder="https://..." /></div>
          <div className="field"><label>Vị trí widget</label><select className="input" value={customization.widgetPlacement} onChange={(event) => setCustomization({ ...customization, widgetPlacement: event.target.value })}><option value="top">Phía trên</option><option value="bottom">Phía dưới</option><option value="left">Bên trái</option><option value="right">Bên phải</option></select></div>
          <div className="field"><label>Sắp xếp filter</label><select className="input" value={customization.filterSort} onChange={(event) => setCustomization({ ...customization, filterSort: event.target.value })}><option value="newest">Mới nhất</option><option value="popular">Phổ biến</option><option value="name">Theo tên</option></select></div>
          <div className="field"><label>Ghi chú sticker</label><textarea className="input" rows={3} value={customization.stickerNotes} onChange={(event) => setCustomization({ ...customization, stickerNotes: event.target.value })} maxLength={500} /></div>
          <div className="field"><label>Ghi chú photobooth</label><textarea className="input" rows={3} value={customization.photoboothNotes} onChange={(event) => setCustomization({ ...customization, photoboothNotes: event.target.value })} maxLength={500} /></div>
          <div className="field"><label>Thông báo Gold</label><textarea className="input" rows={3} value={customization.notificationText} onChange={(event) => setCustomization({ ...customization, notificationText: event.target.value })} maxLength={300} /></div>
          <div style={{ gridColumn: '1 / -1' }}><button className="btn btn-gold" type="submit" disabled={busy}><Save size={15} /> Lưu tùy chỉnh</button></div>
        </form>
        <div className="alert" style={{ color: 'var(--muted)', fontSize: 12, marginTop: 14 }}>Lời nhắn, URL widget, sticker và photobooth hiển thị trong khung hướng dẫn kích hoạt; thông báo xuất hiện ở đầu cổng; thứ tự filter sắp xếp danh sách khách. Cấu hình chỉ áp dụng cho tài khoản CTV này.</div>
      </Panel>}

      {tab === 'api' && permissionSet.has('ctv.api') && <div className="layout-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', alignItems: 'start' }}>
        <Panel title="API cổng CTV" subtitle="Dùng phiên Bearer được cấp sau khi đăng nhập bằng mã CTV.">
          <p style={{ color: 'var(--muted)', fontSize: 13 }}>Các endpoint gọi bằng HTTPS và chỉ đọc dữ liệu thuộc tài khoản CTV đang đăng nhập.</p>
          <div className="code-block" style={{ lineHeight: 1.8, fontSize: 12 }}>{`GET  ${window.location.origin}/api/ctv/dashboard\nGET  ${window.location.origin}/api/ctv/packages\nPOST ${window.location.origin}/api/ctv/activations\nGET  ${window.location.origin}/api/ctv/customers\nPOST ${window.location.origin}/api/ctv/topups\n\nAuthorization: Bearer <session-token>`}</div>
          <button className="btn" style={{ marginTop: 12 }} onClick={() => copyText(`Authorization: Bearer ${token}`)}><Clipboard size={14} /> Sao chép header phiên</button>
        </Panel>
        <Panel title="Ví dụ kích hoạt" subtitle="Gửi JSON tới POST /api/ctv/activations">
          <pre className="code-block" style={{ whiteSpace: 'pre-wrap', fontSize: 12 }}>{`{\n  "locketInput": "username",\n  "packageId": "3_month",\n  "os": "ios",\n  "mitmApps": ["locket", "spotify"],\n  "note": "Ghi chú cho khách"\n}`}</pre>
          <p style={{ color: 'var(--muted)', fontSize: 12, marginBottom: 0 }}>Mã đăng nhập ban đầu do Admin cấp không được lưu dạng rõ trong hệ thống; nếu mất mã, nhờ Admin tạo mã mới.</p>
        </Panel>
      </div>}

      {tab === 'account' && permissionSet.has('ctv.account') && <Panel title="Tài khoản CTV" subtitle="Tài khoản và quyền do Admin quản lý.">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
          <div className="card" style={{ padding: 14 }}><div className="stat-label">Tên hiển thị</div><strong>{account?.displayName || principal.displayName}</strong></div>
          <div className="card" style={{ padding: 14 }}><div className="stat-label">Số dư lượt</div><strong>{account?.creditBalance ?? creditBalance} lượt</strong></div>
          <div className="card" style={{ padding: 14 }}><div className="stat-label">Trạng thái</div><strong>{account?.active ? 'Đang hoạt động' : 'Đã khóa'}</strong></div>
          <div className="card" style={{ padding: 14 }}><div className="stat-label">Đăng nhập gần nhất</div><strong>{account?.lastLoginAt ? new Date(account.lastLoginAt).toLocaleString('vi-VN') : 'Phiên hiện tại'}</strong></div>
        </div>
        <div className="field" style={{ marginTop: 16 }}><label>Quyền được cấp</label><div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>{visibleTabs.map(([, , label]) => <span key={label} className="status-badge status-activated">{label}</span>)}</div></div>
        <div className="alert" style={{ color: 'var(--muted)', fontSize: 12 }}>Mã truy cập chỉ hiển thị lúc Admin tạo hoặc cấp lại. Liên hệ Admin nếu cần đổi mã.</div>
      </Panel>}
      {!visibleTabs.some((item) => item[1] === tab) && <Panel title={currentTabLabel}><Empty>Tài khoản này chưa được cấp quyền cho mục này.</Empty></Panel>}
    </div>
  );
}

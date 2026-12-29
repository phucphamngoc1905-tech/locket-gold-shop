import { useEffect, useState } from 'react';
import { ExternalLink, Heart, LogOut, Store, User, X } from 'lucide-react';
import Storefront from './components/Storefront';
import AdminDashboard from './components/AdminDashboard';
import CollaboratorPortal from './components/CollaboratorPortal';
import { api, formatVnd, getWarrantyInfo } from './api';
import { signInWithGooglePopup } from './firebase';

function pageFromPath(pathname) {
  if (pathname.startsWith('/admin')) return 'admin';
  if (pathname.startsWith('/ctv')) return 'ctv';
  return 'shop';
}

export default function App() {
  const [page, setPage] = useState(() => pageFromPath(window.location.pathname));
  const [shopInfo, setShopInfo] = useState({
    shopName: 'Locket Gold Store',
    supportZalo: '',
    warrantyNote: '',
  });

  const [token, setToken] = useState(() => localStorage.getItem('lg_user_token') || '');
  const [user, setUser] = useState(null);
  const [myOrders, setMyOrders] = useState([]);
  const [orderToOpen, setOrderToOpen] = useState('');
  const [renewPreset, setRenewPreset] = useState(null);

  const [authModal, setAuthModal] = useState(''); // 'login' | 'register' | 'orders' | ''
  const [supportModal, setSupportModal] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [idInput, setIdInput] = useState('');
  const [pwInput, setPwInput] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  useEffect(() => {
    api.getShopInfo().then(setShopInfo).catch(() => {});

    const onPop = () => {
      setPage(pageFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setMyOrders([]);
      return;
    }
    api
      .getMe(token)
      .then((data) => {
        setUser(data.user);
        setMyOrders(data.orders || []);
      })
      .catch(() => {
        localStorage.removeItem('lg_user_token');
        setToken('');
        setUser(null);
      });
  }, [token]);

  function navigate(target) {
    const path = target === 'admin' ? '/admin' : target === 'ctv' ? '/ctv' : '/';
    window.history.pushState({}, '', path);
    setPage(target);
  }

  function openAuth(mode) {
    setAuthError('');
    setAuthModal(mode);
  }

  function handleLogout() {
    localStorage.removeItem('lg_user_token');
    setToken('');
    setUser(null);
    setMyOrders([]);
    setAuthModal('');
  }

  async function handleGoogleLogin() {
    setAuthError('');
    setAuthBusy(true);
    try {
      const idToken = await signInWithGooglePopup();
      const data = await api.firebaseLogin(idToken);
      localStorage.setItem('lg_user_token', data.token);
      setToken(data.token);
      setUser(data.user);
      setAuthModal('');
    } catch (err) {
      setAuthError(err.message || 'Đăng nhập Google không thành công.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthBusy(true);
    try {
      const data =
        authModal === 'register'
          ? await api.register({ name: nameInput, identifier: idInput, password: pwInput })
          : await api.login({ identifier: idInput, password: pwInput });

      localStorage.setItem('lg_user_token', data.token);
      setToken(data.token);
      setUser(data.user);
      setAuthModal('');
      setNameInput('');
      setIdInput('');
      setPwInput('');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <>
      <div className="nav-wrap">
        <header className="floating-nav">
          <a
            href="/"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              navigate('shop');
            }}
          >
            <span className="brand-icon">
              <Heart size={16} fill="#111" />
            </span>
            <span>{shopInfo.shopName || 'Locket Gold Store'}</span>
          </a>

          {page === 'shop' && (
            <nav className="nav-links">
              <a href="#features">Tính năng</a>
              <a href="#setup">Cách cài</a>
              <a href="#order">Bảng giá</a>
              <a href="#faq">Hỏi đáp</a>
            </nav>
          )}

          <div className="nav-actions">
            <button type="button" className="btn" onClick={() => setSupportModal(true)}>
              Hỗ trợ
            </button>
            {page === 'shop' ? (
              user ? (
                <>
                  <button
                    className="btn"
                    onClick={() => {
                      api.getMe(token).then((d) => setMyOrders(d.orders || [])).catch(() => {});
                      setAuthModal('orders');
                    }}
                  >
                    <User size={14} /> {user.name}
                  </button>
                  <button className="btn" onClick={handleLogout} title="Đăng xuất">
                    <LogOut size={14} />
                  </button>
                </>
              ) : (
                <>
                  <button className="btn" onClick={() => openAuth('login')}>
                    Đăng nhập
                  </button>
                  <button className="btn btn-gold" onClick={() => openAuth('register')}>
                    Đăng ký
                  </button>
                </>
              )
            ) : null}
            {page !== 'shop' && (
              <>
                {page === 'admin' && <button className="btn" onClick={() => navigate('ctv')}>Cổng CTV</button>}
                <button className="btn btn-gold" onClick={() => navigate('shop')}>
                  <Store size={14} /> Trang bán hàng
                </button>
              </>
            )}
          </div>
        </header>
      </div>

      <main>
        {page === 'admin' ? (
          <AdminDashboard />
        ) : page === 'ctv' ? (
          <CollaboratorPortal />
        ) : (
          <Storefront
            authToken={token}
            authUser={user}
            onRequireAuth={(mode = 'login') => openAuth(mode)}
          />
        )}
      </main>

      {(authModal === 'login' || authModal === 'register') && (
        <div className="modal-backdrop" onClick={() => setAuthModal('')}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <h2 className="section-title" style={{ margin: 0 }}>
                {authModal === 'register' && 'Đăng ký tài khoản'}
                {authModal === 'login' && 'Đăng nhập tài khoản'}
              </h2>
              <button type="button" className="btn" style={{ padding: 6 }} onClick={() => setAuthModal('')}>
                <X size={16} />
              </button>
            </div>

            <div style={{ display: 'flex', gap: 6, marginBottom: 14 }}>
              <button
                type="button"
                className={`mitm-mini-btn ${authModal === 'login' ? 'btn-gold' : ''}`}
                style={{ flex: 1, padding: '8px 10px' }}
                onClick={() => openAuth('login')}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                className={`mitm-mini-btn ${authModal === 'register' ? 'btn-gold' : ''}`}
                style={{ flex: 1, padding: '8px 10px' }}
                onClick={() => openAuth('register')}
              >
                Đăng ký
              </button>
            </div>

            {authError && <div className="alert alert-error">{authError}</div>}

            {(authModal === 'login' || authModal === 'register') && (
              <>
                <button
                  type="button"
                  className="btn"
                  style={{ width: '100%', marginBottom: 12 }}
                  disabled={authBusy}
                  onClick={handleGoogleLogin}
                >
                  <span
                    style={{
                      width: 18,
                      height: 18,
                      borderRadius: '50%',
                      background: '#fff',
                      color: '#111',
                      display: 'inline-grid',
                      placeItems: 'center',
                      fontWeight: 800,
                      fontSize: 12,
                    }}
                  >
                    G
                  </span>
                  Đăng nhập bằng Google
                </button>

                <div
                  style={{
                    textAlign: 'center',
                    fontSize: 12,
                    color: 'var(--muted)',
                    margin: '8px 0 12px',
                  }}
                >
                  hoặc bằng Email / SĐT & mật khẩu
                </div>

                <form onSubmit={handleAuthSubmit}>
                  {authModal === 'register' && (
                    <div className="field">
                      <label>Họ và tên</label>
                      <input
                        className="input"
                        required
                        placeholder="VD: Minh Anh"
                        value={nameInput}
                        onChange={(e) => setNameInput(e.target.value)}
                      />
                    </div>
                  )}

                  <div className="field">
                    <label>Email hoặc Số điện thoại</label>
                    <input
                      className="input"
                      required
                      placeholder="VD: ten@gmail.com hoặc 09xx..."
                      value={idInput}
                      onChange={(e) => setIdInput(e.target.value)}
                    />
                  </div>

                  <div className="field">
                    <label>Mật khẩu{authModal === 'register' ? ' (tối thiểu 10 ký tự)' : ''}</label>
                    <input
                      type="password"
                      className="input"
                      required
                      minLength={authModal === 'register' ? 10 : undefined}
                      autoComplete={authModal === 'register' ? 'new-password' : 'current-password'}
                      placeholder="••••••••"
                      value={pwInput}
                      onChange={(e) => setPwInput(e.target.value)}
                    />
                  </div>

                  <button
                    type="submit"
                    className="btn btn-gold"
                    style={{ width: '100%', marginTop: 6 }}
                    disabled={authBusy}
                  >
                    {authBusy
                      ? 'Đang xử lý...'
                      : authModal === 'register'
                        ? 'Tạo tài khoản'
                        : 'Đăng nhập'}
                  </button>
                </form>
              </>
            )}

          </div>
        </div>
      )}

      {supportModal && (
        <div className="modal-backdrop" onClick={() => setSupportModal(false)}>
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="shop-support-title"
            style={{ maxWidth: 440 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h2 id="shop-support-title" className="section-title" style={{ margin: 0 }}>
                Thông tin shop
              </h2>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                aria-label="Đóng thông tin shop"
                onClick={() => setSupportModal(false)}
              >
                <X size={16} />
              </button>
            </div>
            <p style={{ color: 'var(--muted)', margin: '0 0 14px' }}>
              {shopInfo.shopName || 'Locket Gold Store'} · Liên hệ shop để được hỗ trợ đơn hàng.
            </p>
            <div style={{ display: 'grid', gap: 9 }}>
              <a
                href="https://www.facebook.com/phuc.phamngoc.1905/"
                target="_blank"
                rel="noreferrer"
                className="btn"
                style={{ justifyContent: 'space-between' }}
              >
                Facebook <ExternalLink size={14} />
              </a>
              <a
                href={shopInfo.supportZalo || 'https://zalo.me/0338840890'}
                target="_blank"
                rel="noreferrer"
                className="btn btn-gold"
                style={{ justifyContent: 'space-between' }}
              >
                Zalo · 0338840890 <ExternalLink size={14} />
              </a>
            </div>
          </div>
        </div>
      )}

      {authModal === 'orders' && user && (
        <div className="modal-backdrop" onClick={() => setAuthModal('')}>
          <div className="modal-card" style={{ maxWidth: 540 }} onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <h2 className="section-title" style={{ margin: 0 }}>
                Đơn hàng của {user.name}
              </h2>
              <button type="button" className="btn" style={{ padding: 6 }} onClick={() => setAuthModal('')}>
                <X size={16} />
              </button>
            </div>

            {myOrders.length === 0 ? (
              <p style={{ color: 'var(--muted)', fontSize: 13.5 }}>
                Bạn chưa đặt đơn hàng nào khi đăng nhập.
              </p>
            ) : (
              <div className="info-list" style={{ maxHeight: 400, overflowY: 'auto' }}>
                {myOrders.map((o) => {
                  const warranty = getWarrantyInfo(o);
                  return (
                    <div key={o.orderCode} className="info-row" style={{ flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 180 }}>
                        <strong>#{o.orderCode}</strong> • @{o.username}
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {o.packageName} ({formatVnd(o.amount)})
                          {o.couponCode ? ` • Mã ${o.couponCode}` : ''}
                        </div>
                        {warranty && (
                          <div
                            style={{
                              fontSize: 11.5,
                              marginTop: 3,
                              color: warranty.expired ? '#fca5a5' : '#86efac',
                            }}
                          >
                            Bảo hành: {warranty.label}
                            {o.expiresAt
                              ? ` (đến ${new Date(o.expiresAt).toLocaleDateString('vi-VN')})`
                              : ''}
                          </div>
                        )}
                        {o.status === 'activated' && (
                          o.activationLinks?.length ? (
                            <div style={{ display: 'grid', gap: 6, marginTop: 9 }}>
                              {o.activationLinks.map((link, index) => (
                                <a
                                  key={`${o.orderCode}-${index}`}
                                  className="btn btn-gold"
                                  href={link.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  style={{ justifyContent: 'space-between', fontSize: 12, padding: '8px 10px' }}
                                >
                                  {link.label || 'Mở link hồ sơ'} <ExternalLink size={14} />
                                </a>
                              ))}
                            </div>
                          ) : (
                            <div style={{ color: 'var(--muted)', fontSize: 12, marginTop: 8 }}>
                              Đơn đã kích hoạt nhưng chưa có link hồ sơ trả về. Bấm “Chi tiết đơn” để tải lại dữ liệu hoặc liên hệ hỗ trợ.
                            </div>
                          )
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                        <span className={`status-badge status-${o.status}`}>
                          {o.status === 'pending_payment' && 'Chờ CK'}
                          {o.status === 'paid_pending_activation' && 'Đã thu • Đang xử lý'}
                          {o.status === 'activated' && 'Đã kích hoạt'}
                          {o.status === 'failed' && 'Lỗi'}
                          {o.status === 'cancelled' && 'Đã hủy'}
                          {o.status === 'expired' && 'Hết hạn TT'}
                        </span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="mitm-mini-btn"
                            onClick={() => {
                              setOrderToOpen(o.orderCode);
                              setAuthModal('');
                            }}
                          >
                            {o.status === 'activated' ? 'Chi tiết đơn' : 'Xem đơn'}
                          </button>
                          <button
                            type="button"
                            className="mitm-mini-btn"
                            style={{ borderColor: 'var(--border-gold)', color: 'var(--gold-strong)' }}
                            onClick={() => {
                              setRenewPreset({
                                username: o.username,
                                packageId: o.packageId === 'trial' ? '3_month' : o.packageId,
                                os: o.os || 'ios',
                                mitmApps: o.mitmApps?.length ? o.mitmApps : ['locket'],
                                contact: o.contact || '',
                                ts: Date.now(),
                              });
                              setAuthModal('');
                            }}
                          >
                            Gia hạn
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

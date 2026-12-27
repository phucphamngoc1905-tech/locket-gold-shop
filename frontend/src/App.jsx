import { useEffect, useRef, useState } from 'react';
import { Heart, LogOut, Phone, Store, User, X } from 'lucide-react';
import Storefront from './components/Storefront';
import AdminDashboard from './components/AdminDashboard';
import { api, formatVnd } from './api';

export default function App() {
  const [page, setPage] = useState(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'shop'
  );
  const [shopInfo, setShopInfo] = useState({ shopName: 'Locket Gold Store', supportZalo: '' });
  const [authConfig, setAuthConfig] = useState({
    googleEnabled: false,
    googleClientId: '',
    smsEnabled: false,
  });

  const [token, setToken] = useState(() => localStorage.getItem('lg_user_token') || '');
  const [user, setUser] = useState(null);
  const [myOrders, setMyOrders] = useState([]);

  const [authModal, setAuthModal] = useState(''); // 'login' | 'register' | 'phone' | 'orders' | ''
  const [nameInput, setNameInput] = useState('');
  const [idInput, setIdInput] = useState('');
  const [pwInput, setPwInput] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSuccess, setAuthSuccess] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const googleBtnRef = useRef(null);

  useEffect(() => {
    api.getShopInfo().then(setShopInfo).catch(() => {});
    api.getAuthConfig().then(setAuthConfig).catch(() => {});

    const onPop = () => {
      setPage(window.location.pathname.startsWith('/admin') ? 'admin' : 'shop');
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

  useEffect(() => {
    if (
      (authModal === 'login' || authModal === 'register') &&
      authConfig.googleEnabled &&
      authConfig.googleClientId &&
      window.google?.accounts?.id &&
      googleBtnRef.current
    ) {
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: authConfig.googleClientId,
        callback: async (response) => {
          setAuthError('');
          setAuthBusy(true);
          try {
            const data = await api.googleLogin(response.credential);
            localStorage.setItem('lg_user_token', data.token);
            setToken(data.token);
            setUser(data.user);
            setAuthModal('');
          } catch (err) {
            setAuthError(err.message);
          } finally {
            setAuthBusy(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'filled_black',
        size: 'large',
        width: 380,
        shape: 'pill',
        text: 'continue_with',
      });
    }
  }, [authModal, authConfig.googleEnabled, authConfig.googleClientId]);

  function navigate(target) {
    const path = target === 'admin' ? '/admin' : '/';
    window.history.pushState({}, '', path);
    setPage(target);
  }

  function openAuth(mode) {
    setAuthError('');
    setAuthSuccess('');
    setOtpSent(false);
    setOtpInput('');
    setAuthModal(mode);
  }

  function handleLogout() {
    localStorage.removeItem('lg_user_token');
    setToken('');
    setUser(null);
    setMyOrders([]);
    setAuthModal('');
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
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

  async function handleSendOtp() {
    setAuthError('');
    setAuthSuccess('');
    setAuthBusy(true);
    try {
      const data = await api.sendPhoneOtp(phoneInput);
      setOtpSent(true);
      setAuthSuccess(data.message || 'Đã gửi mã OTP!');
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setAuthError('');
    setAuthSuccess('');
    setAuthBusy(true);
    try {
      const data = await api.verifyPhoneOtp({
        phone: phoneInput,
        otp: otpInput,
        name: nameInput,
      });
      localStorage.setItem('lg_user_token', data.token);
      setToken(data.token);
      setUser(data.user);
      setAuthModal('');
      setPhoneInput('');
      setOtpInput('');
      setNameInput('');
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
            {shopInfo.supportZalo && (
              <a href={shopInfo.supportZalo} target="_blank" rel="noreferrer" className="btn">
                Hỗ trợ
              </a>
            )}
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
            ) : (
              <button className="btn btn-gold" onClick={() => navigate('shop')}>
                <Store size={14} /> Trang bán hàng
              </button>
            )}
          </div>
        </header>
      </div>

      <main>
        {page === 'admin' ? (
          <AdminDashboard />
        ) : (
          <Storefront
            authToken={token}
            authUser={user}
            onRequireAuth={(mode = 'login') => openAuth(mode)}
          />
        )}
      </main>

      {(authModal === 'login' || authModal === 'register' || authModal === 'phone') && (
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
                {authModal === 'phone' && 'Xác thực Số điện thoại (OTP)'}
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
              <button
                type="button"
                className={`mitm-mini-btn ${authModal === 'phone' ? 'btn-gold' : ''}`}
                style={{ flex: 1, padding: '8px 10px' }}
                onClick={() => openAuth('phone')}
              >
                Xác thực SĐT
              </button>
            </div>

            {authError && <div className="alert alert-error">{authError}</div>}
            {authSuccess && <div className="alert alert-success">{authSuccess}</div>}

            {(authModal === 'login' || authModal === 'register') && (
              <>
                <div style={{ marginBottom: 12 }}>
                  {authConfig.googleEnabled ? (
                    <div ref={googleBtnRef} style={{ display: 'flex', justifyContent: 'center' }} />
                  ) : (
                    <button
                      type="button"
                      className="btn"
                      style={{ width: '100%' }}
                      onClick={() =>
                        setAuthError(
                          'Chưa cấu hình Google Client ID (vào /admin -> Cài đặt VietQR để dán Google Client ID).'
                        )
                      }
                    >
                      <span style={{ fontWeight: 800 }}>G</span> Đăng nhập bằng Google
                    </button>
                  )}
                </div>

                <div
                  style={{
                    textAlign: 'center',
                    fontSize: 12,
                    color: 'var(--muted)',
                    margin: '10px 0 12px',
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
                    <label>Mật khẩu (tối thiểu 6 ký tự)</label>
                    <input
                      type="password"
                      className="input"
                      required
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

            {authModal === 'phone' && (
              <form onSubmit={handleVerifyOtp}>
                <div className="field">
                  <label>Tên hiển thị (nếu lần đầu đăng nhập)</label>
                  <input
                    className="input"
                    placeholder="VD: Minh Anh"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Số điện thoại Việt Nam *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      required
                      placeholder="09xx xxx xxx"
                      value={phoneInput}
                      onChange={(e) => setPhoneInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn btn-gold"
                      style={{ whiteSpace: 'nowrap' }}
                      disabled={authBusy || !phoneInput.trim()}
                      onClick={handleSendOtp}
                    >
                      <Phone size={14} /> {otpSent ? 'Gửi lại' : 'Gửi OTP'}
                    </button>
                  </div>
                </div>

                {otpSent && (
                  <>
                    <div className="field">
                      <label>Mã OTP (6 số) *</label>
                      <input
                        className="input mono"
                        required
                        maxLength={6}
                        placeholder="123456"
                        value={otpInput}
                        onChange={(e) => setOtpInput(e.target.value)}
                      />
                    </div>
                    <button
                      type="submit"
                      className="btn btn-gold"
                      style={{ width: '100%' }}
                      disabled={authBusy}
                    >
                      {authBusy ? 'Đang xác thực...' : 'Xác thực OTP & Đăng nhập'}
                    </button>
                  </>
                )}
              </form>
            )}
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
              <div className="info-list" style={{ maxHeight: 360, overflowY: 'auto' }}>
                {myOrders.map((o) => (
                  <div key={o.orderCode} className="info-row">
                    <div>
                      <strong>#{o.orderCode}</strong> • @{o.username}
                      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {o.packageName} ({formatVnd(o.amount)})
                      </div>
                    </div>
                    <span className={`status-badge status-${o.status}`}>
                      {o.status === 'pending_payment' && 'Chờ CK'}
                      {o.status === 'activated' && 'Đã kích hoạt'}
                      {o.status === 'failed' && 'Lỗi'}
                      {o.status === 'cancelled' && 'Đã hủy'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

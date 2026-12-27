import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { api, formatVnd } from '../api';

function extractLinks(result) {
  if (!result || typeof result !== 'object') return [];
  const candidates = [
    { key: 'ios_url', label: 'Link cài đặt DNS (iOS)' },
    { key: 'mobileconfig_url', label: 'Tải hồ sơ .mobileconfig (iOS)' },
    { key: 'direct_mobileconfig_url', label: 'Tải trực tiếp .mobileconfig' },
    { key: 'android_url', label: 'Link tải app Android (.apk)' },
    { key: 'download_url', label: 'Link tải về' },
    { key: 'url', label: 'Link kích hoạt' },
  ];
  const found = [];
  for (const item of candidates) {
    const val = result[item.key] || result?.data?.[item.key];
    if (typeof val === 'string' && val.startsWith('http')) {
      found.push({ label: item.label, url: val });
    }
  }
  return found;
}

export default function Storefront() {
  const [packages, setPackages] = useState([]);
  const [selectedId, setSelectedId] = useState('3_month');
  const [locketInput, setLocketInput] = useState('');
  const [os, setOs] = useState('ios');
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');

  const [loadingPkgs, setLoadingPkgs] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [lookupCode, setLookupCode] = useState('');

  useEffect(() => {
    api
      .getPackages()
      .then((data) => {
        const list = data.packages || [];
        setPackages(list);
        if (list.length > 0 && !list.some((p) => p.packageId === selectedId)) {
          setSelectedId(list[0].packageId);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoadingPkgs(false));
  }, []);

  useEffect(() => {
    if (!order || order.status !== 'pending_payment') return undefined;
    const timer = setInterval(async () => {
      try {
        const data = await api.getOrder(order.orderCode);
        if (data.order) {
          setOrder(data.order);
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời khi polling
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [order?.orderCode, order?.status]);

  const selectedPkg = packages.find((p) => p.packageId === selectedId);

  function copyText(key, value) {
    navigator.clipboard.writeText(String(value || ''));
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await api.createOrder({
        locketInput,
        packageId: selectedId,
        os,
        contact,
        note,
      });
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLookup(e) {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setError('');
    try {
      const data = await api.getOrder(lookupCode.trim());
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    }
  }

  async function refreshOrder() {
    if (!order) return;
    try {
      const data = await api.getOrder(order.orderCode);
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    }
  }

  const activationLinks = order ? extractLinks(order.activationResult) : [];

  return (
    <div className="container">
      <section className="hero">
        <div className="hero-pill">
          <Sparkles size={15} /> Kích hoạt Locket Gold nhanh chóng • Hỗ trợ iOS & Android
        </div>
        <h1>
          Nâng cấp <span style={{ color: 'var(--gold-strong)' }}>Locket Gold</span> trong 1 phút
        </h1>
        <p>
          Chọn gói phù hợp, nhập username hoặc link trang cá nhân Locket và quét mã VietQR để thanh
          toán. Hệ thống sẽ kích hoạt ngay sau khi xác nhận giao dịch.
        </p>

        <form
          onSubmit={handleLookup}
          style={{
            marginTop: 20,
            display: 'inline-flex',
            gap: 8,
            maxWidth: 400,
            width: '100%',
          }}
        >
          <input
            className="input"
            placeholder="Tra cứu mã đơn (VD: LG1A2B3C)..."
            value={lookupCode}
            onChange={(e) => setLookupCode(e.target.value)}
          />
          <button type="submit" className="btn">
            <Search size={16} /> Tra cứu
          </button>
        </form>
      </section>

      <div className="layout-grid">
        <div className="card">
          <h2 className="section-title">
            <Crown size={18} color="#ffcb2b" /> 1. Chọn gói Locket Gold
          </h2>

          {loadingPkgs ? (
            <p style={{ color: 'var(--muted)' }}>Đang tải danh sách gói...</p>
          ) : (
            <div className="packages-grid">
              {packages.map((pkg) => {
                const isActive = pkg.packageId === selectedId;
                return (
                  <button
                    key={pkg.packageId}
                    type="button"
                    className={`pkg-card ${isActive ? 'active' : ''}`}
                    onClick={() => setSelectedId(pkg.packageId)}
                  >
                    {pkg.badge && <span className="pkg-badge">{pkg.badge}</span>}
                    <div className="pkg-name">{pkg.name}</div>
                    <div className="pkg-price-row">
                      <span className="pkg-price">
                        {pkg.price === 0 ? 'Miễn phí' : formatVnd(pkg.price)}
                      </span>
                      {pkg.originalPrice > pkg.price && (
                        <span className="pkg-original">{formatVnd(pkg.originalPrice)}</span>
                      )}
                    </div>
                    <ul className="pkg-features">
                      {(pkg.features || []).map((f, idx) => (
                        <li key={idx}>• {f}</li>
                      ))}
                    </ul>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="card">
          {!order ? (
            <form onSubmit={handleSubmit}>
              <h2 className="section-title">
                <Smartphone size={18} color="#ffcb2b" /> 2. Thông tin kích hoạt
              </h2>

              {error && <div className="alert alert-error">{error}</div>}

              <div className="field">
                <label>Link hoặc Username Locket *</label>
                <input
                  className="input"
                  required
                  placeholder="https://locket.cam/username hoặc username"
                  value={locketInput}
                  onChange={(e) => setLocketInput(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Thiết bị bạn đang dùng *</label>
                <div className="os-toggle">
                  <button
                    type="button"
                    className={`os-btn ${os === 'ios' ? 'active' : ''}`}
                    onClick={() => setOs('ios')}
                  >
                    iOS (iPhone / iPad)
                  </button>
                  <button
                    type="button"
                    className={`os-btn ${os === 'android' ? 'active' : ''}`}
                    onClick={() => setOs('android')}
                  >
                    Android (.apk)
                  </button>
                </div>
              </div>

              <div className="field">
                <label>Số Zalo / SĐT liên hệ (để hỗ trợ khi cần)</label>
                <input
                  className="input"
                  placeholder="VD: 09xx xxx xxx"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Ghi chú (tùy chọn)</label>
                <input
                  className="input"
                  placeholder="Ví dụ: Nhờ hỗ trợ cài giúp..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </div>

              {selectedPkg && (
                <div className="info-row" style={{ marginBottom: 14 }}>
                  <span style={{ color: 'var(--muted)' }}>Gói đã chọn: {selectedPkg.name}</span>
                  <strong style={{ color: 'var(--gold-strong)', fontSize: 16 }}>
                    {selectedPkg.price === 0 ? '0 đ' : formatVnd(selectedPkg.price)}
                  </strong>
                </div>
              )}

              <button
                type="submit"
                className="btn btn-gold"
                style={{ width: '100%', padding: '13px 16px', fontSize: 15 }}
                disabled={submitting || !selectedPkg}
              >
                {submitting ? (
                  <>
                    <Loader2 size={17} /> Đang tạo đơn...
                  </>
                ) : (
                  <>
                    <QrCode size={17} /> Tạo đơn & Hiện mã QR thanh toán
                  </>
                )}
              </button>
            </form>
          ) : (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 14,
                }}
              >
                <h2 className="section-title" style={{ margin: 0 }}>
                  Đơn hàng #{order.orderCode}
                </h2>
                <span className={`status-badge status-${order.status}`}>
                  {order.status === 'pending_payment' && 'Chờ thanh toán'}
                  {order.status === 'activated' && 'Đã kích hoạt'}
                  {order.status === 'failed' && 'Kích hoạt lỗi'}
                  {order.status === 'cancelled' && 'Đã hủy'}
                </span>
              </div>

              {error && <div className="alert alert-error">{error}</div>}

              {order.status === 'pending_payment' && (
                <>
                  {order.amount > 0 && order.payment?.qrUrl ? (
                    <div className="qr-box">
                      <img src={order.payment.qrUrl} alt="Mã VietQR thanh toán" />
                      <div style={{ fontSize: 13, fontWeight: 600 }}>
                        Quét mã VietQR bằng app ngân hàng bất kỳ
                      </div>
                    </div>
                  ) : (
                    <div className="alert alert-success">
                      Đơn dùng thử 0đ đã được ghi nhận! Chờ quản trị viên duyệt kích hoạt trong giây
                      lát.
                    </div>
                  )}

                  <div className="info-list">
                    <div className="info-row">
                      <span>Username Locket</span>
                      <strong>@{order.username}</strong>
                    </div>
                    <div className="info-row">
                      <span>Gói</span>
                      <strong>{order.packageName}</strong>
                    </div>
                    {order.amount > 0 && (
                      <>
                        <div className="info-row">
                          <span>Ngân hàng / STK</span>
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '5px 10px', fontSize: 12.5 }}
                            onClick={() => copyText('acc', order.payment?.bankAccount)}
                          >
                            {order.payment?.bankId} • {order.payment?.bankAccount}{' '}
                            {copiedKey === 'acc' ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                        <div className="info-row">
                          <span>Số tiền</span>
                          <strong style={{ color: 'var(--gold-strong)' }}>
                            {formatVnd(order.amount)}
                          </strong>
                        </div>
                        <div className="info-row">
                          <span>Mã chuyển khoản riêng (Nội dung CK)</span>
                          <button
                            type="button"
                            className="btn btn-gold"
                            style={{ padding: '5px 10px', fontSize: 12.5 }}
                            onClick={() => copyText('code', order.payment?.transferContent || order.orderCode)}
                          >
                            {order.payment?.transferContent || order.orderCode}{' '}
                            {copiedKey === 'code' ? <Check size={14} /> : <Copy size={14} />}
                          </button>
                        </div>
                      </>
                    )}
                  </div>

                  <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '0 0 12px' }}>
                    Trang tự động cập nhật trạng thái mỗi 4 giây sau khi bạn chuyển khoản.
                  </p>
                </>
              )}

              {order.status === 'activated' && (
                <div>
                  <div className="alert alert-success">
                    <ShieldCheck size={16} style={{ verticalAlign: 'text-bottom' }} /> Đã kích hoạt
                    thành công Locket Gold cho <strong>@{order.username}</strong>!
                  </div>

                  {activationLinks.length > 0 ? (
                    <div className="info-list">
                      {activationLinks.map((item, idx) => (
                        <a
                          key={idx}
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="btn btn-gold"
                          style={{ justifyContent: 'space-between' }}
                        >
                          <span>{item.label}</span>
                          <ExternalLink size={16} />
                        </a>
                      ))}
                    </div>
                  ) : (
                    <div className="code-block">
                      {JSON.stringify(order.activationResult, null, 2)}
                    </div>
                  )}
                </div>
              )}

              {order.status === 'failed' && (
                <div className="alert alert-error">
                  Kích hoạt gặp lỗi: {order.activationError || 'Vui lòng liên hệ hỗ trợ.'}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
                <button type="button" className="btn" style={{ flex: 1 }} onClick={refreshOrder}>
                  <RefreshCw size={15} /> Kiểm tra lại
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ flex: 1 }}
                  onClick={() => {
                    setOrder(null);
                    setError('');
                  }}
                >
                  Đặt đơn mới
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

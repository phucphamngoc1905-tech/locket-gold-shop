import { useEffect, useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Heart,
  Loader2,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Wifi,
  X,
} from 'lucide-react';
import { api, formatVnd, getWarrantyInfo } from '../api';

const SETUP_STEPS_IOS = [
  'Mở link tải hồ sơ DNS (.mobileconfig) bằng trình duyệt Safari (không dùng Chrome/Zalo).',
  'Khi iPhone hiện "Đã tải về hồ sơ", nhấn Cho phép.',
  'Vào Cài đặt → Đã tải về hồ sơ (hoặc VPN & Quản lý thiết bị) → chọn hồ sơ Locket Gold.',
  'Nhấn Cài đặt ở góc trên bên phải và nhập mật khẩu khóa máy (nếu hỏi).',
  'Đóng hẳn app Locket rồi mở lại để nhận vương miện Gold & đầy đủ tính năng!',
];

const SETUP_STEPS_ANDROID = [
  'Nhấn nút tải file ứng dụng Locket Gold (.apk) ở trên.',
  'Khi điện thoại hỏi, bật "Cho phép cài đặt từ nguồn không xác định".',
  'Gỡ bản Locket gốc (nếu báo xung đột chữ ký), sau đó cài đặt file .apk vừa tải.',
  'Mở app Locket Gold và đăng nhập đúng tài khoản @username của bạn.',
];

const MITM_APPS = [
  { id: 'locket', label: '💛 Locket Gold (mặc định)', locked: true },
  { id: 'youtube', label: '▶️ YouTube Premium' },
  { id: 'spotify', label: '🎵 Spotify Premium' },
  { id: 'soundcloud', label: '☁️ SoundCloud Go+' },
  { id: 'duolingo', label: '🦉 Duolingo Super' },
  { id: 'alight_motion', label: '🎬 Alight Motion Pro' },
  { id: 'picsart', label: '🎨 PicsArt Gold' },
  { id: 'truecaller', label: '📞 Truecaller Pro' },
  { id: 'wink', label: '✨ Wink VIP' },
];

const PLAYGROUND_TABS = {
  frames: {
    label: 'Khung Widget',
    title: '52+ Khung Widget Màn Hình Chính',
    desc: 'Tùy biến khung ảnh Locket trên màn hình chính iPhone theo phong cách Sanrio, Film, hoặc viền Gold sang trọng.',
    presets: [
      { name: 'Viền Vàng Gold', bg: 'linear-gradient(135deg, #2b2210, #161412)', caption: '✨ Locket Gold VIP' },
      { name: 'Kitty & Kuromi', bg: 'linear-gradient(135deg, #3a1829, #1b1218)', caption: '🎀 Cute Sanrio Frame' },
      { name: 'Cinnamoroll Sky', bg: 'linear-gradient(135deg, #102a3c, #111822)', caption: '☁️ Cinnamoroll Blue' },
      { name: 'Spotify Player', bg: 'linear-gradient(135deg, #0d2b1d, #111613)', caption: '🎵 Now Playing • 2:14' },
    ],
  },
  captions: {
    label: '46+ Mẫu Caption',
    title: 'Caption Động & Sticker AI Độc Quyền',
    desc: 'Gắn caption nhạc, thời tiết, hóa đơn tình yêu, hoặc chữ nghệ thuật nổi bật ngay trên ảnh Locket.',
    presets: [
      { name: 'Hoa Anh Đào', bg: 'linear-gradient(135deg, #381924, #171214)', caption: '🌸 Mùa xuân này cùng em' },
      { name: 'Hóa Đơn Tình Yêu', bg: 'linear-gradient(135deg, #24211c, #141311)', caption: '🧾 LOVE RECEIPT • 100%' },
      { name: 'Tuyết Rơi', bg: 'linear-gradient(135deg, #162436, #101318)', caption: '❄️ Winter vibes 2026' },
      { name: 'Đêm Sài Gòn', bg: 'linear-gradient(135deg, #261b0e, #12100e)', caption: '🌙 Late night drive' },
    ],
  },
  photobooth: {
    label: 'Photobooth 4-Cut',
    title: '43+ Khung Photobooth Hàn Quốc',
    desc: 'Ghép 4 ảnh liên tiếp chuẩn Photoism / Life4Cuts ngay trong camera Locket không cần app thứ ba.',
    presets: [
      { name: 'Kodak 400 Đen', bg: 'linear-gradient(135deg, #1f1f1f, #0d0d0d)', caption: '📸 KODAK 400 • 4-CUT' },
      { name: 'Kuromi Dâu', bg: 'linear-gradient(135deg, #3b172c, #161016)', caption: '🍓 KUROMI 4-CUT' },
      { name: 'Minimal White', bg: 'linear-gradient(135deg, #2b2926, #171614)', caption: '🎞️ STUDIO STRIP' },
      { name: 'Pastel Mint', bg: 'linear-gradient(135deg, #12312a, #101816)', caption: '🌿 FRESH 4-CUT' },
    ],
  },
  film: {
    label: 'Màu Film DazzCam',
    title: '18 Màu Film & 86+ Bộ Lọc Sắc Thái',
    desc: 'Chụp trực tiếp trên camera Locket với màu film CC Kodak Gold, Fuji cổ điển, không cần chỉnh sửa.',
    presets: [
      { name: 'CC Kodak Gold', bg: 'linear-gradient(135deg, #3d2a12, #18130d)', caption: '🎞️ CC Kodak Gold 200' },
      { name: 'FQS R Fuji', bg: 'linear-gradient(135deg, #133029, #0e1614)', caption: '📷 Fuji Classic Green' },
      { name: 'Tây Trong Trẻo', bg: 'linear-gradient(135deg, #1d2838, #11151b)', caption: '✨ Clean Daylight' },
      { name: 'Hồng Hoàng Hôn', bg: 'linear-gradient(135deg, #3a1f2d, #181115)', caption: '🌅 Sunset Pink Film' },
    ],
  },
};

const FAQ_ITEMS = [
  {
    q: 'Nâng cấp có cần cung cấp mật khẩu Locket hay iCloud không?',
    a: 'Hoàn toàn không. Bạn chỉ cần nhập username hoặc link trang cá nhân Locket (locket.cam/username), không cần mật khẩu Locket hay iCloud.',
  },
  {
    q: 'Cài đặt DNS trên iOS có chạy VPN ngầm gây hao pin không?',
    a: 'Không. Hồ sơ .mobileconfig sử dụng chuẩn DNS-over-HTTPS của Apple, không chạy VPN ngầm nên 0% hao pin và không làm chậm mạng.',
  },
  {
    q: 'Khi chọn iOS, tôi có thể nâng cấp thêm app khác cùng lúc không?',
    a: 'Có. Ở bước chọn hệ điều hành iOS, bạn có thể tick chọn thêm các ứng dụng MITM như YouTube Premium, Spotify Premium, SoundCloud Go+, Duolingo Super, PicsArt Gold, Wink VIP... trong cùng hồ sơ cấu hình.',
  },
  {
    q: 'Thanh toán xong bao lâu thì được kích hoạt?',
    a: 'Mỗi đơn hàng có mã chuyển khoản VietQR riêng (LGxxxxxx). Ngay sau khi xác nhận chuyển khoản, hệ thống sẽ đẩy đơn kích hoạt và trả link cài đặt trực tiếp trên màn hình.',
  },
  {
    q: 'Đổi sang iPhone mới hoặc cập nhật iOS có mất Locket Gold không?',
    a: 'Không mất. Bạn có thể dùng mã đơn hàng để tra cứu lại hồ sơ hoặc liên hệ hỗ trợ để tải lại cấu hình miễn phí trong thời hạn gói.',
  },
];

function extractLinks(order) {
  const isAndroidOrder = String(order?.os || '').toLowerCase() === 'android';
  const requestedPlatform = isAndroidOrder ? 'Android' : 'iOS';
  const serverLinks = Array.isArray(order?.activationLinks)
    ? order.activationLinks
      .filter((link) => link?.platform === requestedPlatform && typeof link.url === 'string')
      .map(({ label, url }) => ({ label, url }))
    : [];
  if (serverLinks.length) return serverLinks;

  const result = order?.activationResult;
  if (!result || typeof result !== 'object') return [];
  const src = result?.data && typeof result.data === 'object' ? { ...result, ...result.data } : result;

  const candidates = isAndroidOrder
    ? [
        { key: 'android_url', label: 'Link tải app Android (.apk)' },
        { key: 'download_url', label: 'Link tải app Android (.apk)' },
      ]
    : [
        { key: 'ios_url', label: 'Link cài đặt DNS (iOS)' },
        { key: 'mobileconfig_url', label: 'Tải hồ sơ .mobileconfig (iOS)' },
        { key: 'direct_mobileconfig_url', label: 'Tải trực tiếp .mobileconfig (iOS)' },
      ];

  const seen = new Set();
  const found = [];
  for (const item of candidates) {
    const val = src[item.key];
    if (typeof val === 'string' && val.startsWith('http') && !seen.has(val)) {
      seen.add(val);
      found.push({ label: item.label, url: val });
    }
  }

  // Fallback nếu API trả về short_code / android_short_code
  if (!isAndroidOrder && typeof src.short_code === 'string' && src.short_code) {
    const url = `https://dnss.is-not-a.dev/${src.short_code}`;
    if (!seen.has(url)) {
      seen.add(url);
      found.push({ label: 'Link ngắn cài đặt DNS (iOS)', url });
    }
  }
  if (isAndroidOrder && typeof src.android_short_code === 'string' && src.android_short_code) {
    const url = `https://dnss.is-not-a.dev/${src.android_short_code}`;
    if (!seen.has(url)) {
      seen.add(url);
      found.push({ label: 'Link ngắn tải Android (.apk)', url });
    }
  }

  // Fallback quét URL chỉ khi key hoặc phần mở rộng khớp hệ điều hành của đơn.
  if (found.length === 0) {
    for (const [k, v] of Object.entries(src)) {
      const key = k.toLowerCase();
      const platformMatch = isAndroidOrder
        ? (/android|apk/.test(key) || /\.apk(?:$|[?#])/i.test(v))
        : (/ios|iphone|apple|mobileconfig|dns/.test(key) || /\.mobileconfig(?:$|[?#])/i.test(v));
      if (typeof v === 'string' && v.startsWith('http') && platformMatch && !seen.has(v)) {
        seen.add(v);
        found.push({ label: isAndroidOrder ? `Link tải Android (${k})` : `Link hồ sơ iOS (${k})`, url: v });
      }
    }
  }

  return found;
}

function parseLocketPreview(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.includes('locket.cam')) {
    try {
      const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
      return (url.pathname.split('/').filter(Boolean)[0] || '').replace(/^@/, '');
    } catch {
      // ignore
    }
  }
  return s.replace(/^@/, '').split(/[/?#\s]/)[0];
}

export default function Storefront({
  authToken = '',
  authUser = null,
  supportZalo = '',
  warrantyNote = '',
  orderToOpen = '',
  onClearOrderToOpen,
  renewPreset = null,
  onClearRenewPreset,
  onRequireAuth,
}) {
  const [packages, setPackages] = useState([]);
  const [selectedId, setSelectedId] = useState('3_month');
  const [locketInput, setLocketInput] = useState('');
  const [locketProfile, setLocketProfile] = useState(null);
  const [checkingProfile, setCheckingProfile] = useState(false);
  const [os, setOs] = useState('ios');
  const [mitmApps, setMitmApps] = useState(['locket']);
  const [contact, setContact] = useState('');
  const [note, setNote] = useState('');

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState('');

  const [activeTab, setActiveTab] = useState('frames');
  const [activePresetIdx, setActivePresetIdx] = useState(0);
  const [openFaq, setOpenFaq] = useState(0);
  const [showPolicy, setShowPolicy] = useState(false);

  const [loadingPkgs, setLoadingPkgs] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState(null);
  const [copiedKey, setCopiedKey] = useState('');
  const [lookupCode, setLookupCode] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [checkedSteps, setCheckedSteps] = useState({});
  const [countdownText, setCountdownText] = useState('');
  const [packageEligibility, setPackageEligibility] = useState(null);
  const normalizedLocketUsername = parseLocketPreview(locketInput).trim().toLowerCase();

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
    if (!authToken || !/^[a-z0-9._]{2,40}$/.test(normalizedLocketUsername)) {
      setPackageEligibility(null);
      return undefined;
    }

    let cancelled = false;
    setPackageEligibility(null);
    const timer = setTimeout(async () => {
      try {
        const data = await api.getOrderEligibility(normalizedLocketUsername, authToken);
        if (!cancelled) setPackageEligibility(data.eligibility || null);
      } catch {
        if (!cancelled) setPackageEligibility(null);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [authToken, normalizedLocketUsername]);

  // Reset mã giảm giá khi đổi gói
  useEffect(() => {
    setAppliedCoupon(null);
    setCouponError('');
  }, [selectedId]);

  // Tự động mở lại đơn hàng khi quay về từ bước thanh toán (?order=LGxxxxxx)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const codeFromUrl = params.get('order');
    if (!codeFromUrl) return;
    setLookupCode(codeFromUrl);
    api
      .getOrder(codeFromUrl.trim(), authToken)
      .then((data) => {
        if (data.order) {
          setOrder(data.order);
          setTimeout(() => {
            document.getElementById('order')?.scrollIntoView({ behavior: 'smooth' });
          }, 150);
        }
      })
      .catch((err) => setLookupError(err.message));
  }, []);

  // Mở đơn hàng từ modal "Đơn hàng của tôi"
  useEffect(() => {
    if (!orderToOpen) return;
    api
      .getOrder(orderToOpen, authToken)
      .then((data) => {
        if (data.order) {
          setOrder(data.order);
          setCheckedSteps({});
          setTimeout(() => {
            document.getElementById('order')?.scrollIntoView({ behavior: 'smooth' });
          }, 120);
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => onClearOrderToOpen?.());
  }, [orderToOpen]);

  // Gia hạn 1-click từ modal "Đơn hàng của tôi"
  useEffect(() => {
    if (!renewPreset) return;
    setOrder(null);
    setError('');
    setLocketInput(renewPreset.username || '');
    if (renewPreset.packageId) setSelectedId(renewPreset.packageId);
    setOs(renewPreset.os === 'android' ? 'android' : 'ios');
    setMitmApps(renewPreset.mitmApps?.length ? renewPreset.mitmApps : ['locket']);
    if (renewPreset.contact) setContact(renewPreset.contact);
    setTimeout(() => {
      document.getElementById('order')?.scrollIntoView({ behavior: 'smooth' });
    }, 120);
    onClearRenewPreset?.();
  }, [renewPreset]);

  useEffect(() => {
    if (!order || order.status !== 'pending_payment') return undefined;
    const timer = setInterval(async () => {
      try {
        const data = await api.getOrder(order.orderCode, authToken);
        if (data.order) {
          setOrder(data.order);
        }
      } catch {
        // Ignore transient polling errors
      }
    }, 4000);
    return () => clearInterval(timer);
  }, [order?.orderCode, order?.status, authToken]);

  // Đếm ngược hạn thanh toán cho đơn chờ CK
  useEffect(() => {
    if (!order || order.status !== 'pending_payment' || !order.paymentExpiresAt) {
      setCountdownText('');
      return undefined;
    }
    const update = () => {
      const diffMs = new Date(order.paymentExpiresAt).getTime() - Date.now();
      if (diffMs <= 0) {
        setCountdownText('00:00');
        return;
      }
      const totalSec = Math.floor(diffMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      setCountdownText(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [order?.orderCode, order?.status, order?.paymentExpiresAt]);

  const selectedPkg = packages.find((p) => p.packageId === selectedId);
  const currentPackageEligibility =
    packageEligibility?.username === normalizedLocketUsername ? packageEligibility : null;

  function getPackageRestriction(pkg) {
    if (!currentPackageEligibility || !pkg) return '';
    if (currentPackageEligibility.lifetimeOrder && Number(pkg.days || 0) > 0) {
      return 'Tài khoản Locket này đã có gói vĩnh viễn nên không thể đăng ký gói có thời hạn.';
    }
    if (
      Number(pkg.days || 0) > 0 &&
      Number(currentPackageEligibility.maxActiveDays || 0) > Number(pkg.days)
    ) {
      return `Tài khoản Locket này đang có gói ${currentPackageEligibility.maxActiveDays} ngày nên không thể đăng ký gói có thời hạn ngắn hơn.`;
    }
    if (pkg.packageId === 'trial' && currentPackageEligibility.trialUsed) {
      return 'Mỗi tài khoản Locket chỉ được đăng ký gói dùng thử một lần.';
    }
    return '';
  }

  const selectedPackageRestriction = getPackageRestriction(selectedPkg);
  const currentPlayground = PLAYGROUND_TABS[activeTab];
  const currentPreset =
    currentPlayground.presets[activePresetIdx] || currentPlayground.presets[0];

  function toggleMitmApp(appId) {
    if (appId === 'locket') return;
    setMitmApps((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  }

  function copyText(key, value) {
    navigator.clipboard.writeText(String(value || ''));
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  }

  useEffect(() => {
    const trimmed = locketInput.trim();
    if (!trimmed || trimmed.length < 2) {
      setLocketProfile(null);
      return undefined;
    }
    const timer = setTimeout(async () => {
      setCheckingProfile(true);
      try {
        const res = await api.checkLocketProfile(trimmed);
        setLocketProfile(res);
      } catch {
        setLocketProfile(null);
      } finally {
        setCheckingProfile(false);
      }
    }, 550);
    return () => clearTimeout(timer);
  }, [locketInput]);

  async function handleCheckProfile() {
    if (!locketInput.trim()) return;
    setCheckingProfile(true);
    try {
      const res = await api.checkLocketProfile(locketInput.trim());
      setLocketProfile(res);
    } catch {
      setLocketProfile(null);
    } finally {
      setCheckingProfile(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (!authToken || !authUser) {
      setError('Bạn cần đăng nhập hoặc đăng ký tài khoản trước khi cài đặt Locket Gold.');
      onRequireAuth?.('login');
      return;
    }
    if (locketProfile && locketProfile.valid === false) {
      setError(locketProfile.reason || 'Không tìm thấy tài khoản Locket này. Vui lòng kiểm tra lại.');
      return;
    }
    if (selectedPackageRestriction) {
      setError(selectedPackageRestriction);
      return;
    }
    setSubmitting(true);
    try {
      const data = await api.createOrder(
        {
          locketInput,
          packageId: selectedId,
          os,
          mitmApps: os === 'ios' ? mitmApps : [],
          contact,
          note,
          couponCode: appliedCoupon?.code || '',
        },
        authToken
      );
      setOrder(data.order);
      setCheckedSteps({});
      setAppliedCoupon(null);
      setCouponInput('');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApplyCoupon() {
    if (!couponInput.trim() || !selectedPkg) return;
    setCouponBusy(true);
    setCouponError('');
    try {
      const res = await api.validateCoupon(couponInput.trim(), selectedPkg.packageId, os);
      setAppliedCoupon(res);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponError(err.message);
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleLookup(e) {
    e.preventDefault();
    if (!lookupCode.trim()) return;
    setError('');
    setLookupError('');
    try {
      const data = await api.getOrder(lookupCode.trim(), authToken);
      setOrder(data.order);
      document.getElementById('order')?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      setLookupError(err.message);
      setError(err.message);
    }
  }

  async function refreshOrder() {
    if (!order) return;
    try {
      const data = await api.getOrder(order.orderCode, authToken);
      setOrder(data.order);
    } catch (err) {
      setError(err.message);
    }
  }

  const activationLinks = order ? extractLinks(order) : [];
  const parsedPreviewUser = parseLocketPreview(locketInput);

  return (
    <div className="container">
      {/* Asymmetric Hero with live iPhone Locket Widget */}
      <section className="hero-split">
        <div>
          <div className="hero-badge">
            <Crown size={14} /> Locket Gold cho iOS & Android — Chỉ từ 15.000 ₫
          </div>
          <h1>Mở khóa trọn bộ Locket Gold ngay trên màn hình chính</h1>
          <p className="hero-sub">
            46+ mẫu Caption động, 43 khung Photobooth, 52 khung Widget, 18 màu Film DazzCam và
            Vương miện Gold. Cài đặt qua Safari trong 30 giây cho iOS kèm tùy chọn cấu hình thêm
            các app MITM cao cấp.
          </p>

          <div className="hero-ctas">
            <a
              href="#order"
              className="btn btn-gold"
              style={{ padding: '12px 22px', fontSize: 14.5 }}
            >
              <Sparkles size={16} /> Chọn gói Locket Gold
            </a>
            <a href="#features" className="btn" style={{ padding: '12px 22px', fontSize: 14.5 }}>
              Thử khung & caption
            </a>
          </div>

          <div className="trust-strip">
            <span className="trust-item">
              <Check size={15} color="#f5c451" /> Không cần mật khẩu Locket
            </span>
            <span className="trust-item">
              <Check size={15} color="#f5c451" /> Không chạy VPN hao pin
            </span>
            <span className="trust-item">
              <Check size={15} color="#f5c451" /> Mã chuyển khoản riêng từng đơn
            </span>
          </div>

          <form onSubmit={handleLookup} className="lookup-form">
            <input
              className="input"
              placeholder="Tra cứu mã đơn đã đặt (VD: LG1A2B3C)..."
              value={lookupCode}
              onChange={(e) => {
                setLookupCode(e.target.value);
                if (lookupError) setLookupError('');
              }}
            />
            <button type="submit" className="btn">
              <Search size={15} /> Tra cứu
            </button>
          </form>
          {lookupError && (
            <div style={{ marginTop: 8, fontSize: 13, color: '#fca5a5' }}>{lookupError}</div>
          )}
        </div>

        <div className="iphone-frame">
          <div className="iphone-statusbar mono">
            <span>22:14</span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Wifi size={12} /> 5G · 98%
            </span>
          </div>
          <div className="locket-widget" style={{ background: currentPreset.bg }}>
            <div className="widget-top">
              <span className="widget-user">
                <Crown size={13} color="#ffd266" /> @{parsedPreviewUser || 'minhanh'}
              </span>
              <span className="widget-user">
                <Heart size={12} color="#ffd266" fill="#ffd266" /> Gold
              </span>
            </div>

            {activeTab === 'photobooth' ? (
              <div className="photobooth-grid">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="photobooth-cell">
                    <Camera size={20} />
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  alignSelf: 'center',
                  opacity: 0.28,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Camera size={54} />
              </div>
            )}

            <div className="widget-caption">{currentPreset.caption}</div>
          </div>
        </div>
      </section>

      {/* #features Interactive Playground + 2x2 Bento */}
      <section id="features" className="section-block">
        <div className="section-head">
          <h2>Trải nghiệm Khung Widget, Caption động & Photobooth</h2>
          <p>
            Chọn từng nhóm tính năng bên dưới để xem trước giao diện hiển thị trên màn hình chính.
          </p>
        </div>

        <div className="card playground">
          <div>
            <div className="tab-grid">
              {Object.entries(PLAYGROUND_TABS).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  className={`tab-btn ${activeTab === key ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab(key);
                    setActivePresetIdx(0);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <h3 style={{ margin: '0 0 8px', fontSize: 20 }}>{currentPlayground.title}</h3>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 14, lineHeight: 1.6 }}>
              {currentPlayground.desc}
            </p>

            <div className="preset-row">
              {currentPlayground.presets.map((p, idx) => (
                <button
                  key={p.name}
                  type="button"
                  className={`preset-pill ${activePresetIdx === idx ? 'active' : ''}`}
                  onClick={() => setActivePresetIdx(idx)}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="iphone-frame">
            <div className="iphone-statusbar mono">
              <span>22:14</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Wifi size={12} /> 5G · 98%
              </span>
            </div>
            <div className="locket-widget" style={{ background: currentPreset.bg }}>
              <div className="widget-top">
                <span className="widget-user">
                  <Crown size={13} color="#ffd266" /> @{parsedPreviewUser || 'minhanh'}
                </span>
                <span className="widget-user">
                  <Heart size={12} color="#ffd266" fill="#ffd266" /> Gold
                </span>
              </div>
              {activeTab === 'photobooth' ? (
                <div className="photobooth-grid">
                  {[1, 2, 3, 4].map((n) => (
                    <div key={n} className="photobooth-cell">
                      <Camera size={20} />
                    </div>
                  ))}
                </div>
              ) : (
                <div
                  style={{
                    alignSelf: 'center',
                    opacity: 0.28,
                    display: 'grid',
                    placeItems: 'center',
                  }}
                >
                  <Camera size={54} />
                </div>
              )}
              <div className="widget-caption">{currentPreset.caption}</div>
            </div>
          </div>
        </div>

        <div className="bento-grid">
          <div className="card bento-card">
            <h3>18 Màu Film Cổ Điển & 86+ Bộ Lọc Sắc Thái</h3>
            <p>
              Chụp trực tiếp trên camera Locket với các tone màu film CC Kodak Gold, FQS R Fuji,
              Tây Trong Trẻo, Hồng Hoàng Hôn mà không cần app chỉnh sửa.
            </p>
          </div>
          <div className="card bento-card">
            <h3>Huy hiệu Vương miện Gold & 35 Icon App</h3>
            <p>
              Mở khóa huy hiệu vương miện Locket Gold, bộ sưu tập icon Pastel 3D / Gold on Black và
              loại bỏ hoàn toàn giới hạn AI.
            </p>
          </div>
          <div className="card bento-card">
            <span className="status-green">
              <ShieldCheck size={14} /> DNS Apple · 0% hao pin VPN
            </span>
            <h3>DNS riêng chuẩn Apple (.mobileconfig)</h3>
            <p>
              Cài đặt qua Safari chỉ trong 30 giây. Không chạy VPN nền, không làm nóng máy hay giảm
              tốc độ mạng.
            </p>
          </div>
          <div className="card bento-card">
            <h3>Kích hoạt kèm YouTube, Spotify, Wink VIP (iOS)</h3>
            <p>
              Khi nâng cấp cho iOS, bạn có thể chọn thêm tới 9 ứng dụng cấu hình MITM trong cùng 1
              hồ sơ DNS hoàn toàn miễn phí.
            </p>
          </div>
        </div>
      </section>

      {/* #setup 3-Step Guide */}
      <section id="setup" className="section-block">
        <div className="section-head">
          <h2>Kích hoạt trực tiếp trong 3 bước</h2>
          <p>Quy trình rõ ràng, đối soát nhanh bằng mã chuyển khoản riêng.</p>
        </div>

        <div className="steps-grid">
          <div className="card">
            <div className="step-num">Bước 1</div>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Đăng nhập & Chọn gói</h3>
            <div className="step-mini">
              <div className="mono" style={{ color: 'var(--gold-strong)', fontWeight: 600 }}>
                Google / Email hoặc SĐT & mật khẩu
              </div>
              <div style={{ color: 'var(--muted)', marginTop: 4 }}>
                Đảm bảo lưu lịch sử đơn hàng & bảo hành
              </div>
            </div>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>
              Chọn gói 3 tháng, 6 tháng, 1 năm, vĩnh viễn hoặc gói dùng thử miễn phí.
            </p>
          </div>

          <div className="card">
            <div className="step-num">Bước 2</div>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Nhập Username & App MITM</h3>
            <div className="step-mini">
              <div className="mono" style={{ color: '#e5e5e5' }}>
                locket.cam/username
              </div>
              <div style={{ color: 'var(--gold-strong)', marginTop: 4 }}>
                + Chọn ứng dụng MITM (nếu dùng iOS)
              </div>
            </div>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>
              Không cần mật khẩu. Quét mã VietQR kèm mã chuyển khoản riêng cho từng đơn.
            </p>
          </div>

          <div className="card">
            <div className="step-num">Bước 3</div>
            <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>Cài đặt & Sử dụng ngay</h3>
            <div className="step-mini">
              <div style={{ color: '#e5e5e5' }}>Cài đặt → VPN & Quản lý thiết bị</div>
              <div style={{ color: '#4ade80', marginTop: 4 }}>DNS: Locket Gold · Đã bật</div>
            </div>
            <p style={{ margin: 0, color: 'var(--muted)', fontSize: 13.5 }}>
              Nhận link tải hồ sơ .mobileconfig (iOS) hoặc file .apk (Android) ngay trên màn hình.
            </p>
          </div>
        </div>
      </section>

      {/* #order Packages & Form */}
      <section id="order" className="section-block">
        <div className="section-head">
          <h2>Bảng giá & Đặt hàng Locket Gold</h2>
          <p>
            Thanh toán một lần, tiết kiệm hơn 90% so với giá App Store. Chọn gói bên trái để bắt
            đầu.
          </p>
        </div>

        <div className="layout-grid">
          <div className="card">
            <h2 className="section-title">
              <Crown size={18} color="#ffd266" /> 1. Chọn gói Locket Gold
            </h2>

            {loadingPkgs ? (
              <p style={{ color: 'var(--muted)' }}>Đang tải danh sách gói...</p>
            ) : (
              <div className="packages-grid">
                {packages.map((pkg) => {
                  const isActive = pkg.packageId === selectedId;
                  const restriction = getPackageRestriction(pkg);
                  return (
                    <button
                      key={pkg.packageId}
                      type="button"
                      className={`pkg-card ${isActive ? 'active' : ''}`}
                      disabled={Boolean(restriction)}
                      title={restriction}
                      style={restriction ? { opacity: 0.55, cursor: 'not-allowed' } : undefined}
                      onClick={() => {
                        if (!restriction) setSelectedId(pkg.packageId);
                      }}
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
            {currentPackageEligibility?.lifetimeOrder && (
              <div className="alert" style={{ marginTop: 12 }}>
                Tài khoản Locket này đã có gói vĩnh viễn. Các gói có thời hạn ngắn hơn đã bị khóa.
              </div>
            )}
            {currentPackageEligibility?.maxActiveDays > 0 &&
              !currentPackageEligibility?.lifetimeOrder && (
                <div className="alert" style={{ marginTop: 12 }}>
                  Tài khoản Locket này đang có gói {currentPackageEligibility.maxActiveDays} ngày.
                  Bạn có thể chọn gói có thời hạn bằng hoặc dài hơn.
                </div>
              )}
            {currentPackageEligibility?.trialUsed && !currentPackageEligibility?.lifetimeOrder && (
              <div className="alert" style={{ marginTop: 12 }}>
                Tài khoản Locket này đã dùng gói thử.{' '}
                {currentPackageEligibility.maxActiveDays > 0
                  ? 'Bạn vẫn có thể chọn gói có thời hạn bằng hoặc dài hơn gói đang dùng.'
                  : 'Bạn vẫn có thể chọn các gói khác.'}
              </div>
            )}
          </div>

          <div className={`card ${order ? 'card-gold' : ''}`}>
            {!order ? (
              !authUser ? (
                <div>
                  <h2 className="section-title">
                    <Smartphone size={18} color="#ffd266" /> 2. Đăng nhập để cài Locket Gold
                  </h2>
                  <div
                    className="alert"
                    style={{
                      background: 'var(--gold-soft)',
                      border: '1px solid var(--border-gold)',
                      color: '#f5f5f5',
                    }}
                  >
                    Vui lòng <strong>Đăng nhập</strong> hoặc <strong>Đăng ký</strong> trước khi
                    nhập username Locket và tạo mã thanh toán.
                  </div>
                  <div style={{ display: 'grid', gap: 10 }}>
                    <button
                      type="button"
                      className="btn btn-gold"
                      style={{ width: '100%', padding: '12px 16px' }}
                      onClick={() => onRequireAuth?.('login')}
                    >
                      Đăng nhập / Đăng nhập Google
                    </button>
                    <button
                      type="button"
                      className="btn"
                      style={{ width: '100%', padding: '12px 16px' }}
                      onClick={() => onRequireAuth?.('register')}
                    >
                      Chưa có tài khoản? Đăng ký ngay
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit}>
                  <h2 className="section-title">
                    <Smartphone size={18} color="#ffd266" /> 2. Thông tin kích hoạt
                  </h2>

                {error && <div className="alert alert-error">{error}</div>}

                <div className="field">
                  <label>Link hoặc Username Locket *</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      required
                      placeholder="https://locket.cam/username hoặc username"
                      value={locketInput}
                      onChange={(e) => setLocketInput(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn"
                      style={{ whiteSpace: 'nowrap', padding: '10px 14px' }}
                      disabled={checkingProfile || !locketInput.trim()}
                      onClick={handleCheckProfile}
                    >
                      {checkingProfile ? 'Đang kiểm...' : 'Kiểm tra'}
                    </button>
                  </div>

                  {locketProfile && locketProfile.valid && (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        marginTop: 10,
                        padding: '10px 12px',
                        borderRadius: 12,
                        background: 'rgba(34, 197, 94, 0.1)',
                        border: '1px solid rgba(34, 197, 94, 0.3)',
                      }}
                    >
                      {locketProfile.avatarUrl ? (
                        <img
                          src={locketProfile.avatarUrl}
                          alt={locketProfile.username}
                          style={{
                            width: 42,
                            height: 42,
                            borderRadius: '50%',
                            objectFit: 'cover',
                            border: '2px solid var(--gold)',
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 42,
                            height: 42,
                            borderRadius: '50%',
                            background: 'var(--gold-soft)',
                            border: '2px solid var(--gold)',
                            color: 'var(--gold-strong)',
                            display: 'grid',
                            placeItems: 'center',
                            fontWeight: 800,
                            fontSize: 15,
                          }}
                        >
                          {locketProfile.initials}
                        </div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: 13.5, color: '#86efac' }}>
                          ✓ Hợp lệ: @{locketProfile.username}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                          {locketProfile.unverified
                            ? 'Đã nhận diện username (chưa kiểm tra được từ máy chủ Locket)'
                            : 'Tìm thấy tài khoản trên Locket'}
                        </div>
                      </div>
                    </div>
                  )}

                  {locketProfile && locketProfile.valid === false && (
                    <div
                      style={{
                        marginTop: 8,
                        padding: '9px 12px',
                        borderRadius: 10,
                        background: 'rgba(239, 68, 68, 0.12)',
                        border: '1px solid rgba(239, 68, 68, 0.3)',
                        color: '#fca5a5',
                        fontSize: 12.5,
                      }}
                    >
                      ✕ {locketProfile.reason || 'Link hoặc username Locket không tồn tại.'}
                    </div>
                  )}
                </div>

                <div className="field">
                  <label>Hệ điều hành khách dùng *</label>
                  <div className="os-toggle">
                    <button
                      type="button"
                      className={`os-btn ${os === 'ios' ? 'active' : ''}`}
                      onClick={() => {
                        setOs('ios');
                        setAppliedCoupon(null);
                        setCouponError('');
                      }}
                    >
                      iOS (iPhone / iPad)
                    </button>
                    <button
                      type="button"
                      className={`os-btn ${os === 'android' ? 'active' : ''}`}
                      onClick={() => {
                        setOs('android');
                        setAppliedCoupon(null);
                        setCouponError('');
                      }}
                    >
                      Android (.apk)
                    </button>
                  </div>
                </div>

                {os === 'ios' ? (
                  <div className="mitm-box">
                    <div className="mitm-header">
                      <span style={{ fontSize: 13, fontWeight: 700 }}>
                        Chọn ứng dụng cấu hình (MITM) • Đã chọn {mitmApps.length}/9
                      </span>
                      <div className="mitm-actions">
                        <button
                          type="button"
                          className="mitm-mini-btn"
                          onClick={() => setMitmApps(MITM_APPS.map((a) => a.id))}
                        >
                          Chọn tất cả (9)
                        </button>
                        <button
                          type="button"
                          className="mitm-mini-btn"
                          onClick={() => setMitmApps(['locket'])}
                        >
                          Chỉ Locket
                        </button>
                      </div>
                    </div>

                    <div className="mitm-grid">
                      {MITM_APPS.map((app) => {
                        const checked = mitmApps.includes(app.id);
                        return (
                          <label
                            key={app.id}
                            className={`mitm-item ${checked ? 'checked' : ''}`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={app.locked}
                              onChange={() => toggleMitmApp(app.id)}
                            />
                            <span>{app.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div
                    className="alert"
                    style={{
                      background: 'var(--bg-soft)',
                      border: '1px solid var(--border)',
                      color: 'var(--muted)',
                      fontSize: 12.5,
                    }}
                  >
                    Android không cần hồ sơ DNS/MITM. Sau khi duyệt đơn, hệ thống sẽ cung cấp link
                    tải app Locket Gold (.apk) trực tiếp.
                  </div>
                )}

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

                {selectedPkg && selectedPkg.price > 0 && (
                  <div className="field">
                    <label>
                      <Tag size={13} style={{ verticalAlign: 'text-bottom' }} /> Mã giảm giá (tùy chọn)
                    </label>
                    <div className="coupon-row">
                      <input
                        className="input mono"
                        placeholder="VD: GIAM10K"
                        value={couponInput}
                        onChange={(e) => {
                          setCouponInput(e.target.value.toUpperCase());
                          if (couponError) setCouponError('');
                        }}
                      />
                      <button
                        type="button"
                        className="btn"
                        style={{ whiteSpace: 'nowrap' }}
                        disabled={couponBusy || !couponInput.trim()}
                        onClick={handleApplyCoupon}
                      >
                        {couponBusy ? '...' : 'Áp dụng'}
                      </button>
                    </div>
                    {couponError && (
                      <div style={{ marginTop: 6, fontSize: 12.5, color: '#fca5a5' }}>
                        {couponError}
                      </div>
                    )}
                    {appliedCoupon && (
                      <div className="coupon-applied">
                        <span>
                          Đã áp dụng <strong>{appliedCoupon.code}</strong> (-
                          {formatVnd(appliedCoupon.discountAmount)})
                        </span>
                        <button
                          type="button"
                          className="link-btn"
                          style={{ color: '#fca5a5' }}
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponInput('');
                          }}
                        >
                          Bỏ
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {selectedPkg && (
                  <div className="info-row" style={{ marginBottom: 14 }}>
                    <span style={{ color: 'var(--muted)' }}>
                      Gói: {selectedPkg.name}
                      {appliedCoupon && (
                        <span style={{ display: 'block', fontSize: 12, color: '#86efac' }}>
                          Giá gốc {formatVnd(selectedPkg.price)} • Giảm{' '}
                          {formatVnd(appliedCoupon.discountAmount)}
                        </span>
                      )}
                    </span>
                    <strong style={{ color: 'var(--gold-strong)', fontSize: 16 }}>
                      {appliedCoupon
                        ? formatVnd(appliedCoupon.finalAmount)
                        : selectedPkg.price === 0
                          ? '0 đ'
                          : formatVnd(selectedPkg.price)}
                    </strong>
                  </div>
                )}

                <button
                  type="submit"
                  className="btn btn-gold"
                  style={{ width: '100%', padding: '13px 16px', fontSize: 14.5 }}
                  disabled={submitting || !selectedPkg || Boolean(selectedPackageRestriction)}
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
              )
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
                    {order.status === 'paid_pending_activation' && 'Đã thu • Đang xử lý'}
                    {order.status === 'activated' && 'Đã kích hoạt'}
                    {order.status === 'failed' && 'Kích hoạt lỗi'}
                    {order.status === 'cancelled' && 'Đã hủy'}
                    {order.status === 'expired' && 'Hết hạn TT'}
                  </span>
                </div>

                {order.status === 'pending_payment' && countdownText && (
                  <div style={{ marginBottom: 12 }}>
                    <span className="countdown-pill mono">
                      <Clock size={13} /> Hạn thanh toán còn: {countdownText}
                    </span>
                  </div>
                )}

                {error && <div className="alert alert-error">{error}</div>}

                {order.status === 'pending_payment' && (
                  <>
                    {order.amount > 0 && order.payment?.qrUrl ? (
                      <div className="qr-box">
                        <img src={order.payment.qrUrl} alt="Mã VietQR thanh toán" />
                        <div style={{ fontSize: 13, fontWeight: 700 }}>
                          Quét mã VietQR — Tự động điền đúng mã CK {order.orderCode}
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
                        <span>Gói & Thiết bị</span>
                        <strong>
                          {order.packageName} ({order.os?.toUpperCase()})
                        </strong>
                      </div>
                      {order.os === 'ios' && order.mitmApps?.length > 0 && (
                        <div className="info-row">
                          <span>App MITM đã chọn</span>
                          <strong style={{ fontSize: 12.5 }}>{order.mitmApps.join(', ')}</strong>
                        </div>
                      )}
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
                              onClick={() =>
                                copyText('code', order.payment?.transferContent || order.orderCode)
                              }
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

                {order.status === 'paid_pending_activation' && (
                  <div className="alert alert-warn">
                    <strong>Đã nhận thanh toán thành công!</strong> Hệ thống kích hoạt đang tạm bận
                    hoặc quá tải. Admin đã nhận thông báo và sẽ kích hoạt lại cho{' '}
                    <strong>@{order.username}</strong> sớm nhất — bạn{' '}
                    <strong>không cần chuyển thêm tiền</strong>.
                    {order.activationError && (
                      <div style={{ fontSize: 12, marginTop: 6, opacity: 0.9 }}>
                        Chi tiết tạm thời: {order.activationError}
                      </div>
                    )}
                  </div>
                )}

                {order.status === 'expired' && (
                  <div className="alert alert-error">
                    Đơn hàng đã quá thời gian chờ thanh toán nên tự động hết hạn. Vui lòng tạo đơn
                    mới nếu bạn vẫn muốn nâng cấp.
                  </div>
                )}

                {order.status === 'activated' && (
                  <div>
                    <div className="alert alert-success">
                      <CheckCircle2 size={16} style={{ verticalAlign: 'text-bottom' }} /> Thanh toán
                      thành công & đã kích hoạt Locket Gold cho <strong>@{order.username}</strong>!
                      {(() => {
                        const w = getWarrantyInfo(order);
                        if (!w) return null;
                        return (
                          <div style={{ fontSize: 12.5, marginTop: 6 }}>
                            Thời hạn bảo hành: <strong>{w.label}</strong>
                            {order.expiresAt
                              ? ` (đến ${new Date(order.expiresAt).toLocaleDateString('vi-VN')})`
                              : ''}
                          </div>
                        );
                      })()}
                    </div>

                    {activationLinks.length > 0 ? (
                      <div className="info-list">
                        {activationLinks.map((item, idx) => (
                          <div key={idx} style={{ display: 'flex', gap: 8 }}>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-gold"
                              style={{ flex: 1, justifyContent: 'space-between' }}
                            >
                              <span>{item.label}</span>
                              <ExternalLink size={16} />
                            </a>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '10px 14px' }}
                              onClick={() => copyText(`link_${idx}`, item.url)}
                              title="Sao chép link"
                            >
                              {copiedKey === `link_${idx}` ? <Check size={15} /> : <Copy size={15} />}
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="code-block">
                        {JSON.stringify(order.activationResult, null, 2)}
                      </div>
                    )}

                    <div className="setup-checklist">
                      <div className="setup-checklist-title">
                        Hướng dẫn cài đặt nhanh ({order.os === 'android' ? 'Android' : 'iOS'}) — Tích chọn để theo dõi:
                      </div>
                      {(order.os === 'android' ? SETUP_STEPS_ANDROID : SETUP_STEPS_IOS).map(
                        (step, idx) => {
                          const done = Boolean(checkedSteps[idx]);
                          return (
                            <label key={idx} className={`checklist-item ${done ? 'done' : ''}`}>
                              <input
                                type="checkbox"
                                checked={done}
                                onChange={() =>
                                  setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                                }
                              />
                              <span>
                                <strong>Bước {idx + 1}:</strong> {step}
                              </span>
                            </label>
                          );
                        }
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                      <button
                        type="button"
                        className="btn"
                        style={{ flex: 1, fontSize: 12.5, padding: '8px 12px' }}
                        onClick={() => copyText('support_msg', `Hỗ trợ đơn #${order.orderCode} (@${order.username})`)}
                      >
                        {copiedKey === 'support_msg' ? <Check size={14} /> : <RotateCcw size={14} />}
                        {copiedKey === 'support_msg' ? 'Đã copy mã hỗ trợ' : 'Copy mã gửi hỗ trợ'}
                      </button>
                      {supportZalo && (
                        <a
                          href={supportZalo}
                          target="_blank"
                          rel="noreferrer"
                          className="btn"
                          style={{ flex: 1, fontSize: 12.5, padding: '8px 12px' }}
                        >
                          Nhắn Zalo hỗ trợ <ExternalLink size={14} />
                        </a>
                      )}
                    </div>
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
      </section>

      {/* #faq */}
      <section id="faq" className="section-block">
        <div className="section-head">
          <h2>Câu hỏi thường gặp</h2>
          <p>Giải đáp nhanh trước khi bạn nâng cấp Locket Gold.</p>
        </div>

        <div className="faq-list">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx} className={`faq-item ${isOpen ? 'open' : ''}`}>
                <button
                  type="button"
                  className="faq-q"
                  onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                >
                  <span>{item.q}</span>
                  {isOpen ? <X size={16} color="#ffd266" /> : <Plus size={16} />}
                </button>
                {isOpen && <div className="faq-a">{item.a}</div>}
              </div>
            );
          })}
        </div>
      </section>

      <footer className="footer">
        <div className="footer-inner">
          <div>
            <strong style={{ color: 'var(--text)' }}>Locket Gold Store</strong> · Giải pháp nâng cấp
            Locket Gold chuẩn DNS riêng cho iOS & Android
          </div>
          <div className="footer-links">
            <a
              className="link-btn"
              href="https://www.facebook.com/phuc.phamngoc.1905/"
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none' }}
            >
              Facebook
            </a>
            <a
              className="link-btn"
              href="https://zalo.me/0338840890"
              target="_blank"
              rel="noreferrer"
              style={{ textDecoration: 'none' }}
            >
              Zalo: 0338840890
            </a>
            <button type="button" className="link-btn" onClick={() => setShowPolicy(true)}>
              Điều khoản & Bảo hành
            </button>
            <span className="mono" style={{ fontSize: 12 }}>
              3 Tháng 15.000 ₫ · 6 Tháng 30.000 ₫ · 1 Năm 50.000 ₫ · Vĩnh Viễn 100.000 ₫
            </span>
          </div>
        </div>
      </footer>

      {showPolicy && (
        <div className="modal-backdrop" onClick={() => setShowPolicy(false)}>
          <div className="modal-card" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <h2 className="section-title" style={{ margin: 0 }}>
                <ShieldCheck size={18} color="#ffd266" /> Điều khoản & Chính sách bảo hành
              </h2>
              <button
                type="button"
                className="btn"
                style={{ padding: 6 }}
                onClick={() => setShowPolicy(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ display: 'grid', gap: 10, fontSize: 13.5, color: 'var(--muted)' }}>
              <p style={{ margin: 0 }}>
                <strong style={{ color: 'var(--text)' }}>1. Chính sách bảo hành:</strong>{' '}
                {warrantyNote ||
                  'Bảo hành đầy đủ theo thời hạn gói đã mua. Hỗ trợ tải lại hồ sơ .mobileconfig hoặc .apk miễn phí khi khách đổi máy hoặc cập nhật hệ điều hành.'}
              </p>
              <p style={{ margin: 0 }}>
                <strong style={{ color: 'var(--text)' }}>2. Quyền riêng tư & An toàn:</strong> Shop
                tuyệt đối không yêu cầu mật khẩu Locket hay iCloud. Chỉ sử dụng username công khai
                để tạo hồ sơ DNS riêng.
              </p>
              <p style={{ margin: 0 }}>
                <strong style={{ color: 'var(--text)' }}>3. Thanh toán & Hoàn tiền:</strong> Vui
                lòng chuyển đúng nội dung mã đơn <code className="mono">LGxxxxxx</code>. Nếu hệ
                thống kích hoạt lỗi sau khi đã nhận tiền, shop ưu tiên thử kích hoạt lại hoặc hoàn
                tiền 100% nếu không khắc phục được.
              </p>
              <p style={{ margin: 0 }}>
                <strong style={{ color: 'var(--text)' }}>4. Gói dùng thử:</strong> Mỗi tài khoản và
                mỗi username Locket chỉ được kích hoạt gói dùng thử miễn phí 1 lần duy nhất.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

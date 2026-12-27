import { useEffect, useState } from 'react';
import { Heart, Shield, Store } from 'lucide-react';
import Storefront from './components/Storefront';
import AdminDashboard from './components/AdminDashboard';
import { api } from './api';

export default function App() {
  const [page, setPage] = useState(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'shop'
  );
  const [shopInfo, setShopInfo] = useState({ shopName: 'Locket Gold Store', supportZalo: '' });

  useEffect(() => {
    api
      .getShopInfo()
      .then((data) => setShopInfo(data))
      .catch(() => {});

    const onPop = () => {
      setPage(window.location.pathname.startsWith('/admin') ? 'admin' : 'shop');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function navigate(target) {
    const path = target === 'admin' ? '/admin' : '/';
    window.history.pushState({}, '', path);
    setPage(target);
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
              <>
                <button className="btn" onClick={() => navigate('admin')}>
                  <Shield size={14} /> Quản trị
                </button>
                <a href="#order" className="btn btn-gold">
                  Đặt gói ngay
                </a>
              </>
            ) : (
              <button className="btn btn-gold" onClick={() => navigate('shop')}>
                <Store size={14} /> Trang bán hàng
              </button>
            )}
          </div>
        </header>
      </div>

      <main>{page === 'admin' ? <AdminDashboard /> : <Storefront />}</main>
    </>
  );
}

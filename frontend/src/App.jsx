import { useEffect, useState } from 'react';
import { Crown, Shield, Store } from 'lucide-react';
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
      <header className="header">
        <div className="container header-inner">
          <a
            href="/"
            className="brand"
            onClick={(e) => {
              e.preventDefault();
              navigate('shop');
            }}
          >
            <span className="brand-icon">
              <Crown size={18} />
            </span>
            <span>{shopInfo.shopName || 'Locket Gold Store'}</span>
          </a>

          <div className="nav-actions">
            {shopInfo.supportZalo && (
              <a href={shopInfo.supportZalo} target="_blank" rel="noreferrer" className="btn">
                Hỗ trợ Zalo
              </a>
            )}
            {page === 'shop' ? (
              <button className="btn" onClick={() => navigate('admin')}>
                <Shield size={15} /> Quản trị
              </button>
            ) : (
              <button className="btn" onClick={() => navigate('shop')}>
                <Store size={15} /> Trang bán hàng
              </button>
            )}
          </div>
        </div>
      </header>

      <main>{page === 'admin' ? <AdminDashboard /> : <Storefront />}</main>
    </>
  );
}

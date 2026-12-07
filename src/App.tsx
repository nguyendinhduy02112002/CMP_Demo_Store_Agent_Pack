import { lazy, Suspense } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './features/AuthContext';
import { CartProvider } from './features/CartContext';
import { ToastProvider } from './features/ToastContext';
import { ConsentProvider } from './cmp/ConsentContext';
import { Layout } from './components/Layout';
import { Loading, EmptyState } from './components/States';
import Home from './pages/Home';
import Products from './pages/Products';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import { Login, Register } from './pages/Auth';
import Account from './pages/Account';
import PrivacyPolicy from './pages/PrivacyPolicy';
import PrivacyCenter from './pages/PrivacyCenter';

const DemoConsole = lazy(() => import('./pages/DemoConsole'));

function NotFound() {
  return (
    <div className="container-page py-12">
      <EmptyState title="Không tìm thấy trang" action={<Link to="/" className="btn-primary">Về trang chủ</Link>}>Đường dẫn bạn truy cập không tồn tại.</EmptyState>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <ConsentProvider>
            <CartProvider>
              <Routes>
                <Route element={<Layout />}>
                  <Route index element={<Home />} />
                  <Route path="products" element={<Products />} />
                  <Route path="products/:id" element={<ProductDetail />} />
                  <Route path="cart" element={<Cart />} />
                  <Route path="checkout" element={<Checkout />} />
                  <Route path="login" element={<Login />} />
                  <Route path="register" element={<Register />} />
                  <Route path="account" element={<Account />} />
                  <Route path="privacy-policy" element={<PrivacyPolicy />} />
                  <Route path="privacy-center" element={<PrivacyCenter />} />
                  <Route path="demo-console" element={<Suspense fallback={<Loading />}><DemoConsole /></Suspense>} />
                  <Route path="*" element={<NotFound />} />
                </Route>
              </Routes>
            </CartProvider>
          </ConsentProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

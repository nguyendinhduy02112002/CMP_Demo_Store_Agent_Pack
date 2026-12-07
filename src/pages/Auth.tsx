import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../features/AuthContext';
import { useToast } from '../features/ToastContext';
import type { ApiError } from '../lib/api';
import { Field, FormAlert } from '../components/Field';

/** Chỉ chấp nhận đường dẫn nội bộ để tránh open redirect. */
const safeNext = (n: string | null) => (n && /^\/(?!\/)[\w\-/?=&]*$/.test(n) ? n : '/account');

function AuthCard({ title, subtitle, children }: { title: string; subtitle: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="container-page flex justify-center py-8 sm:py-14">
      <div className="card w-full max-w-md p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
        <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}

export function Login() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const nav = useNavigate();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email || !password) return setError('Vui lòng nhập email và mật khẩu.');
    setBusy(true);
    setError(null);
    try {
      const u = await login(email, password);
      toast(`Xin chào, ${u.name}!`);
      nav(next, { replace: true });
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthCard title="Đăng nhập" subtitle={<>Chưa có tài khoản? <Link to="/register" className="font-semibold text-blue-700">Đăng ký</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert message={error} />
        <Field label="Email" name="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Field label="Mật khẩu" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <button className="btn-primary w-full" disabled={busy} data-testid="login-submit">{busy ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
      </form>
      <div className="mt-6 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">
        <p className="font-semibold">Tài khoản demo (chỉ dùng local):</p>
        <p className="mt-1">Khách: an.nguyen@example.test · Admin: admin@example.test</p>
        <p>Mật khẩu: Demo@12345</p>
      </div>
    </AuthCard>
  );
}

export function Register() {
  const { user, register } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [alert, setAlert] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (user) return <Navigate to="/account" replace />;
  const upd = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    setAlert(null);
    try {
      const u = await register(form);
      toast(`Đăng ký thành công. Chào mừng ${u.name}!`);
      nav('/account', { replace: true });
    } catch (err) {
      const ae = err as ApiError;
      if (ae.fields) setErrors(ae.fields);
      setAlert(ae.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <AuthCard title="Tạo tài khoản" subtitle={<>Đã có tài khoản? <Link to="/login" className="font-semibold text-blue-700">Đăng nhập</Link></>}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormAlert message={alert} />
        <Field label="Họ tên" name="name" autoComplete="name" value={form.name} onChange={upd('name')} error={errors.name} required />
        <Field label="Email" name="email" type="email" autoComplete="email" value={form.email} onChange={upd('email')} error={errors.email} required />
        <Field label="Số điện thoại" name="phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={upd('phone')} error={errors.phone} required placeholder="0901234567" />
        <Field label="Mật khẩu" name="password" type="password" autoComplete="new-password" value={form.password} onChange={upd('password')} error={errors.password} required hint="Tối thiểu 8 ký tự, gồm cả chữ và số." />
        <p className="text-xs text-slate-500">
          Khi đăng ký, chúng tôi xử lý dữ liệu để quản lý tài khoản (thiết yếu). Đăng ký <strong>không</strong> yêu cầu đồng ý marketing. Xem{' '}
          <Link to="/privacy-policy" className="text-blue-700 underline">Chính sách quyền riêng tư (mẫu)</Link>.
        </p>
        <button className="btn-primary w-full" disabled={busy} data-testid="register-submit">{busy ? 'Đang tạo tài khoản…' : 'Đăng ký'}</button>
      </form>
    </AuthCard>
  );
}

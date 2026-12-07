import crypto from 'node:crypto';

// Namespace nội bộ của demo (không phải giá trị chính thức của CMP).
export const NS_CUSTOMER = 'abc-retail:customer';
export const NS_ANONYMOUS = 'abc-retail:anonymous';

export const newSubjectRef = () => 'cus-' + crypto.randomBytes(12).toString('hex');

export function maskRef(ref) {
  if (!ref) return null;
  const s = String(ref);
  return s.length <= 10 ? s.slice(0, 3) + '…' : `${s.slice(0, 8)}…${s.slice(-4)}`;
}

export function maskEmail(email) {
  if (!email) return null;
  const [u, d] = String(email).split('@');
  return `${u.slice(0, 2)}***@${d || ''}`;
}

/**
 * Xác định subject context từ phía SERVER (session đã xác thực), không bao giờ từ ID do browser gửi.
 * - AUTHENTICATED: backend xác thực session → (MOCK) assertion do backend phát hành.
 * - ANONYMOUS: định danh giả danh, phạm vi = phiên trình duyệt hiện tại.
 * Không tự merge anonymous vào authenticated khi đăng nhập.
 */
export function resolveSubjectContext(req, sessions) {
  if (req.user) {
    return {
      identity_mode: 'AUTHENTICATED',
      subject_namespace: NS_CUSTOMER,
      subject_ref: req.user.subject_ref,
      assertion: 'MOCK_TRUSTED_BACKEND_SESSION',
    };
  }
  return {
    identity_mode: 'ANONYMOUS',
    subject_namespace: NS_ANONYMOUS,
    subject_ref: sessions.ensureAnonRef(req),
    assertion: 'NONE',
  };
}

export const publicSubject = (s) => s && ({
  identity_mode: s.identity_mode,
  subject_namespace: s.subject_namespace,
  subject_ref_masked: maskRef(s.subject_ref),
});

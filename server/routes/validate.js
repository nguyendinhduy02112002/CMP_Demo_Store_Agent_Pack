export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
export const PHONE_RE = /^(0|\+84)\d{9,10}$/;

export const str = (v, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
export const normPhone = (v) => str(v, 20).replace(/[\s.-]/g, '');

/** Trả về { field: message } hoặc null nếu hợp lệ. */
export function validateContact({ name, email, phone }, nameLabel = 'Họ tên') {
  const errors = {};
  if (name.length < 2 || name.length > 100) errors.name = `${nameLabel} cần 2–100 ký tự.`;
  if (!EMAIL_RE.test(email)) errors.email = 'Email không hợp lệ.';
  if (!PHONE_RE.test(phone)) errors.phone = 'Số điện thoại không hợp lệ (VD: 0901234567).';
  return errors;
}

export const badRequest = (res, errors, message = 'Dữ liệu không hợp lệ.') =>
  res.status(400).json({ error: 'VALIDATION_ERROR', message, fields: errors });

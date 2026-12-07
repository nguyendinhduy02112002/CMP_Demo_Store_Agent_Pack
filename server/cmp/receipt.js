import crypto from 'node:crypto';

/**
 * Xác minh JWS receipt (compact serialization) — logic chung.
 * Tham số (issuer, audience, thuật toán, key) phải đến từ contract; ở MOCK dùng fixture nội bộ.
 */
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fromB64uJson = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

export function signJws(payload, { privateKey, kid, alg = 'ES256' }) {
  if (alg !== 'ES256') throw new Error('Chỉ hỗ trợ ký ES256 cho fixture MOCK');
  const header = { alg, typ: 'JWT', kid };
  const input = `${b64u(JSON.stringify(header))}.${b64u(JSON.stringify(payload))}`;
  const sig = crypto.sign('sha256', Buffer.from(input), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  return `${input}.${b64u(sig)}`;
}

/**
 * @param {string} token
 * @param {object} opts
 *   jwks: { keys: [...] } (key tin cậy), algorithms: allowlist, issuer, audience,
 *   expectedSub, expectedTransactionId?, isReplay(jti) => bool, clockSkewSec
 * @returns {{ valid: boolean, code: string, message: string, claims?: object }}
 */
export function verifyJws(token, opts) {
  const fail = (code, message) => ({ valid: false, code, message });
  if (typeof token !== 'string' || token.length > 8192) return fail('MALFORMED', 'Receipt không hợp lệ.');
  const parts = token.split('.');
  if (parts.length !== 3) return fail('MALFORMED', 'Receipt không đúng định dạng JWS compact.');
  let header, claims;
  try {
    header = fromB64uJson(parts[0]);
    claims = fromB64uJson(parts[1]);
  } catch {
    return fail('MALFORMED', 'Không giải mã được header/payload.');
  }
  const algs = opts.algorithms || ['ES256'];
  if (!header || typeof header.alg !== 'string' || !algs.includes(header.alg)) {
    return fail('ALG_NOT_ALLOWED', `Thuật toán "${header?.alg}" không nằm trong allowlist.`);
  }
  const jwk = (opts.jwks?.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) return fail('UNKNOWN_KEY', 'Không tìm thấy key tin cậy theo kid.');
  let ok = false;
  try {
    const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
    ok = crypto.verify('sha256', Buffer.from(`${parts[0]}.${parts[1]}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(parts[2], 'base64url'));
  } catch {
    ok = false;
  }
  if (!ok) return fail('BAD_SIGNATURE', 'Chữ ký không hợp lệ.');

  const now = Math.floor(Date.now() / 1000);
  const skew = opts.clockSkewSec ?? 60;
  if (claims.iss !== opts.issuer) return fail('BAD_ISSUER', 'Issuer không khớp.');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(opts.audience)) return fail('BAD_AUDIENCE', 'Audience không khớp.');
  if (typeof claims.exp !== 'number' || claims.exp + skew < now) return fail('EXPIRED', 'Receipt đã hết hạn.');
  if (typeof claims.iat === 'number' && claims.iat - skew > now) return fail('NOT_YET_VALID', 'Receipt phát hành trong tương lai.');
  if (!claims.sub || claims.sub !== opts.expectedSub) return fail('SUBJECT_MISMATCH', 'Chủ thể trong receipt không khớp phiên đã xác thực.');
  if (!claims.jti) return fail('MISSING_JTI', 'Thiếu jti.');
  if (!claims.transaction_id) return fail('MISSING_TRANSACTION', 'Thiếu transaction_id.');
  if (opts.expectedTransactionId && claims.transaction_id !== opts.expectedTransactionId) {
    return fail('TRANSACTION_MISMATCH', 'transaction_id không khớp.');
  }
  if (opts.isReplay?.(claims.jti)) return fail('REPLAY', 'Receipt đã được sử dụng (replay).');
  return { valid: true, code: 'VALID', message: 'Receipt hợp lệ.', claims };
}

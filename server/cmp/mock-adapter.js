import crypto from 'node:crypto';
import { PURPOSES, PURPOSE_CODES, CONSENT_PURPOSES, isEssential } from './purposes.js';
import { signJws, verifyJws } from './receipt.js';
import { tx } from '../db/index.js';

// Giá trị fixture nội bộ của MOCK — KHÔNG phải issuer/audience của CMP thật.
export const MOCK_ISSUER = 'urn:mock-cmp:abc-retail-demo';
export const MOCK_AUDIENCE = 'abc-retail-store';
export const MOCK_ALGS = ['ES256'];
const RECEIPT_TTL_SEC = 15 * 60;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * MOCK CMP adapter (backend). Mô phỏng lifecycle consent GRANTED/REJECTED/WITHDRAWN với version tăng dần,
 * lịch sử, receipt JWS ký bằng key MOCK cục bộ. Dữ liệu nằm trong bảng mock_consents, tách khỏi LIVE.
 */
export function createMockAdapter({ db, settings, mockT3 }) {
  // Key ký receipt MOCK: tạo một lần, lưu DB local để receipt còn xác minh được sau restart.
  let pem = settings.get('mock_signing_key_pem');
  if (!pem) {
    const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    settings.set('mock_signing_key_pem', pem);
  }
  const privateKey = crypto.createPrivateKey(pem);
  const publicJwk = crypto.createPublicKey(privateKey).export({ format: 'jwk' });
  const kid = 'mock-' + crypto.createHash('sha256').update(JSON.stringify(publicJwk)).digest('hex').slice(0, 12);
  const jwks = { keys: [{ ...publicJwk, kid, alg: 'ES256', use: 'sig' }] };

  const q = {
    current: db.prepare(`SELECT state, version, created_at, transaction_id FROM mock_consents
      WHERE subject_namespace = ? AND subject_ref = ? AND purpose_code = ? ORDER BY version DESC LIMIT 1`),
    insert: db.prepare(`INSERT INTO mock_consents (subject_ref, identity_mode, subject_namespace, purpose_code, state, version, transaction_id, source)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    history: db.prepare(`SELECT purpose_code, state, version, transaction_id, source, created_at FROM mock_consents
      WHERE subject_namespace = ? AND subject_ref = ? ORDER BY id DESC LIMIT 200`),
    jtiSeen: db.prepare('SELECT 1 FROM receipt_jti WHERE jti = ?'),
    jtiAdd: db.prepare('INSERT INTO receipt_jti (jti, mode, subject_ref, transaction_id) VALUES (?, ?, ?, ?)'),
  };

  const current = (s, code) => q.current.get(s.subject_namespace, s.subject_ref, code) || null;

  function readConsent(subject) {
    const purposes = PURPOSES.map((p) => {
      const c = p.basis === 'CONSENT' ? current(subject, p.code) : null;
      return { ...p, state: c?.state ?? null, version: c?.version ?? 0, updated_at: c?.created_at ?? null };
    });
    const decided = purposes.filter((p) => p.basis === 'CONSENT' && p.state).length;
    return { status: 'OK', mode: 'MOCK', purposes, has_decision: decided > 0, refs: mockT3.existingRefs(subject) };
  }

  function issueReceipt(subject, consents, transactionId, overrides = {}) {
    const iat = Math.floor(Date.now() / 1000);
    const claims = {
      iss: MOCK_ISSUER,
      aud: MOCK_AUDIENCE,
      sub: subject.subject_ref,
      sub_ns: subject.subject_namespace,
      identity_mode: subject.identity_mode,
      iat,
      exp: iat + RECEIPT_TTL_SEC,
      jti: 'jti-' + crypto.randomUUID(),
      transaction_id: transactionId,
      consents,
      mock: true,
      ...overrides,
    };
    return signJws(claims, { privateKey, kid });
  }

  /** choices: { PURPOSE_CODE: boolean }. Chỉ mục đích CONSENT được ghi; mục đích thiết yếu bị bỏ qua. */
  function submitConsent(subject, choices, source = 'MOCK_BANNER') {
    const transactionId = 'txn-' + crypto.randomUUID();
    const changes = tx(db, () => {
      const out = [];
      for (const [code, granted] of Object.entries(choices || {})) {
        if (!PURPOSE_CODES.has(code) || !CONSENT_PURPOSES.includes(code) || typeof granted !== 'boolean') continue;
        const cur = current(subject, code);
        const target = granted ? 'GRANTED' : cur?.state === 'GRANTED' ? 'WITHDRAWN' : 'REJECTED';
        if (cur?.state === target) continue;
        const version = (cur?.version ?? 0) + 1;
        q.insert.run(subject.subject_ref, subject.identity_mode, subject.subject_namespace, code, target, version, transactionId, source);
        out.push({ purpose: code, previous: cur?.state ?? null, state: target, version });
      }
      return out;
    });
    const receipt = changes.length
      ? issueReceipt(subject, changes.map(({ purpose, state, version }) => ({ purpose, state, version })), transactionId)
      : null;
    // REF-01: cấp REF cho các T3 liên quan theo purpose; tạo event giao cho T3 (CMP → T3 trực tiếp).
    const submitted = Object.keys(choices || {}).filter((c) => CONSENT_PURPOSES.includes(c));
    const refs = mockT3.refsForPurposes(subject, submitted);
    for (const c of changes) mockT3.enqueue(subject, c, transactionId, receipt);
    if (changes.length) mockT3.flush().catch(() => {});
    return { status: 'OK', transaction_id: changes.length ? transactionId : null, changes, receipt, refs };
  }

  async function checkDecision(subject, purpose, { t3Id } = {}) {
    const fault = settings.get('decision_fault', 'NONE');
    if (fault === 'TIMEOUT') await sleep(4000); // vượt timeout của client → fail closed
    if (fault === 'ERROR') throw Object.assign(new Error('MOCK_DECISION_ERROR'), { httpStatus: 503 });
    if (!PURPOSE_CODES.has(purpose)) return { decision: 'DENY', reason: 'UNKNOWN_PURPOSE' };
    if (isEssential(purpose)) return { decision: 'ALLOW', reason: 'ESSENTIAL_BASIS' };
    if (!subject) return { decision: 'DENY', reason: 'NO_SUBJECT' };
    const cur = current(subject, purpose);
    // REF-02: Decision trả kèm Subject Reference cho T3 để backend đối chiếu REF nhận từ app.
    const t3_reference = t3Id ? mockT3.existingRefs(subject)[t3Id] ?? null : undefined;
    if (cur?.state === 'GRANTED') return { decision: 'ALLOW', reason: 'CONSENT_GRANTED', state_version: cur.version, t3_reference };
    return { decision: 'DENY', reason: cur ? `CONSENT_${cur.state}` : 'NO_CONSENT_RECORD', state_version: cur?.version ?? 0, t3_reference };
  }

  function verifyReceipt(token, { expectedSub, expectedTransactionId } = {}) {
    const r = verifyJws(token, {
      jwks,
      algorithms: MOCK_ALGS,
      issuer: MOCK_ISSUER,
      audience: MOCK_AUDIENCE,
      expectedSub,
      expectedTransactionId,
      isReplay: (jti) => !!q.jtiSeen.get(jti),
    });
    if (r.valid) {
      try {
        q.jtiAdd.run(r.claims.jti, 'MOCK', r.claims.sub, r.claims.transaction_id);
      } catch {
        return { valid: false, code: 'REPLAY', message: 'Receipt đã được sử dụng (replay).' };
      }
    }
    return r;
  }

  return {
    mode: 'MOCK',
    initialize: () => ({ status: 'MOCK_READY' }),
    status: async () => ({ sdk: 'MOCK_READY', api: 'MOCK_READY', contract_verified: false, note: 'MOCK — mô phỏng cục bộ, không phải evidence CMP thật.' }),
    readConsent,
    submitConsent,
    history: (s) => q.history.all(s.subject_namespace, s.subject_ref),
    checkDecision,
    verifyReceipt,
    jwks: () => jwks,
    currentState: current,
    /** Chỉ dùng cho fixture kiểm thử T09 (aud sai, hết hạn...). */
    issueFixtureReceipt: (subject, overrides) => issueReceipt(subject, [], 'txn-fixture-' + crypto.randomUUID(), overrides),
  };
}

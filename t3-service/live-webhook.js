import crypto from 'node:crypto';

/**
 * LIVE: nhận Consent Webhook từ CMP thật (Tích hợp hệ thống → Kết nối hạ nguồn).
 * Đặc tả đã biết (do người dùng cung cấp từ CMP):
 *  - POST JSON, chữ ký HMAC trong header X-CMP-Signature, tính trên NGUYÊN VĂN body bằng secret của connector.
 *  - Trả 2xx khi nhận thành công; CMP retry tối đa 5 lần.
 *  - Chỉ phát webhook khi người dùng ĐỒNG Ý (từ chối không phát) → state luôn GRANTED.
 *  - Payload có: mã consent, phiên bản, mục đích, mã ứng dụng, mã giao dịch, mã tham chiếu chủ thể.
 * CHƯA biết: tên field JSON, định dạng chữ ký (hex/base64, tiền tố), secret dùng dạng chuỗi hay base64-decode.
 * → Xác minh chữ ký thử các biến thể và ghi lại biến thể khớp; đọc field theo nhiều tên khả dĩ;
 *   luôn lưu nguyên văn event (debug) để chốt contract.
 */

const SIG_HEADER = 'x-cmp-signature';

function keyVariants(secret) {
  const out = [{ name: 'utf8', key: Buffer.from(secret, 'utf8') }];
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(secret) && secret.length % 4 === 0) {
    const b = Buffer.from(secret, 'base64');
    if (b.length >= 16) out.push({ name: 'base64-decoded', key: b });
  }
  return out;
}

/** Trả tên biến thể khớp (vd. "utf8/hex") hoặc null. */
export function verifyCmpSignature(secret, rawBody, header) {
  if (!secret || !header) return null;
  const candidates = String(header).split(',').map((s) => s.trim().replace(/^(sha256|v1|hmac-sha256)[=:]/i, '')).filter(Boolean);
  for (const { name, key } of keyVariants(secret)) {
    const mac = crypto.createHmac('sha256', key).update(rawBody).digest();
    const forms = { hex: mac.toString('hex'), base64: mac.toString('base64'), base64url: mac.toString('base64url') };
    for (const c of candidates) {
      for (const [enc, val] of Object.entries(forms)) {
        const a = Buffer.from(enc === 'hex' ? c.toLowerCase() : c), b = Buffer.from(val);
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) return `${name}/${enc}`;
      }
    }
  }
  return null;
}

const norm = (k) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
/** Tìm giá trị theo nhiều tên khả dĩ, ở cấp ngoài hoặc trong data/payload/event/result. */
function pick(obj, names) {
  const wanted = new Set(names.map(norm));
  const scopes = [obj, obj?.data, obj?.payload, obj?.event, obj?.result].filter((o) => o && typeof o === 'object' && !Array.isArray(o));
  for (const s of scopes) for (const [k, v] of Object.entries(s)) if (wanted.has(norm(k)) && v != null && v !== '') return v;
  return undefined;
}
const codesOf = (v) => (Array.isArray(v) ? v : v == null ? [] : [v])
  .map((x) => (x && typeof x === 'object' ? x.code ?? x.purposeCode ?? x.consentCode ?? x.key ?? null : x))
  .filter((x) => typeof x === 'string' && x);

export function mapCmpEvent(evt) {
  const consentCode = pick(evt, ['consentCode', 'consent_code', 'consentKey', 'consent']);
  const purposes = codesOf(pick(evt, ['purposeCodes', 'purpose_codes', 'purposes', 'purposeCode', 'purpose_code', 'purpose']));
  const version = pick(evt, ['consentVersion', 'consent_version', 'version', 'versionNumber']);
  return {
    consent_code: typeof consentCode === 'string' ? consentCode : codesOf(consentCode)[0] ?? null,
    purposes,
    version: version ?? null,
    application_id: pick(evt, ['applicationCode', 'application_code', 'applicationId', 'application_id', 'appId', 'application']) ?? null,
    transaction_id: pick(evt, ['transactionId', 'transaction_id', 'transactionCode', 'consentTransactionId', 'eventId', 'event_id', 'id']) ?? null,
    subject_reference: pick(evt, ['subjectReference', 'subject_reference', 'subjectRef', 'subject_ref', 'subjectReferenceCode', 'reference', 'ref']) ?? null,
  };
}

const mask = (s, keep = 6) => (typeof s === 'string' && s.length > keep * 2 ? `${s.slice(0, keep)}…${s.slice(-4)}` : s);

export function createLiveWebhookHandler({ config, db, q, log, recordByReference, tx }) {
  const dedupGet = db.prepare('SELECT result FROM inbox WHERE event_id = ?');

  return function handle(req, res, integ) {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const text = raw.toString('utf8');
    const sigHeader = req.get(SIG_HEADER) ?? null;
    const debug = config.webhookDebug;
    if (debug) {
      const headers = Object.fromEntries(Object.entries(req.headers).map(([k, v]) => [k, k === SIG_HEADER ? mask(String(v), 8) : v]));
      console.log(`[T3][LIVE][${integ.id}] headers: ${JSON.stringify(headers)}`);
      console.log(`[T3][LIVE][${integ.id}] body: ${text.slice(0, 4000)}`);
      log(integ.id, 'WEBHOOK_RAW', 'RECEIVED', { headers, body: text.slice(0, 4000) });
    }

    const secret = config.cmpWebhookSecrets[integ.id];
    if (!secret) {
      log(integ.id, 'WEBHOOK', 'NOT_CONFIGURED', { missing: `T3_${integ.id.toUpperCase()}_CMP_WEBHOOK_SECRET` });
      return res.status(503).json({ result: 'NOT_CONFIGURED', message: `Thiếu secret connector: T3_${integ.id.toUpperCase()}_CMP_WEBHOOK_SECRET` });
    }
    if (!sigHeader) { log(integ.id, 'WEBHOOK', 'REJECTED_MISSING_SIGNATURE'); return res.status(401).json({ result: 'MISSING_SIGNATURE' }); }
    const variant = verifyCmpSignature(secret, raw, sigHeader);
    if (!variant) { log(integ.id, 'WEBHOOK', 'REJECTED_BAD_SIGNATURE', { signature: mask(sigHeader, 8) }); return res.status(401).json({ result: 'BAD_SIGNATURE' }); }

    let evt;
    try { evt = JSON.parse(text); } catch { log(integ.id, 'WEBHOOK', 'REJECTED_BAD_JSON'); return res.status(400).json({ result: 'BAD_JSON' }); }
    const m = mapCmpEvent(evt);
    if (config.cmpApplicationId && m.application_id != null && String(m.application_id) !== config.cmpApplicationId) {
      log(integ.id, 'WEBHOOK', 'IGNORED_OTHER_APPLICATION', { application_id: m.application_id });
      return res.json({ result: 'IGNORED_OTHER_APPLICATION' }); // connector chưa lọc theo ứng dụng → T3 tự lọc
    }

    const codes = [...new Set([m.consent_code, ...m.purposes].filter(Boolean))];
    const matched = codes.filter((c) => integ.purposes.includes(c));
    const dedupKey = `live:${integ.id}:` + (m.transaction_id != null
      ? `${m.transaction_id}:${m.consent_code ?? ''}`
      : crypto.createHash('sha256').update(raw).digest('hex'));
    const prev = dedupGet.get(dedupKey);
    if (prev) { log(integ.id, 'WEBHOOK', 'ACK_DUPLICATE', { transaction_id: m.transaction_id }); return res.json({ result: 'ACK_DUPLICATE', original: prev.result }); }

    const versionNum = Number.isInteger(Number(m.version)) ? Number(m.version) : 0;
    const result = tx(db, () => {
      let out;
      if (!m.subject_reference || matched.length === 0) out = 'ACK_STORED_UNMAPPED'; // đã lưu nguyên văn, chờ chốt mapping
      else {
        for (const purpose of matched) {
          const cur = q.stGet.get(integ.id, String(m.subject_reference), purpose);
          if (!cur || versionNum >= cur.state_version) q.stUpsert.run(integ.id, String(m.subject_reference), purpose, 'GRANTED', versionNum, dedupKey);
        }
        out = recordByReference(integ.id, String(m.subject_reference)) ? 'ACK_APPLIED' : 'ACK_PERSISTED_PENDING';
      }
      q.inboxIns.run(dedupKey, integ.id, m.subject_reference == null ? null : String(m.subject_reference), matched.join(',') || codes.join(',') || null, 'GRANTED', versionNum, out);
      return out;
    });
    log(integ.id, 'WEBHOOK', result, {
      signature_variant: variant, mapped: { ...m, subject_reference: mask(m.subject_reference == null ? null : String(m.subject_reference)) },
      purposes_accepted: matched, ...(codes.length && !matched.length ? { note: `Mã ${codes.join(',')} không thuộc danh sách purpose của ${integ.id}` } : {}),
    });
    if (debug) console.log(`[T3][LIVE][${integ.id}] ${result} · chữ ký khớp: ${variant} · mapped: ${JSON.stringify({ ...m, subject_reference: mask(String(m.subject_reference ?? '')) })}`);
    return res.json({ result });
  };
}

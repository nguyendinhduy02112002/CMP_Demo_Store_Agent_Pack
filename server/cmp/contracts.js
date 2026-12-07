// Contract inventory: hiện CHƯA có contract CMP thực tế nào được cung cấp.
// Mỗi mục chỉ chuyển sang VERIFIED khi có OpenAPI/SDK/tài liệu được phê duyệt (nguồn + version).
export const CONTRACT_INVENTORY = [
  { id: 'SDK', name: 'CMP Web SDK (UI banner/preferences)', needed_for: 'initialize, openPreferences, readConsent, submitConsent', status: 'MISSING', source: null, version: null, verified: false },
  { id: 'IDENTITY', name: 'Identity / Trusted Backend Assertion', needed_for: 'resolveSubjectContext (AUTHENTICATED), subject_ref/identity_mode/subject_namespace', status: 'MISSING', source: null, version: null, verified: false },
  { id: 'CONSENT', name: 'Consent read/submit API', needed_for: 'readConsent, submitConsent (server-side nếu SDK không hỗ trợ)', status: 'MISSING', source: null, version: null, verified: false },
  { id: 'DECISION', name: 'Decision API (ALLOW/DENY)', needed_for: 'checkDecision cho simulator & T3', status: 'MISSING', source: null, version: null, verified: false },
  { id: 'RECEIPT', name: 'JWS Receipt + JWKS', needed_for: 'verifyReceipt: alg, iss, aud, claims, kid rotation', status: 'MISSING', source: null, version: null, verified: false },
  { id: 'WEBHOOK', name: 'Consent Webhook CMP → T3 (header, canonicalization, HMAC, payload, retry, ACK/NOT_FOUND)', needed_for: 't3-service /webhooks/cmp/*', status: 'MISSING', source: 'CMP.drawio REF-05/07 (chỉ luồng)', version: null, verified: false },
  { id: 'BINDING', name: 'T3 Binding API (REF ↔ External ID)', needed_for: 't3-service: đăng ký/hủy binding', status: 'MISSING', source: 'CMP.drawio REF-00/06 (chỉ luồng)', version: null, verified: false },
  { id: 'T3_DECISION', name: 'Decision API cho T3 theo Subject Reference', needed_for: 't3-service: kiểm tra trước hành động', status: 'MISSING', source: 'CMP.drawio SYS-01, REF-02 (chỉ luồng)', version: null, verified: false },
  { id: 'REF', name: 'REF theo Subject + T3 (trả qua SDK/Decision)', needed_for: 'web → backend → T3', status: 'MISSING', source: 'CMP.drawio REF-01/02 (chỉ luồng)', version: null, verified: false },
  { id: 'DSAR', name: 'DSAR (yêu cầu quyền chủ thể)', needed_for: 'P1 — chỉ tích hợp nếu có contract', status: 'MISSING', source: null, version: null, verified: false },
];

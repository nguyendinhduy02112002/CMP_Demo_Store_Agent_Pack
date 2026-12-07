import crypto from 'node:crypto';

/**
 * Webhook — FIXTURE MOCK. Header và chuỗi ký dưới đây là quy ước NỘI BỘ của demo, KHÔNG phải contract CMP.
 * Mock CMP dùng để ký khi giao event cho T3 (CMP → T3 trực tiếp, theo sơ đồ SYS-01/REF-05).
 *   X-Mock-CMP-Event-Id:  <event_id>
 *   X-Mock-CMP-Timestamp: <unix seconds>
 *   X-Mock-CMP-Signature: v1=<hex HMAC-SHA256(secret, `${timestamp}.${event_id}.${rawBody}`)>
 * Bên nhận (t3-service) tự cài đặt phần xác minh tương ứng.
 */
export const MOCK_WEBHOOK_HEADERS = {
  id: 'x-mock-cmp-event-id',
  ts: 'x-mock-cmp-timestamp',
  sig: 'x-mock-cmp-signature',
};

export function signMockWebhook(secret, rawBody, eventId, timestamp = Math.floor(Date.now() / 1000)) {
  const mac = crypto.createHmac('sha256', secret).update(`${timestamp}.${eventId}.${rawBody}`).digest('hex');
  return {
    [MOCK_WEBHOOK_HEADERS.id]: eventId,
    [MOCK_WEBHOOK_HEADERS.ts]: String(timestamp),
    [MOCK_WEBHOOK_HEADERS.sig]: `v1=${mac}`,
  };
}

import { api } from '../lib/api';
import type { CmpClientAdapter, ConsentSnapshot, Purpose, SubjectInfo, SubmitResult, ReceiptCheck, T3Refs } from './adapter';

interface ConsentsResponse {
  purposes: Purpose[];
  has_decision: boolean;
  subject: SubjectInfo;
  refs: T3Refs;
}

/** MOCK adapter: gọi API mock nội bộ (/api/mock-cmp), sau đó backend store xác minh receipt. */
export function createMockAdapter(openPreferencesUi: () => void): CmpClientAdapter {
  return {
    mode: 'MOCK',
    rendersOwnUi: false,
    async initialize() {
      return { ok: true };
    },
    async readConsent(): Promise<ConsentSnapshot> {
      const r = await api.get<ConsentsResponse>('/api/mock-cmp/consents');
      return { purposes: r.purposes, has_decision: r.has_decision, subject: r.subject, refs: r.refs ?? {} };
    },
    async submitConsent(choices, source): Promise<SubmitResult> {
      const r = await api.post<{
        transaction_id: string | null;
        changes: SubmitResult['changes'];
        receipt: string | null;
        consents: Purpose[];
        subject: SubjectInfo;
        refs: T3Refs;
      }>('/api/mock-cmp/consents', { choices, source });
      let receipt: ReceiptCheck | null = null;
      if (r.receipt) {
        try {
          receipt = await api.post<ReceiptCheck>('/api/cmp/receipts/verify', { receipt: r.receipt, transaction_id: r.transaction_id });
        } catch (e) {
          receipt = { valid: false, code: (e as { code?: string }).code || 'ERROR', message: (e as Error).message };
        }
      }
      const has = r.consents.some((p) => p.basis === 'CONSENT' && p.state);
      return { transaction_id: r.transaction_id, changes: r.changes, receipt, snapshot: { purposes: r.consents, has_decision: has, subject: r.subject, refs: r.refs ?? {} } };
    },
    openPreferences: openPreferencesUi,
  };
}

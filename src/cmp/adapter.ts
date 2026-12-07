// Interface adapter NỘI BỘ của demo (không phải tên method chính thức của CMP SDK).
export type ConsentState = 'GRANTED' | 'REJECTED' | 'WITHDRAWN';
export type AppMode = 'MOCK' | 'LIVE';

export interface Purpose {
  code: string;
  name: string;
  basis: 'ESSENTIAL' | 'CONSENT';
  description: string;
  state: ConsentState | null;
  version: number;
  updated_at: string | null;
}

export interface SubjectInfo {
  identity_mode: 'ANONYMOUS' | 'AUTHENTICATED';
  subject_namespace: string;
  subject_ref_masked: string | null;
}

/** REF do CMP cấp theo từng T3 (REF-01). App chuyển REF cho backend trong yêu cầu nghiệp vụ. */
export type T3Refs = Partial<Record<'analytics' | 'crm', string>>;

export interface ConsentSnapshot {
  purposes: Purpose[];
  has_decision: boolean;
  subject: SubjectInfo | null;
  refs: T3Refs;
}

export interface ReceiptCheck {
  valid: boolean;
  code: string;
  message: string;
}

export interface SubmitResult {
  transaction_id: string | null;
  changes: { purpose: string; previous: ConsentState | null; state: ConsentState; version: number }[];
  snapshot: ConsentSnapshot;
  receipt: ReceiptCheck | null;
}

/** Kết quả khi adapter không khả dụng (LIVE thiếu cấu hình/contract). Không bao giờ fallback MOCK. */
export interface Unavailable {
  status: 'NOT_CONFIGURED' | 'BLOCKED';
  message: string;
  missing?: string[];
}

export interface CmpClientAdapter {
  mode: AppMode;
  /** true nếu adapter tự vẽ UI (SDK thật). MOCK vẽ banner mô phỏng của demo. */
  rendersOwnUi: boolean;
  initialize(): Promise<{ ok: true } | Unavailable>;
  readConsent(): Promise<ConsentSnapshot>;
  submitConsent(choices: Record<string, boolean>, source: string): Promise<SubmitResult>;
  openPreferences(): void;
  /** Đăng ký nhận thông báo khi consent đổi do UI của SDK (LIVE). Trả hàm hủy đăng ký. */
  onChange?(cb: () => void): () => void;
}

export class AdapterUnavailableError extends Error {
  info: Unavailable;
  constructor(info: Unavailable) {
    super(info.message);
    this.info = info;
  }
}

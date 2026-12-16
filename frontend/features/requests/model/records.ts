export const recordStates = {
  DRAFT: 'Bản nháp', GENERATION_PENDING: 'Chờ tạo PDF', GENERATING: 'Đang tạo PDF',
  READY: 'PDF sẵn sàng', GENERATION_FAILED: 'Lỗi tạo PDF', MATERIALIZED: 'Đã tạo tài liệu',
  SUPERSEDED: 'Đã thay thế', CANCELLED: 'Đã hủy',
};

export type RequestRecord = {
  id: number;
  revision_no: number;
  created_at: string;
  updated_at: string;
  status: keyof typeof recordStates;
  document_type: { code: string; name: string };
  release: { version_no: number };
};

export type RecordDetail = RequestRecord & {
  document_id: number | null;
  cancelled_at: string | null;
  materialized_at: string | null;
  generation_runs: Array<{
    id: number; created_at: string; purpose: 'PREVIEW' | 'OFFICIAL'; status: string; output_page_count: number | null;
  }>;
};

export type RecordPage = { items: RequestRecord[]; total: number; totalPages: number; page: number };

export function formatRecordTime(date: string) {
  return new Date(date).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
}

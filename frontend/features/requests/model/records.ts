import type { Locale, TranslationKey } from '@/i18n';

export const recordStates = {
  DRAFT: 'workspace.draft', GENERATION_PENDING: 'workspace.queued', GENERATING: 'workspace.generating',
  READY: 'workspace.pdfReady', GENERATION_FAILED: 'workspace.pdfFailed', MATERIALIZED: 'workspace.materialized',
  SUPERSEDED: 'workspace.superseded', CANCELLED: 'workspace.cancelled',
} as const;

export type RequestRecord = {
  id: number;
  lock_version: number;
  revision_no: number;
  created_at: string;
  updated_at: string;
  status: keyof typeof recordStates;
  document_type: { code: string; name: string };
  release: { version_no: number };
};

export type DraftSelection = Pick<RequestRecord, 'id' | 'lock_version'>;

export type RecordDetail = RequestRecord & {
  document_id: number | null;
  cancelled_at: string | null;
  materialized_at: string | null;
  generation_runs: Array<{
    id: number; created_at: string; purpose: 'PREVIEW' | 'OFFICIAL'; status: string; output_page_count: number | null;
  }>;
};

export type RecordPage = { items: RequestRecord[]; total: number; totalPages: number; page: number };

export function formatRecordTime(date: string, locale: Locale) {
  return new Date(date).toLocaleString(locale === 'vi' ? 'vi-VN' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
}

export const generationLabels: Partial<Record<string, TranslationKey>> = {
  PENDING: 'workspace.pending', PROCESSING: 'workspace.processing', READY: 'workspace.ready',
  RETRYABLE_FAILED: 'workspace.retryPending', PERMANENT_FAILED: 'workspace.failed',
  SUPERSEDED: 'workspace.superseded', CANCELLED: 'workspace.cancelled',
};

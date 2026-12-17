'use client';

import { useState } from 'react';
import Image from 'next/image';
import { CalendarDays, Check, CheckSquare2, PenLine, TextCursorInput, UserRound } from 'lucide-react';
import SignatureModal from '@/components/signature/SignatureModal';
import PDFCoreViewer from '@/components/pdf/PDFCoreViewer';
import { pctToPx } from '@/lib/coordinate.helper';
import { getResolvedFieldLabel, getResolvedFieldPlaceholder, type SignFieldType } from '@/lib/sign-field.helper';
import { toast } from 'sonner';
import { SignatureAppearanceStamp } from '@/components/signing/SignatureAppearanceStamp';
import type { SignatureAppearanceConfig } from '@/components/signing/SignatureAppearancePicker';
import { DatePicker } from '@/components/ui/date-picker';

interface SignatureField {
  id: number;
  type: SignFieldType;
  pageIndex: number;
  page?: number;
  xPct: number;
  yPct: number;
  widthPct: number;
  heightPct: number;
  label?: string;
  placeholder?: string;
  assigned_signer_id?: number;
}

function isFullNameField(field: SignatureField) {
  return field.type === 'text' && getResolvedFieldLabel(field).trim().toLocaleLowerCase('vi') === 'họ và tên';
}

function displayDateToValue(value: string) {
  const parts = value.split('/');
  if (parts.length !== 3) return new Date().toISOString().split('T')[0];
  return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
}

function dateValueToDisplay(value: string) {
  const [year, month, day] = value.split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

function FieldTypeIcon({ field, className = 'h-4 w-4' }: { field: SignatureField; className?: string }) {
  if (field.type === 'signature') return <PenLine className={className} aria-hidden="true" />;
  if (field.type === 'date') return <CalendarDays className={className} aria-hidden="true" />;
  if (field.type === 'checkbox') return <CheckSquare2 className={className} aria-hidden="true" />;
  if (isFullNameField(field)) return <UserRound className={className} aria-hidden="true" />;
  return <TextCursorInput className={className} aria-hidden="true" />;
}

function PendingFieldPreview({ field, compact }: { field: SignatureField; compact: boolean }) {
  if (field.type === 'checkbox') {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-[3px] bg-white/95 text-amber-600">
        <span className="flex h-[72%] w-[72%] items-center justify-center rounded-[4px] border-2 border-current bg-amber-50/80">
          <Check className="h-[72%] w-[72%] opacity-0 transition-opacity group-hover:opacity-40" aria-hidden="true" />
        </span>
        <span className="sr-only">{getResolvedFieldLabel(field)}</span>
      </div>
    );
  }

  const label = getResolvedFieldLabel(field);
  const preview =
    field.type === 'date'
      ? 'dd/mm/yyyy'
      : isFullNameField(field)
        ? 'Họ tên người ký'
        : field.type === 'signature'
          ? 'Chọn chữ ký'
          : getResolvedFieldPlaceholder(field);

  return (
    <div className="flex h-full min-w-0 flex-col justify-center overflow-hidden rounded-[3px] bg-white/95 px-2 py-1 text-slate-800">
      <div className="flex min-w-0 items-center gap-1.5">
        <FieldTypeIcon field={field} className="h-3.5 w-3.5 shrink-0 text-amber-600" />
        <span className="truncate text-[11px] font-semibold leading-4">{label}</span>
      </div>
      {!compact ? <span className="mt-0.5 truncate text-[10px] leading-3 text-slate-500">{preview}</span> : null}
    </div>
  );
}

function CompletedFieldPreview({ field, value }: { field: SignatureField; value: string }) {
  if (field.type === 'checkbox') {
    return (
      <div className="flex h-full w-full items-center justify-center rounded-[3px] bg-emerald-50 text-emerald-700">
        <Check className="h-[72%] w-[72%] stroke-[3]" aria-hidden="true" />
        <span className="sr-only">Đã đánh dấu</span>
      </div>
    );
  }

  return (
    <div className="flex h-full min-w-0 items-center gap-1.5 overflow-hidden rounded-[3px] bg-emerald-50/95 px-2 py-1 text-emerald-900">
      <FieldTypeIcon field={field} className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
      <span className="truncate text-[11px] font-semibold">{value}</span>
    </div>
  );
}

function FieldValueDialog({
  field,
  value,
  onValueChange,
  onCancel,
  onConfirm,
}: {
  field: SignatureField;
  value: string;
  onValueChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm"
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={getResolvedFieldLabel(field)}
        tabIndex={-1}
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/50 bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b bg-gradient-to-r from-blue-50 to-white px-6 py-5">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
              <FieldTypeIcon field={field} />
            </span>
            <div>
              <div className="font-bold text-slate-900">{getResolvedFieldLabel(field)}</div>
              <p className="mt-0.5 text-xs text-slate-500">
                Thông tin sẽ được ghi vào đúng vị trí trên tài liệu
              </p>
            </div>
          </div>
        </div>
        <div className="p-6">
          {field.type === 'date' ? (
            <DatePicker
              value={displayDateToValue(value)}
              onChange={(nextValue) => onValueChange(dateValueToDisplay(nextValue))}
              className="mb-5 h-12"
              placeholder="Chọn ngày"
              aria-label={getResolvedFieldLabel(field)}
            />
          ) : (
            <input
              type="text"
              autoFocus
              placeholder={getResolvedFieldPlaceholder(field)}
              value={value}
              className="mb-5 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-4 focus:ring-blue-100"
              onChange={(event) => onValueChange(event.target.value)}
            />
          )}
          <div className="flex gap-3">
            <button
              type="button"
              className="h-11 flex-1 rounded-xl border border-slate-300 font-medium text-slate-700 transition hover:bg-slate-50"
              onClick={onCancel}
            >
              Hủy
            </button>
            <button
              type="button"
              className="h-11 flex-1 rounded-xl bg-blue-600 font-semibold text-white shadow-sm transition hover:bg-blue-700 hover:shadow-md"
              onClick={onConfirm}
            >
              Xác nhận
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface PDFSigningViewerProps {
  pdfUrl: string;
  withCredentials?: boolean;
  requestedField?: SignatureField | null;
  requestedFieldRef?: React.RefCallback<HTMLDivElement>;
  fitMode?: 'width' | 'page';
  fields: SignatureField[];
  signerId: number;
  onFieldClick: (field: SignatureField) => void;
  signatureData?: string;
  currentFieldId?: number;
  completedFieldIds?: number[];
  guidedMode?: boolean;
  onFieldComplete?: (fieldId: number, signature: string) => void;
  onFieldClear?: (fieldId: number) => void;
  existingFieldValues?: Record<number, string>;
  readOnly?: boolean;
  manageSignatureExternally?: boolean;
  signatureAppearance?: SignatureAppearanceConfig;
  signatureSignerName?: string;
  signatureSignerPosition?: string | null;
  signatureSigningTimeLabel?: string;
}

export default function PDFSigningViewer({
  pdfUrl,
  withCredentials = false,
  requestedField,
  requestedFieldRef,
  fitMode = 'page',
  fields,
  signerId,
  onFieldClick,
  currentFieldId,
  completedFieldIds = [],
  guidedMode = false,
  onFieldComplete,
  onFieldClear,
  existingFieldValues = {},
  readOnly = false,
  manageSignatureExternally = false,
  signatureAppearance,
  signatureSignerName = 'Người ký',
  signatureSignerPosition,
  signatureSigningTimeLabel = 'Khi xác nhận',
}: PDFSigningViewerProps) {
  const [activeFieldId, setActiveFieldId] = useState<number | null>(null);
  const [draftFieldValue, setDraftFieldValue] = useState('');
  const [newFieldValues, setNewFieldValues] = useState<Record<number, string>>({});
  const fieldValues = { ...existingFieldValues, ...newFieldValues };

  const myFields = fields.filter((field) => !field.assigned_signer_id || field.assigned_signer_id === signerId);
  const activeSignatureField =
    myFields.find((field) => field.id === activeFieldId && field.type === 'signature') || null;
  const activeValueField =
    myFields.find((field) => field.id === activeFieldId && field.type !== 'signature' && field.type !== 'checkbox') || null;

  const openField = (field: SignatureField) => {
    if (readOnly) return;
    const hasSigned = field.id in fieldValues || completedFieldIds.includes(field.id);
    const isDisabled = guidedMode && field.id !== currentFieldId && !hasSigned;
    if (isDisabled) return;
    onFieldClick(field);
    if (manageSignatureExternally && field.type === 'signature') return;
    if (field.type === 'checkbox') {
      if (hasSigned) {
        setNewFieldValues((prev) => {
          const next = { ...prev };
          delete next[field.id];
          return next;
        });
        onFieldClear?.(field.id);
      } else {
        setNewFieldValues((prev) => ({ ...prev, [field.id]: 'true' }));
        onFieldComplete?.(field.id, 'true');
      }
      return;
    }
    setDraftFieldValue(fieldValues[field.id] || '');
    setActiveFieldId(field.id);
  };

  const confirmActiveValueField = () => {
    if (!activeValueField) return;
    const value = activeValueField.type === 'date'
      ? draftFieldValue || new Date().toLocaleDateString('vi-VN')
      : draftFieldValue;
    if (activeValueField.type !== 'date' && value.trim() === '') {
      toast.error('Vui lòng nhập nội dung');
      return;
    }
    setNewFieldValues((prev) => ({ ...prev, [activeValueField.id]: value }));
    setActiveFieldId(null);
    onFieldComplete?.(activeValueField.id, value);
  };

  return (
    <div className="h-full min-h-0">
      <div className="h-full min-h-0">
        <PDFCoreViewer
          pdfUrl={pdfUrl}
          withCredentials={withCredentials}
          requestedPage={requestedField ? requestedField.pageIndex + 1 : null}
          fitMode={fitMode}
          loading={!pdfUrl}
          loadingLabel="Đang tải PDF..."
          errorTitle="Không thể tải PDF"
          backgroundClassName="bg-gray-200"
          toolbarClassName="border-b bg-gray-100"
          compactMobileToolbar
          renderOverlay={({ pageNumber, pageWidth, pageHeight }) => {
            const pageFields = myFields.filter((field) => field.pageIndex === pageNumber - 1);

            return (
              <div className="pointer-events-none absolute left-0 top-0 h-full w-full">
                {pageFields.map((field) => {
                  const isActive = field.id === activeFieldId;
                  const hasSigned = field.id in fieldValues || completedFieldIds.includes(field.id);
                  const isCurrent = guidedMode && field.id === currentFieldId;
                  const isDisabled = guidedMode && !isCurrent && !hasSigned;
                  const boxPx = pctToPx(field, pageWidth, pageHeight);

                  return (
                    <div
                      key={field.id}
                      ref={requestedField?.id === field.id ? requestedFieldRef : undefined}
                      id={`field-${field.id}`}
                      data-field-type={field.type}
                      className={`group pointer-events-auto absolute overflow-visible rounded-md border-2 outline-none transition-all duration-150 ${
                        isCurrent && !isActive
                          ? 'z-30 animate-pulse border-blue-600 bg-white shadow-xl ring-4 ring-blue-200'
                          : isActive
                            ? 'z-20 border-blue-600 bg-white shadow-xl ring-4 ring-blue-100'
                            : hasSigned
                              ? field.type === 'signature'
                                ? 'cursor-pointer border-emerald-500 bg-transparent hover:ring-4 hover:ring-emerald-100'
                                : 'cursor-pointer border-emerald-500 bg-emerald-50 shadow-sm hover:ring-4 hover:ring-emerald-100'
                              : isDisabled
                                ? 'cursor-not-allowed border-slate-300 bg-slate-100 opacity-55'
                                : 'cursor-pointer border-amber-400 bg-white shadow-sm hover:-translate-y-0.5 hover:border-amber-500 hover:shadow-lg focus-visible:ring-4 focus-visible:ring-amber-200'
                      }`}
                      style={{
                        left: `${boxPx.left}px`,
                        top: `${boxPx.top}px`,
                        width: `${boxPx.width}px`,
                        height: `${boxPx.height}px`,
                      }}
                      onClick={() => openField(field)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openField(field);
                        }
                      }}
                      role="button"
                      tabIndex={isDisabled ? -1 : 0}
                      aria-label={`${getResolvedFieldLabel(field)}${hasSigned ? ', đã hoàn thành, nhấn để chỉnh sửa' : ', bắt buộc'}`}
                      aria-disabled={isDisabled}
                      title={hasSigned ? `${getResolvedFieldLabel(field)} · Nhấn để chỉnh sửa` : getResolvedFieldLabel(field)}
                    >
                      {hasSigned ? (
                        field.type === 'signature' && signatureAppearance ? (
                          <SignatureAppearanceStamp
                            config={signatureAppearance}
                            signatureImageSrc={fieldValues[field.id]}
                            signerName={signatureSignerName}
                            signerPosition={signatureSignerPosition}
                            signingTimeLabel={signatureSigningTimeLabel}
                            digital={false}
                            compact
                            autoVertical={boxPx.height > boxPx.width}
                          />
                        ) : field.type === 'signature' ? (
                          <Image
                            src={fieldValues[field.id]}
                            alt="Chữ ký đã hoàn thành"
                            width={Math.max(1, Math.round(boxPx.width))}
                            height={Math.max(1, Math.round(boxPx.height))}
                            unoptimized
                            className="h-full w-full object-contain p-1"
                          />
                        ) : (
                          <CompletedFieldPreview field={field} value={fieldValues[field.id]} />
                        )
                      ) : (
                        <PendingFieldPreview field={field} compact={boxPx.height < 36} />
                      )}
                    </div>
                  );
                })}
              </div>
            );
          }}
        />
      </div>
      {activeValueField ? (
        <FieldValueDialog
          field={activeValueField}
          value={draftFieldValue}
          onValueChange={setDraftFieldValue}
          onCancel={() => setActiveFieldId(null)}
          onConfirm={confirmActiveValueField}
        />
      ) : null}
      <SignatureModal
        open={!!activeSignatureField}
        signerName="Người ký"
        title={activeSignatureField ? getResolvedFieldLabel(activeSignatureField) : 'Ký tài liệu'}
        onClose={() => setActiveFieldId(null)}
        onConfirm={(signature) => {
          if (!activeSignatureField) return;
          setNewFieldValues((prev) => ({
            ...prev,
            [activeSignatureField.id]: signature,
          }));
          setActiveFieldId(null);
          onFieldComplete?.(activeSignatureField.id, signature);
        }}
      />
    </div>
  );
}

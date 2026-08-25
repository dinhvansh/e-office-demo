'use client';

import Image from 'next/image';
import { Check } from 'lucide-react';

export type SignatureAppearanceConfig = {
  appearanceType: 'TEXT_ONLY' | 'IMAGE_ONLY' | 'IMAGE_AND_TEXT' | 'INVISIBLE';
  useSignerImage: boolean;
  useSeal: boolean;
  showSignerName: boolean;
  showPosition: boolean;
  showSigningTime: boolean;
  showIssuer: boolean;
  customLabel: string | null;
  layout: 'AUTO' | 'LEFT_IMAGE_RIGHT_TEXT' | 'TOP_IMAGE_BOTTOM_TEXT';
};

export function SignatureAppearanceStamp({
  config,
  signatureImageSrc,
  signerName,
  signerPosition,
  signingTimeLabel = 'dd/MM/yyyy HH:mm:ss',
  issuer,
  digital,
  compact = false,
  autoVertical = false,
  showPlaceholderValues = false,
  showInvisibleLabel = false,
}: {
  config: SignatureAppearanceConfig;
  signatureImageSrc?: string | null;
  signerName: string;
  signerPosition?: string | null;
  signingTimeLabel?: string;
  issuer?: string | null;
  digital: boolean;
  compact?: boolean;
  autoVertical?: boolean;
  showPlaceholderValues?: boolean;
  showInvisibleLabel?: boolean;
}) {
  if (config.appearanceType === 'INVISIBLE') {
    return showInvisibleLabel ? (
      <span className="m-auto text-center text-slate-500">Không tạo hình hiển thị trên PDF</span>
    ) : null;
  }

  const showImage = config.useSignerImage
    && Boolean(signatureImageSrc)
    && (config.appearanceType === 'IMAGE_ONLY' || config.appearanceType === 'IMAGE_AND_TEXT');
  const showText = config.appearanceType === 'TEXT_ONLY' || config.appearanceType === 'IMAGE_AND_TEXT' || !showImage;
  const vertical = config.layout === 'TOP_IMAGE_BOTTOM_TEXT' || (config.layout === 'AUTO' && autoVertical);
  const defaultLabel = digital ? 'ĐÃ KÝ SỐ' : 'ĐÃ XÁC NHẬN ĐIỆN TỬ';
  const imageSizeClass = showText
    ? vertical ? 'h-1/2 w-full' : compact ? 'h-full w-[42%] shrink-0' : 'h-full w-1/2'
    : 'h-full w-full';
  const compactLineClass = compact ? 'whitespace-normal break-words' : 'truncate';

  return (
    <div
      data-signature-appearance={config.appearanceType}
      className={`${vertical ? 'flex-col' : 'items-center'} flex h-full w-full min-w-0 overflow-hidden bg-white/95 ${compact ? 'gap-0 p-0' : 'gap-3 p-3'}`}
    >
      {showImage ? (
        <div className={`${imageSizeClass} relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden rounded bg-slate-100`}>
          <Image
            src={signatureImageSrc!}
            alt="Ảnh chữ ký"
            width={240}
            height={96}
            unoptimized
            className="max-h-full max-w-full object-contain"
          />
        </div>
      ) : null}
      {showText ? (
        <div className={`${showImage ? (vertical ? 'h-1/2 w-full' : 'h-full min-w-0 flex-1') : 'h-full w-full'} flex flex-col justify-center overflow-hidden ${compact ? 'px-px text-[6px] leading-[1.05]' : 'text-xs leading-5'}`}>
          <strong className={`flex items-start gap-0.5 text-emerald-700 ${compactLineClass}`}>
            {digital ? <Check className={compact ? 'h-2 w-2 shrink-0 stroke-[3]' : 'h-4 w-4 shrink-0 stroke-[3]'} /> : null}
            <span className={compactLineClass}>{config.customLabel || defaultLabel}</span>
          </strong>
          {config.showSignerName ? <div className={`${compactLineClass} font-bold text-slate-900`}>{signerName || 'Người ký'}</div> : null}
          {config.showPosition && (signerPosition || showPlaceholderValues) ? <div className={`${compactLineClass} text-slate-700`}>Chức vụ: {signerPosition || '—'}</div> : null}
          {config.showSigningTime ? <div className={`${compactLineClass} text-slate-700`}>Thời gian ký: {signingTimeLabel}</div> : null}
          {config.showIssuer && digital && (issuer || showPlaceholderValues) ? <div className={`${compactLineClass} text-slate-700`}>Chứng thư số: {issuer || '—'}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

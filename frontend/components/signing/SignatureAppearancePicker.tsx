'use client';

import Image from 'next/image';
import { Check } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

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

export const DEFAULT_SIGNER_APPEARANCE: SignatureAppearanceConfig = {
  appearanceType: 'IMAGE_AND_TEXT',
  useSignerImage: true,
  useSeal: false,
  showSignerName: true,
  showPosition: true,
  showSigningTime: true,
  showIssuer: true,
  customLabel: null,
  layout: 'AUTO',
};

const PRESETS: Array<{ id: string; name: string; description: string; recommended?: boolean; config: SignatureAppearanceConfig }> = [
  {
    id: 'standard',
    name: 'Tiêu chuẩn',
    description: 'Ảnh chữ ký và thông tin chứng thư',
    recommended: true,
    config: DEFAULT_SIGNER_APPEARANCE,
  },
  {
    id: 'organization',
    name: 'Chữ ký và con dấu',
    description: 'Dùng ảnh chữ ký cá nhân kèm con dấu',
    config: { ...DEFAULT_SIGNER_APPEARANCE, useSeal: true },
  },
  {
    id: 'minimal',
    name: 'Tối giản',
    description: 'Chỉ tên người ký và thời gian',
    config: {
      ...DEFAULT_SIGNER_APPEARANCE,
      appearanceType: 'TEXT_ONLY',
      useSignerImage: false,
      showPosition: false,
      showIssuer: false,
    },
  },
  {
    id: 'image',
    name: 'Chỉ hình ảnh',
    description: 'Chỉ hiện ảnh chữ ký, không hiện nội dung chữ',
    config: { ...DEFAULT_SIGNER_APPEARANCE, appearanceType: 'IMAGE_ONLY' },
  },
  {
    id: 'invisible',
    name: 'Không hiển thị',
    description: 'Vẫn ký số PAdES nhưng không tạo hình hiển thị',
    config: {
      ...DEFAULT_SIGNER_APPEARANCE,
      appearanceType: 'INVISIBLE',
      useSignerImage: false,
      showSignerName: false,
      showPosition: false,
      showSigningTime: false,
      showIssuer: false,
    },
  },
];

export function SignatureAppearancePicker({
  value,
  onChange,
  signerName,
  digital,
  disabled = false,
  signatureImageSrc,
}: {
  value: SignatureAppearanceConfig;
  onChange: (value: SignatureAppearanceConfig) => void;
  signerName: string;
  digital: boolean;
  disabled?: boolean;
  signatureImageSrc?: string | null;
}) {
  const update = (patch: Partial<SignatureAppearanceConfig>) => onChange({ ...value, ...patch });
  const showImage = value.appearanceType === 'IMAGE_ONLY' || value.appearanceType === 'IMAGE_AND_TEXT';
  const showText = value.appearanceType === 'TEXT_ONLY' || value.appearanceType === 'IMAGE_AND_TEXT';
  const defaultLabel = digital ? 'ĐÃ KÝ SỐ' : 'ĐÃ XÁC NHẬN ĐIỆN TỬ';
  const availablePresets = PRESETS.filter((preset) => digital || preset.id !== 'organization');
  const selectedPresetId = availablePresets.find(
    (preset) => JSON.stringify(value) === JSON.stringify(preset.config),
  )?.id ?? 'custom';

  return <div className="space-y-4 rounded-lg border bg-slate-50 p-3">
    <div>
      <p className="font-semibold text-slate-900">Chọn cách hiển thị chữ ký</p>
      <p className="text-xs text-slate-600">Phần hiển thị không thay thế giá trị mật mã của chữ ký số.</p>
    </div>
    <div className="space-y-1">
      <label className="block text-sm font-medium text-slate-800">Mẫu hiển thị</label>
      <Select
        value={selectedPresetId}
        disabled={disabled}
        onValueChange={(presetId) => {
          const preset = availablePresets.find((item) => item.id === presetId);
          if (preset) onChange({ ...preset.config });
        }}
      >
        <SelectTrigger className="h-11 bg-white">
          <SelectValue placeholder="Chọn mẫu hiển thị" />
        </SelectTrigger>
        <SelectContent>
        {availablePresets.map((preset) => (
          <SelectItem key={preset.id} value={preset.id}>
            {preset.name}{preset.recommended ? ' (Đề xuất)' : ''} — {preset.description}
          </SelectItem>
        ))}
        {selectedPresetId === 'custom' ? <SelectItem value="custom">Tùy chỉnh</SelectItem> : null}
        </SelectContent>
      </Select>
    </div>
    <div className={`${value.layout === 'TOP_IMAGE_BOTTOM_TEXT' ? 'flex-col' : 'items-center'} flex min-h-28 gap-3 rounded-lg border bg-white p-3 text-xs`}>
      {showImage ? (
        <div className="flex min-h-16 min-w-24 items-center justify-center overflow-hidden rounded bg-slate-100 text-slate-500">
          {signatureImageSrc ? (
            <Image src={signatureImageSrc} alt="Chữ ký vừa vẽ" width={240} height={96} unoptimized className="max-h-20 max-w-40 object-contain" />
          ) : 'Ảnh / dấu'}
        </div>
      ) : null}
      {showText ? <div className="leading-5"><strong className="inline-flex items-center gap-1 text-emerald-700">{digital ? <Check className="h-4 w-4 stroke-[3]" /> : null}{value.customLabel || defaultLabel}</strong>{value.showSignerName ? <><br/><b>{signerName || 'Người ký'}</b></> : null}{value.showPosition ? <><br/>Chức vụ: …</> : null}{value.showSigningTime ? <><br/>Thời gian ký: dd/MM/yyyy HH:mm:ss</> : null}{value.showIssuer && digital ? <><br/>Chứng thư số: Viettel-CA</> : null}</div> : null}
      {value.appearanceType === 'INVISIBLE' ? <span className="m-auto text-slate-500">Không tạo hình hiển thị trên PDF</span> : null}
    </div>
    <details className="rounded-lg border bg-white p-3">
      <summary className="cursor-pointer text-sm font-medium">Tùy chỉnh mẫu đã chọn</summary>
      <div className="mt-3 grid gap-3 text-xs">
        <div className="space-y-1">
          <label className="block">Bố cục</label>
          <Select
            value={value.layout}
            disabled={disabled || value.appearanceType !== 'IMAGE_AND_TEXT'}
            onValueChange={(layout) => update({ layout: layout as SignatureAppearanceConfig['layout'] })}
          >
            <SelectTrigger className="bg-white"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="AUTO">Tự động</SelectItem>
              <SelectItem value="LEFT_IMAGE_RIGHT_TEXT">Ảnh trái, chữ phải</SelectItem>
              <SelectItem value="TOP_IMAGE_BOTTOM_TEXT">Ảnh trên, chữ dưới</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <input className="rounded border p-2" maxLength={120} disabled={disabled} placeholder={`Nhãn mặc định: ${defaultLabel}`} value={value.customLabel || ''} onChange={(event) => update({ customLabel: event.target.value || null })} />
        <div className="flex flex-wrap gap-x-3 gap-y-2">
          {([
            ['useSignerImage', 'Ảnh chữ ký'],
            ['useSeal', 'Con dấu'],
            ['showSignerName', 'Tên người ký'],
            ['showPosition', 'Chức vụ'],
            ['showSigningTime', 'Thời gian'],
            ['showIssuer', 'Issuer'],
          ] as const).map(([key, label]) => <label key={key} className="flex items-center gap-1">
            <input type="checkbox" checked={value[key]} disabled={disabled || (!digital && (key === 'showIssuer' || key === 'useSeal'))} onChange={(event) => update({ [key]: event.target.checked })} />
            {label}
          </label>)}
        </div>
      </div>
    </details>
  </div>;
}

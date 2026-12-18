import { issues } from './layout';
import { sensitiveInput } from '../../ai-skills';
import type { Entity, Field, Manifest } from './types';

const catalogue: { field: Field; match: RegExp; reason: string }[] = [
  { field: { key: 'supplier', label: 'Nhà cung cấp', type: 'TEXT' }, match: /nhà cung cấp|supplier|mua hàng|purchase/,
    reason: 'Xác định đơn vị cung cấp hàng hóa.' },
  { field: { key: 'budget', label: 'Ngân sách', type: 'MONEY', currency: 'VND' }, match: /ngân sách|budget|mua hàng|purchase/,
    reason: 'Đối chiếu chi phí dự kiến với số tiền đề nghị.' },
  { field: { key: 'destination', label: 'Điểm đến', type: 'TEXT' }, match: /điểm đến|công tác|destination|travel/,
    reason: 'Ghi địa điểm của chuyến công tác.' },
  { field: { key: 'has_flight', label: 'Đăng ký vé máy bay', type: 'BOOLEAN' }, match: /máy bay|vé bay|flight|công tác|travel/,
    reason: 'Ghi nhận nhu cầu đặt vé để dùng trong điều kiện của quy trình.' },
  { field: { key: 'payment_note', label: 'Nội dung thanh toán', type: 'TEXT' }, match: /thanh toán|payment/,
    reason: 'Ghi lý do chi tiền trên phiếu.' },
];

const normalize = (value: string) => value.trim().normalize('NFC').toLowerCase();
export function analyse(brief: string, entity: Entity) {
  const text = normalize(brief);
  const approval = /duyệt|ngưỡng|approv|threshold/.test(text);
  const clarify = approval && !/(?:trên|dưới|từ|vượt|over|above|[<>]=?)\s*\d|(?:nếu|khi|when|if)\s+\S+/.test(text);
  const matches = catalogue.filter(item => item.match.test(text));
  const options = matches.filter(({ field }) => !entity.fields.some(existing =>
    existing.key === field.key || normalize(existing.label) === normalize(field.label)));
  const error = sensitiveInput(text)
    ? 'Chỉ dùng ví dụ giả lập, không nhập bí mật hoặc dữ liệu nhạy cảm.'
    : text.length < 12 ? 'Mô tả cần ít nhất 12 ký tự.'
    : !matches.length ? 'Hãy mô tả nhu cầu mua hàng, công tác hoặc thanh toán.'
    : !options.length ? 'Các trường phù hợp đã có trong nhóm này.' : '';
  return { approval, clarify, options, error };
}

export function previewChanges(manifest: Manifest, entity: Entity, additions: Field[]) {
  const layout = manifest.forms.find(form => form.entity === entity.key);
  if (!layout?.sections[0]) return { error: 'Tạo một phần trên biểu mẫu trước khi thêm trường.' };
  if (!additions.length) return { error: 'Chọn ít nhất một trường để áp dụng.' };
  const keys = additions.map(field => field.key);
  const fields = [...entity.fields, ...additions.map(field => ({ ...field, required: false }))];
  if (fields.length > 100) return { error: 'Mỗi nhóm chỉ được có tối đa 100 trường.' };
  if (new Set(fields.map(field => field.key)).size !== fields.length) return { error: 'Mã trường đã tồn tại.' };
  const next = { ...manifest,
    entities: manifest.entities.map(item => item.key === entity.key ? { ...item, fields } : item),
    forms: manifest.forms.map(form => form !== layout ? form : { ...form, sections: form.sections.map((section, i) =>
      i ? section : { ...section, fields: [...section.fields, ...keys] }) }),
    views: manifest.views?.map(view => view.entity === entity.key && view.type === 'FORM'
      ? { ...view, fields: [...view.fields, ...keys] } : view),
  };
  return { next, error: issues(next)[0], section: layout.sections[0].title };
}

export function repairOptions(manifest: Manifest) {
  const options: { id: string; description: string; entity: number; field: number; patch: Partial<Field> }[] = [];
  manifest.entities.forEach((group, entity) => group.fields.forEach((item, field) => {
    if (item.sensitive) return;
    const key = group.key + '.' + item.key;
    if (!item.label.trim()) {
      const label = item.key.replaceAll('_', ' ');
      options.push({ id: key + '.label', description: key + ' · Đặt nhãn “' + label + '”', entity, field, patch: { label } });
    }
    const currency = item.currency?.trim().toUpperCase();
    if (item.type === 'MONEY' && currency && /^[A-Z]{3}$/.test(currency) && currency !== item.currency)
      options.push({ id: key + '.currency', description: key + ' · Chuẩn hóa mã tiền thành ' + currency,
        entity, field, patch: { currency } });
  }));
  return options;
}

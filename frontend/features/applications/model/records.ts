import type { Entity, Field, Manifest, Values, View } from './types';
import type { Row } from '../api/records';
import { visible, writable } from './layout';

export const states = { DRAFT: 'Bản nháp', ACTIVE: 'Đang dùng', INACTIVE: 'Tạm ngưng', ARCHIVED: 'Đã lưu trữ' };
export const events: Record<string, string> = {
  created: 'Tạo mới', updated: 'Chỉnh sửa', inactive: 'Tạm ngưng', active: 'Kích hoạt', archived: 'Lưu trữ',
};
export const time = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });
export function display(value: unknown, field?: Field): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Có' : 'Không';
  if (Array.isArray(value)) return field?.type === 'MULTI_CHOICE' ? value.join(', ') : value.length + ' dòng';
  if (field?.type === 'DATE') return String(value).split('-').reverse().join('/');
  if (field?.type === 'DATETIME') return time(String(value));
  if (field?.type === 'MONEY' || field?.type === 'DECIMAL' || field?.type === 'COMPUTED') {
    const [whole, fraction] = String(value).split('.');
    return whole.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (fraction ? ',' + fraction : '') + (field.currency ? ' ' + field.currency : '');
  }
  return String(value);
}
export function columns(entity: Entity, view?: View) {
  return (view ? view.fields.map(key => entity.fields.find(f => f.key === key)) : entity.fields)
    .filter((field): field is Field => !!field && !field.sensitive);
}
export function rowName(entity: Entity, row: Row) {
  const fields = entity.fields.filter(f => !f.sensitive && f.type === 'TEXT' && row.values[f.key]);
  return fields.slice(0, 2).map(f => display(row.values[f.key])).join(' · ') || row.id;
}
export function sections(manifest: Manifest, entity: Entity, values: Values, row?: Row, readonly = false) {
  const form = manifest.forms.find(item => item.entity === entity.key);
  const detail = readonly && manifest.views?.find(item => item.entity === entity.key && item.type === 'DETAIL');
  const groups = detail ? [{ title: detail.label, fields: detail.fields }] :
    form?.sections ?? [{ title: entity.label ?? entity.key, fields: entity.fields.map(f => f.key) }];
  return groups.map(group => ({ title: group.title, fields: group.fields.flatMap(key => {
    const field = entity.fields.find(f => f.key === key);
    if (!field || field.sensitive || !visible(field, values) || (row && !row.field_keys.includes(key))) return [];
    return [field];
  }) })).filter(group => group.fields.length);
}
export function payload(entity: Entity, values: Values, row?: Row) {
  const data = writable(entity, values);
  if (row && entity.master) delete data.code;
  return data;
}
export function importRows(text: string) {
  if (text.length > 1_048_576) return null;
  try {
    const rows: unknown = JSON.parse(text);
    return Array.isArray(rows) && rows.length > 0 && rows.length <= 100 &&
      rows.every(x => x && typeof x === 'object' && !Array.isArray(x)) ? rows as Values[] : null;
  } catch { return null; }
}

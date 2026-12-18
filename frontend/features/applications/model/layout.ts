import type { Entity, Field, FieldType, Manifest, Section } from './types';
export function nextKey(prefix: string, existing: { key: string }[]) {
  let i = 1;
  const keys = new Set(existing.map(item => item.key));
  while (keys.has(prefix + i)) i++;
  return prefix + i;
}
export function fieldFor(type: FieldType, key: string, label: string, target?: string): Field {
  const base = { type, key, label };
  switch (type) {
    case 'CHOICE': case 'MULTI_CHOICE': return { ...base, choices: ['Lựa chọn 1', 'Lựa chọn 2'] };
    case 'MONEY': return { ...base, currency: 'VND' };
    case 'REFERENCE': return { ...base, referenceEntity: target };
    case 'ARRAY': return { ...base, maxRows: 30, children: [{ key: 'amount', type: 'DECIMAL', label: 'Giá trị' }] };
    default: return base;
  }
}
export function withEntity(manifest: Manifest, entity: Entity, sections: Section[]): Manifest {
  const rest = manifest.forms.filter(form => form.entity !== entity.key);
  return { ...manifest, entities: manifest.entities.map(item => item.key === entity.key ? entity : item),
    forms: [...rest, { entity: entity.key, sections }] };
}
export function moveField(sections: Section[], key: string, destination: number, index: number) {
  if (!sections[destination]) return sections;
  const moved = sections.map(section => ({ ...section, fields: section.fields.filter(id => id !== key) }));
  moved[destination].fields.splice(index, 0, key);
  return moved.filter(section => section.fields.length);
}
export function visible(field: Field, values: Record<string, unknown>) {
  const condition = field.visibleWhen;
  if (!condition) return true;
  const raw = values[condition.field];
  return (typeof raw === 'string' ? raw.normalize('NFC').trim() : raw) === condition.equals;
}
export function writable(entity: Entity, values: Record<string, unknown>) {
  return Object.fromEntries(entity.fields.filter(field => !field.sensitive && field.type !== 'COMPUTED' &&
    visible(field, values) && Object.hasOwn(values, field.key)).map(field => [field.key, values[field.key]]));
}
export function issues(manifest: Manifest): string[] {
  const results: string[] = [];
  for (const entity of manifest.entities) {
    for (const field of entity.fields) {
      if (!field.label.trim()) results.push('Nhập nhãn cho ' + field.key);
      if (field.type === 'COMPUTED' && (!field.formula || field.formula.args.some(arg => !arg.field))) results.push('Hoàn tất công thức cho ' + field.label);
      if (field.type === 'REFERENCE' && !field.referenceEntity) results.push('Chọn danh mục cho ' + field.label);
      if (field.type === 'MONEY' && !/^[A-Z]{3}$/.test(field.currency ?? '')) results.push('Đơn vị tiền cần 3 ký tự.');
    }
  }
  return results;
}

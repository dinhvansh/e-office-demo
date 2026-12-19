import type { Entity, Guidance, Rule, Values } from './types';
import { visible } from './layout';

export function evaluateRule(test: Rule, values: Values) {
  const raw = values[test.field];
  const current = typeof test.value === 'number' && typeof raw === 'string' && /^-?\d+(?:\.\d+)?$/.test(raw)
    && Number.isFinite(Number(raw)) ? Number(raw) : raw;
  if (current == null || current === '' || typeof current !== typeof test.value) return undefined;
  if (test.op === 'eq') return current === test.value;
  if (test.op === 'ne') return current !== test.value;
  if (typeof current !== 'number' || typeof test.value !== 'number') return undefined;
  switch (test.op) {
    case 'gt': return current > test.value;
    case 'gte': return current >= test.value;
    case 'lt': return current < test.value;
    case 'lte': return current <= test.value;
  }
}
export function routeSteps(guide: Guidance, entity: Entity, values: Values) {
  const allowed = Object.fromEntries(entity.fields.filter(f => !f.sensitive && visible(f, values)).map(f => [f.key, values[f.key]]));
  return guide.steps.map(step => {
    const flags = step.when.map(test => evaluateRule(test, allowed));
    const any = step.match === 'ANY';
    const matched = !flags.length ? true : flags.includes(any) ? any : flags.includes(undefined) ? undefined : !any;
    return { step, matched, target: matched === undefined ? 'Chờ dữ liệu' : matched ? step.target : step.otherwise ?? 'Bỏ qua' };
  });
}
export const formatValue = (v: unknown) => typeof v === 'boolean' ? (v ? 'Có' : 'Không') :
  typeof v === 'number' ? v.toLocaleString('vi-VN') : String(v ?? '—');
export const symbols = { eq: '=', ne: '≠', gt: '>', gte: '≥', lt: '<', lte: '≤' };
export const kinds = { APPROVAL: 'Phê duyệt', NOTIFY: 'Thông báo', EMAIL: 'Email', HTTPS: 'HTTPS' };
export function placeholders(text: string) {
  return [...new Set(Array.from(text.matchAll(/\{\{\s*([a-z][a-z0-9_]{0,63})\s*\}\}/g), m => m[1]))];
}

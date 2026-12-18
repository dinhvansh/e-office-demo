import type { PreviewNode } from '../hooks/usePreviewNodes';
import type { WorkflowBlock } from './configuration';

export type Variable = { key: string; group: string; label: string; value: unknown };
export type SampleField = { key: string; label?: string; sensitive?: boolean; computed?: boolean };
export type SourceContext = { fields: SampleField[]; sample: string; version: number };
export type Simulation = { variables: Variable[]; subject: string; body: string; error: string };
const token = /\{\{([^{}]+)\}\}/g;

function fieldValue(root: unknown, key: string) {
  return key.split('.').reduce<unknown>((parent, part) => parent && typeof parent === 'object' && Object.hasOwn(parent, part)
    ? (parent as Record<string, unknown>)[part] : undefined, root);
}

function initialVariables(context?: SourceContext): Variable[] {
  const items: Variable[] = [
    { key: 'creator.name', group: 'Người gửi mẫu', label: 'Họ tên', value: 'Nguyễn Minh Anh' },
    { key: 'creator.employee_code', group: 'Người gửi mẫu', label: 'Mã nhân viên', value: 'NV001' },
    { key: 'creator.email', group: 'Người gửi mẫu', label: 'Email', value: 'minhanh@example.com' },
  ];
  if (!context) return items;
  let sample: unknown;
  try { sample = JSON.parse(context.sample); } catch { sample = {}; }
  for (const field of context.fields) {
    if (field.sensitive || field.key.includes('[]') || context.fields.some(f => f.sensitive && f.key.startsWith(field.key + '[].'))) continue;
    const zone = /^(creator|system|document)\./.test(field.key) ? 'system_context' : field.computed ? 'computed' : 'user_input';
    const value = fieldValue(sample, zone + '.' + field.key);
    items.push({ group: field.computed ? 'Trường tính toán' : 'Biểu mẫu', key: 'form' + context.version + '.' + field.key,
      label: field.label || field.key, value });
  }
  return items;
}

function outputVariables(node: PreviewNode, response: unknown): Variable[] {
  const group = (node.name.trim() || node.method + ' ' + node.destination) + ' · ' + 'Bước ' + node.id.slice(1);
  const root = 'api.' + node.id;
  const items: Variable[] = [{ group, key: root + '.status', label: 'Mã trạng thái', value: 200 }];
  function walk(value: unknown, path: string, label: string, depth: number) {
    if (depth > 12 || items.length > 500) throw new Error('Phản hồi mẫu quá lớn. Giới hạn 12 cấp và 500 trường.');
    items.push({ group, key: root + '.' + path, label, value });
    if (value && typeof value === 'object') {
      for (const [k, child] of Object.entries(value)) {
        const segment = encodeURIComponent(k).replaceAll('.', '%2E');
        walk(child, path + '.' + segment, label + (Array.isArray(value) ? '[' + k + ']' : ' › ' + k), depth + 1);
      }
    }
  }
  walk(response, 'body', 'Phản hồi', 0);
  return items;
}

export function resolveText(text: string, variables: Variable[], json = false): string {
  const lookup = (key: string) => {
    const entry = variables.find(v => v.key === key.trim());
    if (!entry) throw new Error('Nguồn không còn khả dụng. Chọn lại biến ' + key + '.');
    if (entry.value === undefined) throw new Error('Nhập dữ liệu mẫu cho ' + entry.label + ' trước khi dùng.');
    return entry.value;
  };
  function interpolate(value: string) {
    if (/\{\{|\}\}/.test(value.replace(token, ''))) throw new Error('Biến chưa đầy đủ. Chọn lại dữ liệu động.');
    return value.replace(token, (_, key: string) => {
      const v = lookup(key);
      return typeof v === 'string' ? v : JSON.stringify(v);
    });
  }
  if (!json) return interpolate(text);
  if (!text.trim()) return '';
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { throw new Error('Nội dung yêu cầu phải là JSON hợp lệ. Đặt biến trong dấu nháy kép.'); }
  function visit(v: unknown): unknown {
    if (typeof v === 'string') {
      const exact = /^\{\{([^{}]+)\}\}$/.exec(v);
      return exact ? lookup(exact[1]) : interpolate(v);
    }
    if (Array.isArray(v)) return v.map(visit);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, child]) => {
      if (k.includes('{{')) throw new Error('Chèn biến vào giá trị, không dùng làm tên trường JSON.');
      return [k, visit(child)];
    }));
    return v;
  }
  return JSON.stringify(visit(parsed));
}

export function simulateNodes(blocks: WorkflowBlock[], nodes: PreviewNode[], context?: SourceContext, completed?: (id: number) => boolean) {
  const results = new Map<string, Simulation>();
  const variables = initialVariables(context);
  for (const block of blocks) {
    for (const step of block.steps) {
      if (!step.id || (completed && !completed(step.id))) continue;
      const group = block.name + ' › ' + step.step_name;
      const key = 'steps.' + step.id + '.';
      variables.push(
        { group, key: key + 'name', label: 'Tên bước', value: step.step_name },
        { group, key: key + 'result', label: 'Kết quả', value: step.step_type === 'APPROVAL' ? 'Đã duyệt' : 'Đã ký' },
        { group, key: key + 'actor', label: 'Người xử lý mẫu', value: 'Người xử lý ' + step.step_name },
        { group, key: key + 'completed_at', label: 'Thời điểm mẫu', value: '2026-12-18T09:00:00+07:00' },
      );
    }
    for (const node of nodes.filter(n => n.blockId === block.id)) {
      const result = { variables: [...variables], subject: '', body: '', error: '' };
      try {
        if (node.kind === 'email') result.subject = resolveText(node.subject, variables);
        if (node.kind === 'email' || !['GET', 'DELETE'].includes(node.method)) {
          result.body = resolveText(node.body, variables, node.kind === 'https');
        }
        if (node.kind === 'https') {
          let response: unknown;
          try { response = JSON.parse(node.response); } catch { throw new Error('Phản hồi mẫu phải là JSON hợp lệ.'); }
          variables.push(...outputVariables(node, response));
        }
      } catch (error) { result.error = error instanceof Error ? error.message : 'Không thể thay biến.'; }
      results.set(node.id, result);
    }
  }
  return results;
}

export function insertVariable(text: string, start: number, end: number, key: string, json: boolean) {
  const before = text.slice(0, start), after = text.slice(end);
  let insertion = '{{' + key + '}}';
  if (json) {
    const quoted = (before.replace(/\\./g, '').match(/"/g)?.length ?? 0) % 2 === 1;
    if (!quoted) {
      insertion = JSON.stringify(insertion);
      if (!text.trim() || /^\s*\{\s*\}\s*$/.test(text) ||
          (start === end && (/^\s*}\s*$/.test(after) || !after.trim()) && !before.trimEnd().endsWith(':'))) {
        let object: unknown;
        try { object = JSON.parse(text.trim() || '{}'); } catch { object = null; }
        if (object && typeof object === 'object' && !Array.isArray(object)) {
          const property = decodeURIComponent(key.split('.').at(-1) || 'value');
          let name = property;
          let i = 2;
          while (Object.hasOwn(object, name)) name = property + '_' + i++;
          const value = JSON.stringify({ ...object, [name]: JSON.parse(insertion) }, null, 2);
          return { value, cursor: value.length - 2 };
        }
      }
    }
  }
  return { value: before + insertion + after, cursor: start + insertion.length };
}

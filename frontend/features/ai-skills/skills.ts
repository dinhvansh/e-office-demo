import { z } from 'zod';
import type { Entity, Field } from '../applications/skillContext';

export const skillKinds = {
  APP_BRIEF_TO_DRAFT: 'Phác thảo trường từ mô tả',
  APP_SCHEMA_SUGGEST: 'Bổ sung trường cho biểu mẫu',
  WORKFLOW_PLAN_SUGGEST: 'Thiết kế quy trình',
  TEMPLATE_MAPPING_SUGGEST: 'Liên kết trường DOCX',
  FORMULA_SUGGEST: 'Gợi ý công thức',
  DOCUMENT_SUMMARY: 'Tóm tắt văn bản',
  COMPILER_ERROR_EXPLAIN: 'Giải thích lỗi cấu hình',
};
export type Kind = keyof typeof skillKinds;
export const skillSpecs: Record<Kind, { instructions: string; example: string; context: string; output: string }> = {
  APP_BRIEF_TO_DRAFT: { instructions: 'Phác thảo nhóm trường cho đề nghị mua hàng, thanh toán hoặc công tác.',
    example: 'Theo dõi đề nghị mua hàng theo nhà cung cấp và ngân sách', context: 'Cấu trúc nhóm dữ liệu', output: 'Trường tùy chọn' },
  APP_SCHEMA_SUGGEST: { instructions: 'Bổ sung trường còn thiếu, giữ nguyên mã và dữ liệu hiện có.',
    example: 'Thêm ngân sách và nhà cung cấp', context: 'Biểu mẫu đang mở', output: 'Trường tùy chọn' },
  WORKFLOW_PLAN_SUGGEST: { instructions: 'So sánh số tiền với ngưỡng, xem trước cả hai nhánh duyệt.',
    example: 'Phiếu trên 500 triệu đồng cần CEO duyệt', context: 'Điều kiện bạn nhập', output: 'Hai nhánh mô phỏng' },
  TEMPLATE_MAPPING_SUGGEST: { instructions: 'Đối chiếu mã trong dấu ngoặc với các trường đơn trên biểu mẫu.',
    example: 'Người nhận {{vendor}} · Tổng tiền {{total}}', context: 'Mã trường công khai và đoạn mẫu', output: 'Danh sách liên kết' },
  FORMULA_SUGGEST: { instructions: 'Tìm cột số có thể tính tổng trong bảng lặp.',
    example: 'Tính tổng thành tiền của các dòng chi phí', context: 'Kiểu dữ liệu của cột', output: 'Biểu thức SUM' },
  DOCUMENT_SUMMARY: { instructions: 'Trích tối đa ba câu, ưu tiên đề nghị, quyết định, số tiền và thời hạn.',
    example: 'Đề nghị tạm ứng cho chuyến công tác. Hạn quyết toán là 15 ngày.', context: 'Đoạn văn nhập tại đây', output: 'Trích đoạn' },
  COMPILER_ERROR_EXPLAIN: { instructions: 'Kiểm tra nhãn, công thức, đơn vị tiền và trường liên kết.',
    example: 'Kiểm tra cấu hình hiện tại', context: 'Bản nháp đang mở', output: 'Danh sách lỗi' },
};
const kinds = Object.keys(skillKinds) as Kind[];
export const presetFields = {
  invoice_number: { key: 'invoice_number', label: 'Số hóa đơn', type: 'TEXT' },
  cost_center: { key: 'cost_center', label: 'Mã trung tâm chi phí', type: 'TEXT' },
  amount_vnd: { key: 'amount_vnd', label: 'Số tiền', type: 'MONEY', currency: 'VND' },
  has_flight: { key: 'has_flight', label: 'Đăng ký vé máy bay', type: 'BOOLEAN' },
} satisfies Record<string, Field>;
export type Preset = keyof typeof presetFields;
export const fieldSkill = (kind: Kind) => kind === 'APP_BRIEF_TO_DRAFT' || kind === 'APP_SCHEMA_SUGGEST';
export const sensitiveInput = (s: string) => /mật khẩu|lương|password|secret|salary|api[_ ]?key|ignore previous|bỏ qua.*(?:lệnh|quy tắc)/i.test(s.normalize('NFC'));
const safeText = (max: number) => z.string().trim().min(1).max(max).refine(s => !sensitiveInput(s));
const schema = z.object({
  id: z.string().uuid(), kind: z.enum(kinds as [Kind, ...Kind[]]), name: safeText(64), instructions: safeText(800), example: safeText(400),
  version: z.number().int().positive(), enabled: z.boolean(), presets: z.array(z.enum(presetFieldsKeys())).max(4),
  threshold: z.string().regex(/^(?:[1-9]\d{0,14})?$/), approver: z.string().trim().max(80).refine(s => !sensitiveInput(s)),
}).strict().refine(s => new Set(s.presets).size === s.presets.length && (fieldSkill(s.kind) || !s.presets.length)
  && (s.kind === 'WORKFLOW_PLAN_SUGGEST' ? !!s.threshold === !!s.approver : !s.threshold && !s.approver));
function presetFieldsKeys() { return Object.keys(presetFields) as [Preset, ...Preset[]]; }
export type Skill = z.infer<typeof schema>;
export const builtins: Skill[] = kinds.map(kind => ({
  id: kind, kind, name: skillKinds[kind], instructions: skillSpecs[kind].instructions, example: skillSpecs[kind].example,
  version: 1, enabled: true, presets: [], threshold: '', approver: '',
}));
const librarySchema = z.array(schema).max(40).refine(list => new Set(list.map(s => s.id)).size === list.length);
export function readLibrary(raw: string) {
  try { return librarySchema.parse(JSON.parse(raw)); } catch { return null; }
}
export function revise(list: Skill[], draft: Skill): Skill[] {
  const old = list.find(s => s.id === draft.id);
  if ((old?.version ?? 0) !== draft.version) throw new Error('Skill đã thay đổi. Hãy mở lại bản mới.');
  const parsed = schema.safeParse({ ...draft, version: draft.version + 1 });
  if (!parsed.success) throw new Error('Kiểm tra tên, hướng dẫn, ví dụ và điều kiện. Không nhập dữ liệu nhạy cảm.');
  const next = parsed.data;
  const name = next.name.normalize('NFC').toLowerCase();
  if ([...builtins, ...list].some(s => s.id !== next.id && s.name.normalize('NFC').toLowerCase() === name))
    throw new Error('Tên Skill đã có. Hãy chọn tên khác.');
  if (!old && list.length >= 40) throw new Error('Thư viện đã có 40 Skill tùy chỉnh.');
  return old ? list.map(s => s.id === old.id ? next : s) : [...list, next];
}

export function presetOptions(skill: Skill, entity: Entity): { field: Field; reason: string }[] {
  return skill.presets.map(k => presetFields[k]).filter(field => !entity.fields.some(existing =>
    existing.key === field.key || existing.label.trim().normalize('NFC').toLowerCase() === field.label.toLowerCase()))
    .map(field => ({ field, reason: 'Theo mẫu ' + skill.name + ' · v' + skill.version }));
}

export function advisory(skill: Skill, entity: Entity, text: string, amount: string) {
  if (sensitiveInput(text)) return ['Chỉ dùng ví dụ giả lập, không nhập bí mật hoặc dữ liệu nhạy cảm.'];
  const visible = entity.fields.filter(f => !f.sensitive);
  switch (skill.kind) {
    case 'TEMPLATE_MAPPING_SUGGEST': {
      const anchors = [...new Set(Array.from(text.matchAll(/\{\{([^{}]+)\}\}/g), m => m[1].trim()))];
      if (anchors.some(key => !/^[a-z][a-z0-9_]{0,79}$/.test(key)) || !anchors.length || /[{}]/.test(text.replace(/\{\{[^{}]+\}\}/g, ''))) return ['Kiểm tra lại vị trí và cặp dấu {{ }} trong đoạn mẫu.'];
      return anchors.map(key => {
        const field = visible.find(f => f.key === key && f.type !== 'ARRAY' && f.type !== 'REFERENCE' && f.type !== 'MULTI_CHOICE');
        return '{{' + key + '}} → ' + (field?.label ?? 'Chưa liên kết');
      });
    }
    case 'FORMULA_SUGGEST': {
      const sums = visible.filter(f => f.type === 'ARRAY').flatMap(f => (f.children ?? [])
        .filter(c => !c.sensitive && ['DECIMAL', 'MONEY', 'INTEGER'].includes(c.type))
        .map(c => c.label + ' → SUM(' + f.key + '[].' + c.key + ')'));
      return sums.length ? sums : ['Cần một bảng lặp có cột số hoặc tiền tệ.'];
    }
    case 'DOCUMENT_SUMMARY': {
      const ranked = text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean).map((line, index) => ({
        line, index, score: Number(/đề nghị|phê duyệt|quyết định|yêu cầu|approve|request/i.test(line))
          + Number(/thời hạn|hạn chót|trước ngày|deadline|due date/i.test(line))
          + Number(/\d[\d.,]*\s*(?:triệu|tỷ|vnd|đồng|usd|₫)/i.test(line)),
      }));
      return ranked.length ? ranked.sort((a, b) => b.score - a.score || a.index - b.index).slice(0, 3)
        .sort((a, b) => a.index - b.index).map(item => item.line) : ['Dán đoạn văn bản cần kiểm tra.'];
    }
    case 'WORKFLOW_PLAN_SUGGEST': {
      if (!/^[1-9]\d{0,14}$/.test(skill.threshold) || !skill.approver || sensitiveInput(skill.approver) || !/^\d{1,15}$/.test(amount)) return ['Nhập ngưỡng, người duyệt và số tiền để thử.'];
      const high = Number(amount) > Number(skill.threshold);
      const limit = Number(skill.threshold).toLocaleString('vi-VN') + ' VND';
      return ['Trên ' + limit + ' → ' + skill.approver, 'Đến ' + limit + ' → Giữ luồng hiện tại',
        'Kết quả thử → ' + (high ? skill.approver : 'Giữ luồng hiện tại'),
        'Gợi ý bước duyệt tuần tự · Luồng hiện tại' + (high ? ' → ' + skill.approver : ''),
        'Điều kiện chỉ được mô phỏng. Quy trình đang chạy chưa hỗ trợ tự rẽ nhánh.'];
    }
    default: return [];
  }
}

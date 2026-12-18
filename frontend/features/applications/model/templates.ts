import type { Entity, Field, Manifest } from './types';

const total: Field = { key: 'total', label: 'Tổng cộng', type: 'COMPUTED', formula: { op: 'SUM', args: [{ field: 'lines[].amount' }] } };
const lines = (key: string, label: string): Field => ({
  key: 'lines', type: 'ARRAY', label: 'Chi tiết', minRows: 1, maxRows: 30, required: true,
  children: [
    { key, label, type: 'TEXT', required: true },
    { key: 'amount', label: 'Thành tiền', type: 'MONEY', currency: 'VND', required: true, min: 0 },
  ],
});
export const starters: { code: string; name: string; description: string; fields: Field[] }[] = [
  { code: 'PAYMENT', name: 'Đề nghị thanh toán', description: 'Người nhận, khoản chi và tổng tiền', fields: [
    { key: 'vendor', label: 'Người nhận', type: 'TEXT', required: true, indexed: true },
    { key: 'method', label: 'Hình thức', type: 'CHOICE', choices: ['Tiền mặt', 'Chuyển khoản'], indexed: true },
    { key: 'bank', label: 'Ngân hàng', type: 'TEXT', visibleWhen: { field: 'method', equals: 'Chuyển khoản' } },
    lines('expense', 'Khoản chi'), total,
  ] },
  { code: 'TRAVEL', name: 'Chi phí công tác', description: 'Chuyến đi, thời gian và bảng chi phí', fields: [
    { key: 'destination', label: 'Điểm đến', type: 'TEXT', required: true, indexed: true },
    { key: 'start', label: 'Khởi hành', type: 'DATE', required: true },
    { key: 'end', label: 'Kết thúc', type: 'DATE', required: true },
    lines('expense', 'Nội dung'), total,
  ] },
  { code: 'PURCHASE', name: 'Đề nghị mua hàng', description: 'Nhà cung cấp, ngân sách và mặt hàng', fields: [
    { key: 'supplier', label: 'Nhà cung cấp', type: 'TEXT', required: true, indexed: true },
    { key: 'budget', label: 'Ngân sách', type: 'MONEY', currency: 'VND', indexed: true, min: 0 },
    lines('item', 'Mặt hàng'), total,
  ] },
  { code: 'CUSTOM', name: 'Tự thiết kế', description: 'Bắt đầu với một trường văn bản', fields: [
    { key: 'title', label: 'Tiêu đề', type: 'TEXT', required: true, indexed: true },
  ] },
];

export function starter(code: string, name: string, sample: typeof starters[number]): Manifest {
  const entity: Entity = { key: 'requests', label: 'Hồ sơ', fields: structuredClone(sample.fields) };
  const keys = entity.fields.map(field => field.key);
  return { schemaVersion: '1.0', policyRef: 'owner', code, name, entities: [entity],
    forms: [{ entity: entity.key, sections: [{ title: 'Thông tin chung', fields: keys }] }],
    views: [
      { key: 'overview', entity: entity.key, label: 'Danh sách', type: 'LIST', fields: keys.filter(key => key !== 'lines') },
      { key: 'detail', entity: entity.key, label: 'Chi tiết', type: 'DETAIL', fields: keys },
      { key: 'entry', entity: entity.key, label: 'Nhập liệu', type: 'FORM', fields: keys },
    ],
  };
}

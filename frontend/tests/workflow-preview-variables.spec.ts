import { expect, test } from '@playwright/test';
import { resolveText, simulateNodes, type Variable } from '../features/workflows/model/previewVariables';
import type { PreviewNode } from '../features/workflows/hooks/usePreviewNodes';
import type { WorkflowBlock } from '../features/workflows/model/configuration';

const blocks: WorkflowBlock[] = [1, 2].map(id => ({
  id, name: 'Khối ' + id, block_order: id, completion_mode: 'ALL',
  steps: [{ id, step_name: 'Bước ' + id, step_type: 'APPROVAL', assignments: [] }],
}));
const api: PreviewNode = {
  id: 'n1', workflowId: 1, blockId: 1, name: 'Ngân sách', kind: 'https', method: 'GET',
  destination: 'https://example.com', subject: '', body: '', response: '{"data":{"amount":123,"approved":false}}',
};
const mail: PreviewNode = {
  ...api, id: 'n2', blockId: 2, kind: 'email', subject: '{{steps.1.result}}', body: 'Số tiền {{api.n1.body.data.amount}}',
};

test('typed mapping preserves nested data, literal quotes and template-looking strings', () => {
  const variables: Variable[] = [
    { key: 'text', group: 'test', label: 'text', value: 'A "B" {{other}}' },
    { key: 'other', group: 'test', label: 'other', value: { ready: false, arr: [0, null] } },
  ];
  const value = resolveText('{"text":"Giá trị {{text}}","data":"{{other}}"}', variables, true);
  expect(JSON.parse(value)).toEqual({ text: 'Giá trị A "B" {{other}}', data: { ready: false, arr: [0, null] } });
  expect(() => resolveText('{"x":"{{missing}}"}', variables, true)).toThrow(/Nguồn/);
});

test('sources are scoped to block order, node order and completed branches', () => {
  expect(simulateNodes(blocks, [api, mail]).get('n2')).toMatchObject({ subject: 'Đã duyệt', body: 'Số tiền 123', error: '' });
  expect(simulateNodes(blocks, [api, mail], undefined, () => false).get('n2')?.error).toContain('steps.1');
  const linked = { ...mail, subject: 'Kết quả' };
  expect(simulateNodes([...blocks].reverse(), [api, linked]).get('n2')?.error).toContain('api.n1');
  expect(simulateNodes(blocks, [{ ...linked, blockId: 1 }, api]).get('n2')?.error).toContain('api.n1');
  expect(simulateNodes(blocks, [linked]).get('n2')?.error).toContain('api.n1');
  expect(simulateNodes(blocks, [api]).get('n1')?.variables.some(v => v.key.startsWith('api.'))).toBe(false);
});

test('sensitive fields and repeating tables containing sensitive fields stay out of the picker', () => {
  const source = { version: 6, sample: '{"user_input":{"amount":0,"secret":"secret","list":[{"secret":"secret"}]}}',
    fields: [{ key: 'amount' }, { key: 'secret', sensitive: true }, { key: 'list' }, { key: 'list[].secret', sensitive: true }] };
  const values = simulateNodes(blocks, [api], source).get('n1')?.variables.filter(v => v.key.startsWith('form'));
  expect(values).toEqual([expect.objectContaining({ key: 'form6.amount', value: 0 })]);
});

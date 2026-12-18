import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { analyse, issues, type Entity } from '../applications/skillContext';
import { SkillAdvice } from './SkillAdvice';
import { fieldSkill, presetOptions, type Skill } from './skills';

const sample: Entity = { key: 'payment', label: 'Thanh toán mẫu', fields: [
  { key: 'vendor', label: 'Người nhận', type: 'TEXT' },
  { key: 'total', label: 'Tổng tiền', type: 'MONEY', currency: 'VND' },
  { key: 'lines', label: 'Chi phí', type: 'ARRAY', children: [
    { key: 'amount', label: 'Thành tiền', type: 'MONEY', currency: 'VND' },
  ] },
] };

export function SkillTrial({ skill }: { skill: Skill }) {
  const [text, change] = useState(skill.example);
  const [result, show] = useState<string[]>([]);
  const fields = fieldSkill(skill.kind);
  if (!fields && skill.kind !== 'COMPILER_ERROR_EXPLAIN') {
    return <SkillAdvice skill={skill} entity={sample} blocked={false} />;
  }
  function simulate() {
    if (!fields) {
      show(issues({ schemaVersion: '1.0', code: 'demo', name: 'Mẫu', policyRef: 'owner', forms: [],
        entities: [{ ...sample, fields: [{ key: 'expense', label: '', type: 'TEXT' },
          { key: 'total', label: 'Tổng tiền', type: 'MONEY', currency: 'VN' }] }] }));
      return;
    }
    const { error, options } = analyse(text, sample);
    if (error) return show([error]);
    const extra = presetOptions(skill, { ...sample, fields: [...sample.fields, ...options.map(o => o.field)] });
    show([...options, ...extra].map(o => o.field.label + ' · ' + o.field.key));
  }
  return <div className="min-w-0 space-y-3 break-words text-sm">
    <p>{skill.instructions}</p>
    {fields ? <label className="block">Mô tả biểu mẫu<Textarea rows={3} maxLength={400} value={text}
      onChange={e => { change(e.target.value); show([]); }} /></label>
      : <p>Phiếu mẫu có trường expense chưa đặt tên và trường Tổng tiền dùng mã VN.</p>}
    <Button type="button" onClick={simulate}>Chạy thử</Button>
    <div role="status" className="space-y-2">{result.map(line =>
      <p key={line} className="rounded-lg bg-slate-50 p-3">{line}</p>)}</div>
  </div>;
}

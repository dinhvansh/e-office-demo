import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { advisory, skillSpecs, type Skill } from './skills';
import type { Entity } from '../applications/skillContext';

export function SkillAdvice({ skill, entity, blocked }: { skill: Skill; entity: Entity; blocked: boolean }) {
  const [text, setText] = useState('');
  const [threshold, setThreshold] = useState(skill.threshold);
  const [approver, setApprover] = useState(skill.approver);
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<string[]>([]);
  const workflow = skill.kind === 'WORKFLOW_PLAN_SUGGEST';
  const formula = skill.kind === 'FORMULA_SUGGEST';
  return <div className="grid gap-3 text-sm lg:grid-cols-2">
    <Card className="min-w-0 space-y-3 p-4">
      {workflow ? <>
        <label className="block">Ngưỡng duyệt (VND)<Input inputMode="numeric" maxLength={15} value={threshold}
          onChange={e => { setResult([]); setThreshold(e.target.value); }} /></label>
        <label className="block">Cấp duyệt khi vượt ngưỡng<Input maxLength={80} value={approver}
          onChange={e => { setResult([]); setApprover(e.target.value); }} /></label>
        <label className="block">Số tiền thử (VND)<Input inputMode="numeric" maxLength={15} value={amount}
          onChange={e => { setResult([]); setAmount(e.target.value); }} /></label>
      </> : formula ? <p>Tìm bảng lặp trong nhóm {entity.label ?? entity.key}.</p> : <>
        <label className="block">{skill.kind === 'DOCUMENT_SUMMARY' ? 'Nội dung văn bản' : 'Đoạn mẫu DOCX'}
          <Textarea rows={5} maxLength={3000} value={text} onChange={e => { setResult([]); setText(e.target.value); }} /></label>
        <Button type="button" size="sm" variant="outline" onClick={() => { setResult([]); setText(skill.example); }}>Dùng ví dụ</Button>
      </>}
      <div><Button type="button" disabled={blocked} onClick={() => setResult(advisory({ ...skill, threshold, approver: approver.trim() }, entity, text, amount))}>Chạy thử</Button></div>
    </Card>
    <Card className="min-w-0 space-y-3 break-words p-4">
      <h4 className="font-semibold">{skillSpecs[skill.kind].output}</h4>
      <div role="status" className="space-y-2">{result.map((line, i) => <p key={i} className="rounded-lg bg-slate-50 p-3">{line}</p>)}</div>
      <p className="text-slate-600">Chỉ xem trước. Không ghi dữ liệu hoặc thực hiện tác vụ.</p>
    </Card>
  </div>;
}

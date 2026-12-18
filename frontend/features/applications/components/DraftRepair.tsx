import { useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Manifest } from '../model/types';
import { repairOptions } from '../model/assistant';
import { Check } from './Controls';

export function DraftRepair({ manifest, blocked, update }: {
  manifest: Manifest; blocked: boolean; update: (next: Manifest) => void;
}) {
  const [preview, set] = useState<{ base: Manifest; keys: string[] } | null>(null);
  const repairs = repairOptions(manifest);
  if (!repairs.length) return null;
  const stale = preview && preview.base !== manifest;
  return <div className="space-y-2">
    {!preview || stale ? <>
      {stale && <p role="alert">Bản nháp đã đổi. Kiểm tra lại trước khi sửa.</p>}
      <Button type="button" variant="outline" disabled={blocked}
        onClick={() => set({ base: manifest, keys: [] })}>Xem cách sửa</Button>
    </> : <>
      {repairs.map(r => <Check key={r.id} label={r.description} value={preview.keys.includes(r.id)}
        change={yes => set({ ...preview, keys: yes ? [...preview.keys, r.id] : preview.keys.filter(k => k !== r.id) })} />)}
      <Button type="button" disabled={blocked || !preview.keys.length} onClick={() => {
        if (preview.base !== manifest || blocked) return;
        const next = structuredClone(manifest);
        for (const r of repairs) if (preview.keys.includes(r.id)) Object.assign(next.entities[r.entity].fields[r.field], r.patch);
        update(next);
        set(null);
      }}>Sửa các mục đã chọn</Button>
      <p>Chỉ sửa bản nháp trên màn hình. Kiểm tra lại trước khi lưu.</p>
    </>}
  </div>;
}

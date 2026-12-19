import { RecordHelp } from './Guidance';
import { useState, type RefObject } from 'react';
import { useDestructiveConfirmation } from '@/components/providers/destructive-confirmation-provider';
import { Archive, History, Pencil, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ComboboxSelect } from '@/components/ui/combobox-select';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { AsyncErrorState, AsyncListSkeleton, InlineActionFeedback } from '@/components/ui/async-state';
import { Textarea } from '@/components/ui/textarea';
import type { Row } from '../api/records';
import { useRecordDetails, useRecordWrite, useReferenceRows } from '../hooks/useRecords';
import { reason } from '../hooks/useStudio';
import type { App, Entity, Field, Manifest, Values } from '../model/types';
import { display, events, importRows, payload, rowName, sections, states, time } from '../model/records';
import { FieldInput, type FieldProps } from './FieldInput';

export type RecordDialogMode = { kind: 'create' | 'import' } | { kind: 'detail'; id: string };
type Context = { app: App; manifest: Manifest; entity: Entity };
type EditorProps = Context & { row?: Row; setDirty: (value: boolean) => void; close: () => void; write: ReturnType<typeof useRecordWrite> };

function ReferencePicker({ app, entity, field, value, change }: Pick<Context, 'app' | 'entity'> & FieldProps) {
  const query = useReferenceRows(app, entity.key);
  if (query.isPending) return <AsyncListSkeleton rows={1} />;
  if (query.isError) return <AsyncErrorState message={reason(query.error)} onRetry={() => void query.refetch()} />;
  const rows = query.data.pages.flatMap(page => page.items);
  const options = rows.map(row => ({ value: row.id, label: rowName(entity, row) }));
  if (value && !options.some(option => option.value === value)) options.push({ value: String(value), label: String(value) });
  return <div className="min-w-0 space-y-1">
    <ComboboxSelect placeholder={'Chọn ' + field.label} searchPlaceholder={'Tìm ' + field.label}
      options={[{ value: '-', label: 'Chưa chọn' }, ...options]} value={String(value ?? '')}
      onChange={id => change(id === '-' ? null : id)} />
    {query.hasNextPage && <Button type="button" size="sm" variant="ghost" disabled={query.isFetchingNextPage}
      onClick={() => void query.fetchNextPage()}>Tải thêm lựa chọn</Button>}
  </div>;
}

function ReadCell({ field, value }: { field: Field; value: unknown }) {
  return <div className="min-w-0 text-sm">
    <div className="mb-1 text-xs text-slate-500">{field.label}</div>
    {field.type === 'ARRAY' && Array.isArray(value) && value.length ? <ol className="space-y-2">
      {value.map((item, i) => <li key={i} className="grid gap-3 rounded-xl border bg-slate-50 p-3 sm:grid-cols-2">
        {field.children?.filter(child => !child.sensitive).map(child => <ReadCell key={child.key} field={child} value={item[child.key]} />)}
      </li>)}
    </ol> : <p className="whitespace-pre-wrap break-words font-medium">{display(value, field)}</p>}
  </div>;
}

function Editor({ app, manifest, entity, row, close, write, setDirty }: EditorProps) {
  const schema = row?.fields?.length ? { ...entity, fields: row.fields } : entity;
  const [values, setValues] = useState<Values>(() => row ? { ...row.values } : {});
  const dirty = Object.keys(values).some(key => values[key] !== row?.values[key]);
  const save = () => {
    const data = payload(schema, values, row);
    write.mutate(row ? { action: 'update', row, values: data } : { action: 'create', values: data });
  };
  return <>
    <RecordHelp manifest={manifest} entity={schema} values={values} />
    <fieldset className="min-w-0 space-y-5" disabled={write.isPending}>
      {sections(manifest, schema, values, row).map((section, index) => <section key={index} className="space-y-3">
        <h3 className="font-semibold">{section.title}</h3>
        {section.fields.map(field => row && schema.master && field.key === 'code'
          ? <ReadCell key={field.key} value={row.values.code} field={field} />
          : <FieldInput key={field.key} field={field} value={field.type === 'COMPUTED' && dirty ? undefined : values[field.key]}
            change={next => {
              const updated = { ...values, [field.key]: next };
              setValues(updated);
              setDirty(Object.keys(updated).some(key => updated[key] !== row?.values[key]));
            }}
            reference={props => {
              const target = manifest.entities.find(item => item.key === field.referenceEntity);
              return target ? <ReferencePicker app={app} entity={target} {...props} /> : <p role="alert">Danh mục không khả dụng.</p>;
            }} />)}
      </section>)}
    </fieldset>
    <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" disabled={write.isPending} onClick={close}>Hủy</Button>
      <Button disabled={write.isPending || (!!row && !dirty)} onClick={save}><Save size={16} />
        {write.isPending ? 'Đang lưu…' : row ? 'Lưu thay đổi' : 'Lưu hồ sơ'}</Button>
    </div>
  </>;
}

function Detail({ app, manifest, entity, id, close, write, setDirty }: EditorProps & { id: string }) {
  const [editing, setEditing] = useState<Row | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const { item, history } = useRecordDetails(app, entity.key, id, showHistory);
  if (item.isPending) return <AsyncListSkeleton />;
  if (item.isError) return <AsyncErrorState message={reason(item.error)} onRetry={() => void item.refetch()} />;
  if (editing) return <Editor {...{ app, manifest, entity, close, write, setDirty }} row={editing} />;
  const row = item.data;
  const schema = row.fields?.length ? { ...entity, fields: row.fields } : entity;
  const mutable = !entity.master || app.role === 'STEWARD';
  const stateChange = entity.master ? row.state === 'ACTIVE' ? 'deactivate' : 'activate' : 'archive';
  const action = { deactivate: 'Tạm ngưng', activate: 'Kích hoạt', archive: 'Lưu trữ' }[stateChange];
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
      <span>{states[row.state]} · {time(row.updated_at)}</span>
      {mutable && <Button size="sm" variant="ghost" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>
        <History size={16} />Lịch sử</Button>}
    </div>
    {showHistory && (history.isPending ? <AsyncListSkeleton rows={1} /> : history.isError ?
      <AsyncErrorState message={reason(history.error)} onRetry={() => void history.refetch()} /> :
      <div className="max-h-40 space-y-2 overflow-auto rounded-xl border bg-slate-50 p-3 text-sm">
        {!history.data.items.length && <p>Chưa có lịch sử.</p>}
        {history.data.items.map(event => <p key={event.id}>{events[event.kind] ?? 'Cập nhật'} · #{event.actor_id} · {time(event.created_at)}</p>)}
      </div>)}
    {sections(manifest, schema, row.values, row, true).map((section, index) =>
      <section key={index} className="space-y-3"><h3 className="font-semibold">{section.title}</h3>
        {section.fields.map(field => <ReadCell key={field.key} field={field} value={row.values[field.key]} />)}
      </section>)}
    {mutable && (confirm ? <div className="space-y-3">
      <p className="text-sm">{action} {entity.master ? 'mục này' : 'hồ sơ này'}?</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={write.isPending} onClick={() => setConfirm(false)}>Quay lại</Button>
        <Button variant={stateChange === 'activate' ? 'default' : 'destructive'} disabled={write.isPending}
          onClick={() => write.mutate({ action: stateChange, row })}>Xác nhận {action.toLowerCase()}</Button>
      </div>
    </div> : <div className="flex flex-wrap justify-end gap-2">
      <Button variant="outline" onClick={() => setConfirm(true)}><Archive size={16} />{action}</Button>
      {row.state !== 'INACTIVE' && <Button onClick={() => setEditing(row)}><Pencil size={16} />Chỉnh sửa</Button>}
    </div>)}
  </>;
}

function ImportRows({ write, setDirty }: Pick<EditorProps, 'write' | 'setDirty'>) {
  const [text, setText] = useState('');
  const rows = importRows(text);
  return <>
    <Textarea aria-label="Dữ liệu danh mục" className="min-h-40 font-mono" placeholder='[{"code":"HN","name":"Hà Nội"}]'
      disabled={write.isPending} value={text} onChange={e => { setText(e.target.value); setDirty(!!e.target.value); }} />
    <InlineActionFeedback error={text && !rows ? 'Nhập mảng JSON từ 1 đến 100 mục.' : null} />
    <Button disabled={!rows || write.isPending} onClick={() => rows && write.mutate({ action: 'import', rows })}>
      {write.isPending ? 'Đang nhập…' : 'Nhập ' + (rows?.length ?? 0) + ' mục'}</Button>
  </>;
}

export function RecordDialog({ mode, opener, close, ...context }: Context & {
  mode: RecordDialogMode; opener: RefObject<HTMLElement | null>; close: () => void;
}) {
  const write = useRecordWrite(context.app, context.entity.key, close);
  const [dirty, setDirty] = useState(false);
  const confirm = useDestructiveConfirmation();
  const requestClose = () => {
    if (write.isPending) return;
    if (!dirty) return close();
    confirm({ title: 'Bỏ thay đổi chưa lưu?', targetName: context.entity.label ?? context.entity.key,
      description: 'Dữ liệu vừa nhập sẽ mất.', confirmLabel: 'Bỏ thay đổi' }, async () => close());
  };
  const title = { create: 'Tạo hồ sơ', import: 'Nhập danh mục', detail: 'Chi tiết hồ sơ' }[mode.kind];
  return <Dialog open onOpenChange={open => { if (!open) requestClose(); }}>
    <DialogContent className="min-w-0 [overflow-wrap:anywhere]" onCloseAutoFocus={event => {
      event.preventDefault(); opener.current?.focus();
    }}>
      <DialogHeader className="min-w-0 pr-10 text-left">
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{context.entity.label ?? context.entity.key} · {context.app.name}</DialogDescription>
      </DialogHeader>
      {mode.kind === 'detail' ? <Detail {...context} {...{ close: requestClose, write, setDirty }} id={mode.id} /> :
        mode.kind === 'import' ? <ImportRows write={write} setDirty={setDirty} /> : <Editor {...context} {...{ close: requestClose, write, setDirty }} />}
      <InlineActionFeedback error={write.error ? reason(write.error) : null} />
    </DialogContent>
  </Dialog>;
}

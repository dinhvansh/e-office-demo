import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import type { DocumentType } from '@/lib/types';
import { editorError, useTypeEditor } from '../hooks/useDocumentTypes';
import { categories, draftOf, previewNumber, scopes, type Visibility } from '../model/editor';

type Props = {
  type: DocumentType | null;
  configure: boolean;
  close: () => void;
  saved: (id: number) => void;
  opener: HTMLElement | null;
};

export function DocumentTypeEditor({ type, configure, close, saved, opener }: Props) {
  const { save, policy, baseline, savedId, blocked, canSave, canRead, canSetVisibility } = useTypeEditor(type, saved);
  const [draft, setDraft] = useState(() => draftOf(type));
  const [overrides, setOverrides] = useState<Partial<Visibility>>({});
  const [date] = useState(() => new Date());
  const [menu, setMenu] = useState<'category' | 'scope' | null>(null);
  const [tab, setTab] = useState('info');
  const [submitted, setSubmitted] = useState(false);
  const [confirmStatus, setConfirmStatus] = useState(false);
  const [discard, setDiscard] = useState(false);
  const visibility = { ...baseline, ...overrides };
  if (overrides.force_private_on_create === true) visibility.default_visibility_scope = 'private';
  const dirty = !savedId && JSON.stringify(draft) !== JSON.stringify(draftOf(type)) ||
    JSON.stringify(visibility) !== JSON.stringify(baseline);
  const frozen = save.isPending || Boolean(savedId) || !canSave;
  const invalid = !draft.code.trim() || !draft.name.trim() || !draft.numbering_pattern.trim();
  function dismiss() {
    if (save.isPending) return;
    if (canSave && dirty && !discard) setDiscard(true);
    else if (discard) setDiscard(false);
    else close();
  }
  function submit() {
    if (blocked || !canSave || save.isPending || discard) return;
    setSubmitted(true);
    if (invalid) {
      setTab(!draft.code.trim() || !draft.name.trim() ? 'info' : 'number');
      return;
    }
    if (type && type.is_active !== draft.is_active && !savedId && !confirmStatus) {
      setConfirmStatus(true);
      return;
    }
    setConfirmStatus(false);
    save.mutate({ draft: { ...draft, code: draft.code.trim(), name: draft.name.trim(), numbering_pattern: draft.numbering_pattern.trim() }, visibility });
  }
  return <Dialog open onOpenChange={open => { if (!open) dismiss(); }}>
    <DialogContent className="flex max-h-[calc(100dvh-1.5rem)] flex-col gap-4 overflow-hidden p-4 sm:p-6"
      onEscapeKeyDown={event => {
        if (menu) { event.preventDefault(); setMenu(null); }
      }}
      onCloseAutoFocus={event => { event.preventDefault(); opener?.focus(); }}>
      <DialogHeader className="pr-12 text-left">
        <DialogTitle>{!canSave ? 'Chi tiết loại văn bản' : type ? 'Chỉnh sửa loại văn bản' : 'Thêm loại văn bản mới'}</DialogTitle>
        <DialogDescription className="truncate text-sm">{type ? type.code + ' · ' + type.name : 'Đặt tên, mã và cách đánh số văn bản.'}</DialogDescription>
      </DialogHeader>
      <form className="flex min-h-0 flex-col gap-3" onSubmit={event => { event.preventDefault(); submit(); }} noValidate>
        <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-col">
          <TabsList aria-label="Cấu hình loại văn bản" className="grid h-auto shrink-0 grid-cols-3">
            <TabsTrigger value="info" className="px-1">Thông tin</TabsTrigger>
            <TabsTrigger value="number" className="px-1">Đánh số</TabsTrigger>
            <TabsTrigger value="access" className="px-1">Truy cập</TabsTrigger>
          </TabsList>
          <div key={tab} className="min-h-0 overflow-y-auto p-1">
            <TabsContent value="info">
              <fieldset disabled={frozen} className="grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="type-code">Mã *</Label>
                  <Input id="type-code" required readOnly={!!type} value={draft.code} onChange={e => setDraft({ ...draft, code: e.target.value })} />
                  {type && <p className="text-xs text-slate-500">Mã đã tạo không thể thay đổi.</p>}
                  {submitted && !draft.code.trim() && <p role="alert" className="text-sm text-red-700">Nhập mã loại văn bản.</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="type-name">Tên *</Label>
                  <Input id="type-name" required value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
                  {submitted && !draft.name.trim() && <p role="alert" className="text-sm text-red-700">Nhập tên loại văn bản.</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="type-category">Danh mục</Label>
                  <Select open={menu === 'category'} onOpenChange={open => setMenu(open ? 'category' : null)}
                    disabled={frozen} value={draft.category || 'none'} onValueChange={value => setDraft({ ...draft, category: value === 'none' ? '' : value })}>
                    <SelectTrigger id="type-category"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Chưa phân loại</SelectItem>
                      {draft.category && !categories[draft.category] && <SelectItem value={draft.category}>{draft.category}</SelectItem>}
                      {Object.entries(categories).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {type && <div className="space-y-2">
                  <Label htmlFor="type-active">Trạng thái</Label>
                  <div className="flex h-10 items-center gap-3 text-sm">
                    <Switch disabled={frozen} id="type-active" checked={draft.is_active} onCheckedChange={is_active => { setConfirmStatus(false); setDraft({ ...draft, is_active }); }} />
                    {draft.is_active ? 'Đang hoạt động' : 'Ngừng hoạt động'}
                  </div>
                </div>}
                <div className="space-y-2 sm:col-span-2"><Label htmlFor="type-description">Mô tả</Label>
                  <Textarea id="type-description" rows={3} value={draft.description} onChange={e => setDraft({ ...draft, description: e.target.value })} />
                </div>
              </fieldset>
              <p className="mt-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-600">
                {type?.default_workflow_id ? 'Quy trình mặc định #' + type.default_workflow_id +
                  (type.allow_workflow_override ? ' · Được chỉnh khi trình ký' : ' · Cố định khi trình ký') : 'Chưa gắn quy trình mặc định.'}
                {' '}Quản lý trong Workflow Studio.
              </p>
            </TabsContent>
            <TabsContent value="number">
              <fieldset disabled={frozen} className="min-w-0 space-y-3">
                <Label htmlFor="type-number">Mẫu đánh số *</Label>
                <Input id="type-number" className="font-mono" required value={draft.numbering_pattern} onChange={e => setDraft({ ...draft, numbering_pattern: e.target.value })} />
                {submitted && !draft.numbering_pattern.trim() && <p role="alert" className="text-sm text-red-700">Nhập mẫu đánh số.</p>}
                <div className="flex flex-wrap gap-2">
                  {Object.entries({ '{AUTO}': 'Số tự động', '{YEAR}': 'Năm', '{MONTH}': 'Tháng', '{DAY}': 'Ngày', '{TYPE}': 'Mã loại', '/': 'Dấu /', '-': 'Dấu -' }).map(([token, label]) =>
                    <Button key={token} variant="outline" size="sm" type="button" onClick={() => setDraft({ ...draft, numbering_pattern: draft.numbering_pattern + token })}>+ {label}</Button>)}
                </div>
              </fieldset>
              <div className="mt-4 space-y-2 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm">
                <p>Ví dụ kết quả</p>
                <output className="block font-mono font-semibold text-blue-700 [overflow-wrap:anywhere]">{previewNumber(draft, date, type?.numbering_rules?.[0]?.last_number ?? 0) || '—'}</output>
                <p className="text-xs text-slate-600">Số minh họa theo ngày hiện tại. Hệ thống chỉ cấp số khi tạo văn bản.</p>
              </div>
            </TabsContent>
            <TabsContent value="access">
              {!canRead || (!type && !canSetVisibility) ? <p className="text-sm">Bạn không có quyền cấu hình phạm vi truy cập.</p> :
                blocked ? <p className="text-sm">Chỉ có thể chỉnh phạm vi sau khi tải thành công.</p> :
                <fieldset disabled={!canSetVisibility || save.isPending} className="min-w-0 space-y-4">
                  <Label htmlFor="type-scope">Phạm vi truy cập mặc định</Label>
                  <Select open={menu === 'scope'} onOpenChange={open => setMenu(open ? 'scope' : null)}
                    value={visibility.default_visibility_scope} disabled={!canSetVisibility || save.isPending || visibility.force_private_on_create}
                    onValueChange={value => setOverrides({ ...overrides, default_visibility_scope: value as Visibility['default_visibility_scope'] })}>
                    <SelectTrigger id="type-scope"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(scopes).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                  </Select>
                  <Label className="flex items-center gap-3 leading-5">
                    <Switch disabled={!canSetVisibility || save.isPending} checked={visibility.auto_assign_creator_department} onCheckedChange={value => setOverrides({ ...overrides, auto_assign_creator_department: value })} />
                    Tự động gán phòng ban người tạo
                  </Label>
                  <Label className="flex items-center gap-3 leading-5">
                    <Switch disabled={!canSetVisibility || save.isPending} checked={visibility.force_private_on_create} onCheckedChange={value => setOverrides({ ...overrides, force_private_on_create: value })} />
                    Luôn để riêng tư khi mới tạo
                  </Label>
                  <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">Phạm vi áp dụng cho văn bản mới. Quyền thao tác chi tiết được quản lý tại Vai trò &amp; Quyền.</p>
                </fieldset>}
            </TabsContent>
          </div>
        </Tabs>
        {blocked && (policy.isError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-sm text-red-700">
          Không thể tải phạm vi truy cập. <Button type="button" variant="outline" onClick={() => void policy.refetch()}>Thử lại</Button>
        </div> : <p role="status" className="text-sm">Đang tải phạm vi truy cập…</p>)}
        {save.isError && <p role="alert" className="text-sm text-red-700 [overflow-wrap:anywhere]">
          {savedId && 'Đã lưu thông tin loại văn bản. Chưa lưu được phạm vi truy cập. '}
          {editorError(save.error)}
        </p>}
        {confirmStatus && !discard && <p role="alert" className="text-sm text-amber-700">{draft.is_active ? 'Cho phép sử dụng lại loại văn bản này?' : 'Ngừng sử dụng loại này cho văn bản mới?'}</p>}
        {discard && <p role="alert" className="text-sm text-amber-700">Bỏ các thay đổi chưa lưu?</p>}
        <DialogFooter className="grid grid-cols-2 gap-2 pt-3 sm:flex sm:space-x-0">
          {discard ? <>
            <Button type="button" variant="outline" onClick={() => setDiscard(false)}>Tiếp tục sửa</Button>
            <Button type="button" variant="destructive" onClick={close}>Bỏ thay đổi</Button>
          </> : <>
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => confirmStatus ? setConfirmStatus(false) : dismiss()}>{canSave ? 'Hủy' : 'Đóng'}</Button>
            {canSave && <Button type="submit" className="h-auto min-h-10 whitespace-normal" disabled={blocked || save.isPending || (!!type && !dirty && !savedId)}>
              {save.isPending ? 'Đang lưu…' : savedId ? 'Thử lưu lại' : confirmStatus ? 'Xác nhận' : type ? 'Cập nhật' : configure ? 'Tạo & cấu hình nghiệp vụ' : 'Tạo mới'}
            </Button>}
          </>}
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
}

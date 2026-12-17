import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import type { DocumentType } from '@/lib/types';
import { createType, deleteType, listTypes, readPolicy, updateType, writePolicy } from '../api/documentTypes';
import { changedFields, defaultVisibility, draftOf, type Draft, type Visibility } from '../model/editor';

class VisibilityConflict extends Error {}

export function editorError(error: Error) {
  if (error instanceof VisibilityConflict) return error.message;
  if (error.message === 'Document type code already exists') return 'Mã loại văn bản đã tồn tại. Hãy chọn mã khác.';
  if ('status' in error && error.status === 403) return 'Bạn không có quyền lưu thay đổi này.';
  return 'Không thể lưu thay đổi. Vui lòng thử lại.';
}

function equalVisibility(left: Visibility, right: Visibility) {
  return (Object.keys(defaultVisibility) as Array<keyof Visibility>).every(key => left[key] === right[key]);
}

export function useDocumentTypes() {
  const { fetchJson, tenant, user } = useAuth();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['document-types', tenant?.id, user?.id],
    queryFn: () => listTypes(fetchJson),
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteType(fetchJson, id),
    onSuccess: async () => {
      toast.success('Xóa loại văn bản thành công');
      await client.invalidateQueries({ queryKey: ['document-types'] });
    },
    onError: () => toast.error('Không thể xóa loại văn bản. Vui lòng thử lại.'),
  });
  return { query, remove };
}

export function useTypeEditor(type: DocumentType | null, onSaved: (id: number) => void) {
  const { fetchJson, tenant, user, hasPermission } = useAuth();
  const client = useQueryClient();
  const canSave = hasPermission(type ? 'document_types:update' : 'document_types:create');
  const canRead = hasPermission('document_types:read');
  const canSetVisibility = canRead && hasPermission('document_types:update');
  const [savedId, setSavedId] = useState<number | null>(null);
  const policy = useQuery({
    queryKey: ['document-type-editor-policy', tenant?.id, user?.id, type?.id],
    queryFn: () => readPolicy(fetchJson, type!.id),
    enabled: Boolean(type && canRead),
    retry: false, staleTime: Infinity, gcTime: 0,
  });
  const baseline = policy.data?.visibility ?? defaultVisibility;
  const blocked = Boolean(type && canRead && (!policy.data || policy.isError || policy.isFetching));
  const save = useMutation({
    retry: false,
    mutationFn: async ({ draft, visibility }: { draft: Draft; visibility: Visibility }) => {
      if (!canSave || blocked) throw new Error('Chưa thể lưu loại văn bản.');
      const patch = changedFields(draftOf(type), draft);
      let id = savedId ?? type?.id;
      if (!savedId && (!type || Object.keys(patch).length)) {
        const saved = type ? await updateType(fetchJson, type.id, patch) : await createType(fetchJson, draft);
        id = saved.id;
        setSavedId(id);
        void client.invalidateQueries({ queryKey: ['document-types'] });
      }
      if (!id) throw new Error('Không tìm thấy loại văn bản vừa lưu.');
      if (canSetVisibility && !equalVisibility(visibility, baseline)) {
        // Preserve ACLs and legacy fields managed by Roles, including edits made while this dialog was open.
        const latest = await readPolicy(fetchJson, id);
        if (!equalVisibility(latest.visibility, baseline) &&
            !equalVisibility(latest.visibility, visibility)) {
          throw new VisibilityConflict('Phạm vi truy cập đã được thay đổi. Đóng và mở lại để kiểm tra trước khi lưu.');
        }
        if (!equalVisibility(latest.visibility, visibility)) {
          await writePolicy(fetchJson, id, { ...latest, visibility });
          await client.invalidateQueries({ queryKey: ['document-type-permission-types'] });
        }
      }
      return id;
    },
    onSuccess: id => {
      toast.success(type ? 'Cập nhật loại văn bản thành công' : 'Tạo loại văn bản thành công');
      onSaved(id);
    },
  });
  return { save, policy, baseline, savedId, blocked, canSave, canRead, canSetVisibility };
}

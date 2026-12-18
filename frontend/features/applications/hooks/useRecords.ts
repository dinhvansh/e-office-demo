import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { recordsApi, type ListOptions, type ReportOptions, type Write } from '../api/records';
import type { App } from '../model/types';
import { useScope } from './useStudio';

const messages = {
  create: 'Đã tạo hồ sơ', update: 'Đã lưu thay đổi', archive: 'Đã lưu trữ hồ sơ',
  activate: 'Đã kích hoạt mục', deactivate: 'Đã tạm ngưng mục', import: 'Đã nhập danh mục',
};

function useRecordContext(app: App, entity: string) {
  const { fetchJson, scope } = useScope();
  const prefix = [...scope, app.id, app.environment, 'records'];
  const queryKey = [...prefix, app.role, app.active_release_id, entity];
  return { prefix, queryKey, api: recordsApi(fetchJson, app, entity) };
}

export function useRecordList(app: App, entity: string, options: ListOptions, enabled: boolean) {
  const { queryKey, api } = useRecordContext(app, entity);
  return useQuery({ queryKey: [...queryKey, 'list', options], queryFn: () => api.list(options), enabled, retry: false, gcTime: 0 });
}

export function useRecordReport(app: App, entity: string, options: ReportOptions) {
  const { queryKey, api } = useRecordContext(app, entity);
  return useQuery({ queryKey: [...queryKey, 'report', options], queryFn: () => api.report(options), retry: false, gcTime: 0 });
}

export function useRecordDetails(app: App, entity: string, id: string, showHistory: boolean) {
  const { queryKey, api } = useRecordContext(app, entity);
  const item = useQuery({ queryKey: [...queryKey, 'row', id], queryFn: () => api.read(id),
    retry: false, gcTime: 0, refetchOnWindowFocus: false });
  const history = useQuery({ queryKey: [...queryKey, 'history', id], queryFn: () => api.history(id),
    enabled: showHistory && item.isSuccess, retry: false, gcTime: 0 });
  return { item, history };
}

export function useReferenceRows(app: App, entity: string) {
  const { queryKey, api } = useRecordContext(app, entity);
  return useInfiniteQuery({ queryKey: [...queryKey, 'references'], initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => api.list({ cursor: pageParam, limit: 50 }),
    getNextPageParam: page => page.nextCursor ?? undefined, gcTime: 0, retry: false });
}

export function useRecordWrite(app: App, entity: string, done: () => void) {
  const { prefix, api } = useRecordContext(app, entity);
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (command: Write) => api.write(command), retry: false,
    onSuccess: (result, command) => {
      toast.success(command.action === 'import' && result && 'created' in result
        ? 'Đã nhập ' + result.created + ' mục' : messages[command.action]);
      done();
      return client.invalidateQueries({ queryKey: prefix });
    },
  });
}

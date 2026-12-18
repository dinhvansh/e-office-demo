import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';
import { libraryApi, type Environment, type Policy } from './api';
import { revise, type Skill } from './skills';

export function useSkillLibrary(env: Environment) {
  const { fetchJson, tenant, user } = useAuth();
  const key = ['ai-library', tenant?.id, user?.id, env];
  const api = libraryApi(fetchJson, env);
  const client = useQueryClient();
  const query = useQuery({ queryKey: key, queryFn: api.read, retry: false, gcTime: 0 });
  const test = useMutation({ mutationFn: api.test, retry: false });
  const mutation = useMutation({ mutationFn: api.save, retry: false,
    onSuccess: async data => {
      await client.cancelQueries({ queryKey: key });
      client.setQueryData(key, data);
      test.reset();
    },
  });
  async function save(item: Skill | Policy) {
    if (!query.data || mutation.isPending) throw new Error('Thư viện chưa sẵn sàng.');
    if ('id' in item) revise(query.data.skills, item);
    try { await mutation.mutateAsync(item); }
    catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 409 || status === 403) await query.refetch();
      throw new Error(status === 409 ? 'Đã có thay đổi. Đóng cửa sổ và mở lại bản mới.' :
        status === 403 ? 'Bạn không còn quyền quản trị.' : 'Không lưu được. Kiểm tra dữ liệu và kết nối.');
    }
  }
  return { query, save, pending: mutation.isPending, test };
}

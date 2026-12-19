import { useQuery, useMutation } from '@tanstack/react-query';
import { useScope } from './useStudio';
import { assistantApi } from '../api/assistant';
import type { App } from '../model/types';
import { builtins } from '../../ai-skills';

export function useAssistant(app: App) {
  const { scope, fetchJson } = useScope();
  const api = assistantApi(fetchJson, app);
  const query = useQuery({ queryKey: [...scope, app.id, app.environment, 'tasks'], queryFn: api.list,
    retry: false, gcTime: 0, refetchOnWindowFocus: true });
  const providers = useQuery({ queryKey: [...scope, app.id, app.environment, 'providers'], queryFn: api.providers,
    retry: false, gcTime: 0 });
  const inspect = useMutation({ mutationFn: api.placeholders, retry: false, gcTime: 0 });
  const design = useMutation({ mutationFn: api.design, retry: false, gcTime: 0 });
  const suggest = useMutation({ mutationFn: api.suggest, retry: false });
  const check = useMutation({ mutationFn: api.check, retry: false });
  const custom = query.isSuccess ? query.data.map(item => {
    const standard = builtins.find(b => b.kind === item.kind)!;
    return { ...standard, ...item, instructions: standard.instructions, example: standard.example };
  }) : [];
  return { providers, inspect, design, suggest, tasks: [...builtins, ...custom], query, check };
}

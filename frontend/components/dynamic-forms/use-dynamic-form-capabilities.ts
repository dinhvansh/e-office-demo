'use client';

import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/components/providers/auth-provider';

export type DynamicFormCapabilities = {
  dynamic_forms: boolean;
  docx_template: boolean;
  form_workflow_conditions: boolean;
  erp_integration: boolean;
};

const disabled: DynamicFormCapabilities = { dynamic_forms: false, docx_template: false, form_workflow_conditions: false, erp_integration: false };

export function useDynamicFormCapabilities(enabled = true) {
  const { fetchJson, tenant, user } = useAuth();
  const query = useQuery({ enabled, queryKey: ['dynamic-form-capabilities', tenant?.id, user?.id], queryFn: () => fetchJson<DynamicFormCapabilities>('/dynamic-form-capabilities'), staleTime: 10_000, refetchInterval: 10_000 });
  return { ...query, capabilities: query.data ?? disabled };
}

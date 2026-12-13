'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuth } from '@/components/providers/auth-provider';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { createRequestDraft, listAvailableRequestTypes } from '../api/requests.api';

export function useCreateRequest() {
  const { fetchJson } = useAuth();
  const capabilityQuery = useDynamicFormCapabilities();
  const router = useRouter();
  const query = useQuery({
    queryKey: ['form-document-types'],
    queryFn: () => listAvailableRequestTypes(fetchJson),
    enabled: capabilityQuery.capabilities.dynamic_forms,
  });
  const create = useMutation({
    mutationFn: (documentTypeId: number) => createRequestDraft(fetchJson, documentTypeId),
    onSuccess: (instance) => router.push(`/requests/drafts/${instance.id}`),
    onError: (error: Error) => toast.error(error.message),
  });

  return {
    capabilityQuery,
    query,
    create,
    openUpload: () => router.push('/sign-requests/create'),
  };
}

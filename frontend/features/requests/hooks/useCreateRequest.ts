'use client';

import { useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/providers/auth-provider';
import { useDynamicFormCapabilities } from '@/components/dynamic-forms/use-dynamic-form-capabilities';
import { createRequestDraft, listAvailableRequestTypes } from '../api/requests.api';
import type { AvailableRequestType } from '../model/request.types';

export function useCreateRequest() {
  const { fetchJson, user, tenant, hasPermission } = useAuth();
  const canCreate = hasPermission('documents:create');
  const canReadTypes = hasPermission('documents:read') || hasPermission('document_types:read');
  const capabilityQuery = useDynamicFormCapabilities(canCreate);
  const router = useRouter();
  const locked = useRef(false);
  const enabled = canCreate && capabilityQuery.capabilities.dynamic_forms && !capabilityQuery.isError;
  const query = useQuery({
    queryKey: ['form-document-types', 'catalog', tenant?.id, user?.id],
    queryFn: () => listAvailableRequestTypes(fetchJson),
    enabled,
    retry: false,
  });
  const create = useMutation({
    mutationFn: (documentTypeId: number) => createRequestDraft(fetchJson, documentTypeId),
    retry: false,
    onSuccess: instance => router.push('/requests/drafts/' + instance.id),
    onError: (error: Error & { status?: number }) => {
      locked.current = false;
      if (error.status === 403 || error.status === 409) void query.refetch();
    },
  });

  function start(id: number) {
    const item = query.data?.find(type => type.id === id);
    if (!enabled || locked.current || query.isError || query.isFetching || !item ||
        !['FORM_ONLY', 'UPLOAD_OR_FORM'].includes(item.creation_mode)) return;
    locked.current = true;
    create.mutate(id);
  }

  function openUpload(item?: AvailableRequestType) {
    if (!canCreate || !canReadTypes || locked.current) return;
    if (item && (!enabled || item.creation_mode === 'FORM_ONLY' || !item.upload_target)) return;
    const path = item?.upload_target === 'document_upload' ? '/documents' : '/sign-requests/create';
    router.push(item ? path + '?catalogType=' + item.id : path);
  }

  return { canCreate, canReadTypes, capabilityQuery, query, create, start, openUpload };
}

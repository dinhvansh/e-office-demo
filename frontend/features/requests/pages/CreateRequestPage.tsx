'use client';

import { useI18n } from '@/components/providers/i18n-provider';
import Link from 'next/link';
import { useState } from 'react';
import { Braces, FileText, Search } from 'lucide-react';
import { DashboardHeaderPortal } from '@/components/ui/dashboard-header-portal';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { RequestTypeCard } from '../components/RequestTypeCard';
import { useCreateRequest } from '../hooks/useCreateRequest';

function searchable(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export function CreateRequestPage() {
  const { t } = useI18n();
  const { canCreate, canReadTypes, capabilityQuery, query, create, start, openUpload } = useCreateRequest();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState('all');
  const busy = create.isPending || create.isSuccess;
  const fallback = canReadTypes ? { label: t('workspace.upload'), onClick: () => openUpload() } : undefined;
  const term = searchable(search.trim());
  const items = (query.data ?? []).filter(item => {
    const form = item.creation_mode === 'FORM_ONLY' || item.creation_mode === 'UPLOAD_OR_FORM';
    const upload = canReadTypes && item.upload_target && item.creation_mode !== 'FORM_ONLY';
    if (!(mode === 'form' ? form : mode === 'pdf' ? upload : form || upload)) return false;
    return searchable([item.name, item.code, item.description].join(' ')).includes(term);
  });
  const failed = capabilityQuery.isError ? capabilityQuery : query;
  const disabled = !capabilityQuery.capabilities.dynamic_forms;

  return (
    <div className="min-w-0 space-y-4 pb-20">
      <DashboardHeaderPortal icon={Braces} title={t('workspace.createTitle')} description={t('workspace.createDescription')} />
      {!canCreate ? (
        <EmptyState icon={FileText} title={t('workspace.noCreate')} description={t('workspace.contactAdmin')} />
      ) : capabilityQuery.isLoading || (!disabled && query.isLoading) ? (
        <div role="status" className="grid gap-4 md:grid-cols-2">
          <span className="sr-only">{t('workspace.catalogLoading')}</span><Skeleton className="h-48" /><Skeleton className="h-48" />
        </div>
      ) : capabilityQuery.isError || (!disabled && query.isError) ? (
        <Card><CardContent role="alert">
          <EmptyState icon={FileText} title={t('workspace.catalogError')}
            description={t('workspace.checkCreate')}
            action={{ label: t('workspace.retry'), onClick: () => void failed.refetch() }} />
        </CardContent></Card>
      ) : disabled || !query.data?.length ? (
        <Card><CardContent>
          <EmptyState icon={Braces} title={disabled ? t('workspace.disabled') : t('workspace.unpublished')}
            description={fallback ? t('workspace.uploadHint') : t('workspace.setupHint')}
            action={fallback} />
        </CardContent></Card>
      ) : (
        <Tabs value={mode} onValueChange={setMode} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList aria-label={t('workspace.creationMethod')} className="grid w-full grid-cols-3 sm:w-auto">
              <TabsTrigger value="all" className="px-1 sm:px-4">{t('workspace.all')}</TabsTrigger>
              <TabsTrigger value="form" className="px-1 sm:px-4">{t('workspace.form')}</TabsTrigger>
              <TabsTrigger value="pdf" className="px-1 sm:px-4">{t('workspace.pdf')}</TabsTrigger>
            </TabsList>
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
              <Input aria-label={t('workspace.findType')} className="bg-card pl-9" type="search" placeholder={t('workspace.findTypeHint')}
                value={search} onChange={event => setSearch(event.target.value)} />
            </div>
          </div>
          {create.isError && (
            <div role="alert" className="rounded-lg border border-destructive/30 bg-card p-3 text-sm text-destructive">
              {create.error.status === 403 ? t('workspace.lostPermission') :
                create.error.status === 409 ? t('workspace.versionChanged') :
                t('workspace.draftError')}
            </div>
          )}
          <TabsContent value={mode} className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="status" className="text-sm text-muted-foreground">{items.length} {t(items.length === 1 ? 'workspace.oneType' : 'workspace.types')}</p>
              <Button variant="outline" asChild><Link href="/requests">{t('workspace.mine')}</Link></Button>
            </div>
            {items.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {items.map(item => (
                  <RequestTypeCard key={item.id} item={canReadTypes ? item : { ...item, upload_target: null }}
                    disabled={busy || query.isFetching} creating={busy && create.variables === item.id}
                    onCreate={start} onUpload={openUpload} />
                ))}
              </div>
            ) : (
              <Card className="space-y-3 p-8 text-center">
                <p>{t('workspace.noTypes')}</p>
                <Button variant="outline" onClick={() => { setSearch(''); setMode('all'); }}>{t('workspace.resetFilters')}</Button>
              </Card>
            )}
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}

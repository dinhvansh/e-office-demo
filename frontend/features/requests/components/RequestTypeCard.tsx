import { useI18n } from '@/components/providers/i18n-provider';
import { FileText, Upload } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { AvailableRequestType } from '../model/request.types';

type Props = {
  item: AvailableRequestType;
  disabled: boolean;
  creating: boolean;
  onCreate: (id: number) => void;
  onUpload: (item: AvailableRequestType) => void;
};

export function RequestTypeCard({ item, disabled, creating, onCreate, onUpload }: Props) {
  const { t } = useI18n();
  const form = item.creation_mode !== 'UPLOAD_ONLY';
  const upload = item.creation_mode !== 'FORM_ONLY' && item.upload_target;
  return (
    <Card className="flex min-w-0 flex-col shadow-sm">
      <CardHeader className="gap-3 p-4 pb-2 sm:p-5 sm:pb-2">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-blue-50 p-2 text-blue-700"><FileText className="size-5" /></span>
          <span className="min-w-0 flex-1 break-all text-xs font-medium text-muted-foreground">{item.code}</span>
          <Badge variant="outline" className="shrink-0">{t('workspace.release')} {item.release_version}</Badge>
        </div>
        <CardTitle className="break-words text-base leading-6">{item.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4 p-4 pt-0 sm:p-5 sm:pt-0">
        <p className="flex-1 break-words text-sm text-muted-foreground">
          {item.description || (form ? t('workspace.formHint') : t('workspace.fileHint'))}
        </p>
        <div className="grid gap-2">
          {form && <Button disabled={disabled} onClick={() => onCreate(item.id)}>
            {creating ? t('workspace.opening') : t('workspace.openForm')}
          </Button>}
          {upload && <Button variant={form ? 'outline' : 'default'} disabled={disabled} onClick={() => onUpload(item)}>
            <Upload className="mr-2 size-4" />{t('workspace.upload')}
          </Button>}
        </div>
      </CardContent>
    </Card>
  );
}

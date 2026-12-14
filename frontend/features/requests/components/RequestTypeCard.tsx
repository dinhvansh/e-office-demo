import { Braces } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { AvailableRequestType } from '../model/request.types';

type Props = {
  item: AvailableRequestType;
  isCreating: boolean;
  onCreate: (id: number) => void;
  onUpload: () => void;
};

export function RequestTypeCard({ item, isCreating, onCreate, onUpload }: Props) {
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>{item.name}</CardTitle>
            <CardDescription className="mt-1">{item.code}</CardDescription>
          </div>
          <Badge variant="outline">Release v{item.release_version}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="min-h-10 text-sm text-slate-600">
          {item.description || 'Nhập dữ liệu có cấu trúc và tạo hồ sơ.'}
        </p>
        <Button className="w-full" onClick={() => onCreate(item.id)} disabled={isCreating}>
          <Braces className="mr-2 h-4 w-4" />Mở Dynamic Form
        </Button>
        {item.creation_mode === 'UPLOAD_OR_FORM' && (
          <Button variant="outline" className="w-full" onClick={onUpload}>Upload PDF</Button>
        )}
      </CardContent>
    </Card>
  );
}

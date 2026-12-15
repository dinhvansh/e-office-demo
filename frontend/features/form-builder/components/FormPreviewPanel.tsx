import { DynamicFormRenderer } from "@/components/dynamic-forms/dynamic-form-renderer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import type { FormPreview } from "../hooks/useFormDraft";

export function FormPreviewPanel({ result, input, onChange, onCheck, pending, disabled }: {
  result: FormPreview;
  input: Record<string, unknown>;
  onChange: (data: Record<string, unknown>) => void;
  onCheck: () => void;
  pending: boolean;
  disabled: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Xem như người dùng</CardTitle>
        <CardDescription>Dữ liệu thử không được lưu vào hồ sơ. Kiểm tra lại sau khi thay đổi dữ liệu mẫu.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <DynamicFormRenderer definition={result.definition} userInput={input}
          computed={result.computed} issues={result.issues} onChange={onChange} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={disabled} onClick={onCheck}>
            {pending ? "Đang kiểm tra…" : "Kiểm tra dữ liệu mẫu"}
          </Button>
          <span role="status" className="text-sm text-slate-500">
            {input !== result.user_input ? "Dữ liệu mẫu đã thay đổi" : result.valid ? "Dữ liệu hợp lệ" : `${result.issues.length} lỗi cần kiểm tra`}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

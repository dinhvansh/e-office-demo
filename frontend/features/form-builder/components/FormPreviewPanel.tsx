import { useI18n } from "@/components/providers/i18n-provider";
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
  const { t } = useI18n();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("dynamicForm.preview")}</CardTitle>
        <CardDescription>{t("dynamicForm.sampleHint")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <DynamicFormRenderer definition={result.definition} userInput={input}
          computed={result.computed} issues={result.issues} onChange={onChange} />
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" disabled={disabled} onClick={onCheck}>
            {pending ? t("dynamicForm.checking") : t("dynamicForm.checkSample")}
          </Button>
          <span role="status" className="text-sm text-slate-500">
            {input !== result.user_input ? t("dynamicForm.sampleChanged") : result.valid ? t("dynamicForm.sampleValid") : t("dynamicForm.sampleErrors", { count: result.issues.length })}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

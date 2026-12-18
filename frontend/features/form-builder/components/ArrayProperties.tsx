import { useI18n } from "@/components/providers/i18n-provider";
import { ArrowLeft, Braces, Save } from "lucide-react";
import { DashboardHeaderPortal } from "@/components/ui/dashboard-header-portal";
import { Badge } from "@/components/ui/badge";
import { ArrayColumnsEditor } from "./ArrayColumnsEditor";
import { machineSegment, type FormField, type FormDefinitionJson } from "../model/fields";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FieldSelection } from "./FormCanvas";

type Props = {
  definition: FormDefinitionJson;
  documentType: { name: string };
  fieldDialog: FieldSelection;
  readOnly: boolean;
  autoFieldKey: boolean;
  setAutoFieldKey: (auto: boolean) => void;
  availableFieldKey: (key: string, section: string, index: number | null) => string;
  setFieldDialog: (selection: FieldSelection) => void;
  arrayChildren: FormField[];
  setArrayChildren: (update: (current: FormField[]) => FormField[]) => void;
  close: () => void;
  persistField: () => void;
};

export function ArrayProperties({
  definition, documentType, fieldDialog, readOnly, autoFieldKey, setAutoFieldKey,
  availableFieldKey, setFieldDialog, arrayChildren, setArrayChildren, close, persistField,
}: Props) {
  const { t } = useI18n();
  function changeKey(next: FieldSelection) {
    const prefix = fieldDialog.value.key + "[].";
    if (next.value.key !== fieldDialog.value.key) {
      setArrayChildren((current) => current.map((column) => column.key.startsWith(prefix)
        ? { ...column, key: next.value.key + "[]." + column.key.slice(prefix.length) }
        : column));
    }
    setFieldDialog(next);
  }

  return (
    <div className="space-y-5 pb-24">
      <DashboardHeaderPortal
        icon={Braces}
        title={t("dynamicForm.tableTitle", { name: fieldDialog.value.label || t("dynamicForm.newTable") })}
        description={`${documentType.name} · Dynamic Form`}
      />

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="ghost"
            className="shrink-0"
            onClick={() => close()}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t("dynamicForm.tableBack")}
          </Button>
          <div className="hidden min-w-0 border-l border-slate-200 pl-3 sm:block">
            <p className="truncate font-semibold text-slate-900">
              {fieldDialog.value.label || t("dynamicForm.newTable")}
            </p>
            <p className="text-xs text-slate-500">
              {t("dynamicForm.columnCount", { count: arrayChildren.length })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            className={
              readOnly
                ? "bg-emerald-100 text-emerald-700 hover:bg-emerald-100"
                : "bg-amber-100 text-amber-700 hover:bg-amber-100"
            }
          >
            {readOnly ? t("dynamicForm.tablePublished") : t("dynamicForm.tableDraft")}
          </Badge>
          <Button
            type="button"
            onClick={persistField}
            disabled={readOnly}
            className="hidden sm:inline-flex"
          >
            <Save className="mr-2 h-4 w-4" />
            {t("dynamicForm.applyTable")}
          </Button>
        </div>
      </div>

      {readOnly && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
        >
          {t("dynamicForm.publishedTableHint")}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("dynamicForm.tableInfo")}</CardTitle>
          <CardDescription>
            {t("dynamicForm.tableHint")}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="array-field-label">{t("dynamicForm.label")}</Label>
            <Input
              id="array-field-label"
              maxLength={120}
              value={fieldDialog.value.label}
              disabled={readOnly}
              onChange={(event) => {
                const label = event.target.value;
                const section = definition.sections.find(
                  (item) => item.id === fieldDialog.sectionId,
                );
                const prefix =
                  section?.fields[0]?.key.split(".")[0] || "form";
                changeKey({
                  ...fieldDialog,
                  value: {
                    ...fieldDialog.value,
                    label,
                    key: autoFieldKey
                      ? availableFieldKey(`${prefix}.${machineSegment(label) || `field_${(section?.fields.length ?? 0) + 1}`}`, fieldDialog.sectionId, fieldDialog.index)
                      : fieldDialog.value.key,
                  },
                });
              }}
            />
          </div>
          <div className="space-y-2">
            <Label>{t("dynamicForm.width")}</Label>
            <Select value="FULL" disabled>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="FULL">{t("dynamicForm.full")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 md:col-span-2">
            <summary className="cursor-pointer text-sm font-semibold text-slate-600">
              {t("dynamicForm.advancedKey")}
            </summary>
            <div className="mt-3 max-w-2xl space-y-2">
              <Label htmlFor="array-field-key">Stable key</Label>
              <Input
                id="array-field-key"
                value={fieldDialog.value.key}
                disabled={readOnly}
                placeholder="payment.expense_lines"
                onChange={(event) => {
                  setAutoFieldKey(false);
                  changeKey({
                    ...fieldDialog,
                    value: {
                      ...fieldDialog.value,
                      key: event.target.value.toLowerCase(),
                    },
                  });
                }}
              />
              <p className="text-xs text-slate-500">
                {t("dynamicForm.tableKeyHint")}
              </p>
            </div>
          </details>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-4 sm:p-6">
          <ArrayColumnsEditor
            parentKey={fieldDialog.value.key}
            columns={arrayChildren}
            setColumns={setArrayChildren}
            readOnly={readOnly}
          />
        </CardContent>
      </Card>

      <div className="fixed inset-x-3 bottom-32 z-30 rounded-xl border border-slate-200 bg-white p-3 shadow-lg sm:static sm:flex sm:justify-end sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none">
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <Button
            type="button"
            variant="outline"
            onClick={() => close()}
          >
            {t("dynamicForm.cancel")}
          </Button>
          <Button type="button" onClick={persistField} disabled={readOnly}>
            <Save className="mr-2 h-4 w-4" />
            {t("dynamicForm.apply")}
          </Button>
        </div>
      </div>
    </div>
  );
}

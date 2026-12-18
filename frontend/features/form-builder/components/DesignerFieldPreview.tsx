import { useI18n } from "@/components/providers/i18n-provider";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { FormField } from "../model/fields";

export function DesignerFieldPreview({ field }: { field: FormField }) {
  const { t } = useI18n();
  if (field.type === "ARRAY")
    return (
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead className="bg-slate-50">
              <tr>
                {(field.children ?? []).slice(0, 6).map((child) => (
                  <th
                    key={child.key}
                    className="border-b border-r border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 last:border-r-0"
                  >
                    {child.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {(field.children ?? []).slice(0, 6).map((child) => (
                  <td
                    key={child.key}
                    className="border-r border-slate-200 px-3 py-3 text-xs text-slate-400 last:border-r-0"
                  >
                    {child.type === "MONEY"
                      ? "0"
                      : child.type === "DATE"
                        ? "dd/mm/yyyy"
                        : t("dynamicForm.data")}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-200 bg-white px-3 py-2 text-center text-xs font-medium text-blue-700">
          {t("dynamicForm.addRow")}
        </div>
      </div>
    );
  if (field.type === "LONG_TEXT")
    return (
      <Textarea disabled rows={2} placeholder={t("dynamicForm.inputText")} />
    );
  if (field.type === "BOOLEAN")
    return (
      <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 px-3">
        <span className="text-sm text-slate-500">{t("dynamicForm.palette.BOOLEAN")}</span>
        <Switch disabled />
      </div>
    );
  if (["CHOICE", "MULTI_CHOICE", "REFERENCE"].includes(field.type))
    return (
      <Select disabled>
        <SelectTrigger>
          <SelectValue placeholder={t("dynamicForm.selectValue")} />
        </SelectTrigger>
      </Select>
    );
  if (["COMPUTED", "SYSTEM"].includes(field.type))
    return (
      <div className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
        {t("dynamicForm.computedHint")}
      </div>
    );
  return (
    <Input
      disabled
      className={["MONEY", "NUMBER"].includes(field.type) ? "text-right" : ""}
      placeholder={
        field.type === "DATE"
          ? t("dynamicForm.chooseDate")
          : field.type === "MONEY"
            ? t("dynamicForm.moneyHint")
            : t("dynamicForm.inputValue")
      }
    />
  );
}

import { useI18n } from "@/components/providers/i18n-provider";
import { Badge } from "@/components/ui/badge";

export type ReleaseDependencyStatusProps = {
  isForm: boolean;
  formReady: boolean;
  templateReady: boolean;
  workflowReady: boolean;
  hasConditionPlan: boolean;
  hasErpMapping: boolean;
};

export function releaseDependenciesReady(props: ReleaseDependencyStatusProps) {
  return !props.isForm || (props.formReady && props.templateReady && props.workflowReady);
}

export function ReleaseDependencyStatus(props: ReleaseDependencyStatusProps) {
  const { t } = useI18n();
  const rows: Array<[string, boolean | null]> = [
    [t("dynamicForm.schema"), props.isForm ? props.formReady : null],
    [t("dynamicForm.templateTab"), props.isForm ? props.templateReady : null],
    [t("dynamicForm.workflow"), props.isForm ? props.workflowReady : null],
    [t("dynamicForm.conditions"), props.hasConditionPlan || null],
    [t("dynamicForm.mapping"), props.hasErpMapping || null],
  ];
  return <div className="flex flex-wrap gap-2" aria-label={t("dynamicForm.dependencyStatus")}>
    {rows.map(([label, ready], index) => <Badge key={label} variant="outline" className={ready === null ? "text-slate-500" : ready ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}>{label}: {ready === null ? (index < 3 ? t("dynamicForm.na") : t("dynamicForm.notLinked")) : ready ? t("dynamicForm.selected") : t("dynamicForm.missing")}</Badge>)}
  </div>;
}

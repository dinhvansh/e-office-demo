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
  return !props.isForm || Boolean(props.formReady && props.templateReady && props.workflowReady);
}

export function ReleaseDependencyStatus(props: ReleaseDependencyStatusProps) {
  const rows: Array<[string, boolean | null]> = [
    ["Form Schema", !props.isForm || Boolean(props.formReady)],
    ["DOCX Template", !props.isForm || Boolean(props.templateReady)],
    ["Base Workflow", !props.isForm || Boolean(props.workflowReady)],
    ["Condition Plan", props.hasConditionPlan || null],
    ["ERP Mapping", props.hasErpMapping || null],
  ];
  return <div className="flex flex-wrap gap-2" aria-label="Trạng thái dependency Release">
    {rows.map(([label, ready]) => <Badge key={label} variant="outline" className={ready === null ? "text-slate-500" : ready ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-700"}>{label}: {ready === null ? "Chưa gắn" : ready ? "Đã chọn" : "Còn thiếu"}</Badge>)}
  </div>;
}

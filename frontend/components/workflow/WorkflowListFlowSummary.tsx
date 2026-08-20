"use client";

import { AlertTriangle, ArrowRight, Eye, ListTree } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WORKFLOW_STEP_UX, type WorkflowRuntimeStepType } from '@/lib/workflow-runtime-ux';

type FlowStep = {
  id: number;
  label: string;
  stepType: WorkflowRuntimeStepType;
  assignmentLabel: string;
};

type WorkflowListFlowSummaryProps = {
  workflowId: number;
  workflowName: string;
  steps: FlowStep[];
  blocks?: Array<{ id: number; steps: Array<{ id: number }> }>;
  documentTypeName?: string | null;
  onViewFlow: () => void;
};

const MAX_VISIBLE_STEPS = 5;

export function WorkflowListFlowSummary({
  workflowId,
  workflowName,
  steps,
  blocks,
  documentTypeName,
  onViewFlow,
}: WorkflowListFlowSummaryProps) {
  const { t } = useI18n();
  const visibleSteps = steps.slice(0, MAX_VISIBLE_STEPS);
  const remainingSteps = Math.max(0, steps.length - visibleSteps.length);
  const blockStepCounts = blocks?.length ? blocks.map((block) => block.steps.length) : steps.map(() => 1);
  const flowType = blockStepCounts.length === 1 && (blockStepCounts[0] || 0) > 1
    ? 'Song song'
    : blockStepCounts.some((count) => count > 1)
      ? 'Kết hợp'
      : 'Tuần tự';

  return (
    <div className="min-w-0 space-y-2" data-testid={`workflow-flow-${workflowId}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className="border-blue-300 bg-blue-50 text-blue-700 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-200"
        >
          <ListTree className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
          {flowType}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {t("workflow.flow.stepCount", { count: steps.length })}
        </span>
        {documentTypeName && (
          <span className="max-w-48 truncate text-xs text-muted-foreground" title={documentTypeName}>
            {t("workflow.flow.documentType", { name: documentTypeName })}
          </span>
        )}
      </div>

      {steps.length === 0 ? (
        <div className="flex items-center gap-2 text-xs font-medium text-amber-700">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{t("workflow.flow.empty")}</span>
        </div>
      ) : (
        <div className="flex max-w-full items-center gap-1 overflow-hidden" data-testid="sequential-flow">
          {visibleSteps.map((step, index) => (
            <div key={step.id} className="contents">
              <span
                className={`min-w-0 max-w-36 truncate rounded-md border px-2 py-1 text-xs ${WORKFLOW_STEP_UX[step.stepType].badgeClassName}`}
                title={`${index + 1}. ${step.label} · ${step.assignmentLabel}`}
              >
                <span className="mr-1 font-semibold">{index + 1}</span>
                {WORKFLOW_STEP_UX[step.stepType].shortLabel}
              </span>
              {index < visibleSteps.length - 1 && (
                <ArrowRight
                  className="h-3.5 w-3.5 shrink-0 text-blue-500"
                  aria-hidden="true"
                  data-testid="sequential-connector"
                />
              )}
            </div>
          ))}
          {remainingSteps > 0 && (
            <span className="shrink-0 rounded-md border border-dashed border-blue-300 px-2 py-1 text-xs text-blue-700">
              +{remainingSteps}
            </span>
          )}
        </div>
      )}

      {steps.length > 0 && (
        <p className="truncate text-xs text-muted-foreground" title={steps.map((step) => WORKFLOW_STEP_UX[step.stepType].shortLabel).join(' → ')}>
          {steps.map((step) => WORKFLOW_STEP_UX[step.stepType].shortLabel).join(' → ')}
        </p>
      )}

      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 px-2 text-xs"
        onClick={(event) => {
          event.stopPropagation();
          onViewFlow();
        }}
        aria-label={t("workflow.flow.viewFor", { name: workflowName })}
      >
        <Eye className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
        {t("workflow.flow.view")}
      </Button>
    </div>
  );
}

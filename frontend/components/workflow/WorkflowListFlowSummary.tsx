"use client";

import { ArrowRight, Check, KeyRound, PenLine, Send, Split } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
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
  onViewFlow: () => void;
};

const MAX_VISIBLE_STEPS = 5;
const stepIcons = { APPROVAL: Check, INTERNAL_ELECTRONIC_SIGN: PenLine, USB_TOKEN_SIGN: KeyRound, EXTERNAL_SIGN: Send };

export function WorkflowListFlowSummary({
  workflowId,
  workflowName,
  steps,
  blocks,
  onViewFlow,
}: WorkflowListFlowSummaryProps) {
  const { t } = useI18n();
  const byId = new Map(steps.map(step => [step.id, step]));
  const groups = blocks?.map(block => block.steps.flatMap(item => byId.get(item.id) ?? [])) ?? [];
  const groupedIds = groups.flat().map(step => step.id);
  const complete = groups.every(group => group.length) && groupedIds.length === steps.length &&
    new Set(groupedIds).size === steps.length;
  const stages = complete ? groups : steps.map(step => [step]);
  const parallel = stages.some(stage => stage.length > 1);
  const flowType = parallel ? (stages.length === 1 ? 'Song song' : 'Kết hợp') : 'Tuần tự';
  const visible = stages.slice(0, MAX_VISIBLE_STEPS);

  return (
    <button type="button" onClick={onViewFlow} aria-label={t("workflow.flow.viewFor", { name: workflowName })}
      data-testid={`workflow-flow-${workflowId}`}
      className="flex max-w-full flex-col items-start gap-1.5 rounded-md text-left focus-visible:ring-2 focus-visible:ring-blue-500">
      {steps.length === 0 ? <span className="text-sm text-slate-500">{t("workflow.flow.empty")}</span> : <>
        <span className="flex items-center gap-1" data-testid="sequential-flow">
          {visible.map((stage, index) => {
            const first = stage[0];
            const Icon = stage.length > 1 ? Split : stepIcons[first.stepType];
            const label = stage.map(step => `${step.label} · ${WORKFLOW_STEP_UX[step.stepType].shortLabel} · ${step.assignmentLabel}`).join(' / ');
            return <span className="contents" key={first.id}>
              {index > 0 && <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden="true" data-testid="sequential-connector" />}
              <span title={label} className={`inline-flex h-6 min-w-6 items-center justify-center gap-1 rounded-md px-1 text-xs font-medium ${stage.length > 1 ? 'bg-indigo-50 text-indigo-700' : WORKFLOW_STEP_UX[first.stepType].badgeClassName}`}>
                <Icon aria-hidden="true" className="h-3.5 w-3.5" />
                {stage.length > 1 && stage.length}
                <span className="sr-only">{label}</span>
              </span>
            </span>;
          })}
          {stages.length > visible.length && <span className="text-xs text-slate-600">+{stages.length - visible.length}</span>}
        </span>
        <span className="text-xs text-slate-600">{t("workflow.flow.stepCount", { count: steps.length })} · {flowType}</span>
      </>}
    </button>
  );
}

import { Check } from "lucide-react";
import type { WizardStep } from "../model/configuration";

export function WorkflowWizardNav({
  stage,
  canOpen,
  onSelect,
}: {
  stage: WizardStep;
  canOpen: (step: WizardStep) => boolean;
  onSelect: (step: WizardStep) => void;
}) {
  const items: Array<{ n: WizardStep; label: string }> = [
    { n: 1, label: "Thông tin" },
    { n: 2, label: "Thiết kế luồng" },
    { n: 3, label: "Áp dụng & kích hoạt" },
  ];
  return (
    <nav className="grid h-[78px] grid-cols-3 items-center border-b bg-white px-2 lg:px-[18%]">
      {items.map((item, index) => {
        const enabled = canOpen(item.n);
        return (
          <button
            key={item.n}
            type="button"
            disabled={!enabled}
            aria-current={stage === item.n ? "step" : undefined}
            onClick={() => onSelect(item.n)}
            className={`group flex flex-col items-center gap-1 sm:flex-row sm:gap-0 ${enabled ? "cursor-pointer" : "cursor-not-allowed opacity-60"}`}
          >
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-sm ${stage === item.n ? "border-blue-600 bg-blue-600 text-white" : stage > item.n ? "border-blue-600 text-blue-600" : "border-slate-300 text-slate-500"}`}>
              {stage > item.n ? <Check className="h-4 w-4" /> : item.n}
            </span>
            <span className={`text-xs font-medium sm:ml-3 sm:text-sm ${stage === item.n ? "text-blue-600" : "text-slate-500"}`}>{item.label}</span>
            {index < 2 && <span className="mx-6 hidden h-px flex-1 bg-slate-200 sm:block" />}
          </button>
        );
      })}
    </nav>
  );
}

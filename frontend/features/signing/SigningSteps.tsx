import { Check, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

const labels = ["Tài liệu", "Quy trình", "Thông báo & đính kèm", "Đặt vị trí ký", "Kiểm tra và gửi"];
const compact = ["Tài liệu", "Quy trình", "Thông báo", "Vị trí ký", "Kiểm tra"];

type Props = {
  current: number;
  disabled: boolean;
  editable: boolean;
  placementUnavailable?: boolean;
  onNavigate: (step: number) => void;
};

export function SigningSteps({ current, disabled, editable, placementUnavailable, onNavigate }: Props) {
  return (
    <nav aria-label="Các bước tạo trình ký" className="grid grid-cols-5 rounded-xl border border-slate-200 bg-white px-1 py-3 shadow-sm sm:px-4">
      {labels.map((label, index) => {
        const step = index + 1;
        const skipped = step === 4 && placementUnavailable;
        const active = current === step;
        const done = step < current && !skipped;
        return (
          <button key={label} type="button" aria-current={active ? "step" : undefined}
            aria-label={`${step}.${label}${skipped ? " · Không áp dụng" : ""}`}
            disabled={disabled || active || skipped || (!editable && step > current)}
            onClick={() => onNavigate(step)}
            className={cn("group relative flex min-w-0 flex-col items-center gap-1.5 rounded-lg text-xs font-medium text-slate-500 focus-visible:ring-2 focus-visible:ring-ring enabled:hover:text-blue-700 sm:text-sm",
              active && "font-semibold text-blue-700", done && "text-slate-800")}>
            {index > 0 && <span aria-hidden className={cn("absolute right-1/2 top-4 h-px w-full bg-slate-200", step <= current && "bg-blue-300")} />}
            <span aria-hidden className={cn("relative z-10 grid h-8 w-8 place-items-center rounded-full border border-slate-200 bg-white ring-4 ring-white",
              active && "border-blue-600 bg-blue-600 text-white ring-blue-50",
              done && "border-blue-100 bg-blue-50 text-blue-700")}>
              {done ? <Check size={16} /> : skipped ? <Minus size={16} /> : step}
            </span>
            <span className="hidden sm:block">{label}</span>
            <span className="text-[11px] sm:hidden">{compact[index]}</span>
            {skipped && <span className="text-[10px] font-normal leading-tight sm:text-xs">Không áp dụng</span>}
          </button>
        );
      })}
    </nav>
  );
}

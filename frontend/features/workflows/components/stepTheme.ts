import { FileCheck2, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import type { WorkflowRuntimeStepType } from "@/lib/workflow-runtime-ux";

export function typeTheme(type: WorkflowRuntimeStepType) {
  if (type === "APPROVAL")
    return {
      icon: UserRound,
      box: "border-blue-200 bg-blue-50 text-blue-700",
      line: "bg-blue-500",
    };
  if (type === "INTERNAL_ELECTRONIC_SIGN")
    return {
      icon: FileCheck2,
      box: "border-violet-200 bg-violet-50 text-violet-700",
      line: "bg-violet-500",
    };
  if (type === "USB_TOKEN_SIGN")
    return {
      icon: ShieldCheck,
      box: "border-emerald-200 bg-emerald-50 text-emerald-700",
      line: "bg-emerald-500",
    };
  return {
    icon: UsersRound,
    box: "border-orange-200 bg-orange-50 text-orange-700",
    line: "bg-orange-500",
  };
}

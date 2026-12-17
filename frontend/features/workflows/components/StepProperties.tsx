import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CircleUserRound, Trash2 } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { WORKFLOW_STEP_UX, type WorkflowRuntimeStepType } from "@/lib/workflow-runtime-ux";
import { emptyAssignment, validStep, type CompletionMode, type Step, type WorkflowBlock } from "../model/configuration";
import { AssignmentProperties, type AssignmentSources } from "./AssignmentProperties";
import { typeTheme } from "./stepTheme";

type Props = {
  selected: Step;
  steps: Step[];
  blocks: WorkflowBlock[];
  stepTypes: WorkflowRuntimeStepType[];
  sources: AssignmentSources;
  setSelected: (value: Step | null) => void;
  saving: boolean;
  save: () => void;
  remove: () => void;
};

export function StepProperties({
  selected, steps, blocks, stepTypes, sources, setSelected, saving, save, remove,
}: Props) {
  return (
    <div>
      <div className="flex items-center justify-between border-b pb-4">
        <h2 className="font-semibold">Thuộc tính bước</h2>
        <button
          aria-label="Đóng thuộc tính bước"
          onClick={() => setSelected(null)}
          className="text-slate-400"
        >
          ×
        </button>
      </div>
      <div className="mt-5 flex items-center gap-3">
        <span
          className={`rounded-lg border p-3 ${typeTheme(selected.step_type).box}`}
        >
          <CircleUserRound className="h-5 w-5" />
        </span>
        <div>
          <b className="text-sm">
            {selected.id ? `Bước ${steps.findIndex((s) => s.id === selected.id) + 1}` : "Bước mới"} ·{" "}
            {selected.step_name}
          </b>
          <p className="text-xs text-slate-500">
            {WORKFLOW_STEP_UX[selected.step_type].label}
          </p>
        </div>
      </div>
      <div className="mt-6 space-y-5">
        <div className="space-y-2">
          <Label htmlFor="step-name">Tên bước *</Label>
          <Input id="step-name"
            maxLength={100}
            value={selected.step_name}
            onChange={(e) =>
              setSelected({ ...selected, step_name: e.target.value })
            }
          />
        </div>
        <div className="space-y-2">
          <Label>Loại bước</Label>
          <Select
            value={selected.step_type}
            onValueChange={(value) => {
              const type = value as WorkflowRuntimeStepType;
              setSelected({
                ...selected,
                step_type: type,
                ...(type === "EXTERNAL_SIGN" ? { completion_mode: "ALL" as const, minimum_required: null } : {}),
                assignments: type === "EXTERNAL_SIGN" || selected.step_type === "EXTERNAL_SIGN"
                  ? [emptyAssignment(type)] : selected.assignments,
              });
            }}
          >
            <SelectTrigger aria-label="Loại bước">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {stepTypes.map((type) => (
                <SelectItem key={type} value={type}>
                  {WORKFLOW_STEP_UX[type].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs leading-5 text-slate-500">
            Loại bước quyết định hành động trên trình ký. Chọn người
            chỉ thay đổi người thực hiện. Để ký lên tài liệu, hãy
            chọn Ký điện tử, USB Token hoặc Ký ngoài hệ thống.
          </p>
        </div>
        <div className="space-y-2">
          <Label>Khối xử lý</Label>
          <Select
            value={
              selected.workflow_block_id
                ? String(selected.workflow_block_id)
                : "new"
            }
            onValueChange={(value) =>
              setSelected({
                ...selected,
                order_in_block: undefined,
                workflow_block_id:
                  value === "new" ? undefined : Number(value),
              })
            }
          >
            <SelectTrigger aria-label="Khối xử lý">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!selected.id && (
                <SelectItem value="new">
                  Tạo khối tuần tự mới
                </SelectItem>
              )}
              {blocks.filter((block) => block.id > 0).map((block, index) => (
                <SelectItem key={block.id} value={String(block.id)}>
                  Khối {index + 1}: {block.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Hoàn tất bước khi</Label>
          <Select
            value={selected.completion_mode || "ALL"}
            onValueChange={(value) =>
              setSelected({
                ...selected,
                completion_mode: value as CompletionMode,
                minimum_required:
                  value === "MINIMUM_N"
                    ? selected.minimum_required ?? 1
                    : null,
              })
            }
          >
            <SelectTrigger aria-label="Hoàn tất bước khi">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">
                Tất cả người được gán
              </SelectItem>
              <SelectItem value="ANY">Một người bất kỳ</SelectItem>
              <SelectItem value="MINIMUM_N">
                Tối thiểu N người
              </SelectItem>
            </SelectContent>
          </Select>
          {selected.completion_mode === "MINIMUM_N" && (
            <Input
              type="number"
              min={1}
              value={selected.minimum_required ?? 1}
              onChange={(event) =>
                setSelected({
                  ...selected,
                  minimum_required: Number(event.target.value),
                })
              }
              max={Math.max(1, selected.assignments.length)}
              aria-label="Số người tối thiểu"
            />
          )}
        </div>
        {(selected.assignments.length ? selected.assignments : [undefined]).map((assignment, index) => (
          <div key={index} className="space-y-2 rounded-lg border border-slate-200 p-3">
          <AssignmentProperties {...sources}
            suffix={selected.assignments.length > 1 ? " " + (index + 1) : ""}
            assignment={assignment} external={selected.step_type === "EXTERNAL_SIGN"}
            setAssignment={(next) => {
              const assignments = [...selected.assignments];
              assignments[index] = { ...next, role_label: assignment?.role_label };
              setSelected({ ...selected, assignments });
            }}
          />
          {selected.assignments.length > 1 && <Button type="button" variant="ghost" size="sm"
            aria-label={`Bỏ người xử lý ${index + 1}`} className="text-red-700"
            onClick={() => setSelected({ ...selected, assignments: selected.assignments.filter((_, i) => i !== index) })}>
            Bỏ người xử lý
          </Button>}
          </div>
        ))}
        {selected.step_type !== "EXTERNAL_SIGN" && <Button type="button" variant="outline" className="w-full"
          onClick={() => setSelected({ ...selected, assignments: [...selected.assignments, emptyAssignment(selected.step_type)] })}>
          Thêm người xử lý
        </Button>}
        <div className="space-y-2">
          <Label htmlFor="step-sla">Thời hạn (ngày)</Label>
          <Input id="step-sla"
            type="number"
            min="1"
            value={selected.due_in_days ?? 3}
            onChange={(e) =>
              setSelected({
                ...selected,
                due_in_days: Number(e.target.value),
              })
            }
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="step-description">Mô tả</Label>
          <Textarea id="step-description"
            rows={3}
            maxLength={255}
            value={selected.description || ""}
            onChange={(e) =>
              setSelected({
                ...selected,
                description: e.target.value,
              })
            }
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={selected.is_required !== false}
            onChange={(e) =>
              setSelected({
                ...selected,
                is_required: e.target.checked,
              })
            }
          />
          Bước bắt buộc
        </label>
        {!validStep(selected) && (
          <p role="status" className="text-sm text-amber-800">
            Kiểm tra tên bước, người xử lý, thời hạn và số người tối thiểu trước khi lưu.
          </p>
        )}
        <Button
          className="w-full"
          onClick={save}
          disabled={saving || !validStep(selected)}
        >
          Lưu bước
        </Button>
        {selected.id && (
          <Button
            variant="ghost"
            className="w-full justify-start text-red-600"
            onClick={remove}
          >
            <Trash2 className="mr-2 h-4 w-4" />
            Xóa bước
          </Button>
        )}
      </div>
    </div>
  );
}

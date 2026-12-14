import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Trash2 } from "lucide-react";
import { validBlockPolicy, type CompletionMode, type WorkflowBlock } from "../model/configuration";

type Props = {
  selectedBlock: WorkflowBlock;
  setBlockDraft: (block: WorkflowBlock) => void;
  close: () => void;
  save: () => void;
  remove: () => void;
  saving: boolean;
};

export function BlockProperties({
  selectedBlock, setBlockDraft, close, save, remove, saving,
}: Props) {
  return (
    <div>
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h2 className="font-semibold">Thuộc tính khối</h2>
          <p className="mt-1 text-xs text-slate-500">
            {selectedBlock.steps.length} bước chạy song song
          </p>
        </div>
        <button
          onClick={close}
          className="text-slate-400"
          aria-label="Đóng thuộc tính khối"
        >
          ×
        </button>
      </div>
      <div className="mt-6 space-y-5">
        <div className="space-y-2">
          <Label htmlFor="block-name">Tên khối</Label>
          <Input id="block-name"
            value={selectedBlock.name}
            onChange={(event) =>
              setBlockDraft({
                ...selectedBlock,
                name: event.target.value,
              })
            }
          />
        </div>
        <div className="space-y-2">
          <Label>Hoàn tất khối khi</Label>
          <Select
            value={selectedBlock.completion_mode}
            onValueChange={(value) =>
              setBlockDraft({
                ...selectedBlock,
                completion_mode: value as CompletionMode,
                minimum_required:
                  value === "MINIMUM_N"
                    ? selectedBlock.minimum_required ?? 1
                    : null,
              })
            }
          >
            <SelectTrigger aria-label="Chính sách hoàn tất khối">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">
                Tất cả nhánh hoàn tất
              </SelectItem>
              <SelectItem value="ANY">
                Một nhánh bất kỳ hoàn tất
              </SelectItem>
              <SelectItem value="MINIMUM_N">
                Tối thiểu N nhánh hoàn tất
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
        {selectedBlock.completion_mode === "MINIMUM_N" && (
          <div className="space-y-2">
            <Label>Số nhánh tối thiểu</Label>
            <Input
              type="number"
              aria-label="Số nhánh tối thiểu"
              min={1}
              max={Math.max(1, selectedBlock.steps.length)}
              value={selectedBlock.minimum_required ?? 1}
              onChange={(event) =>
                setBlockDraft({
                  ...selectedBlock,
                  minimum_required: Number(event.target.value),
                })
              }
            />
          </div>
        )}
        {selectedBlock.completion_mode !== "ALL" && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
            Khi đủ điều kiện, các nhánh chưa hoàn tất sẽ dừng và
            chuyển sang Bỏ qua.
          </p>
        )}
        <Button
          className="w-full"
          onClick={save}
          disabled={
            saving ||
            !selectedBlock.name.trim() ||
            selectedBlock.steps.length === 0 ||
            !validBlockPolicy(selectedBlock)
          }
        >
          Lưu chính sách khối
        </Button>
        <Button
          variant="ghost"
          className="w-full justify-start text-red-600"
          onClick={remove}
        >
          <Trash2 className="mr-2 h-4 w-4" /> Xóa khối
        </Button>
      </div>
    </div>
  );
}

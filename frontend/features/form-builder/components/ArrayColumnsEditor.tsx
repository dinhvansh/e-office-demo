import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { fieldTypes, type FieldType, type FormField } from "../model/fields";

export function ArrayColumnsEditor({
  parentKey,
  columns,
  setColumns,
  readOnly,
}: {
  parentKey: string;
  columns: FormField[];
  setColumns: (updater: (current: FormField[]) => FormField[]) => void;
  readOnly: boolean;
}) {
  const updateColumn = (index: number, patch: Partial<FormField>) =>
    setColumns((current) =>
      current.map((column, columnIndex) =>
        columnIndex === index ? { ...column, ...patch } : column,
      ),
    );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Các cột trong bảng
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Đặt tên, kiểu dữ liệu, giới hạn ký tự và thứ tự hiển thị của từng
            cột. Mã kỹ thuật được tự tạo và nằm trong phần Nâng cao.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          disabled={readOnly}
          onClick={() =>
            setColumns((current) => {
              const prefix = (parentKey.trim() || "table") + "[].column_";
              let number = current.length + 1;
              while (current.some((item) => item.key === prefix + number)) number++;
              return [
                ...current,
                {
                  key: prefix + number,
                  label: `Cột ${number}`,
                  type: "TEXT",
                  required: false,
                  read_only: false,
                  sensitive: false,
                  review_status: "REVIEWED",
                  width: "FULL",
                },
              ];
            })
          }
        >
          <Plus className="mr-2 h-4 w-4" />
          Thêm cột
        </Button>
      </div>

      {columns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
          Chưa có cột. Bấm “Thêm cột” để bắt đầu thiết kế bảng.
        </div>
      ) : (
        <div className="space-y-4">
          {columns.map((column, index) => {
            const supportsLength = ["TEXT", "LONG_TEXT"].includes(column.type);
            return (
              <div
                key={index}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="mb-4 flex items-center justify-between gap-3 border-b border-slate-200 pb-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <Badge variant="outline">Cột {index + 1}</Badge>
                    <span className="truncate text-sm font-semibold text-slate-800">
                      {column.label || "Chưa đặt tên"}
                    </span>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Đưa ${column.label} lên`}
                      disabled={readOnly || index === 0}
                      onClick={() =>
                        setColumns((current) => {
                          const next = [...current];
                          [next[index - 1], next[index]] = [
                            next[index],
                            next[index - 1],
                          ];
                          return next;
                        })
                      }
                    >
                      <ArrowUp className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Đưa ${column.label} xuống`}
                      disabled={readOnly || index === columns.length - 1}
                      onClick={() =>
                        setColumns((current) => {
                          const next = [...current];
                          [next[index], next[index + 1]] = [
                            next[index + 1],
                            next[index],
                          ];
                          return next;
                        })
                      }
                    >
                      <ArrowDown className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-red-600"
                      aria-label={`Xóa cột ${column.label}`}
                      disabled={readOnly}
                      onClick={() =>
                        setColumns((current) =>
                          current.filter(
                            (_, columnIndex) => columnIndex !== index,
                          ),
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-[minmax(240px,1fr)_220px_180px_160px]">
                  <div className="space-y-2">
                    <Label htmlFor={`column-label-${index}`}>Tên cột</Label>
                    <Input
                      id={`column-label-${index}`}
                      maxLength={120}
                      value={column.label}
                      disabled={readOnly}
                      onChange={(event) =>
                        updateColumn(index, { label: event.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Kiểu dữ liệu</Label>
                    <Select
                      value={column.type}
                      disabled={readOnly}
                      onValueChange={(type: FieldType) =>
                        updateColumn(index, {
                          type,
                          validation: ["TEXT", "LONG_TEXT"].includes(type)
                            ? column.validation
                            : {
                                ...column.validation,
                                min_length: undefined,
                                max_length: undefined,
                              },
                        })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {fieldTypes
                          .filter((type) => type.value !== "ARRAY")
                          .map((type) => (
                            <SelectItem key={type.value} value={type.value}>
                              {type.label}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={`column-max-${index}`}>Tối đa ký tự</Label>
                    <Input
                      id={`column-max-${index}`}
                      type="number"
                      min={1}
                      placeholder="Không giới hạn"
                      disabled={readOnly || !supportsLength}
                      value={column.validation?.max_length ?? ""}
                      onChange={(event) =>
                        updateColumn(index, {
                          validation: {
                            ...column.validation,
                            max_length:
                              event.target.value === ""
                                ? undefined
                                : Number(event.target.value),
                          },
                        })
                      }
                    />
                  </div>
                  <div className="flex items-end">
                    <div className="flex h-10 w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-3">
                      <Label htmlFor={`column-required-${index}`}>
                        Bắt buộc
                      </Label>
                      <Switch
                        id={`column-required-${index}`}
                        checked={column.required}
                        disabled={readOnly}
                        onCheckedChange={(required) =>
                          updateColumn(index, { required })
                        }
                      />
                    </div>
                  </div>
                </div>

                <details className="mt-4 rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <summary className="cursor-pointer text-xs font-semibold text-slate-600">
                    Nâng cao · Stable key
                  </summary>
                  <div className="mt-3 max-w-2xl space-y-2">
                    <Label htmlFor={`column-key-${index}`}>Stable key</Label>
                    <Input
                      id={`column-key-${index}`}
                      value={column.key}
                      disabled={readOnly}
                      onChange={(event) =>
                        updateColumn(index, {
                          key: event.target.value.toLowerCase(),
                        })
                      }
                    />
                    <p className="text-xs text-slate-500">
                      Không đổi stable key sau khi đã publish vì DOCX, Condition
                      và ERP Mapping có thể đang sử dụng.
                    </p>
                  </div>
                </details>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

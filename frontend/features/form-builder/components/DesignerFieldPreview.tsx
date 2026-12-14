import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { FormField } from "../model/fields";

export function DesignerFieldPreview({ field }: { field: FormField }) {
  if (field.type === "ARRAY")
    return (
      <div className="overflow-hidden rounded-lg border border-slate-200">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-collapse text-left">
            <thead className="bg-slate-50">
              <tr>
                {(field.children ?? []).slice(0, 6).map((child) => (
                  <th
                    key={child.key}
                    className="border-b border-r border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 last:border-r-0"
                  >
                    {child.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                {(field.children ?? []).slice(0, 6).map((child) => (
                  <td
                    key={child.key}
                    className="border-r border-slate-200 px-3 py-3 text-xs text-slate-400 last:border-r-0"
                  >
                    {child.type === "MONEY"
                      ? "0"
                      : child.type === "DATE"
                        ? "dd/mm/yyyy"
                        : "Dữ liệu"}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <div className="border-t border-slate-200 bg-white px-3 py-2 text-center text-xs font-medium text-blue-700">
          + Thêm dòng mới
        </div>
      </div>
    );
  if (field.type === "LONG_TEXT")
    return (
      <Textarea disabled rows={2} placeholder="Người dùng nhập nội dung" />
    );
  if (field.type === "BOOLEAN")
    return (
      <div className="flex h-10 items-center justify-between rounded-lg border border-slate-200 px-3">
        <span className="text-sm text-slate-500">Có / Không</span>
        <Switch disabled />
      </div>
    );
  if (["CHOICE", "MULTI_CHOICE", "REFERENCE"].includes(field.type))
    return (
      <Select disabled>
        <SelectTrigger>
          <SelectValue placeholder="Chọn một giá trị" />
        </SelectTrigger>
      </Select>
    );
  if (["COMPUTED", "SYSTEM"].includes(field.type))
    return (
      <div className="min-h-10 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500">
        Giá trị được hệ thống tự tính
      </div>
    );
  return (
    <Input
      disabled
      className={["MONEY", "NUMBER"].includes(field.type) ? "text-right" : ""}
      placeholder={
        field.type === "DATE"
          ? "Chọn ngày"
          : field.type === "MONEY"
            ? "0 VNĐ"
            : "Người dùng nhập dữ liệu"
      }
    />
  );
}

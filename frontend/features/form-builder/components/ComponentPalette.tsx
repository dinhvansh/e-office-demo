import {
  Braces, CalendarDays, CheckCircle2, CircleDollarSign, FileCode2, FileText,
  Hash, ListChecks, Plus, Search, Table2, Type, Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { FieldType, FormSection } from "../model/fields";

const componentGroups: Array<{ title: string; items: Array<{ type: FieldType; label: string; description: string; icon: typeof Type }> }> = [
  { title: "Cơ bản", items: [
    { type: "TEXT", label: "Câu trả lời ngắn", description: "Tên, mã hoặc thông tin ngắn", icon: Type },
    { type: "LONG_TEXT", label: "Nội dung dài", description: "Diễn giải, lý do hoặc ghi chú", icon: FileText },
    { type: "NUMBER", label: "Số lượng", description: "Số lượng hoặc giá trị đo lường", icon: Hash },
    { type: "MONEY", label: "Số tiền", description: "Đơn giá và giá trị thanh toán", icon: CircleDollarSign },
    { type: "DATE", label: "Ngày", description: "Ngày đề nghị hoặc ngày hạch toán", icon: CalendarDays },
    { type: "CHOICE", label: "Danh sách lựa chọn", description: "Chọn một giá trị trong danh sách", icon: ListChecks },
    { type: "MULTI_CHOICE", label: "Nhiều lựa chọn", description: "Chọn nhiều giá trị cùng lúc", icon: ListChecks },
    { type: "BOOLEAN", label: "Có / Không", description: "Xác nhận hoặc bật một tùy chọn", icon: CheckCircle2 },
  ] },
  { title: "Danh mục & tổ chức", items: [
    { type: "REFERENCE", label: "Dữ liệu tham chiếu", description: "Danh mục ERP: nhà cung cấp, mã hàng…", icon: FileCode2 },
    { type: "USER", label: "Người dùng", description: "Chọn người trong workspace", icon: Users },
    { type: "DEPARTMENT", label: "Phòng ban", description: "Chọn phòng ban trong workspace", icon: Users },
    { type: "POSITION", label: "Chức danh", description: "Chọn chức danh trong workspace", icon: Users },
  ] },
  { title: "Chuyên dụng", items: [
    { type: "ARRAY", label: "Bảng nhiều dòng", description: "Chi tiết chi phí hoặc danh sách hàng", icon: Table2 },
    { type: "COMPUTED", label: "Giá trị tự tính", description: "Tổng tiền và công thức từ trường khác", icon: Braces },
  ] },
];
const searchComponentText = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d");

type Props = {
  active: boolean;
  readOnly: boolean;
  sections: FormSection[];
  selectedSectionId?: string;
  search: string;
  onSearchChange: (value: string) => void;
  onSelectSection: (id: string) => void;
  onOpenSection: (id: string) => void;
  onAddSection: () => void;
  onAddField: (type: FieldType, label: string) => void;
};

export function ComponentPalette({
  active, readOnly, sections, selectedSectionId, search, onSearchChange,
  onSelectSection, onOpenSection, onAddSection, onAddField,
}: Props) {
  const words = searchComponentText(search.trim()).split(/\s+/).filter(Boolean);
  const visibleComponentGroups = componentGroups.map(group => ({
    ...group,
    items: group.items.filter(item => {
      const text = searchComponentText([item.label, item.description, group.title].join(" "));
      return words.every(word => text.includes(word));
    }),
  })).filter(group => group.items.length > 0);

  return (
    <Card
      className={`${active ? "block" : "hidden"} xl:sticky xl:top-0 xl:block`}
    >
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Thành phần</CardTitle>
        <CardDescription>
          Bấm để thêm vào phần đang chọn.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="component-search">Tìm thành phần</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
            <Input id="component-search" className="pl-9" placeholder="Tên, tiền, nhà cung cấp…" value={search} onChange={(event) => onSearchChange(event.target.value)} />
          </div>
          {search && <Button type="button" variant="ghost" size="sm" onClick={() => onSearchChange("")}>Xóa tìm kiếm</Button>}
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800" role="status">
          <span className="block font-semibold">Thêm vào phần</span>
          <Select value={selectedSectionId ?? ""} onValueChange={onSelectSection}>
            <SelectTrigger className="mt-2 bg-white text-slate-900" aria-label="Phần nhận thành phần"><SelectValue placeholder="Chọn phần" /></SelectTrigger>
            <SelectContent>{sections.map((section) => <SelectItem key={section.id} value={section.id}>{section.title}</SelectItem>)}</SelectContent>
          </Select>
          {readOnly && <span className="mt-2 block">Tạo bản nháp Form để thêm thành phần.</span>}
        </div>
        {visibleComponentGroups.map((group) => (
          <div key={group.title} className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.title}</p>
            {group.items.map(({ type, label, description, icon: Icon }) => (
              <Button key={type} type="button" variant="outline" disabled={readOnly || !selectedSectionId} onClick={() => onAddField(type, label)} aria-label={`Thêm ${label}`} className="h-auto min-h-14 w-full justify-start whitespace-normal px-3 py-3 text-left hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{label}</span><span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{description}</span></span>
                <Plus className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </Button>
            ))}
          </div>
        ))}
        {!visibleComponentGroups.length && <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500" role="status">Không tìm thấy thành phần phù hợp. Thử “số tiền”, “phòng ban” hoặc xóa tìm kiếm.</div>}
        <div className="border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Các phần
          </p>
          <div className="space-y-2">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => onOpenSection(section.id)}
                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${section.id === selectedSectionId ? "border-blue-300 bg-blue-50 text-blue-800" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
              >
                <span className="truncate">
                  {section.title}
                </span>
                <Badge variant="outline">
                  {section.fields.length}
                </Badge>
              </button>
            ))}
            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={readOnly}
              onClick={onAddSection}
            >
              <Plus className="mr-2 h-4 w-4" />
              Thêm phần
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

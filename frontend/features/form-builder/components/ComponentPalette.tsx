import { useI18n } from "@/components/providers/i18n-provider";
import type { Translator } from "@/i18n";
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

const getComponentGroups = (t: Translator): Array<{ title: string; items: Array<{ type: FieldType; label: string; description: string; icon: typeof Type }> }> => [
  { title: t("dynamicForm.basic"), items: [
    { type: "TEXT", label: t("dynamicForm.palette.TEXT"), description: t("dynamicForm.hint.TEXT"), icon: Type },
    { type: "LONG_TEXT", label: t("dynamicForm.palette.LONG_TEXT"), description: t("dynamicForm.hint.LONG_TEXT"), icon: FileText },
    { type: "NUMBER", label: t("dynamicForm.palette.NUMBER"), description: t("dynamicForm.hint.NUMBER"), icon: Hash },
    { type: "MONEY", label: t("dynamicForm.palette.MONEY"), description: t("dynamicForm.hint.MONEY"), icon: CircleDollarSign },
    { type: "DATE", label: t("dynamicForm.palette.DATE"), description: t("dynamicForm.hint.DATE"), icon: CalendarDays },
    { type: "CHOICE", label: t("dynamicForm.palette.CHOICE"), description: t("dynamicForm.hint.CHOICE"), icon: ListChecks },
    { type: "MULTI_CHOICE", label: t("dynamicForm.palette.MULTI_CHOICE"), description: t("dynamicForm.hint.MULTI_CHOICE"), icon: ListChecks },
    { type: "BOOLEAN", label: t("dynamicForm.palette.BOOLEAN"), description: t("dynamicForm.hint.BOOLEAN"), icon: CheckCircle2 },
  ] },
  { title: t("dynamicForm.organization"), items: [
    { type: "REFERENCE", label: t("dynamicForm.palette.REFERENCE"), description: t("dynamicForm.hint.REFERENCE"), icon: FileCode2 },
    { type: "USER", label: t("dynamicForm.palette.USER"), description: t("dynamicForm.hint.USER"), icon: Users },
    { type: "DEPARTMENT", label: t("dynamicForm.palette.DEPARTMENT"), description: t("dynamicForm.hint.DEPARTMENT"), icon: Users },
    { type: "POSITION", label: t("dynamicForm.palette.POSITION"), description: t("dynamicForm.hint.POSITION"), icon: Users },
  ] },
  { title: t("dynamicForm.special"), items: [
    { type: "ARRAY", label: t("dynamicForm.palette.ARRAY"), description: t("dynamicForm.hint.ARRAY"), icon: Table2 },
    { type: "COMPUTED", label: t("dynamicForm.palette.COMPUTED"), description: t("dynamicForm.hint.COMPUTED"), icon: Braces },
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
  const { t } = useI18n();
  const words = searchComponentText(search.trim()).split(/\s+/).filter(Boolean);
  const visibleComponentGroups = getComponentGroups(t).map(group => ({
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
        <CardTitle className="text-base">{t("dynamicForm.components")}</CardTitle>
        <CardDescription>
          {t("dynamicForm.addHint")}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="component-search">{t("dynamicForm.search")}</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
            <Input id="component-search" className="pl-9" placeholder={t("dynamicForm.searchHint")} value={search} onChange={(event) => onSearchChange(event.target.value)} />
          </div>
          {search && <Button type="button" variant="ghost" size="sm" onClick={() => onSearchChange("")}>{t("dynamicForm.clear")}</Button>}
        </div>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800" role="status">
          <span className="block font-semibold">{t("dynamicForm.addTo")}</span>
          <Select value={selectedSectionId ?? ""} onValueChange={onSelectSection}>
            <SelectTrigger className="mt-2 bg-white text-slate-900" aria-label={t("dynamicForm.target")}><SelectValue placeholder={t("dynamicForm.selectSection")} /></SelectTrigger>
            <SelectContent>{sections.map((section) => <SelectItem key={section.id} value={section.id}>{section.title}</SelectItem>)}</SelectContent>
          </Select>
          {readOnly && <span className="mt-2 block">{t("dynamicForm.needsDraft")}</span>}
        </div>
        {visibleComponentGroups.map((group) => (
          <div key={group.title} className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{group.title}</p>
            {group.items.map(({ type, label, description, icon: Icon }) => (
              <Button key={type} type="button" variant="outline" disabled={readOnly || !selectedSectionId} onClick={() => onAddField(type, label)} aria-label={t("dynamicForm.add", { name: label })} className="h-auto min-h-14 w-full justify-start whitespace-normal px-3 py-3 text-left hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="block text-sm font-medium">{label}</span><span className="mt-1 block text-xs font-normal leading-5 text-slate-500">{description}</span></span>
                <Plus className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
              </Button>
            ))}
          </div>
        ))}
        {!visibleComponentGroups.length && <div className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-500" role="status">{t("dynamicForm.noMatches")}</div>}
        <div className="border-t border-slate-200 pt-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
            {t("dynamicForm.sections")}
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
              {t("dynamicForm.addSection")}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/components/providers/i18n-provider";

export function WorkspaceCalendar() {
  const { t, locale } = useI18n();
  const [today, setToday] = useState(() => new Date());
  const [selected, setSelected] = useState<Date | null>(null);
  useEffect(() => {
    const timer = setInterval(() => setToday(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const date = selected ?? today;
  const year = date.getFullYear();
  const month = date.getMonth();
  const offset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const current = month === today.getMonth() && year === today.getFullYear();
  const weekdays = locale === "vi" ? ["T2","T3","T4","T5","T6","T7","CN"] : ["Mo","Tu","We","Th","Fr","Sa","Su"];
  const arrow = "grid h-10 w-10 place-items-center rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-700 focus-visible:ring-2";
  return <Card className="rounded-[14px] border-slate-200 p-4 shadow-sm">
    <div className="flex items-center justify-between">
      <h3 className="text-lg font-semibold">{t("home.calendar")}</h3>
      <button className="min-h-10 text-sm font-medium text-blue-600 hover:underline" onClick={() => setSelected(null)}>{t("home.today")}</button>
    </div>
    <div className="my-1 flex items-center justify-between">
      <button className={arrow} aria-label={t("home.prev")} onClick={() => setSelected(new Date(year, month - 1, 1))}><ChevronLeft size={18} /></button>
      <strong aria-live="polite" className="text-sm first-letter:uppercase">{date.toLocaleDateString(locale === "vi" ? "vi-VN" : "en-GB", { month: "long", year: "numeric" })}</strong>
      <button className={arrow} aria-label={t("home.next")} onClick={() => setSelected(new Date(year, month + 1, 1))}><ChevronRight size={18} /></button>
    </div>
    <div className="grid grid-cols-7 place-items-center gap-y-1 text-xs">
      {weekdays.map(day => <span key={day} className="py-2 font-semibold text-slate-500">{day}</span>)}
      {Array.from({ length: days }, (_, i) => {
        const active = current && i + 1 === today.getDate();
        return <span key={i} style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}
          aria-current={active ? "date" : undefined}
          className={"grid h-8 w-8 place-items-center rounded-lg " + (active ? "bg-blue-600 font-bold text-white" : "text-slate-700")}>{i + 1}</span>;
      })}
    </div>
  </Card>;
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import type { SidebarGroup } from "@/constants/sidebarItems";
import { useI18n } from "@/components/providers/i18n-provider";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Command, CommandInput, CommandList, CommandEmpty, CommandItem, CommandGroup } from "@/components/ui/command";

export function WorkspaceSearch({ groups }: { groups: SidebarGroup[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k" && !document.querySelector('[role="dialog"]')) {
        event.preventDefault();
        setOpen(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger className="flex h-11 min-w-0 max-w-[610px] flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-[#f6f8fc] px-3 text-sm text-slate-600 hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-500">
      <Search className="h-4 w-4 shrink-0" />
      <span className="truncate">{t("home.find")}</span>
      <kbd className="ml-auto hidden rounded-md border bg-white px-2 py-0.5 text-xs sm:block">Ctrl K</kbd>
    </DialogTrigger>
    <DialogContent aria-describedby={undefined} className="gap-3 p-4 sm:p-5">
      <DialogTitle>{t("home.find")}</DialogTitle>
      <Command label={t("home.find")}>
        <CommandInput placeholder={t("home.find")} />
        <CommandList className="max-h-[min(50dvh,400px)]">
          <CommandEmpty>{t("home.noMatch")}</CommandEmpty>
          {groups.map(group => <CommandGroup key={group.groupLabelKey} heading={t(group.groupLabelKey)}>
            {group.items.map(item => <CommandItem key={item.href}
              value={t(item.labelKey) + " " + item.href + (item.href === "/" ? " " + t("home.home") : "")}
              className="min-h-11 cursor-pointer gap-3"
              onSelect={() => { setOpen(false); router.push(item.href); }}>
              <item.icon className={"h-4 w-4 " + item.color} />
              {t(item.href === "/" ? "home.home" : item.labelKey)}
            </CommandItem>)}
          </CommandGroup>)}
        </CommandList>
      </Command>
    </DialogContent>
  </Dialog>;
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { defaultFilter } from "cmdk";
import { useAuth } from "@/components/providers/auth-provider";
import { useDynamicFormCapabilities } from "@/components/dynamic-forms/use-dynamic-form-capabilities";
import type { RecordPage } from "@/features/requests/model/records";
import { FileText, Files, Search } from "lucide-react";
import type { SidebarGroup } from "@/constants/sidebarItems";
import { useI18n } from "@/components/providers/i18n-provider";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Command, CommandInput, CommandList, CommandEmpty, CommandItem, CommandGroup } from "@/components/ui/command";

export function WorkspaceSearch({ groups, compact }: { groups: SidebarGroup[]; compact?: boolean }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const { fetchJson, user, tenant, hasPermission } = useAuth();
  const canRead = hasPermission("documents:read");
  const canCreate = hasPermission("documents:create");
  const flags = useDynamicFormCapabilities(open && canCreate);
  const forms = canCreate && flags.capabilities.dynamic_forms && !flags.isError;
  const active = open && !!term && term === input.trim();
  useEffect(() => {
    const timer = setTimeout(() => setTerm(input.trim()), 350);
    return () => clearTimeout(timer);
  }, [input]);
  const scope = [tenant?.id, user?.id, term];
  const docs = useQuery({
    queryKey: ["workspace-documents", ...scope], enabled: active && canRead,
    queryFn: ({ signal }) => fetchJson<{ documents: { id: number; title: string | null; document_number: string | null }[] }>(
      "/documents?projection=workspace&search=" + encodeURIComponent(term), { signal }),
    retry: false, gcTime: 0,
  });
  const records = useQuery({
    queryKey: ["workspace-records", ...scope], enabled: active && forms,
    queryFn: ({ signal }) => fetchJson<RecordPage>("/form-instances/mine?q=" + encodeURIComponent(term), { signal }),
    retry: false, gcTime: 0,
  });
  const busy = !!input.trim() && (!active || docs.isFetching || records.isFetching || (canCreate && flags.isLoading));
  const failed = active && ((canRead && docs.isError) || (canCreate && flags.isError) || (forms && records.isError));
  function changeOpen(next: boolean) {
    setOpen(next);
    if (!next) { setInput(""); setTerm(""); }
  }
  function navigate(href: string) {
    changeOpen(false);
    router.push(href);
  }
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

  return <Dialog open={open} onOpenChange={changeOpen}>
    <DialogTrigger aria-label={t("home.find")} className={compact ? "grid size-10 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-500" : "flex h-11 min-w-0 max-w-[610px] flex-1 items-center gap-2 rounded-xl border border-slate-200 bg-[#f6f8fc] px-3 text-sm text-slate-600 hover:border-blue-300 focus-visible:ring-2 focus-visible:ring-blue-500"}>
      <Search className="h-4 w-4 shrink-0" />
      {!compact && <><span className="truncate">{t("home.find")}</span>
      <kbd className="ml-auto hidden rounded-md border bg-white px-2 py-0.5 text-xs sm:block">Ctrl K</kbd></>}
    </DialogTrigger>
    <DialogContent aria-describedby={undefined} className="gap-3 p-4 sm:p-5">
      <DialogTitle className="pr-12 text-xl leading-8">{t("home.searchTitle")}</DialogTitle>
      <Command label={t("home.find")} filter={(value, search, keywords) =>
        value.startsWith("remote:") ? 1 : defaultFilter(value, search, keywords)}>
        <CommandInput value={input} onValueChange={setInput} maxLength={100} placeholder={t("home.find")} />
        <CommandList className="max-h-[min(50dvh,400px)]">
          {(busy || failed) ? <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
            {t(busy ? "home.searching" : "home.searchFailed")}
          </p> : <CommandEmpty>{t("home.noMatch")}</CommandEmpty>}
          {active && canRead && docs.isSuccess && !docs.isFetching && !!docs.data.documents?.length &&
            <CommandGroup heading={t("home.documentsFound")}>
              {docs.data.documents.map(doc => <CommandItem key={doc.id} value={"remote:doc:" + doc.id}
                onSelect={() => navigate("/documents/" + doc.id + "/flow")} className="min-h-11 cursor-pointer gap-3">
                <FileText className="size-4 shrink-0 text-blue-600" />
                <span className="min-w-0 break-words">{[doc.document_number, doc.title].filter(Boolean).join(" · ")}</span>
              </CommandItem>)}
            </CommandGroup>}
          {active && forms && records.isSuccess && !records.isFetching && !!records.data.items?.length &&
            <CommandGroup heading={t("home.recordsFound")}>
              {records.data.items.map(row => <CommandItem key={row.id} value={"remote:record:" + row.id}
                onSelect={() => navigate("/requests/" + row.id)} className="min-h-11 cursor-pointer gap-3">
                <Files className="size-4 shrink-0 text-violet-600" />
                <span className="min-w-0 break-words">{row.document_type.name} · #{row.id}</span>
              </CommandItem>)}
            </CommandGroup>}
          {groups.map(group => <CommandGroup key={group.groupLabelKey} heading={t(group.groupLabelKey)}>
            {group.items.map(item => <CommandItem key={item.href}
              value={t(item.labelKey) + " " + item.href + (item.href === "/" ? " " + t("home.home") : "")}
              className="min-h-11 cursor-pointer gap-3"
              onSelect={() => navigate(item.href)}>
              <item.icon className={"h-4 w-4 " + item.color} />
              {t(item.href === "/" ? "home.home" : item.labelKey)}
            </CommandItem>)}
          </CommandGroup>)}
        </CommandList>
      </Command>
    </DialogContent>
  </Dialog>;
}

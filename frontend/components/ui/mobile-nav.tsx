"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { SidebarGroup, SidebarItem } from "@/constants/sidebarItems";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/providers/i18n-provider";

const isItemActive = (pathname: string, item: SidebarItem) =>
  pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href + "/"));

export function MobileBottomNav({ groups }: { groups: SidebarGroup[] }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const items = groups.flatMap((group) => group.items);

  const trigger = useRef<HTMLButtonElement>(null);
  const shortcuts = [
    ["/", t("home.home")],
    ["/my-tasks", t("home.tasks")],
    ["/sign-requests", t("home.sign")],
    ["/documents", t("navigation.documents.label")],
  ];
  const direct = shortcuts.flatMap(([href, label]) => {
    const item = items.find(entry => entry.href === href);
    return item ? [{ ...item, label }] : [];
  });
  const more = items.filter(item => !direct.some(link => link.href === item.href));

  const expanded = isOpen && more.length > 0;
  useEffect(() => {
    if (!expanded) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        trigger.current?.focus();
      }
    };
    document.querySelector<HTMLElement>("#mobile-floating-navigation a")?.focus();
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [expanded]);

  return (
    <nav aria-label={t("navigation.mobile")} className="fixed inset-x-0 bottom-0 z-40 md:hidden">
      {expanded && (
        <>
          <button
            type="button"
            aria-label={t("navigation.moreClose")}
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 cursor-default bg-slate-950/25 backdrop-blur-[2px] animate-in fade-in-0"
          />

          <div
            id="mobile-floating-navigation"
            aria-label={t("navigation.mobileMenu")}
            className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-3 right-3 z-50 max-h-[min(65vh,32rem)] overflow-y-auto rounded-3xl border border-white/70 bg-white/95 p-3 shadow-[0_24px_70px_rgba(15,23,42,0.28)] backdrop-blur-xl animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2"
          >
            <div className="grid grid-cols-2 gap-2">
              {more.map((item) => {
                const Icon = item.icon;
                const active = isItemActive(pathname, item);

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setIsOpen(false)}
                    className={cn(
                      "flex min-w-0 items-center gap-3 rounded-2xl px-3 py-3 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2",
                      active
                        ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                        : "bg-slate-50 text-slate-700 hover:bg-blue-50 hover:text-blue-700",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full",
                        active ? "bg-white/20 text-white" : "bg-white shadow-sm",
                      )}
                    >
                      <Icon className={cn("h-5 w-5", !active && item.color)} />
                    </span>
                    <span className="min-w-0 truncate text-xs font-semibold">
                      {t(item.labelKey)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className="relative z-50 flex border-t border-slate-200 bg-white px-1 pb-[env(safe-area-inset-bottom)]">
        {direct.map(item => {
          const Icon = item.icon;
          const active = isItemActive(pathname, item);
          return (
            <Link key={item.href} href={item.href} prefetch={false}
              aria-current={active ? "page" : undefined}
              onClick={() => setIsOpen(false)}
              className={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600",
                active ? "bg-blue-50 text-blue-700" : "text-slate-600")}>
              <Icon className={cn("h-5 w-5", !active && item.color)} aria-hidden="true" />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          );
        })}
        {more.length > 0 && (
          <button ref={trigger} type="button"
            aria-label={isOpen ? t("navigation.moreClose") : t("navigation.moreOpen")}
            aria-expanded={isOpen} aria-controls="mobile-floating-navigation"
            onClick={() => setIsOpen(current => !current)}
            className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs font-medium text-slate-600 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600">
            {isOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            {t("navigation.more")}
          </button>
        )}
      </div>
    </nav>
  );
}

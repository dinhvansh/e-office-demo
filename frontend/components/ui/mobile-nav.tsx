"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Ellipsis, X } from "lucide-react";
import { SidebarGroup, SidebarItem } from "@/constants/sidebarItems";
import styles from "./mobile-nav.module.css";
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
    <nav aria-label={t("navigation.mobile")} className={cn(styles.dock, "fixed z-40 md:hidden")}>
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
            className={cn(styles.glass, styles.sheet, "absolute inset-x-0 z-50 overflow-y-auto overscroll-contain rounded-3xl p-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2")}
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
                      "flex min-w-0 items-center gap-2 rounded-2xl p-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2",
                      active
                        ? "bg-blue-600 text-white shadow-md shadow-blue-600/25"
                        : "bg-white/70 text-slate-700 hover:bg-blue-50 hover:text-blue-700",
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
                    <span className="min-w-0 break-words text-xs font-semibold">
                      {t(item.labelKey)}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </>
      )}

      <div className={cn(styles.glass, "relative z-50 flex rounded-full p-1")}>
        {direct.map(item => {
          const Icon = item.icon;
          const active = isItemActive(pathname, item);
          return (
            <Link key={item.href} href={item.href} prefetch={false}
              aria-current={active ? "page" : undefined}
              onClick={() => setIsOpen(false)}
              className={cn(styles.item, active && !expanded && styles.selected)}>
              <Icon className={cn("h-5 w-5", (!active || expanded) && item.color)} strokeWidth={active && !expanded ? 2.5 : 2} aria-hidden="true" />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          );
        })}
        {more.length > 0 && (
          <button ref={trigger} type="button"
            aria-label={expanded ? t("navigation.moreClose") : t("navigation.moreOpen")}
            aria-expanded={expanded} aria-controls="mobile-floating-navigation"
            onClick={() => setIsOpen(current => !current)}
            className={cn(styles.item, (expanded || more.some(item => isItemActive(pathname, item))) && styles.selected)}>
            {expanded ? <X className="h-5 w-5" /> : <Ellipsis className="h-5 w-5" />}
            {t("navigation.more")}
          </button>
        )}
      </div>
    </nav>
  );
}

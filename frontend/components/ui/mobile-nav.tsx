"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { SidebarGroup, SidebarItem } from "@/constants/sidebarItems";
import { cn } from "@/lib/utils";
import { useI18n } from "@/components/providers/i18n-provider";

const isItemActive = (pathname: string, item: SidebarItem) =>
  pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));

export function MobileBottomNav({ groups }: { groups: SidebarGroup[] }) {
  const pathname = usePathname();
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const items = groups.flatMap((group) => group.items);

  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen]);

  return (
    <nav aria-label={t("navigation.mobile")} className="md:hidden">
      {isOpen && (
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
            className="fixed bottom-24 left-3 right-3 z-50 max-h-[min(65vh,32rem)] overflow-y-auto rounded-3xl border border-white/70 bg-white/95 p-3 shadow-[0_24px_70px_rgba(15,23,42,0.28)] backdrop-blur-xl animate-in fade-in-0 zoom-in-95 slide-in-from-bottom-2"
          >
            <div className="grid grid-cols-2 gap-2">
              {items.map((item) => {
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

      <button
        type="button"
        aria-label={isOpen ? t("navigation.moreClose") : t("navigation.moreOpen")}
        aria-expanded={isOpen}
        aria-controls="mobile-floating-navigation"
        onClick={() => setIsOpen((current) => !current)}
        className={cn(
          "fixed bottom-4 left-1/2 z-50 flex h-14 w-14 -translate-x-1/2 items-center justify-center rounded-full border-4 border-white text-white shadow-[0_12px_30px_rgba(37,99,235,0.4)] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2",
          isOpen ? "rotate-90 bg-slate-800" : "bg-blue-600 hover:-translate-y-0.5 hover:bg-blue-700",
        )}
      >
        {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>
    </nav>
  );
}

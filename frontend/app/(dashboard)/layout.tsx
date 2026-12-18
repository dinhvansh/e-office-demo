"use client";

import { WorkspaceSearch } from "@/features/workspace/WorkspaceSearch";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/providers/auth-provider";
import { cn } from "@/lib/utils";
import { SIDEBAR_STRUCTURE } from "@/constants/sidebarItems";
import { useApplicationNavigation } from "@/features/applications";
import { filterSidebarByPermissions } from "@/lib/permissions";
import {
  Layers,
  KeyRound,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Settings,
  LogOut,
  User,
  FileSignature,
  Upload,
  Menu,
  X,
} from "lucide-react";
import { LoadingBar } from "@/components/ui/loading-bar";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { MobileBottomNav } from "@/components/ui/mobile-nav";
import { useI18n } from "@/components/providers/i18n-provider";
import { LanguageSwitcher } from "@/components/language-switcher";
import { FeedbackButton } from "@/components/feedback-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { tokens, user, tenant, logout, isLoading, permissions, fetchMedia } =
    useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);

  const showApplications = useApplicationNavigation(!!tokens?.accessToken && !!user && !!tenant);
  const filteredSidebar = filterSidebarByPermissions(
    SIDEBAR_STRUCTURE,
    user?.role,
    permissions,
    showApplications,
  );

  useEffect(() => {
    if (!isLoading && !tokens) {
      router.replace("/login");
    }
  }, [isLoading, router, tokens]);

  useEffect(() => {
    if (!user?.avatar_url) {
      return;
    }
    let active = true;
    let objectUrl: string | undefined;
    void fetchMedia(user.avatar_url)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setAvatarPreview(objectUrl);
      })
      .catch(() => {
        if (active) setAvatarPreview(null);
      });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fetchMedia, user?.avatar_url]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center text-slate-500">
        {t("navigation.loadingWorkspace")}
      </div>
    );
  }

  if (!tokens) {
    return null;
  }

  const isWorkflowStudio = /^\/workflows\/\d+\/configure$/.test(pathname);
  const isSignRequestEditor = /^\/sign-requests\/\d+\/editor$/.test(pathname);
  const isInternalSigningWorkspace =
    /^\/sign-requests\/\d+\/internal-sign$/.test(pathname);
  const isDynamicFormDraft = /^\/requests\/drafts\/\d+$/.test(pathname);
  const isDocumentTypeConfiguration = /^\/document-types\/\d+\/configure$/.test(
    pathname,
  );

  if (isWorkflowStudio || isSignRequestEditor) {
    return (
      <div className="min-h-screen bg-white text-slate-950">
        <LoadingBar />
        {children}
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#f6f8fc]">
      <LoadingBar />
      <div
        className={cn(
          "grid gap-0 transition-all duration-300 min-w-0",
          isCollapsed
            ? "md:grid-cols-[100px_1fr]"
            : "md:grid-cols-[100px_1fr] xl:grid-cols-[280px_1fr]",
        )}
      >
        {/* Mobile Sidebar Overlay */}
        {isMobileMenuOpen && (
          <div
            className="md:hidden fixed inset-0 bg-black/50 z-50 transition-opacity"
            onClick={() => setIsMobileMenuOpen(false)}
          />
        )}

        {/* Sidebar - Desktop + Mobile */}
        <aside
          className={cn(
            "h-screen sticky top-0 flex-col border-r border-slate-200 bg-[#f8faff] overflow-visible transition-all duration-300 relative hide-scrollbar",
            isCollapsed ? "p-3" : "p-3",
            // Mobile styles
            "md:flex",
            isMobileMenuOpen
              ? "fixed left-0 top-0 z-50 w-[min(280px,100vw)] flex md:w-auto"
              : "hidden",
          )}
        >
          {/* Toggle Button - Desktop only */}
          <button
            onClick={() => setIsCollapsed(!isCollapsed)}
            aria-label={
              isCollapsed ? t("navigation.expand") : t("navigation.collapse")
            }
            className="hidden md:block absolute -right-3 top-6 bg-white border border-slate-200 rounded-full p-1.5 shadow-md hover:shadow-lg hover:bg-slate-50 text-slate-600 transition-all duration-200 z-50"
            title={
              isCollapsed ? t("navigation.expand") : t("navigation.collapse")
            }
          >
            {isCollapsed ? (
              <ChevronRight className="w-3.5 h-3.5" />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" />
            )}
          </button>

          {/* Close Button - Mobile only */}
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            aria-label={t("navigation.close")}
            className="md:hidden absolute right-4 top-4 p-2 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-5 h-5 text-slate-600" />
          </button>

          <div className={cn("mb-4 flex h-12 shrink-0 items-center gap-2 px-3", isCollapsed ? "md:justify-center" : "md:justify-center xl:justify-start")}>
            <Layers className="h-8 w-8 shrink-0 text-blue-600" strokeWidth={2.6} aria-hidden />
            {!isCollapsed && <div className="whitespace-nowrap md:hidden xl:block">
              <span className="text-[22px] font-extrabold tracking-tight">E-Office</span>
              <span className="ml-2 rounded-md bg-blue-100 px-2 py-1 align-middle text-xs font-bold text-blue-700">V2</span>
            </div>}
          </div>
          <nav className="flex flex-1 flex-col gap-4 overflow-y-auto hide-scrollbar">
            {filteredSidebar.map((group, groupIndex) => (
              <div key={groupIndex}>
                {/* Group Label */}
                {!isCollapsed && groupIndex > 0 && (
                  <h3 className="border-t border-slate-200 px-4 pt-4 mb-2 text-xs font-semibold text-slate-500 flex items-center gap-2 md:hidden xl:flex">
                    <span className="w-1 h-1 rounded-full bg-slate-300"></span>
                    {t(group.groupLabelKey)}
                  </h3>
                )}
                <div
                  className={cn(
                    "h-px bg-gradient-to-r from-transparent via-slate-200 to-transparent mx-2 mb-3 mt-1",
                    isCollapsed
                      ? "hidden md:block"
                      : "hidden md:block xl:hidden",
                  )}
                />

                {/* Group Items */}
                <div className="space-y-0.5">
                  {group.items.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        title={t(item.labelKey)}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setIsMobileMenuOpen(false)}
                        className={cn(
                          "group rounded-lg text-sm transition-all duration-200 flex relative",
                          isCollapsed
                            ? "justify-center py-3 px-2 mx-1"
                            : "items-center gap-3 px-4 py-3 md:justify-center md:px-2 xl:justify-start xl:px-4",
                          active
                            ? "bg-[#e8efff] text-blue-700"
                            : "text-slate-700 hover:bg-blue-50",
                        )}
                      >
                        <item.icon className={cn("h-5 w-5 shrink-0", active ? "text-blue-600" : item.color)} />
                        {!isCollapsed && (
                          <span className={cn("min-w-0 truncate md:hidden xl:block", active ? "font-semibold" : "font-medium")}>
                            {t(item.href === "/" ? "home.home" : item.labelKey)}
                          </span>
                        )}

                        {/* Tooltip when collapsed */}
                        <div
                          className={cn(
                            "absolute left-full ml-3 bg-slate-900 text-white text-xs px-3 py-2 rounded-lg opacity-0 group-hover:opacity-100 transition-all duration-200 whitespace-nowrap z-50 pointer-events-none shadow-xl",
                            isCollapsed
                              ? "hidden md:block"
                              : "hidden md:block xl:hidden",
                          )}
                        >
                          <div className="font-semibold">
                            {t(item.labelKey)}
                          </div>
                          {item.captionKey && (
                            <div className="text-slate-300 text-[10px] mt-0.5">
                              {t(item.captionKey)}
                            </div>
                          )}
                          {/* Arrow */}
                          <div className="absolute right-full top-1/2 -translate-y-1/2 border-4 border-transparent border-r-slate-900" />
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
          {!isCollapsed && tenant?.name && <div className="mt-3 truncate border-t border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 md:hidden xl:block" title={tenant.name}>{tenant.name}</div>}
        </aside>
        <div className="flex flex-col h-screen min-w-0 overflow-hidden">
          {/* Header */}
          <header
            className={cn(
              "sticky top-0 z-40 bg-white border-b border-slate-200 px-3 py-2.5 md:px-4 2xl:px-6 2xl:py-3 flex items-center justify-between gap-2",
              isInternalSigningWorkspace && "max-md:hidden",
            )}
          >
            {/* Mobile Hamburger Menu */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label={t("navigation.open")}
              className="md:hidden p-2 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <Menu className="w-5 h-5 text-slate-600" />
            </button>

            <div
              id="dashboard-page-header"
              className={cn("min-w-0 flex-1", pathname === "/" && "sr-only")}
              aria-live="polite"
            />
            <WorkspaceSearch groups={filteredSidebar} compact={pathname !== "/"} />
            <div className="flex items-center gap-2 md:gap-3">
              <FeedbackButton inHeader />
              <NotificationBell key={[tenant?.id, user?.id].join("-")} />
              <div className="h-6 w-px bg-slate-200" />

              {/* User Menu Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger aria-label={t("profile.account") + " · " + (user?.full_name || user?.email)}
                  className="group flex min-h-11 items-center gap-1 rounded-xl p-1 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 data-[state=open]:bg-blue-50 sm:gap-2">
                  <div className="w-8 h-8 overflow-hidden rounded-full bg-blue-100 flex items-center justify-center text-blue-800 font-bold text-sm">
                    {user?.avatar_url && avatarPreview ? (
                      <Image
                        src={avatarPreview}
                        alt=""
                        width={32}
                        height={32}
                        unoptimized
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (user?.email?.[0]?.toUpperCase() ?? "U")
                    )}
                  </div>
                  <div className="hidden max-w-40 truncate sm:block text-left">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {user?.full_name || user?.email}
                    </p>
                    <p className="text-xs text-slate-500 capitalize">
                      {user?.role ?? "user"}
                    </p>
                  </div>
                  <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-slate-600 transition-transform group-data-[state=open]:rotate-180" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" collisionPadding={8} sideOffset={8}
                  className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-[min(18rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border-slate-200 p-2 shadow-xl [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:rounded-lg [&_[role=menuitem]]:px-3 [&_[role=menuitem]:focus]:bg-blue-50">
                  <DropdownMenuLabel>
                    <div className="flex min-w-0 flex-col space-y-1 break-words">
                      <p className="text-sm font-medium">
                        {user?.full_name || user?.email}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {user?.email}
                      </p>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => router.push("/profile")}
                  >
                    <User className="mr-2 h-4 w-4" />
                    <span>{t("common.user.profile")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => router.push("/profile?tab=avatar")}
                  >
                    <Upload className="mr-2 h-4 w-4" />
                    <span>{t("common.user.avatar")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onSelect={() => router.push("/profile?tab=signature")}
                  >
                    <FileSignature className="mr-2 h-4 w-4" />
                    <span>{t("common.user.signature")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem className="cursor-pointer" onSelect={() => router.push("/profile?tab=password")}>
                    <KeyRound className="mr-2 h-4 w-4" />
                    {t("profile.password")}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <LanguageSwitcher />
                  <DropdownMenuItem
                    className="cursor-pointer"
                    onClick={() => router.push("/settings/tenant")}
                  >
                    <Settings className="mr-2 h-4 w-4" />
                    <span>{t("common.user.settings")}</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={logout}
                    className="cursor-pointer text-red-600 focus:text-red-600"
                  >
                    <LogOut className="mr-2 h-4 w-4" />
                    <span>{t("common.user.logout")}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>
          {/* Main content */}
          <main
            className={cn(
              "flex-1 min-w-0 overflow-y-auto overflow-x-hidden md:p-4 md:pb-6 2xl:p-6",
              pathname === "/" && "xl:p-6",
              isInternalSigningWorkspace
                ? "p-0 pb-0 space-y-0 md:space-y-4 2xl:space-y-6"
                : "p-3 pb-20 space-y-3 md:space-y-4 2xl:space-y-6",
              !isInternalSigningWorkspace && !isDynamicFormDraft && !isDocumentTypeConfiguration &&
                "max-md:pb-[calc(6rem+env(safe-area-inset-bottom))] max-md:scroll-pb-[calc(6rem+env(safe-area-inset-bottom))]",
            )}
          >
            {children}
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      {!isInternalSigningWorkspace &&
        !isDynamicFormDraft &&
        !isDocumentTypeConfiguration && (
        <MobileBottomNav groups={filteredSidebar} />
      )}
    </div>
  );
}

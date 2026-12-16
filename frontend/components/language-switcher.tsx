"use client";

import { useSyncExternalStore } from "react";
import { Languages } from "lucide-react";
import { useI18n } from "@/components/providers/i18n-provider";
import {
  DropdownMenuRadioGroup,
  DropdownMenuPortal,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import type { Locale } from "@/i18n";

const mobileQuery = "(max-width: 639px)";
function subscribe(listener: () => void) {
  const media = window.matchMedia(mobileQuery);
  media.addEventListener("change", listener);
  return () => media.removeEventListener("change", listener);
}

export function LanguageSwitcher() {
  const { locale, setLocale, t } = useI18n();
  const mobile = useSyncExternalStore(subscribe, () => window.matchMedia(mobileQuery).matches, () => false);
  const options = (
    <DropdownMenuRadioGroup aria-label={t("common.language")} className={mobile ? "grid grid-cols-2" : undefined}
      value={locale} onValueChange={value => setLocale(value as Locale)}>
      {(["vi", "en"] as const).map(code => (
        <DropdownMenuRadioItem key={code} value={code} className="min-h-11 cursor-pointer rounded-lg data-[state=checked]:bg-blue-50 data-[state=checked]:text-blue-700">
          {t(code === "vi" ? "common.language.vi" : "common.language.en")}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );

  if (mobile) return (
    <div>
      <div className="flex items-center gap-2 px-3 py-2 text-sm"><Languages size={16} />{t("common.language")}</div>
      {options}
    </div>
  );

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className="cursor-pointer">
        <Languages className="mr-2 h-4 w-4" />
        <span>{t("common.language")}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuPortal>
        <DropdownMenuSubContent collisionPadding={8} className="rounded-xl shadow-lg">
          {options}
        </DropdownMenuSubContent>
      </DropdownMenuPortal>
    </DropdownMenuSub>
  );
}

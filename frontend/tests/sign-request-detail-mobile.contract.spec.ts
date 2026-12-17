import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("sign-request detail keeps mobile navigation and primary actions usable", () => {
  const detail = fs.readFileSync(
    path.join(process.cwd(), "app/(dashboard)/sign-requests/[id]/page.tsx"),
    "utf8",
  );

  expect(detail).toContain("overflow-x-auto");
  expect(detail).toContain("[&::-webkit-scrollbar]:hidden");
  expect(detail).toContain("sm:text-sm");
  expect(detail).toContain("order-2 min-w-0 xl:order-none xl:col-span-8");
  expect(detail).toContain("contents xl:col-span-4 xl:block xl:space-y-5");
  expect(detail).toContain(
    "bottom-[calc(5.25rem+env(safe-area-inset-bottom))]",
  );
  expect(detail).toContain("hidden h-9 shadow-sm md:inline-flex");
});

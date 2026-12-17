import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("draft signing wizard exposes field placement as a first-class step", () => {
  const createPage = fs.readFileSync(
    path.join(process.cwd(), "app/(dashboard)/sign-requests/create/page.tsx"),
    "utf8",
  );
  const fieldEditor = fs.readFileSync(
    path.join(
      process.cwd(),
      "app/(dashboard)/sign-requests/[id]/editor/page.tsx",
    ),
    "utf8",
  );

  const timeline = fs.readFileSync(path.join(process.cwd(), "features/signing/SigningSteps.tsx"), "utf8");
  expect(createPage).toContain("<SigningSteps current={currentStep}");
  expect(fieldEditor).toContain("<SigningSteps current={4}");
  expect(timeline).toContain("Đặt vị trí ký");
  expect(createPage).toContain("Kiểm tra và gửi");
  expect(createPage).toContain("placementUnavailable");
  expect(createPage).toContain("setCurrentStep(5)");
  expect(timeline).toContain('aria-label="Các bước tạo trình ký"');
  expect(fieldEditor).toContain('handleReturnToWizard("notification")');
  expect(timeline).toContain("Kiểm tra và gửi");
  expect(fieldEditor).toContain('className="order-1 xl:order-1 xl:col-span-3"');
  expect(fieldEditor).toContain('className="order-3 xl:order-2 xl:col-span-6"');
  expect(fieldEditor).toContain('className="contents xl:order-3');
  expect(fieldEditor.match(/Tiếp tục kiểm tra/g)).toHaveLength(1);
});

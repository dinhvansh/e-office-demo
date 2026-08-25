import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("field editor exposes touch gestures and a mobile-first task order", () => {
  const coreViewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/PDFCoreViewer.tsx"),
    "utf8",
  );
  const fieldViewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/PDFCanvasViewer.tsx"),
    "utf8",
  );
  const editor = fs.readFileSync(
    path.join(
      process.cwd(),
      "app/(dashboard)/sign-requests/[id]/editor/page.tsx",
    ),
    "utf8",
  );

  expect(coreViewer).toContain("enableTouchGestures?: boolean");
  expect(coreViewer).toContain(
    "container.addEventListener('pointerdown', handlePointerDown",
  );
  expect(coreViewer).toContain("container.dataset.pinching = 'true'");
  expect(coreViewer).toContain("suppressCanvasClickRef.current");
  expect(coreViewer).toContain("flex-nowrap gap-1 overflow-x-auto");

  expect(fieldViewer).toContain("compactMobileToolbar");
  expect(fieldViewer).toContain("enableTouchGestures");
  expect(fieldViewer).toContain("onPointerDown={(event) =>");
  expect(fieldViewer).toContain("setPointerCapture(event.pointerId)");
  expect(fieldViewer).not.toContain("setDragState");
  expect(fieldViewer).not.toContain("setResizeState");

  expect(editor).toContain('className="order-1 xl:order-1 xl:col-span-3"');
  expect(editor).toContain('className="order-3 xl:order-2 xl:col-span-6"');
  expect(editor).toContain('className="contents xl:order-3');
  expect(editor).toContain("h-[68dvh]");
  expect(editor).toContain('aria-controls="mobile-field-tools"');
  expect(editor).toContain('aria-expanded={mobileToolsOpen}');
  expect(editor).toContain('mobileToolsOpen ? "block" : "hidden"');
  expect(editor).toContain('setMobileToolsOpen(false)');
  expect(editor.match(/Tiếp tục kiểm tra/g)).toHaveLength(1);
});

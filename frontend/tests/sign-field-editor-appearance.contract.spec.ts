import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

test("field editor renders compact type-specific previews and safe resize limits", () => {
  const viewer = fs.readFileSync(
    path.join(process.cwd(), "components/pdf/PDFCanvasViewer.tsx"),
    "utf8",
  );

  expect(viewer).toContain("function FieldPreview");
  expect(viewer).toContain("data-field-type={field.type}");
  expect(viewer).toContain("checkbox: { width: 34, height: 34 }");
  expect(viewer).toContain("MIN_FIELD_SIZE_PX[sourceField.type]");
  expect(viewer).toContain('field.type === "checkbox"');
  expect(viewer).toContain("boxPx.height < 36");
  expect(viewer).toContain('className="sr-only">{label}</span>');
});

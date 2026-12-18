import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";

import { workspace as vi } from '../i18n/locales/vi/workspace';
import { workspace as en } from '../i18n/locales/en/workspace';

test('mobile draft actions and progress have Vietnamese and English labels', () => {
  for (const [key, vietnamese, english] of [
    ['workspace.step', 'Bước', 'Step'], ['workspace.noInput', 'Chưa nhập thông tin', 'No information entered'],
    ['workspace.photo', 'Chụp ảnh', 'Take photo'], ['workspace.uploadFile', 'Tải tệp', 'Upload file'],
    ['workspace.dirty', 'Có thay đổi chưa lưu', 'Unsaved changes'], ['workspace.saveFirst', 'Lưu trước', 'Save first'],
  ] as const) {
    expect(vi[key]).toBe(vietnamese);
    expect(en[key]).toBe(english);
  }
});

const read = (relativePath: string) =>
  fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");

test("Dynamic Form mobile UX uses sections as steps and compact line-item cards", () => {
  const renderer = read("components/dynamic-forms/dynamic-form-renderer.tsx");
  expect(renderer).toContain("{t('workspace.step')} {activeSection + 1}/{sections.length}");
  expect(renderer).toContain("requiredProgress.completed");
  expect(renderer).toContain("md:hidden");
  expect(renderer).toContain("expandedRows");
  expect(renderer).toContain("arrayParentForField");
  expect(renderer).toContain("md:table-row-group");
  expect(renderer).toContain("event.key !== 'F2'");
  expect(renderer).toContain("tableTotalField.label.toUpperCase()");
  expect(renderer).toContain("field.validation?.max_length");
  expect(renderer).toContain("whitespace-normal break-words");
  expect(renderer).toContain("type === 'DATE') return 'md:w-40");
  expect(renderer).toContain("t('workspace.noInput')");
  expect(renderer).toContain('inputMode="decimal"');
  expect(renderer).toContain("new Intl.NumberFormat('vi-VN'");
});

test("Admin configures array column titles and text limits through schema fields", () => {
  const studio = read("app/(dashboard)/document-types/[id]/configure/page.tsx");
  expect(studio).toContain("dynamicForm.components");
  expect(studio).toContain("dynamicForm.design");
  expect(studio).toContain("dynamicForm.settings");
  const properties = read("features/form-builder/components/FieldProperties.tsx");
  const table = read("features/form-builder/components/ArrayProperties.tsx");
  expect(studio).toContain("<FieldProperties");
  expect(studio).toContain("<ArrayProperties");
  const canvas = read("features/form-builder/components/FormCanvas.tsx");
  expect(studio).toContain("<FormCanvas");
  expect(studio).toContain("dynamicForm.technical");
  expect(properties).toContain("dynamicForm.format");
  expect(properties).toContain("dynamicForm.custom");
  expect(canvas).toContain("dynamicForm.addHere");
  expect(canvas).toContain("dynamicForm.duplicate");
  expect(studio).toContain("dynamicForm.undo");
  expect(studio).toContain("dynamicForm.saving");
  expect(studio).toContain("dynamicForm.preview");
  expect(properties).toContain("dynamicForm.savedAutomatically");
  expect(table).toContain("<ArrayColumnsEditor");
  expect(canvas).toContain("<DesignerFieldPreview");
  const columns = read("features/form-builder/components/ArrayColumnsEditor.tsx");
  expect(columns).toContain("function ArrayColumnsEditor");
  expect(columns).not.toContain("arrayChildrenText");
  expect(table).toContain("dynamicForm.tableTitle");
  expect(canvas).toContain('fieldDialog.value.type !== "ARRAY"');
  expect(table).toContain("dynamicForm.applyTable");
  expect(properties).toContain("dynamicForm.label");
  expect(table).toContain("dynamicForm.advancedKey");
  expect(columns).toContain("dynamicForm.columns");
  expect(columns).toContain("dynamicForm.addColumn");
  expect(columns).toContain("dynamicForm.advancedColumnKey");
  expect(columns).toContain("dynamicForm.columnMax");
  expect(studio).not.toContain("arrayChildrenText");
  expect(properties).toContain("dynamicForm.maxLength");
});

test("mobile attachments expose camera and file actions without claiming OCR", () => {
  const attachments = read("components/dynamic-forms/form-attachments.tsx");
  expect(attachments).toContain('capture="environment"');
  expect(attachments).toContain("t('workspace.photo')");
  expect(attachments).toContain("t('workspace.uploadFile')");
  expect(attachments).not.toMatch(/OCR|VietQR|auto-crop/i);
});

test("draft has a mobile sticky action bar and blocks stale PDF generation", () => {
  const draft = read(
    "app/(dashboard)/requests/drafts/[formInstanceId]/page.tsx",
  );
  expect(draft).toContain("fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))]");
  expect(draft).toContain("t('workspace.dirty')");
  expect(draft).toContain("generate.isPending || isDirty");
  expect(draft).toContain("t('workspace.saveFirst')");
});

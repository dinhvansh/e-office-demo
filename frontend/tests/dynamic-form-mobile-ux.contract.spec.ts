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
  expect(studio).toContain("Thành phần");
  expect(studio).toContain("Thiết kế");
  expect(studio).toContain("Cấu hình");
  const properties = read("features/form-builder/components/FieldProperties.tsx");
  const table = read("features/form-builder/components/ArrayProperties.tsx");
  expect(studio).toContain("<FieldProperties");
  expect(studio).toContain("<ArrayProperties");
  const canvas = read("features/form-builder/components/FormCanvas.tsx");
  expect(studio).toContain("<FormCanvas");
  expect(studio).toContain("Thông tin kiểm tra kỹ thuật");
  expect(properties).toContain("Định dạng dữ liệu");
  expect(properties).toContain("Tùy chỉnh kỹ thuật");
  expect(canvas).toContain("Thêm nội dung vào phần này");
  expect(canvas).toContain("Sao chép ${field.label}");
  expect(studio).toContain("Hoàn tác");
  expect(studio).toContain("Đang lưu thay đổi");
  expect(studio).toContain("Xem như người dùng");
  expect(properties).toContain("Thay đổi được áp dụng ngay và tự động lưu");
  expect(table).toContain("<ArrayColumnsEditor");
  expect(canvas).toContain("<DesignerFieldPreview");
  const columns = read("features/form-builder/components/ArrayColumnsEditor.tsx");
  expect(columns).toContain("function ArrayColumnsEditor");
  expect(columns).not.toContain("arrayChildrenText");
  expect(table).toContain("Thiết kế bảng · ${fieldDialog.value.label");
  expect(canvas).toContain('fieldDialog.value.type !== "ARRAY"');
  expect(table).toContain("Áp dụng vào form");
  expect(properties).toContain("Tên hiển thị");
  expect(table).toContain("Nâng cao · Mã kỹ thuật");
  expect(columns).toContain("Các cột trong bảng");
  expect(columns).toContain("Thêm cột");
  expect(columns).toContain("Nâng cao · Stable key");
  expect(columns).toContain("Tối đa ký tự");
  expect(studio).not.toContain("arrayChildrenText");
  expect(properties).toContain("Số ký tự tối đa");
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

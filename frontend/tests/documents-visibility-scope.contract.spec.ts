import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

test('document upload binds department visibility to one or more departments', () => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'app', '(dashboard)', 'documents', 'page.tsx'),
    'utf8',
  );

  expect(source).toContain('🌐 Toàn công ty');
  expect(source).not.toContain('🌐 Công khai');
  expect(source).toContain('visibilityScope === "department"');
  expect(source).toContain('Phòng ban được phép xem');
  expect(source).toContain('visibility_department_ids: visibilityScope === "department"');
  expect(source).toContain('Vui lòng chọn ít nhất một phòng ban được phép xem tài liệu');
  expect(source).toContain("(visibilityScope === 'department' && selectedDepartmentIds.length === 0)");
  expect(source).toContain('source.visibility_department_ids ?? (source.department_id ? [source.department_id] : [])');
  expect(source).toContain('<DepartmentMultiSelect');
});

test('document detail exposes and can remove visibility departments', () => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'app', '(dashboard)', 'documents', '[id]', 'flow', 'page.tsx'),
    'utf8',
  );

  expect(source).toContain("item.permission_source === 'visibility'");
  expect(source).toContain('Phòng ban được phép xem');
  expect(source).toContain("permission_source: 'visibility'");
  expect(source).toContain('Đã xóa phòng ban khỏi phạm vi hiển thị');
});

import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

import { workspace as vi } from '../i18n/locales/vi/workspace';
import { workspace as en } from '../i18n/locales/en/workspace';

test('Dynamic Form resolves ERP reference fields from the instance-scoped cache API', () => {
  const renderer = fs.readFileSync(path.join(process.cwd(), 'components/dynamic-forms/dynamic-form-renderer.tsx'), 'utf8');
  const draft = fs.readFileSync(path.join(process.cwd(), 'app/(dashboard)/requests/drafts/[formInstanceId]/page.tsx'), 'utf8');
  expect(renderer).toContain('/form-instances/${instanceId}/reference-data/${source}');
  expect(renderer).toContain("field.type === 'REFERENCE' && field.reference_source && instanceId");
  expect(renderer).toContain("t('workspace.referenceStale')");
  expect(vi['workspace.referenceStale']).toContain('Dữ liệu tham chiếu đã cũ');
  expect(en['workspace.referenceStale']).toContain('Reference data is out of date');
  expect(renderer).not.toContain('onChange(option.label)');
  expect(draft).toContain('instanceId={instance.id}');
});

test('ERP Admin surface configures and syncs generic reference-data sources without fixed Epicor paths', () => {
  const tab = fs.readFileSync(path.join(process.cwd(), 'components/dynamic-forms/erp-integration-tab.tsx'), 'utf8');
  expect(tab).toContain('Reference-data sources (JSON)');
  expect(tab).toContain('/reference-data/${sourceKey}/sync');
  expect(tab).toContain('ERP Master Data Cache');
  expect(tab).not.toContain('SysRowID');
  expect(tab).not.toContain('/api/v1/vendors');
});

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { isCheckedFieldValue } from '../src/modules/signRequests/checkboxValue';

test('electronic PDF renderer honors image visibility and the signer position', () => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/signRequests/pdfGeneration.service.ts'),
    'utf8',
  );

  assert.match(source, /resolveActualAppearanceType\(config\.appearanceType, config\.useSignerImage\)/);
  assert.match(source, /if \(actualType !== 'TEXT_ONLY'\)/);
  assert.match(source, /user:\s*\{ include:\s*\{ position: true \} \}/);
  assert.match(source, /config\.showPosition && signerPosition/);
  assert.match(source, /`Chức vụ: \$\{signerPosition\}`/);
});

test('sign-request DTO exposes the same profile position used by the PDF renderer', () => {
  const repository = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/signRequests/signRequests.repository.ts'),
    'utf8',
  );
  const controller = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/signRequests/signRequests.controller.ts'),
    'utf8',
  );

  assert.match(repository, /position:\s*\{ select:\s*\{ name: true \} \}/);
  assert.match(controller, /position: signer\.user\?\.position\?\.name \?\? null/);
});

test('completed PDF renders checked values as a checkmark instead of raw data', () => {
  const source = fs.readFileSync(
    path.join(process.cwd(), 'src/modules/signRequests/pdfGeneration.service.ts'),
    'utf8',
  );

  for (const value of [true, 1, 'true', ' TRUE ', '1', 'yes', 'on', 'checked']) {
    assert.equal(isCheckedFieldValue(value), true);
  }
  for (const value of [false, 0, 'false', '0', '', null, undefined]) {
    assert.equal(isCheckedFieldValue(value), false);
  }

  assert.match(source, /field\.type === 'checkbox'/);
  assert.match(source, /if \(!isCheckedFieldValue\(fieldValue\.value\)\) return/);
  assert.match(source, /const checkmark = '✓'/);
});

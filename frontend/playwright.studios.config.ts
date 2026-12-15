import { defineConfig } from '@playwright/test';

// Mocked API and local component contracts only. Live UAT uses a separate database.
const baseURL = 'http://127.0.0.1:3211';
export default defineConfig({
  testDir: './tests',
  testMatch: [
    'dynamic-form-{component-palette,feature-toggle,mobile-ux.contract,model,reference-data.contract,release}.spec.ts',
    'workflow-{configuration-model,document-type-policy,layout-mode,list-flow,parallel-blocks,preview-localization,studio-reorder}.spec.ts',
    'request-picker.spec.ts', 'prototype-review.spec.ts', 'sign-request-workflow-requirements.spec.ts',
    'dashboard-permissions-recent-documents.spec.ts',
  ],
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  outputDir: 'test-results/studio-runs',
  use: { baseURL, screenshot: 'only-on-failure' },
  webServer: {
    command: 'node node_modules/next/dist/bin/next dev --webpack -H 127.0.0.1 -p 3211',
    url: baseURL,
    timeout: 120_000,
    env: { NEXT_PUBLIC_API_BASE_URL: baseURL + '/api/v1', NEXT_PUBLIC_API_URL: baseURL + '/api/v1' },
  },
});

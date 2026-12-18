import { defineConfig, devices } from '@playwright/test';

// Isolated, mocked browser suite: no real API and no production data.
// Same origin avoids CORS/preflight differences in mock transport.
const baseURL = 'http://localhost:3211';

export default defineConfig({
  testDir: './tests',
  // One shared Next dev server. Avoid route rebuilds in another worker during focus checks.
  workers: process.env.CI ? 1 : undefined,
  testMatch: ['application-studio.spec.ts', 'application-records.spec.ts', 'ai-skill-admin.spec.ts',
    'dynamic-form-locale.spec.ts', 'workflow-preview-variables.spec.ts',
    'admin-organization-v2.spec.ts', 'organization-chart.spec.ts', 'integration-operations.spec.ts', 'roles-detail-v2.spec.ts', 'document-type-detail-v2.spec.ts', 'audit-detail-v2.spec.ts', 'admin-workspace-v2.spec.ts', 'webhook-log-filter.spec.ts', 'workflow-list-flow.spec.ts', 'workflow-parallel-blocks.spec.ts', 'workflow-document-type-policy.spec.ts', 'workflow-studio-reorder.spec.ts',
    'request-picker.spec.ts', 'my-records.spec.ts', 'workspace-search.spec.ts', 'document-library.spec.ts', 'archive-workspace.spec.ts', 'document-approval-only-flow.spec.ts', 'my-tasks-skipped.spec.ts', 'task-inbox-layout.spec.ts', 'sign-request-list-layout.spec.ts', 'sign-request-cancel-interaction.spec.ts', 'sign-request-approval-progress.spec.ts',
    'home-upload-layout.spec.ts', 'dashboard-permissions-recent-documents.spec.ts', 'guided-sign-request.spec.ts', 'signing-wizard-layout.spec.ts', 'signing-detail-layout.spec.ts', 'internal-signature-confirmation-ui.spec.ts', 'approval-workspace.spec.ts',
    'dynamic-form-mobile-ux.contract.spec.ts', 'dynamic-form-reference-data.contract.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: { baseURL, headless: true, actionTimeout: 15_000, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: 'npx next dev --webpack -p 3211',
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      ...process.env,
      NEXT_PUBLIC_API_BASE_URL: baseURL + '/api/v1',
      NEXT_PUBLIC_API_URL: baseURL + '/api/v1',
      APPLICATIONS_ENABLED: 'true',
    },
  },
});

# Request picker CI follow-up
Baseline 0840deb0c1b661f0f1057044358d31992996dbf7; CI run 49134598473: frontend/backend/license builds and Authorization Matrix passed; Frontend Foundation Gate failed at all five request-picker browser scenarios (expected UI absent). Lint/typecheck passed. Docker Storage E2E and Installation Smoke passed.
Logs report blocked Next dev HMR cross-origin resource from 127.0.0.1. Root cause not yet proven; shared test config used separate mock API origin with credentialed fetch, and traces were not uploaded.
Candidate fix: dedicated same-origin localhost test config, richer synthetic auth and draft fixtures, failure screenshots/trace upload, no relaxation of production auth or test assertions. Longer expect timeout accommodates first dev compilation. Existing shared test config unchanged.
Run: cd frontend; npm ci; npx playwright install --with-deps chromium; npx playwright test --config=playwright.request-picker.config.ts.
Acceptance: exact candidate SHA CI passes; if still failing inspect retained artifacts, do not weaken assertions. Browser tests mocked, not proof of backend authorization. No local execution in connector-only session.

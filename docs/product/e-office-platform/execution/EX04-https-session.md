# EX04 · M1.01 · HTTPS session checks

IN_REVIEW on security/ex04-https-session from main 829bf17. Impact: production environment validation and session response caching. Authentication endpoints, actor and tenant scope, credentials, signing, workflow, storage, schema, audit and outbox remain unchanged. Test proxy is loopback-only and never installed as a production proxy. Review the existing TLS terminator separately. Restore the previous application only after verifying secure cookie and public URL settings.

## Contract and operator checks

Production backend and worker require HTTPS application and matching-scheme CORS origins, with HTTP permitted only for loopback demo addresses. Set AUTH_COOKIE_SECURE=true for HTTPS. SameSite=None requires Secure in every environment. Login, refresh and logout respond with no-store. New production installs default to publishing frontend and API on 127.0.0.1. Explicit bind overrides are for reviewed topologies only. This does not change existing env files or raw docker-compose defaults. Check reverse proxy connectivity via the existing Docker aliases before cutover. Production web clients must target HTTPS /api/v1. Use canonical origins without a path or trailing slash for CORS.

The local test fixture redirects a harmless HTTP GET and rejects cleartext POST before the API. It uses a short-lived localhost certificate trusted only for the test request, checks a mismatched hostname fails, then verifies real login, identity, refresh rotation, logout, cookie clearing, replay denial and security headers. The test sends cookies explicitly. Browser cookie enforcement, public DNS, trust chain, renewal, Nginx Proxy Manager routing, network exposure and TLS termination on the VPS require separate verification. This PR does not install or reconfigure a live proxy. Keep private HTTP listeners unreachable from the public network.

## Evidence

Node 24, OpenSSL, disposable PostgreSQL 16 eoffice_test/tls29_ci and Redis 7. Run prisma migrate deploy, tsc -p tsconfig.tests.json --lib ES2022,DOM and node --test for httpsConfig, httpsSession.postgres.integration, auth.controller and auth.refresh-session with NODE_ENV=test and RUN_HTTPS_SESSION_TEST=1. Local 7/7 passed. Git Bash syntax and the production --no-start section of scripts/smoke-install.sh passed in an isolated directory with Docker Compose. Four invalid cases rejected before env file creation. No server deployment or real credentials. Independent security and operator review pending.

# EX05 · M1.09 · Isolated conversion

Draft from 829bf17. Operation-specific converter with no database, storage, application secrets or IP networking. Private Unix socket accepts only DOCX bytes and returns PDF bytes. No request-controlled paths, commands, destinations or tenant IDs. API and outbox retain authentication, template pinning, output verification, leases and persistence. Opt-in Compose overlay for Linux. Existing local path retained when unconfigured. Do not silently fall back on socket errors. No deployment.

## Verification and operations

Windows ran nine passing checks and skipped the Linux subprocess case. All three transport and subprocess cases passed inside an offline Linux container with a synthetic executable on an executable test tmpfs. The deployment overlay keeps /tmp noexec. Compose configuration validated. Real LibreOffice rendering, fonts, UID and socket-volume access on the target host require a staging smoke test.

After approval, use docker-compose.converter.yml with the base Compose file, confirm health, then exercise a disposable template. Monitor saturation, retries and output size. A single worker rejects overlap and the client retries transient failures through the queue. Drain pending conversions before reverting the overlay and recreating the consumers. Do not retry sensitive inputs through the legacy local path without operator review.

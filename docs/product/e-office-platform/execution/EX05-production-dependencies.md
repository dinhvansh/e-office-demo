# EX05 · M1.12 · Production dependency audit

Draft from 829bf17. In the three service builds run npm audit --omit=dev --package-lock-only --ignore-scripts --audit-level=high. This checks the resolved production graph, including transitive packages. Registry unavailability fails the step. It does not scan the OS, images, development tools, Java bridges or Windows agent. No claim of exploitability or full security acceptance.

The original npm reports counted 14 backend, 9 frontend and 4 license server findings, including repeats across services. All three updated locks returned zero at review time. No forced audit fix. Updated Next within 16, Express within 4, Nodemailer to 10, Sharp to 0.35 and Zod to 4. Adapted record keys, validation issues and webhook parse types. Kept the tested email validation response stable. Other validation messages and formats can vary with the parser. Recheck clients before rollout.

No new route, schema, role, tenant scope, signing decision, storage format or outbox protocol. Native codec binaries, message generation and frontend builds must be tested on target platforms. Roll back source, manifests and lockfiles together, reinstall from lockfiles and recheck advisories. No deployment.

Local isolated Node 24 install and TypeScript build for license server and backend. Backend tests with the isolated test env passed 358, skipped 33 and failed 0. Includes PNG encode/read, offline message rendering, password validation and unchanged HTTP validation contract. A stale account creation assertion now requires the existing transaction argument and created account ID. Standalone unit run skips opt-in integrations. No external SMTP or signing device.

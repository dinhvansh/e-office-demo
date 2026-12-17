# GitHub Actions deployment

The production pipeline deploys only a commit that completed the `CI` and
`Docker Storage E2E` workflow chain. A manual `workflow_dispatch` remains
available for an operator-approved deployment.

The automatic `Docker Storage E2E` gate runs local filesystem storage only.
S3/MinIO is not part of this deployment gate. Its Compose overlays and the
`npm run e2e:s3` command remain available for explicit S3 validation when needed.
Removing the S3 test does not change storage configuration or data on the VPS.

## Trust boundary

- Application secrets stay on the VPS in `/etc/eoffice/eoffice.env`.
- GitHub stores a dedicated SSH private key, never a root or operator key.
- The corresponding VPS key is restricted to
  `/usr/local/sbin/eoffice-deploy`.
- The deploy command accepts only a 40-character commit SHA that is reachable
  from `origin/main`.
- SSH host verification uses a pinned `known_hosts` entry. The workflow never
  uses `StrictHostKeyChecking=no`.
- Backups are written to `/var/backups/eoffice`, outside the Git checkout.

## GitHub production secrets

Configure these repository or `production` environment secrets:

| Secret | Value |
| --- | --- |
| `VPS_HOST` | VPS IP address or hostname |
| `VPS_PORT` | SSH port, normally `22` |
| `VPS_SSH_KEY` | Dedicated unencrypted CI private key |
| `VPS_KNOWN_HOSTS` | Pinned OpenSSH `known_hosts` line for the VPS |

The SSH username is intentionally fixed to `eoffice-deploy`.

## VPS layout

| Path | Purpose |
| --- | --- |
| `/usr/local/sbin/eoffice-deploy` | Root-owned forced deployment command |
| `/etc/eoffice/eoffice.env` | Production Compose configuration, mode `600` |
| `/opt/e-office` | Managed Git checkout |
| `/var/backups/eoffice` | Pre-update database and storage backups |

Do not edit `/opt/e-office` manually. Every deployment hard-resets and cleans
that checkout before selecting the tested commit.

The forced command reads the requested commit from `SSH_ORIGINAL_COMMAND`.
Preserve only that variable when the dedicated SSH user crosses the `sudo`
boundary. `/etc/sudoers.d/eoffice-deploy` must contain:

```sudoers
Defaults:eoffice-deploy env_keep += "SSH_ORIGINAL_COMMAND"
eoffice-deploy ALL=(root) NOPASSWD: /usr/local/sbin/eoffice-deploy
```

Keep the file owned by `root`, mode `0440`, and validate it before enabling the
CI key:

```bash
sudo visudo -cf /etc/sudoers.d/eoffice-deploy
```

Restrict the corresponding public key in
`/home/eoffice-deploy/.ssh/authorized_keys`:

```text
restrict,command="sudo -n /usr/local/sbin/eoffice-deploy" ssh-ed25519 <public-key> eoffice-github-actions
```

For Nginx Proxy Manager, set `PROXY_NETWORK_NAME` in the production env. The
deploy command creates that network, connects the existing `nginx-proxy`
container, and exposes the aliases `eoffice-frontend` and `eoffice-backend`.
Configure the public host to route the main application to
`eoffice-frontend:3000` and `/api/` to `eoffice-backend:4000`.


## Dynamic Form workspace switch

After deployment, workspace Admin accounts can enable/disable Dynamic Form on
**Loại văn bản → Thiết kế biểu mẫu · Dynamic Form**. The database setting is
scoped to that workspace and persists through restarts/deployments. It takes
precedence over `DYNAMIC_FORMS_ENABLED`; this environment variable remains the
default only for workspaces without a saved override. No environment-file edit
is required to enable the Builder. DOCX generation, workflow conditions and ERP
still require their respective runtime capabilities. Disabling Dynamic Form
blocks its API operations but does not remove stored forms/documents; already
queued DOCX work drains while DOCX is enabled.

## Wave 3 retained deployment check

For the production wrapper, deploy.sh production enforces Secure cookies even
on older HTTPS installs. Keep AUTH_COOKIE_SECURE=true in the VPS environment
for direct Compose commands too. Demo installs retain loopback settings.
After build, both service schemas must pass before backup, migration or
container replacement. A rejected check leaves existing containers running.
Correct the reported fields on the VPS and retry the same reviewed SHA.
Inspect full startup logs only in a private operator session.

Execution record (Wave 3 operations, base 5556605): no API, tenant,
storage, workflow, outbox delivery or schema changes. Local Bash syntax and
HTTPS configuration checks passed. Installation Smoke exercises both images
with valid and rejected origins and checks output redaction. Require CI,
Docker Storage E2E, installation smoke and public HTTPS verification before
declaring the incident resolved. Roll back application code only to e3951f3
if necessary. Preserve the database and backups.

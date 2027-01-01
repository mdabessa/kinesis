# Kinesis — AWS (Free Plan) EC2 Graviton Deployment Runbook

Reproducible guide to run **Kinesis** on an **AWS EC2 Graviton (`t4g.micro`, Arm64, 1 GB RAM / 2 vCPU)** instance under the **AWS Free Plan**, with **zero open inbound ports**, keyless **SSM Session Manager** access, **Cloudflare Tunnel + Cloudflare Access**, **1 GB swap**, and automated daily **SQLite + JSON (+ optional S3)** backups.

> **Hard rule:** Never run `docker build`, `npm run build`, or Python wheel compilation on `t4g.micro`. Always pull pre-built multi-arch (`linux/arm64`) images from GHCR (`ghcr.io/mdabessa/kinesis`).

---

## 1. Architecture & Memory Budget

```text
[Phone / Desktop PWA]
        │  HTTPS (Cloudflare Edge)
        ▼
[Cloudflare Access (Email / Google IdP)]
        │  Zero open inbound ports on EC2 Security Group
        ▼
[cloudflared container]   (~25 MB RSS, limit 96 MB)
        │  private bridge network (http://kinesis:8000)
        ▼
[kinesis container]       (~55 MB RSS, limit 256 MB)
  ├── 1 Uvicorn worker (FastAPI + static PWA)
  └── SQLite (WAL mode) on persistent Docker volume `kinesis_data:/data`

Management: AWS SSM Session Manager (keyless, zero port 22)
Backups:    Local WAL-safe SQLite + JSON snapshots + optional S3 bucket (SSE-AES256)
```

Total steady-state container footprint: **~80 MB RAM** on a **1 GB RAM `t4g.micro`** host (plus **1 GB swap** headroom).

---

## 2. Pre-Flight AWS Free Plan & Budget Check

1. Confirm your account plan and remaining credits:
   ```bash
   aws freetier get-account-plan-state
   aws freetier get-free-tier-usage
   ```
2. Set a **\$10/month AWS Budget alert** (Budgets API must target `us-east-1`):
   - Create a monthly cost budget alerting at `80%` actual and `100%` forecasted spend via email (or in the AWS Billing Console under **Budgets**).
3. Cost safeguards built into `deploy/aws-provision.sh`:
   - `CpuCredits=standard` prevents silent T4g unlimited surplus CPU credit charges.
   - No Elastic IP (uses default auto-assigned public IP for outbound egress only).
   - No NAT Gateway, ALB, or RDS instance.
   - Small `10 GB` encrypted `gp3` root volume.

---

## 3. Provision AWS Resources via CLI

Preview planned resources without mutating AWS:

```bash
chmod +x deploy/aws-provision.sh deploy/setup-swap.sh deploy/backup-sqlite.sh
AWS_REGION=us-east-2 ./deploy/aws-provision.sh --dry-run
```

Run idempotent provisioning (optionally include a globally unique `S3_BACKUP_BUCKET` for encrypted off-host backups with 30-day expiry):

```bash
AWS_REGION=us-east-2 \
  S3_BACKUP_BUCKET="kinesis-backups-<your-account-id>" \
  ./deploy/aws-provision.sh
```

What `deploy/aws-provision.sh` configures:
- Latest **Amazon Linux 2023 Arm64** AMI (resolved dynamically via SSM parameter)
- Security Group `kinesis-ec2-sg` with **zero inbound rules** (not even port `22`)
- IAM Role `kinesis-ec2-role` + Instance Profile `kinesis-ec2-profile`:
  - `AmazonSSMManagedInstanceCore` (Session Manager access)
  - `ssm:GetParameter` scoped to `arn:aws:ssm:<region>:<account>:parameter/kinesis/*`
  - Optional `s3:ListBucket` / `s3:PutObject` scoped strictly to `S3_BACKUP_BUCKET`
- Versioned Launch Template `kinesis-ec2-lt`:
  - `t4g.micro`, `CpuCredits=standard`
  - **IMDSv2 required** (`HttpTokens=required`, `HttpPutResponseHopLimit=2` for bridge containers)
  - Encrypted `gp3` EBS volume (`10 GB`)
  - Zero-secret user-data installing Docker Engine, Docker Compose v2, and a `1 GB` swap file
- EC2 instance tagged `Name=kinesis-app`

---

## 4. Create Cloudflare Tunnel, Access Policy & Store Token in SSM

> **Critical security step:** Kinesis v1 does not enforce app-level passwords. Always put **Cloudflare Access** in front of the tunnel hostname before using it.

1. In **Cloudflare Zero Trust → Networks → Tunnels**, click **Create a tunnel** → **Cloudflared**.
2. Name it `kinesis-aws` and copy the **Tunnel Token** (`eyJhIjoi...`).
3. Under **Public Hostname**, add:
   - **Subdomain / Domain:** e.g., `kinesis.yourdomain.com`
   - **Service Type:** `HTTP`
   - **URL:** `kinesis:8000` (Docker service name on `kinesis_net`)
4. In **Zero Trust → Access → Applications → Add an application → Self-hosted**:
   - **Application domain:** `kinesis.yourdomain.com`
   - **Session Duration:** e.g., `1 month`
   - **Policy:** `Allow` → **Include** → **Emails** → your personal email address (or Google login).
5. Store the Tunnel Token securely in **AWS SSM Parameter Store** (`SecureString` — never in user-data or git):
   ```bash
   aws ssm put-parameter \
     --region us-east-2 \
     --name /kinesis/cloudflare-tunnel-token \
     --type SecureString \
     --overwrite \
     --value '<TUNNEL_TOKEN>'
   ```

---

## 5. Connect Keyless & Start Containers

Connect via **SSM Session Manager** (wait ~1–2 minutes after launch for cloud-init and SSM Agent to report `Online`):

```bash
aws ssm start-session --region us-east-2 --target <INSTANCE_ID>
```

Inside the EC2 session:

```bash
sudo su - ec2-user
cd /opt/kinesis
git clone --depth 1 https://github.com/mdabessa/kinesis.git repo
cd repo/deploy

# Create .env pulling the Cloudflare Tunnel token from SSM Parameter Store
TUNNEL_TOKEN="$(aws ssm get-parameter --region us-east-2 --name /kinesis/cloudflare-tunnel-token --with-decryption --query Parameter.Value --output text)"
cp .env.example .env
chmod 600 .env
sed -i "s|CLOUDFLARE_TUNNEL_TOKEN=.*|CLOUDFLARE_TUNNEL_TOKEN=${TUNNEL_TOKEN}|" .env
# Optional: set S3_BACKUP_BUCKET, KINESIS_DEFAULT_USER_EMAIL, KINESIS_DEFAULT_USER_NAME
```

If your GHCR package is **private**, log in once using a GitHub Personal Access Token with `read:packages`:

```bash
echo "<GHCR_READ_TOKEN>" | docker login ghcr.io -u <GITHUB_USERNAME> --password-stdin
```

Pull the pre-built `linux/arm64` image and start both services:

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

On first boot, `docker-entrypoint.sh` runs `alembic upgrade head` and idempotently seeds all **137** curated calisthenics exercises into the persistent `kinesis_data` volume.

---

## 6. Verify Deployment

```bash
# Both containers running (kinesis = healthy)
docker compose -f docker-compose.prod.yml ps

# Local loopback health check
curl -s http://127.0.0.1:8000/api/v1/health

# Check live memory usage (~55 MB kinesis + ~25 MB cloudflared)
docker stats --no-stream

# Confirm port 8000 is bound ONLY to 127.0.0.1 (never 0.0.0.0)
ss -tlnp | grep 8000 || true
```

On your phone:
1. Open `https://kinesis.yourdomain.com` and sign in via Cloudflare Access.
2. Add to Home Screen / Install PWA (works offline after first load).

---

## 7. Import Real Calistree History

1. Navigate to **History → Data / Import** (`/data`).
2. Upload your local `calistree-sessions-export.json` file (never commit it to git).
3. Click **Preview Import (Dry Run)** to inspect mapped exercises and unmapped `imported_placeholder` warnings.
4. Map any unmapped names directly in the UI (or clean them up later via **Placeholder Cleanup** / `T-029`).
5. Click **Confirm & Import** to commit idempotently.

---

## 8. Automated Daily Backups & Restore

Test a manual backup right away (uploads encrypted copies to S3 automatically if `S3_BACKUP_BUCKET` is set):

```bash
COMPOSE_FILE=/opt/kinesis/repo/deploy/docker-compose.prod.yml \
  BACKUP_DIR=/var/backups/kinesis \
  S3_BACKUP_BUCKET="kinesis-backups-<your-account-id>" \
  /opt/kinesis/repo/deploy/backup-sqlite.sh
```

Schedule a daily cron job at `03:00 UTC` (`crontab -e`):

```cron
0 3 * * * COMPOSE_FILE=/opt/kinesis/repo/deploy/docker-compose.prod.yml BACKUP_DIR=/var/backups/kinesis RETENTION_DAYS=14 S3_BACKUP_BUCKET=kinesis-backups-<your-account-id> /opt/kinesis/repo/deploy/backup-sqlite.sh >> /var/log/kinesis-backup.log 2>&1
```

Each run produces:
- `kinesis-db-<TIMESTAMP>.sqlite.gz` — atomic online snapshot via `sqlite3.Connection.backup()` + `PRAGMA integrity_check`
- `kinesis-export-<TIMESTAMP>.json.gz` — portable schema-versioned JSON backup

### Restore from SQLite Snapshot

```bash
cd /opt/kinesis/repo/deploy
docker compose -f docker-compose.prod.yml stop kinesis
gunzip -c /var/backups/kinesis/kinesis-db-<TIMESTAMP>.sqlite.gz > /tmp/restore.db
docker compose -f docker-compose.prod.yml run --rm --no-deps --entrypoint sh \
  -v /tmp/restore.db:/tmp/restore.db:ro kinesis \
  -c "cp /tmp/restore.db /data/kinesis.db && rm -f /data/kinesis.db-wal /data/kinesis.db-shm"
rm -f /tmp/restore.db
docker compose -f docker-compose.prod.yml start kinesis
```

### Restore from JSON Backup

Upload the unzipped `kinesis-export-<TIMESTAMP>.json` via **History → Data / Import → Kinesis Backup & Restore** (dry-run preview first, then **Confirm & Restore Backup**).

---

## 9. Updating, Rollback & Teardown

### Update to Latest `main` Image

```bash
cd /opt/kinesis/repo/deploy
docker compose -f docker-compose.prod.yml pull kinesis
docker compose -f docker-compose.prod.yml up -d kinesis
```

### Rollback to a Previous Release

Pin `KINESIS_IMAGE` in `deploy/.env` to any immutable CI tag (e.g., `ghcr.io/mdabessa/kinesis:sha-424f8e7`) and run `pull` + `up -d`:

```bash
docker compose -f docker-compose.prod.yml pull kinesis
docker compose -f docker-compose.prod.yml up -d kinesis
```

### Clean Teardown (if retiring the AWS host)

```bash
aws ec2 terminate-instances --region us-east-2 --instance-ids <INSTANCE_ID>
aws ec2 wait instance-terminated --region us-east-2 --instance-ids <INSTANCE_ID>
aws ec2 delete-launch-template --region us-east-2 --launch-template-name kinesis-ec2-lt
aws ec2 delete-security-group --region us-east-2 --group-id <SG_ID>
aws ssm delete-parameter --region us-east-2 --name /kinesis/cloudflare-tunnel-token
```

---

## 10. Multi-User Auth & PostgreSQL Migration Path

When moving from a personal single-user instance to a shared/public web deployment:

### Multi-User Auth Modes (`KINESIS_AUTH_MODE`)

| Mode | Header / Token | Typical Setup |
| :--- | :--- | :--- |
| `single_user` (default) | None (uses pre-seeded user) | Personal deployment behind Cloudflare Access |
| `cloudflare_access` | `Cf-Access-Authenticated-User-Email` (+ optional `Cf-Access-Jwt-Assertion`) | Multiple users via Cloudflare Access; set `KINESIS_CF_ACCESS_TEAM_DOMAIN` and `KINESIS_CF_ACCESS_AUD` to verify JWT claims |
| `oidc_proxy` | `X-Auth-Request-Email` / `X-Auth-Request-User` (configurable) | Behind `oauth2-proxy`, Authelia, or Authentik |
| `oidc` | `Authorization: Bearer <token>` (or optional cookie) validated against `KINESIS_OIDC_USERINFO_URL` | Direct OAuth/OIDC SPA or API integration |

Set `KINESIS_ALLOWED_EMAILS=alice@example.com,bob@example.com` to restrict access to specific accounts; leave empty to allow any verified identity provisioned by your identity provider.

### Zero-Data-Loss SQLite → PostgreSQL Migration

1. **Export portable JSON backup** from your running SQLite instance (**History → Data / Import → Export Backup** or `GET /api/v1/backup/export`).
2. **Install Postgres driver** (optional dependency group):
   ```bash
   pip install "kinesis-backend[postgres]"
   ```
3. **Run Alembic migrations against PostgreSQL** (`postgres://` URLs are normalized to `postgresql+psycopg://` automatically, and percent-encoded passwords are handled safely):
   ```bash
   export KINESIS_DATABASE_URL="postgresql+psycopg://kinesis:<password>@<host>:5432/kinesis"
   cd backend && alembic upgrade head
   python -m app.services.seed_catalog
   ```
4. **Restore each user's JSON backup** via `POST /api/v1/backup/import` (or **Data Management** UI) — dry-run preview first, then commit idempotently.
5. **Switch `KINESIS_DATABASE_URL`** in production and verify `GET /api/v1/health` returns `database: "ok"`.

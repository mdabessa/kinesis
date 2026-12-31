# Kinesis — Oracle Cloud VPS Deployment Runbook

Reproducible guide to run **Kinesis** on a small **500 MB RAM / 1 vCPU** Oracle Cloud VPS with **zero open inbound ports**, using a pre-built multi-arch GHCR image, **Cloudflare Tunnel + Cloudflare Access**, **1 GB swap**, and automated daily **SQLite + JSON backups**.

> **Hard rule:** Never run `docker build`, `npm run build`, or Python wheel compilation on a 500 MB RAM VPS. Always pull pre-built images from GHCR (`ghcr.io/mdabessa/kinesis`).

---

## 1. Architecture & Memory Budget

```text
[Phone / Desktop PWA]
        │  HTTPS (Cloudflare Edge)
        ▼
[Cloudflare Access (Email / Google IdP)]
        │  Zero open inbound ports on VPS
        ▼
[cloudflared container]   (~25 MB RSS, limit 96 MB)
        │  private bridge network (http://kinesis:8000)
        ▼
[kinesis container]       (~55 MB RSS, limit 256 MB)
  ├── 1 Uvicorn worker (FastAPI + static PWA)
  └── SQLite (WAL mode) on persistent Docker volume `kinesis_data:/data`
```

Total steady-state footprint: **~80 MB RAM** on a **500 MB** host (plus **1 GB swap** safety headroom).

---

## 2. Firewall Check (Zero Open Inbound Ports)

Because `cloudflared` opens an **outbound-only** tunnel to Cloudflare:

- **Oracle Cloud VCN Security List:** Keep only SSH (`22`, ideally restricted to your IP). Do **not** open `80`, `443`, or `8000`.
- **Host firewall (`ufw` / `iptables`):** Do **not** allow inbound `80`, `443`, or `8000`.
- `deploy/docker-compose.prod.yml` binds port `8000` to `127.0.0.1:8000` only so SSH sessions and backup scripts can hit `/api/v1/health` and `/api/v1/backup/export` locally without exposing the API publicly.

---

## 3. Provision 1 GB Swap

On the VPS, clone only the repo (or copy the `deploy/` directory) and run:

```bash
sudo chmod +x deploy/setup-swap.sh deploy/backup-sqlite.sh
sudo ./deploy/setup-swap.sh 1024
```

This idempotently allocates `/swapfile` (`chmod 600`), enables it in `/etc/fstab`, and sets `vm.swappiness=10` and `vm.vfs_cache_pressure=50`.

---

## 4. Install Docker Engine & Compose Plugin

If Docker is not yet installed (Ubuntu/Debian example):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
# Log out and back in, then verify:
docker --version && docker compose version
```

If your GHCR package is **private**, create a GitHub Personal Access Token (classic) with `read:packages` scope and log in once on the VPS:

```bash
echo "<GHCR_READ_TOKEN>" | docker login ghcr.io -u <GITHUB_USERNAME> --password-stdin
```

---

## 5. Create Cloudflare Tunnel & Cloudflare Access Policy

> **Critical security step:** Kinesis v1 does not enforce app-level passwords. Always put **Cloudflare Access** in front of the tunnel hostname before using it.

1. In **Cloudflare Zero Trust → Networks → Tunnels**, click **Create a tunnel** → **Cloudflared**.
2. Name it `kinesis-vps` and copy the **Tunnel Token** (looks like `eyJhIjoi...`).
3. Under **Public Hostname**, add:
   - **Subdomain / Domain:** e.g., `kinesis.yourdomain.com`
   - **Service Type:** `HTTP`
   - **URL:** `kinesis:8000` (Docker service name on `kinesis_net`)
4. In **Zero Trust → Access → Applications → Add an application → Self-hosted**:
   - **Application domain:** `kinesis.yourdomain.com`
   - **Session Duration:** e.g., `1 month` (convenient for mobile PWA use at the gym/park)
   - **Policy:** `Allow` → **Include** → **Emails** → your personal email address (or Google login via your configured IdP).
5. Save and verify that visiting `https://kinesis.yourdomain.com` in a private browser window shows the Cloudflare Access login prompt.

---

## 6. Configure Environment & Start Containers

```bash
cd deploy
cp .env.example .env
chmod 600 .env
nano .env
```

Set at minimum:

```env
KINESIS_IMAGE=ghcr.io/mdabessa/kinesis:latest
KINESIS_DEFAULT_USER_EMAIL=you@example.com
KINESIS_DEFAULT_USER_NAME=Your Name
CLOUDFLARE_TUNNEL_TOKEN=eyJhIjoi...
```

Pull the pre-built image and start both services:

```bash
docker compose -f docker-compose.prod.yml pull
docker compose -f docker-compose.prod.yml up -d
```

On first boot, `docker-entrypoint.sh` automatically runs `alembic upgrade head` and idempotently seeds all **137** curated calisthenics exercises into the persistent `kinesis_data` volume.

---

## 7. Verify Deployment

```bash
# Both containers should be running (kinesis = healthy)
docker compose -f docker-compose.prod.yml ps

# Local loopback health check
curl -s http://127.0.0.1:8000/api/v1/health

# Check live memory usage (expect ~55 MB kinesis + ~25 MB cloudflared)
docker stats --no-stream

# Confirm port 8000 is bound ONLY to 127.0.0.1 (never 0.0.0.0)
ss -tlnp | grep 8000 || true
```

On your phone:
1. Open `https://kinesis.yourdomain.com` and sign in via Cloudflare Access.
2. Add to Home Screen / Install PWA (works offline after first load).

---

## 8. Import Real Calistree History

1. Navigate to **History → Data / Import** (`/data`).
2. Upload your local `calistree-sessions-export.json` file (never commit it to git).
3. Click **Preview Import (Dry Run)** to inspect mapped exercises and unmapped `imported_placeholder` warnings.
4. Optionally map any unmapped names directly in the UI.
5. Click **Confirm & Import** to commit idempotently.

---

## 9. Automated Daily Backups & Restore

Create the backup directory owned by your deploy user:

```bash
sudo mkdir -p /var/backups/kinesis
sudo chown "$USER":"$USER" /var/backups/kinesis
```

Test a manual backup right away:

```bash
COMPOSE_FILE=/path/to/kinesis/deploy/docker-compose.prod.yml \
  BACKUP_DIR=/var/backups/kinesis \
  /path/to/kinesis/deploy/backup-sqlite.sh
```

Schedule a daily cron job at `03:00 UTC` (`crontab -e`):

```cron
0 3 * * * COMPOSE_FILE=/path/to/kinesis/deploy/docker-compose.prod.yml BACKUP_DIR=/var/backups/kinesis RETENTION_DAYS=14 /path/to/kinesis/deploy/backup-sqlite.sh >> /var/log/kinesis-backup.log 2>&1
```

Each run produces:
- `kinesis-db-<TIMESTAMP>.sqlite.gz` — atomic online snapshot via `sqlite3.Connection.backup()` + `PRAGMA integrity_check`
- `kinesis-export-<TIMESTAMP>.json.gz` — portable schema-versioned JSON backup

### Restore from SQLite Snapshot

```bash
cd /path/to/kinesis/deploy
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

## 10. Updating & Rollback

### Update to Latest `main` Image

```bash
cd /path/to/kinesis/deploy
docker compose -f docker-compose.prod.yml pull kinesis
docker compose -f docker-compose.prod.yml up -d kinesis
```

### Rollback to a Previous Release

Pin `KINESIS_IMAGE` in `deploy/.env` to any previous immutable CI tag (e.g., `ghcr.io/mdabessa/kinesis:sha-23b477c`) and re-run `pull` + `up -d`:

```bash
docker compose -f docker-compose.prod.yml pull kinesis
docker compose -f docker-compose.prod.yml up -d kinesis
```

(If a release included an Alembic schema migration, restore the pre-upgrade SQLite snapshot from `/var/backups/kinesis` before starting the older image.)

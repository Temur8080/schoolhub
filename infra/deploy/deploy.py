"""Deploy Avtomaktab / MControl to VPS and bind mcontrol.uz."""
from __future__ import annotations

import os
import secrets
import tarfile
import time
from pathlib import Path

import paramiko

HOST = os.environ.get("MCONTROL_HOST", "189.74.96.25")
USER = os.environ.get("MCONTROL_USER", "root")
PASSWORD = os.environ.get("MCONTROL_PASS", "")
if not PASSWORD:
    raise SystemExit("Set MCONTROL_PASS env var")
APP_DIR = "/opt/mcontrol"
DOMAIN = "mcontrol.uz"
ROOT = Path(__file__).resolve().parents[2]
EXCLUDE_DIRS = {
    "node_modules",
    ".next",
    "dist",
    "build",
    ".dart_tool",
    ".idea",
    ".git",
    "coverage",
    "__pycache__",
    "android",
    "ios",
    "macos",
    "windows",
    "linux",
    "web",
}
EXCLUDE_NAMES = {
    ".DS_Store",
    "*.log",
    "*.tsbuildinfo",
    "pubspec.lock",
}


def log(msg: str) -> None:
    print(msg, flush=True)


def should_exclude(path: Path) -> bool:
    parts = set(path.parts)
    if parts & EXCLUDE_DIRS:
        return True
    # Skip entire mobile app binary/build trees; keep source optional — skip mobile for server
    if "apps" in path.parts and "mobile" in path.parts:
        return True
    if "camera-agent" in path.parts and path.suffix in {".exe", ".zip"}:
        return True
    name = path.name
    if name in {".env", ".env.local"}:
        return True
    if name.endswith((".log", ".tsbuildinfo", ".iml")):
        return True
    return False


def make_tarball(out: Path) -> None:
    log(f"Creating archive {out} ...")
    with tarfile.open(out, "w:gz") as tar:
        for p in ROOT.rglob("*"):
            if not p.is_file():
                continue
            rel = p.relative_to(ROOT)
            if should_exclude(rel):
                continue
            # skip huge caches
            if "node_modules" in rel.parts or ".next" in rel.parts:
                continue
            tar.add(p, arcname=str(rel).replace("\\", "/"))
    log(f"Archive size: {out.stat().st_size / 1e6:.1f} MB")


def ssh_connect() -> paramiko.SSHClient:
    client = paramiko.SSHClient()
    client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
    client.connect(
        HOST,
        username=USER,
        password=PASSWORD,
        timeout=40,
        allow_agent=False,
        look_for_keys=False,
        banner_timeout=60,
    )
    return client


def run(client: paramiko.SSHClient, cmd: str, timeout: int = 600) -> str:
    log(f"$ {cmd[:180]}{'...' if len(cmd) > 180 else ''}")
    _stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout, get_pty=True)
    out = stdout.read().decode(errors="replace")
    err = stderr.read().decode(errors="replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        print(out[-4000:], flush=True)
    if err.strip():
        print(err[-2000:], flush=True)
    if code != 0:
        raise RuntimeError(f"Command failed ({code}): {cmd}\n{out}\n{err}")
    return out


def sftp_put(client: paramiko.SSHClient, local: Path, remote: str) -> None:
    log(f"Uploading {local.name} -> {remote}")
    sftp = client.open_sftp()
    sftp.put(str(local), remote)
    sftp.close()


def main() -> None:
    jwt = secrets.token_urlsafe(48)
    db_pass = "MControlDb_2026!Secure"
    archive = ROOT / "infra" / "deploy" / "_release.tgz"
    make_tarball(archive)

    client = ssh_connect()
    try:
        run(client, f"mkdir -p {APP_DIR} /tmp/mcontrol-upload")
        sftp_put(client, archive, "/tmp/mcontrol-upload/release.tgz")
        sftp_put(
            client,
            ROOT / "infra" / "deploy" / "bootstrap.sh",
            "/tmp/mcontrol-upload/bootstrap.sh",
        )
        sftp_put(
            client,
            ROOT / "infra" / "deploy" / "nginx-mcontrol.conf",
            "/tmp/mcontrol-upload/nginx-mcontrol.conf",
        )
        sftp_put(
            client,
            ROOT / "infra" / "deploy" / "ecosystem.config.cjs",
            "/tmp/mcontrol-upload/ecosystem.config.cjs",
        )

        run(
            client,
            "rm -rf /opt/mcontrol.old; "
            f"if [ -d {APP_DIR} ]; then mv {APP_DIR} /opt/mcontrol.old || true; fi; "
            f"mkdir -p {APP_DIR} && tar -xzf /tmp/mcontrol-upload/release.tgz -C {APP_DIR} && "
            f"mkdir -p {APP_DIR}/infra/deploy && "
            f"cp /tmp/mcontrol-upload/bootstrap.sh {APP_DIR}/infra/deploy/ && "
            f"cp /tmp/mcontrol-upload/nginx-mcontrol.conf {APP_DIR}/infra/deploy/ && "
            f"cp /tmp/mcontrol-upload/ecosystem.config.cjs {APP_DIR}/infra/deploy/ && "
            f"chmod +x {APP_DIR}/infra/deploy/bootstrap.sh",
            timeout=300,
        )

        run(client, f"bash {APP_DIR}/infra/deploy/bootstrap.sh", timeout=900)

        api_env = f"""DATABASE_URL="postgresql://mcontrol:{db_pass}@127.0.0.1:5432/mcontrol?schema=public"
JWT_SECRET="{jwt}"
JWT_EXPIRES_IN="7d"
PORT=3001
HOST=127.0.0.1
NODE_ENV="production"
UPLOAD_DIR="./uploads"
APP_PUBLIC_URL="https://{DOMAIN}"
CORS_ORIGINS="https://{DOMAIN},https://www.{DOMAIN}"
SMS_MOCK=false
ONEID_MOCK=false
E_AVTOTALIM_MOCK=false
UZUM_MOCK=false
UZUM_NASIYA_MOCK=false
"""
        web_env = f"""NEXT_PUBLIC_API_URL=https://{DOMAIN}/api/v1
"""

        # Write env via python on remote to avoid shell escaping issues
        write_env = f"""python3 - <<'PY'
from pathlib import Path
Path('{APP_DIR}/apps/api').mkdir(parents=True, exist_ok=True)
Path('{APP_DIR}/apps/api/.env').write_text('''{api_env}''')
Path('{APP_DIR}/apps/web-admin').mkdir(parents=True, exist_ok=True)
Path('{APP_DIR}/apps/web-admin/.env.production').write_text('''{web_env}''')
Path('{APP_DIR}/apps/web-admin/.env.local').write_text('''{web_env}''')
print('ENV_OK')
PY"""
        run(client, write_env)

        # Grant schema for prisma
        run(
            client,
            f"sudo -u postgres psql -d mcontrol -c \"ALTER DATABASE mcontrol OWNER TO mcontrol;\" && "
            f"sudo -u postgres psql -d mcontrol -c \"GRANT ALL ON SCHEMA public TO mcontrol;\" && "
            f"sudo -u postgres psql -d mcontrol -c \"ALTER SCHEMA public OWNER TO mcontrol;\"",
        )

        run(
            client,
            f"cd {APP_DIR} && npm install --omit=optional",
            timeout=1200,
        )
        run(
            client,
            f"cd {APP_DIR} && npm run build --workspace=@avtomaktab/shared && "
            f"npm run db:generate --workspace=@avtomaktab/api && "
            f"npm run build --workspace=@avtomaktab/api && "
            f"npm run build --workspace=@avtomaktab/web-admin",
            timeout=1800,
        )
        run(
            client,
            f"cd {APP_DIR}/apps/api && npx prisma migrate deploy && "
            f"npx ts-node --transpile-only prisma/seed.ts",
            timeout=600,
        )
        run(client, f"mkdir -p {APP_DIR}/apps/api/uploads")

        run(
            client,
            f"cd {APP_DIR} && pm2 delete all || true; "
            f"pm2 start {APP_DIR}/infra/deploy/ecosystem.config.cjs && "
            f"pm2 save && pm2 startup systemd -u root --hp /root | tail -n 1 | bash || true",
            timeout=180,
        )

        # Wait and health check
        time.sleep(3)
        run(client, "curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:3001/api/docs || true")
        run(client, "curl -sS -o /dev/null -w '%{http_code}' http://127.0.0.1:3000 || true")

        # SSL
        run(
            client,
            f"certbot --nginx -d {DOMAIN} -d www.{DOMAIN} --non-interactive --agree-tos "
            f"--register-unsafely-without-email --redirect || true",
            timeout=300,
        )

        run(client, "pm2 status; nginx -t; systemctl reload nginx || true")
        run(
            client,
            f"curl -sS -o /dev/null -w 'http=%{{http_code}} ' http://{DOMAIN}/ || true; "
            f"curl -sS -o /dev/null -w 'https=%{{http_code}} ' https://{DOMAIN}/ || true; "
            f"curl -sS -o /dev/null -w 'api=%{{http_code}}\\n' https://{DOMAIN}/api/docs || true",
        )
        log("DEPLOY_DONE")
        log(f"Admin: https://{DOMAIN}")
        log("Demo login: demo-director / Director123!")
    finally:
        client.close()
        try:
            archive.unlink(missing_ok=True)
        except Exception:
            pass


if __name__ == "__main__":
    main()

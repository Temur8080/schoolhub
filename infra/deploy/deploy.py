"""Deploy SchoolHub to a VPS. Host, domain and DB password come from env — there are no defaults,
so this script can never be pointed at the MControl server by accident."""
from __future__ import annotations

import os
import sys
import secrets
import tarfile
import time
from pathlib import Path

import paramiko

HOST = os.environ.get("SCHOOLHUB_HOST", "").strip()
USER = os.environ.get("SCHOOLHUB_USER", "root")
PASSWORD = os.environ.get("SCHOOLHUB_PASS", "")
APP_DIR = "/opt/schoolhub"
DOMAIN = os.environ.get("SCHOOLHUB_DOMAIN", "").strip()
DB_NAME = "schoolhub"
DB_PASS = os.environ.get("SCHOOLHUB_DB_PASS", "").strip()
API_PORT = 3101
WEB_PORT = 3100
PM2_APPS = "schoolhub-api schoolhub-web"
ROOT = Path(__file__).resolve().parents[2]
EXCLUDE_DIRS = {
    # Lokal ishlab chiqish: embedded Postgres ma'lumotlari, IDE/agent papkalari — serverga yuborilmaydi
    ".local",
    ".claude",
    ".cursor",
    ".playwright-mcp",
    # Foydalanuvchi yuklagan fayllar va ko'chirilgan yuz suratlari serverda qoladi (deploy ularni saqlab qaytaradi)
    "uploads",
    "node_modules",
    ".next",
    "dist",
    "dist-mobile",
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
    "_release.tgz",
    "release.tgz",
}


def log(msg: str) -> None:
    text = str(msg)
    try:
        print(text, flush=True)
    except UnicodeEncodeError:
        print(text.encode("utf-8", errors="replace").decode("ascii", errors="replace"), flush=True)


def safe_print(text: str) -> None:
    try:
        print(text, flush=True)
    except UnicodeEncodeError:
        print(text.encode("cp1251", errors="replace").decode("cp1251", errors="replace"), flush=True)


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
    if name in {".env", ".env.local", "_release.tgz", "release.tgz", ".DS_Store"}:
        return True
    if name.endswith((".log", ".tsbuildinfo", ".iml", ".apk", ".aab")):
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
    kwargs: dict = {
        "hostname": HOST,
        "username": USER,
        "timeout": 40,
        "banner_timeout": 60,
    }
    if PASSWORD:
        kwargs.update(
            password=PASSWORD,
            allow_agent=False,
            look_for_keys=False,
        )
    else:
        # Prefer SSH agent / default keys when no password is provided.
        kwargs.update(
            allow_agent=True,
            look_for_keys=True,
        )
        log("Connecting with SSH key (SCHOOLHUB_PASS not set)")
    client.connect(**kwargs)
    return client


def run(client: paramiko.SSHClient, cmd: str, timeout: int = 600) -> str:
    log(f"$ {cmd[:180]}{'...' if len(cmd) > 180 else ''}")
    _stdin, stdout, stderr = client.exec_command(cmd, timeout=timeout, get_pty=True)
    out = stdout.read().decode(errors="replace")
    err = stderr.read().decode(errors="replace")
    code = stdout.channel.recv_exit_status()
    if out.strip():
        safe_print(out[-4000:])
    if err.strip():
        safe_print(err[-2000:])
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
    if not HOST or not DOMAIN or not DB_PASS:
        sys.exit("SCHOOLHUB_HOST, SCHOOLHUB_DOMAIN va SCHOOLHUB_DB_PASS ni env orqali bering.")
    if "mcontrol" in DOMAIN or "mcontrol" in APP_DIR:
        sys.exit("Bu skript MControl serveriga deploy qilmaydi.")
    db_pass = DB_PASS
    do_seed = os.environ.get("SCHOOLHUB_SEED", "").strip() in {"1", "true", "yes"}
    archive = ROOT / "infra" / "deploy" / "_release.tgz"
    make_tarball(archive)

    client = ssh_connect()
    try:
        run(client, f"mkdir -p {APP_DIR} /tmp/schoolhub-upload /tmp/schoolhub-preserve")
        # Preserve runtime state before replace
        run(
            client,
            "rm -rf /tmp/schoolhub-preserve/*; "
            f"if [ -f {APP_DIR}/apps/api/.env ]; then cp {APP_DIR}/apps/api/.env /tmp/schoolhub-preserve/api.env; fi; "
            f"if [ -f {APP_DIR}/apps/web-admin/.env.production ]; then cp {APP_DIR}/apps/web-admin/.env.production /tmp/schoolhub-preserve/web.env.production; fi; "
            f"if [ -f {APP_DIR}/apps/web-admin/.env.local ]; then cp {APP_DIR}/apps/web-admin/.env.local /tmp/schoolhub-preserve/web.env.local; fi; "
            f"if [ -d {APP_DIR}/apps/api/uploads ]; then cp -a {APP_DIR}/apps/api/uploads /tmp/schoolhub-preserve/uploads; fi",
            timeout=180,
        )
        sftp_put(client, archive, "/tmp/schoolhub-upload/release.tgz")
        sftp_put(
            client,
            ROOT / "infra" / "deploy" / "bootstrap.sh",
            "/tmp/schoolhub-upload/bootstrap.sh",
        )
        sftp_put(
            client,
            ROOT / "infra" / "deploy" / "nginx-schoolhub.conf",
            "/tmp/schoolhub-upload/nginx-schoolhub.conf",
        )
        sftp_put(
            client,
            ROOT / "infra" / "deploy" / "ecosystem.config.cjs",
            "/tmp/schoolhub-upload/ecosystem.config.cjs",
        )

        run(
            client,
            "rm -rf /opt/schoolhub.old; "
            f"if [ -d {APP_DIR} ]; then mv {APP_DIR} /opt/schoolhub.old || true; fi; "
            f"mkdir -p {APP_DIR} && tar -xzf /tmp/schoolhub-upload/release.tgz -C {APP_DIR} && "
            f"mkdir -p {APP_DIR}/infra/deploy && "
            f"cp /tmp/schoolhub-upload/bootstrap.sh {APP_DIR}/infra/deploy/ && "
            f"cp /tmp/schoolhub-upload/nginx-schoolhub.conf {APP_DIR}/infra/deploy/ && "
            f"cp /tmp/schoolhub-upload/ecosystem.config.cjs {APP_DIR}/infra/deploy/ && "
            f"chmod +x {APP_DIR}/infra/deploy/bootstrap.sh",
            timeout=300,
        )

        run(
            client,
            f"DOMAIN={DOMAIN} DB_NAME={DB_NAME} DB_PASS='{DB_PASS}' API_PORT={API_PORT} WEB_PORT={WEB_PORT} "
            f"bash {APP_DIR}/infra/deploy/bootstrap.sh",
            timeout=900,
        )

        api_env = f"""DATABASE_URL="postgresql://{DB_NAME}:{db_pass}@127.0.0.1:5432/{DB_NAME}?schema=public"
JWT_SECRET="{jwt}"
JWT_EXPIRES_IN="7d"
PORT={API_PORT}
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

        # Restore previous env if present; otherwise write defaults
        write_env = f"""python3 - <<'PY'
from pathlib import Path
api_dir = Path('{APP_DIR}/apps/api')
web_dir = Path('{APP_DIR}/apps/web-admin')
api_dir.mkdir(parents=True, exist_ok=True)
web_dir.mkdir(parents=True, exist_ok=True)
preserve_api = Path('/tmp/schoolhub-preserve/api.env')
preserve_web_prod = Path('/tmp/schoolhub-preserve/web.env.production')
preserve_web_local = Path('/tmp/schoolhub-preserve/web.env.local')
if preserve_api.exists():
    (api_dir / '.env').write_text(preserve_api.read_text())
    print('API_ENV_RESTORED')
else:
    (api_dir / '.env').write_text('''{api_env}''')
    print('API_ENV_CREATED')
if preserve_web_prod.exists():
    (web_dir / '.env.production').write_text(preserve_web_prod.read_text())
else:
    (web_dir / '.env.production').write_text('''{web_env}''')
if preserve_web_local.exists():
    (web_dir / '.env.local').write_text(preserve_web_local.read_text())
else:
    (web_dir / '.env.local').write_text('''{web_env}''')
print('ENV_OK')
PY"""
        run(client, write_env)

        # Restore uploads
        run(
            client,
            f"mkdir -p {APP_DIR}/apps/api/uploads && "
            f"if [ -d /tmp/schoolhub-preserve/uploads ]; then "
            f"cp -a /tmp/schoolhub-preserve/uploads/. {APP_DIR}/apps/api/uploads/; fi",
        )

        # Grant schema for prisma
        run(
            client,
            f"sudo -u postgres psql -d {DB_NAME} -c \"ALTER DATABASE {DB_NAME} OWNER TO {DB_NAME};\" && "
            f"sudo -u postgres psql -d {DB_NAME} -c \"GRANT ALL ON SCHEMA public TO {DB_NAME};\" && "
            f"sudo -u postgres psql -d {DB_NAME} -c \"ALTER SCHEMA public OWNER TO {DB_NAME};\"",
        )

        run(
            client,
            f"cd {APP_DIR} && npm install --include=optional && "
            f"npm install --include=optional @napi-rs/canvas @napi-rs/canvas-linux-x64-gnu || true",
            timeout=1200,
        )
        run(
            client,
            f"cd {APP_DIR} && "
            f"export NODE_OPTIONS='--max-old-space-size=3072' && "
            f"npm run build --workspace=@schoolhub/shared && "
            f"npm run db:generate --workspace=@schoolhub/api && "
            f"npm run build --workspace=@schoolhub/api && "
            f"npm run build --workspace=@schoolhub/web-admin",
            timeout=1800,
        )
        # Faqat migratsiyalar: xato bo'lsa deploy to'xtaydi (db push fallback yo'q).
        run(
            client,
            f"cd {APP_DIR}/apps/api && npx prisma migrate deploy",
            timeout=600,
        )
        if do_seed:
            run(
                client,
                f"cd {APP_DIR}/apps/api && npx ts-node --transpile-only prisma/seed.ts",
                timeout=600,
            )
        else:
            log("Skipping seed (set SCHOOLHUB_SEED=1 to force)")

        run(
            client,
            f"cd {APP_DIR} && pm2 delete {PM2_APPS} || true; "
            f"pm2 start {APP_DIR}/infra/deploy/ecosystem.config.cjs && "
            f"pm2 save && pm2 startup systemd -u root --hp /root | tail -n 1 | bash || true",
            timeout=180,
        )

        # Wait and health check
        time.sleep(3)
        run(client, f"curl -sS -o /dev/null -w '%{{http_code}}' http://127.0.0.1:{API_PORT}/api/docs || true")
        run(client, f"curl -sS -o /dev/null -w '%{{http_code}}' http://127.0.0.1:{WEB_PORT} || true")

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
        # Free disk after successful cutover
        run(client, "rm -rf /opt/schoolhub.old /tmp/schoolhub-upload/* || true")
        log("DEPLOY_DONE")
        log(f"Admin: https://{DOMAIN}")
    finally:
        client.close()
        try:
            archive.unlink(missing_ok=True)
        except Exception:
            pass


if __name__ == "__main__":
    main()
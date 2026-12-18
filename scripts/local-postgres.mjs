#!/usr/bin/env node
/**
 * Lokal Postgres (Docker/Homebrew kerak emas).
 * Port 5435 — docker-compose.yml bilan bir xil (eski loyiha 5433 bilan to‘qnashmaydi).
 *
 *   node scripts/local-postgres.mjs start
 *   node scripts/local-postgres.mjs stop
 *   node scripts/local-postgres.mjs status
 */
import { existsSync, mkdirSync, writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const DATA_DIR = join(ROOT, '.local', 'postgres-data-schoolhub');
const PID_FILE = join(ROOT, '.local', 'postgres-schoolhub.pid');
const LOG_FILE = join(ROOT, '.local', 'postgres-schoolhub.log');
const MODULE_ENTRY = join(
  ROOT,
  '.local',
  'postgres',
  'node_modules',
  'embedded-postgres',
  'dist',
  'index.js',
);

const PORT = 5435;
const USER = 'schoolhub';
const PASSWORD = 'schoolhub';
const DATABASE = 'schoolhub';

async function loadEmbedded() {
  if (!existsSync(MODULE_ENTRY)) {
    console.error(
      'embedded-postgres topilmadi. Avval:\n  npm install --prefix .local/postgres embedded-postgres',
    );
    throw new Error('embedded-postgres missing');
  }
  const mod = await import(pathToFileURL(MODULE_ENTRY).href);
  return mod.default ?? mod.EmbeddedPostgres ?? mod;
}

function databaseUrl() {
  return `postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DATABASE}?schema=public`;
}

function ensureEnv() {
  const envPath = join(ROOT, 'apps', 'api', '.env');
  const url = databaseUrl();
  if (!existsSync(envPath)) {
    const example = join(ROOT, 'apps', 'api', '.env.example');
    let body = existsSync(example) ? readFileSync(example, 'utf8') : '';
    if (/^DATABASE_URL=/m.test(body)) {
      body = body.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${url}"`);
    } else {
      body = `DATABASE_URL="${url}"\n` + body;
    }
    if (!/^JWT_SECRET=/m.test(body) || /change-me/.test(body)) {
      body = body.replace(
        /^JWT_SECRET=.*$/m,
        `JWT_SECRET="dev-local-schoolhub-jwt-secret"`,
      );
    }
    if (!/^OTP_MOCK_CODE=/m.test(body)) {
      body += `\nOTP_MOCK_CODE="123456"\nSMS_MOCK=true\n`;
    }
    writeFileSync(envPath, body);
    console.log('Created apps/api/.env with local DATABASE_URL');
    return;
  }
  let body = readFileSync(envPath, 'utf8');
  const next = body.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${url}"`);
  if (next !== body) {
    writeFileSync(envPath, next);
    console.log('Updated apps/api/.env DATABASE_URL → 127.0.0.1:5435');
  } else if (!/^DATABASE_URL=/m.test(body)) {
    writeFileSync(envPath, `DATABASE_URL="${url}"\n` + body);
    console.log('Added DATABASE_URL to apps/api/.env');
  } else {
    console.log('apps/api/.env DATABASE_URL already points to local Postgres');
  }
}

async function createPg() {
  const EmbeddedPostgres = await loadEmbedded();
  mkdirSync(DATA_DIR, { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir: DATA_DIR,
    user: USER,
    password: PASSWORD,
    port: PORT,
    persistent: true,
    onLog: (msg) => {
      try {
        writeFileSync(LOG_FILE, String(msg) + '\n', { flag: 'a' });
      } catch {
        /* ignore */
      }
    },
  });
  return pg;
}

async function ensureDatabase(pg) {
  try {
    await pg.createDatabase(DATABASE);
    console.log(`Database "${DATABASE}" created`);
  } catch (e) {
    const msg = String(e?.message || e);
    if (/already exists/i.test(msg)) {
      console.log(`Database "${DATABASE}" already exists`);
      return;
    }
    // Some versions throw differently when DB exists
    if (/duplicate|exists/i.test(msg)) return;
    throw e;
  }
}

async function startForeground() {
  ensureEnv();
  const pg = await createPg();
  const isFresh = !existsSync(join(DATA_DIR, 'PG_VERSION'));
  if (isFresh) {
    console.log('Initialising Postgres cluster…');
    await pg.initialise();
  }
  console.log(`Starting Postgres on 127.0.0.1:${PORT}…`);
  await pg.start();
  await ensureDatabase(pg);
  writeFileSync(
    PID_FILE,
    JSON.stringify({ pid: process.pid, port: PORT, startedAt: new Date().toISOString() }, null, 2),
  );
  console.log(`Postgres ready: ${databaseUrl().replace(/:[^:@/]+@/, ':***@')}`);
  console.log('Ctrl+C to stop.');

  const shutdown = async () => {
    console.log('\nStopping Postgres…');
    try {
      await pg.stop();
    } catch {
      /* ignore */
    }
    try {
      unlinkSync(PID_FILE);
    } catch {
      /* ignore */
    }
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  // Keep alive
  await new Promise(() => {});
}

async function startDaemon() {
  ensureEnv();
  if (existsSync(PID_FILE)) {
    try {
      const meta = JSON.parse(readFileSync(PID_FILE, 'utf8'));
      try {
        process.kill(meta.pid, 0);
        console.log(`Already running (pid ${meta.pid}) on :${meta.port}`);
        return;
      } catch {
        unlinkSync(PID_FILE);
      }
    } catch {
      /* ignore */
    }
  }
  const { openSync } = await import('node:fs');
  mkdirSync(dirname(LOG_FILE), { recursive: true });
  const out = openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, [fileURLToPath(import.meta.url), 'run'], {
    detached: true,
    stdio: ['ignore', out, out],
    cwd: ROOT,
    env: process.env,
  });
  child.unref();
  // Wait briefly for ready
  const deadline = Date.now() + 90000;
  const check = () => {
    if (existsSync(PID_FILE)) {
      console.log('Postgres daemon started');
      console.log(`URL: postgresql://${USER}:***@127.0.0.1:${PORT}/${DATABASE}`);
      process.exit(0);
    }
    if (Date.now() > deadline) {
      console.error('Postgres start timeout — see .local/postgres.log');
      process.exit(1);
    }
    setTimeout(check, 400);
  };
  setTimeout(check, 500);
}

async function stop() {
  if (!existsSync(PID_FILE)) {
    console.log('Not running (no pid file)');
    return;
  }
  const meta = JSON.parse(readFileSync(PID_FILE, 'utf8'));
  try {
    process.kill(meta.pid, 'SIGTERM');
    console.log(`Sent SIGTERM to ${meta.pid}`);
  } catch {
    console.log('Process already gone');
    try {
      unlinkSync(PID_FILE);
    } catch {
      /* ignore */
    }
  }
}

async function status() {
  const net = await import('node:net');
  await new Promise((resolveStatus) => {
    const s = net.createConnection({ host: '127.0.0.1', port: PORT }, () => {
      s.end();
      console.log(`listening on 127.0.0.1:${PORT}`);
      resolveStatus();
    });
    s.on('error', () => {
      console.log(`not listening on :${PORT}`);
      resolveStatus();
    });
  });
  if (existsSync(PID_FILE)) {
    console.log('pid file:', readFileSync(PID_FILE, 'utf8').trim());
  }
}

const cmd = process.argv[2] || 'start';
if (cmd === 'run') {
  startForeground().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else if (cmd === 'start') {
  startDaemon().catch((e) => {
    console.error(e);
    process.exit(1);
  });
} else if (cmd === 'stop') {
  stop();
} else if (cmd === 'status') {
  status();
} else if (cmd === 'env') {
  ensureEnv();
} else {
  console.log('Usage: node scripts/local-postgres.mjs [start|stop|status|env]');
  process.exit(1);
}

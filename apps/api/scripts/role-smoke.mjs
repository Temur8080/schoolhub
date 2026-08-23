#!/usr/bin/env node
/**
 * Local role smoke test against http://127.0.0.1:3001
 * Prints only role + endpoint status (no tokens/passwords).
 */
const BASE = process.env.API_URL || 'http://127.0.0.1:3001/api/v1';

const ACCOUNTS = [
  { role: 'SUPER_ADMIN', login: 'superadmin', password: 'admin123', client: 'panel' },
  { role: 'DIRECTOR', login: 'demo-director', password: 'Director123!', client: 'panel' },
  { role: 'MODERATOR', login: 'demo-moderator', password: 'Staff123!', client: 'panel' },
  { role: 'REGISTRAR', login: 'demo-registrar', password: 'Staff123!', client: 'app' },
  { role: 'ACCOUNTANT', login: 'demo-accountant', password: 'Staff123!', client: 'app' },
  { role: 'THEORY_TEACHER', login: 'demo-theory', password: 'Staff123!', client: 'app' },
  { role: 'GROUP_LEADER', login: 'demo-group-leader', password: 'Staff123!', client: 'app' },
  { role: 'INSTRUCTOR', login: 'demo-instructor', password: 'Instructor123!', client: 'app' },
  { role: 'MECHANIC', login: 'demo-mechanic', password: 'Instructor123!', client: 'app' },
  { role: 'STUDENT', login: 'demo-student-aziz', password: 'Student123!', client: 'app' },
];

async function login(account) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      login: account.login,
      password: account.password,
      client: account.client,
    }),
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, token: body.accessToken, user: body.user, error: body.message };
}

async function hit(token, method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.status;
}

function expect(actual, allowed) {
  return allowed.includes(actual) ? 'OK' : `FAIL(${actual})`;
}

async function main() {
  console.log(`Smoke @ ${BASE}\n`);
  let fails = 0;

  for (const account of ACCOUNTS) {
    const auth = await login(account);
    if (auth.status !== 200 && auth.status !== 201) {
      console.log(`${account.role.padEnd(16)} LOGIN ${auth.status} FAIL`);
      fails += 1;
      continue;
    }
    const role = auth.user?.role || account.role;
    const orgId = auth.user?.organizationId;
    const token = auth.token;
    const checks = [];

    checks.push(['me', await hit(token, 'GET', '/auth/me'), [200]]);

    if (orgId) {
      checks.push(['branches', await hit(token, 'GET', `/organizations/${orgId}/branches`), [200]]);
      checks.push([
        'branchPOST',
        await hit(token, 'POST', `/organizations/${orgId}/branches`, { name: `__smoke_${role}` }),
        role === 'SUPER_ADMIN' ? [200, 201] : [401, 403],
      ]);
      checks.push(['students', await hit(token, 'GET', `/organizations/${orgId}/students?limit=5`), [200, 403]]);
      checks.push(['groups', await hit(token, 'GET', `/organizations/${orgId}/groups`), [200, 403]]);
      checks.push([
        'groupPOST',
        await hit(token, 'POST', `/organizations/${orgId}/groups`, {
          name: `__smoke_g_${role}`,
          category: 'B',
          maxStudents: 10,
        }),
        ['DIRECTOR', 'MODERATOR', 'SUPER_ADMIN'].includes(role) ? [200, 201, 400] : [401, 403],
      ]);
      checks.push(['schedules', await hit(token, 'GET', '/schedules'), [200, 403]]);
      checks.push([
        'vehicles',
        await hit(token, 'GET', `/organizations/${orgId}/vehicles`),
        [200, 403],
      ]);
      checks.push([
        'vehiclePOST',
        await hit(token, 'POST', `/organizations/${orgId}/vehicles`, {
          plateNumber: `SM${role.slice(0, 3)}${Date.now() % 1000}`,
          category: 'B',
        }),
        ['DIRECTOR', 'MODERATOR', 'MECHANIC', 'SUPER_ADMIN'].includes(role)
          ? [200, 201, 400]
          : [401, 403],
      ]);
    }

    if (role === 'SUPER_ADMIN') {
      checks.push(['platformOrgs', await hit(token, 'GET', '/platform/organizations'), [200]]);
    }

    const line = checks
      .map(([name, status, allowed]) => {
        const ok = expect(status, allowed);
        if (ok !== 'OK') fails += 1;
        return `${name}:${ok}`;
      })
      .join('  ');
    console.log(`${role.padEnd(16)} LOGIN OK  ${line}`);
  }

  console.log(`\n${fails === 0 ? 'ALL PASSED' : `${fails} CHECK(S) FAILED`}`);
  process.exit(fails === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

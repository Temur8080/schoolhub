/**
 * Maktab Nazorat (AI kuzatuv) loyihasi ma'lumotlarini SchoolHub ga ko'chirish.
 *
 *   npx ts-node scripts/import-maktab.ts --source /path/to/Maktab [--org <id>] [--branch <id>] [--agent <id>] [--dry-run]
 *
 * --source  Maktab ildiz papkasi (ichida data/maktab.db va data/ fayllari bor).
 * Idempotent: LegacyImportMap orqali qayta ishga tushirganda takror yozuv yaratmaydi.
 *
 * Moslik:
 *   rooms          → Room (+ SecurityCamera, RTSP login/parol shifrlanadi) ; xona kamerasi agentga biriktiriladi
 *   people         → User (teacher/staff, kirish BLOKLANGAN) yoki Student (+ Group)
 *   face_photos    → FacePhoto (+ fayl uploads/maktab/ ga nusxalanadi)
 *   lessons        → ClassroomLessonRule (+ Subject find-or-create)
 *   teacher_arrivals / student_attendance / reports / violations / unknown_faces → yangi AI kuzatuv jadvallari
 *   audit_log      → AuditLog (action "maktab.<action>")
 *   settings       → uploads/maktab/settings.json (hech narsa yo'qolmasin)
 *   users (web admin) → KO'CHIRILMAYDI (parol heshi mos emas; yangi hisob schoolhub'da yaratiladi)
 */
import { PrismaClient, UserRole, StudentStatus, CameraVendor } from '@prisma/client';
import { randomUUID } from 'crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'fs';
import { dirname, join, resolve } from 'path';
import { encryptCameraPassword } from '../src/cameras/camera-crypto.util';

const SOURCE = 'maktab';
const prisma = new PrismaClient();

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}
const DRY = process.argv.includes('--dry-run');

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { DatabaseSync } = require('node:sqlite');

type Row = Record<string, any>;
const stats: Record<string, { imported: number; skipped: number }> = {};
const notes: string[] = [];

function stat(entity: string) {
  return (stats[entity] ??= { imported: 0, skipped: 0 });
}

function splitName(full: string) {
  const parts = full.replace(/_/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '-', lastName: '-', middleName: undefined as string | undefined };
  if (parts.length === 1) return { firstName: parts[0], lastName: '-', middleName: undefined };
  // Maktab papka nomlari "Familiya_Ism" tartibida
  return { lastName: parts[0], firstName: parts[1], middleName: parts.slice(2).join(' ') || undefined };
}

function normalizeName(s: string | null | undefined) {
  return (s ?? '').replace(/_/g, ' ').trim().toLowerCase();
}

/** "9-a", "7 A", "7-sinf" → { name, gradeLevel, letter } */
function parseGroup(raw: string) {
  const m = raw.trim().match(/^(\d{1,2})\s*[-–]?\s*([A-Za-zА-Яа-я])?$/);
  if (!m) return { name: raw.trim(), gradeLevel: undefined as number | undefined, letter: undefined as string | undefined };
  const letter = m[2]?.toUpperCase();
  return { name: letter ? `${m[1]}-${letter}` : m[1], gradeLevel: Number(m[1]), letter };
}

async function main() {
  const source = arg('source');
  if (!source) throw new Error('--source <Maktab papkasi> majburiy');
  const root = resolve(source);
  const dbPath = join(root, 'data', 'maktab.db');
  if (!existsSync(dbPath)) throw new Error(`Topilmadi: ${dbPath}`);
  const dataDir = join(root, 'data');
  const uploadsDir = resolve(__dirname, '..', 'uploads', 'maktab');

  const db = new DatabaseSync(dbPath, { readOnly: true });
  const all = (sql: string): Row[] => db.prepare(sql).all() as Row[];

  // --- Tashkilot / filial / agent ---
  const orgs = await prisma.organization.findMany({ select: { id: true, name: true } });
  const orgId = arg('org') ?? (orgs.length === 1 ? orgs[0].id : undefined);
  if (!orgId) throw new Error(`--org kerak. Mavjud: ${orgs.map((o) => `${o.id} (${o.name})`).join(', ')}`);
  const org = orgs.find((o) => o.id === orgId);
  if (!org) throw new Error('Tashkilot topilmadi');
  const branchId =
    arg('branch') ?? (await prisma.branch.findFirst({ where: { organizationId: orgId, isActive: true }, orderBy: { createdAt: 'asc' } }))?.id;
  const agentId =
    arg('agent') ??
    (await prisma.cameraAgent.findFirst({ where: { organizationId: orgId, isActive: true }, orderBy: { lastSeenAt: 'desc' } }))?.id;
  console.log(`Tashkilot: ${org.name} | filial: ${branchId ?? '—'} | kamera agenti: ${agentId ?? '—'}${DRY ? ' | DRY-RUN' : ''}`);

  const cryptoSecret = process.env.JWT_SECRET ?? 'secret';

  // --- Idempotentlik xaritasi ---
  const mapRows = await prisma.legacyImportMap.findMany({ where: { organizationId: orgId, source: SOURCE } });
  const map = new Map<string, string>(mapRows.map((r) => [`${r.entity}:${r.legacyId}`, r.targetId]));
  const lookup = (entity: string, legacyId: string | number | null | undefined) =>
    legacyId == null ? undefined : map.get(`${entity}:${legacyId}`);
  async function remember(entity: string, legacyId: string | number, targetId: string) {
    map.set(`${entity}:${legacyId}`, targetId);
    if (!DRY)
      await prisma.legacyImportMap.create({
        data: { organizationId: orgId!, source: SOURCE, entity, legacyId: String(legacyId), targetId },
      });
  }

  // --- Fayl nusxalash (data/ ga nisbatan yo'l) ---
  function copyFile(rel: string | null | undefined): string | null {
    if (!rel) return null;
    let relative = rel.replace(/\\/g, '/');
    const idx = relative.indexOf('/data/');
    if (relative.startsWith('/') && idx >= 0) relative = relative.slice(idx + 6);
    const from = join(dataDir, relative);
    if (!existsSync(from)) {
      notes.push(`fayl topilmadi: ${relative}`);
      return null;
    }
    if (!DRY) {
      const to = join(uploadsDir, relative);
      mkdirSync(dirname(to), { recursive: true });
      copyFileSync(from, to);
    }
    return relative;
  }
  function copyTree(rel: string) {
    const base = join(dataDir, rel);
    if (!existsSync(base)) return 0;
    let n = 0;
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else {
          n++;
          if (!DRY) {
            const to = join(uploadsDir, p.slice(dataDir.length + 1));
            mkdirSync(dirname(to), { recursive: true });
            copyFileSync(p, to);
          }
        }
      }
    };
    walk(base);
    return n;
  }

  // ===== 1. Xonalar + kameralar =====
  const roomIdByLabel = new Map<string, string>();
  for (const r of all('select * from rooms')) {
    const done = lookup('room', r.id);
    if (done) {
      roomIdByLabel.set(String(r.id), done);
      stat('rooms').skipped++;
      continue;
    }
    let room = await prisma.room.findFirst({ where: { organizationId: orgId, name: r.name } });
    if (!room && !DRY)
      room = await prisma.room.create({
        data: { organizationId: orgId, branchId, name: r.name, isActive: !!r.active },
      });
    const roomId = room?.id ?? `dry-${r.id}`;
    roomIdByLabel.set(String(r.id), roomId);
    await remember('room', r.id, roomId);
    stat('rooms').imported++;

    const src: string | null = r.video_source;
    if (src && /^rtsp:\/\//i.test(src) && room && !DRY) {
      try {
        const u = new URL(src);
        const ip = u.hostname;
        const port = u.port ? Number(u.port) : 554;
        const username = decodeURIComponent(u.username);
        const password = decodeURIComponent(u.password);
        const path = decodeURIComponent(u.pathname + u.search);
        const vendor: CameraVendor = /Streaming\/Channels/i.test(path)
          ? CameraVendor.HIKVISION
          : /cam\/realmonitor/i.test(path)
            ? CameraVendor.DAHUA
            : CameraVendor.GENERIC;
        let channel = 1;
        const hik = path.match(/Streaming\/Channels\/(\d+)/i);
        if (hik && Number(hik[1]) >= 100) channel = Math.floor(Number(hik[1]) / 100);
        const dahua = path.match(/channel=(\d+)/i);
        if (dahua) channel = Number(dahua[1]);
        if (username && password) {
          const externalId = `ip-${ip}`;
          let cam = await prisma.securityCamera.findFirst({
            where: { organizationId: orgId, ipAddress: ip, ...(agentId ? { OR: [{ agentId }, { agentId: null }] } : {}) },
          });
          const data = {
            name: r.name,
            ipAddress: ip,
            port,
            username,
            passwordEnc: encryptCameraPassword(password, cryptoSecret),
            vendor,
            channel,
            credentialsSet: true,
            // rtspUrl da parol saqlanmaydi — passwordEnc dan qayta quriladi
            rtspUrl: null,
            isActive: !!r.active,
          };
          cam = cam
            ? await prisma.securityCamera.update({ where: { id: cam.id }, data: { ...data, agentId: cam.agentId ?? agentId } })
            : await prisma.securityCamera.create({
                data: { ...data, organizationId: orgId, branchId, agentId, externalId },
              });
          const linked = await prisma.room.findFirst({ where: { cameraId: cam.id, NOT: { id: room.id } } });
          if (linked) notes.push(`kamera ${ip} allaqachon "${linked.name}" xonasiga biriktirilgan — "${room.name}" ga ulanmadi`);
          else await prisma.room.update({ where: { id: room.id }, data: { cameraId: cam.id } });
          stat('cameras').imported++;
        } else notes.push(`xona ${r.id}: RTSP manzilda login/parol yo'q — kamera yaratilmadi`);
      } catch (e: any) {
        notes.push(`xona ${r.id}: video_source o'qilmadi (${e.message})`);
      }
    } else if (src && !/^rtsp:\/\//i.test(src)) notes.push(`xona ${r.id}: video_source RTSP emas (${src.slice(0, 20)}…) — kamera yaratilmadi`);
  }

  // ===== 2. Odamlar =====
  const teacherByName = new Map<string, string>(); // normalized name -> userId
  const personKind = new Map<string, 'user' | 'student'>();
  const groupCache = new Map<string, string>();
  async function groupId(raw: string | null): Promise<string | undefined> {
    if (!raw) return undefined;
    const p = parseGroup(raw);
    const key = p.name.toLowerCase();
    if (groupCache.has(key)) return groupCache.get(key);
    let g = await prisma.group.findFirst({ where: { organizationId: orgId!, name: { equals: p.name, mode: 'insensitive' } } });
    if (!g && !DRY)
      g = await prisma.group.create({
        data: { organizationId: orgId!, branchId, name: p.name, gradeLevel: p.gradeLevel, letter: p.letter },
      });
    if (g) groupCache.set(key, g.id);
    return g?.id;
  }
  for (const p of all('select * from people')) {
    const existing = lookup('person', p.id);
    const isStudent = p.role === 'student';
    personKind.set(String(p.id), isStudent ? 'student' : 'user');
    const nm = splitName(p.full_name);
    if (existing) {
      if (!isStudent) teacherByName.set(normalizeName(p.full_name), existing);
      stat('people').skipped++;
      continue;
    }
    let targetId = `dry-${p.id}`;
    if (!DRY) {
      if (isStudent) {
        const gid = await groupId(p.group_name);
        const phone = p.phone ? String(p.phone).trim() : undefined;
        const clash = phone ? await prisma.student.findFirst({ where: { organizationId: orgId, phone } }) : null;
        const s = await prisma.student.create({
          data: {
            organizationId: orgId,
            branchId,
            groupId: gid,
            firstName: nm.firstName,
            lastName: nm.lastName,
            middleName: nm.middleName,
            phone: clash ? undefined : phone,
            status: p.active ? StudentStatus.ACTIVE : StudentStatus.DROPPED,
            notes: `Maktab Nazorat dan ko'chirilgan (id ${p.id})${clash ? `; telefon ${phone} band` : ''}`,
          },
        });
        targetId = s.id;
      } else {
        const phone = p.phone ? String(p.phone).trim() : `legacy-maktab-${p.id}`;
        const exists = await prisma.user.findUnique({ where: { phone } });
        const u =
          exists ??
          (await prisma.user.create({
            data: {
              organizationId: orgId,
              branchId,
              phone,
              firstName: nm.firstName,
              lastName: nm.lastName,
              middleName: nm.middleName,
              role: p.role === 'teacher' ? UserRole.TEACHER : UserRole.MODERATOR,
              position: p.group_name || (p.role === 'teacher' ? 'O‘qituvchi' : 'Xodim'),
              // Kirish yo'q: parol/rol huquqlari berilmaydi — keyin admin qo'lda ochadi.
              permissions: [],
              permissionsExplicit: true,
              isAccessLocked: true,
              authAllowPassword: false,
              isActive: !!p.active,
            },
          }));
        targetId = u.id;
      }
    }
    await remember('person', p.id, targetId);
    if (!isStudent) teacherByName.set(normalizeName(p.full_name), targetId);
    stat('people').imported++;
  }
  const userIdOfPerson = (id: any) => (personKind.get(String(id)) === 'user' ? lookup('person', id) : undefined);
  const studentIdOfPerson = (id: any) => (personKind.get(String(id)) === 'student' ? lookup('person', id) : undefined);

  // ===== 3. Yuz suratlari =====
  for (const f of all('select * from face_photos')) {
    if (lookup('face_photo', f.id)) {
      stat('face_photos').skipped++;
      continue;
    }
    const rel = copyFile(f.path);
    if (!rel) continue;
    const id = randomUUID();
    if (!DRY)
      await prisma.facePhoto.create({
        data: {
          id,
          organizationId: orgId,
          userId: userIdOfPerson(f.person_id),
          studentId: studentIdOfPerson(f.person_id),
          filePath: rel,
          createdAt: new Date(f.created_at),
        },
      });
    await remember('face_photo', f.id, id);
    stat('face_photos').imported++;
  }
  const refPhotos = copyTree('teachers');
  if (refPhotos) notes.push(`data/teachers/: ${refPhotos} ta surat uploads/maktab/teachers/ ga nusxalandi`);

  // ===== 4. Dars qoidalari =====
  for (const l of all('select * from lessons')) {
    if (lookup('lesson_rule', l.id)) {
      stat('lessons').skipped++;
      continue;
    }
    let subject = await prisma.subject.findFirst({ where: { organizationId: orgId, name: { equals: l.subject, mode: 'insensitive' } } });
    if (!subject && !DRY) subject = await prisma.subject.create({ data: { organizationId: orgId, name: l.subject } });
    const gp = l.group_name ? parseGroup(l.group_name) : null;
    const group = gp
      ? await prisma.group.findFirst({ where: { organizationId: orgId, name: { equals: gp.name, mode: 'insensitive' } } })
      : null;
    const id = randomUUID();
    if (!DRY)
      await prisma.classroomLessonRule.create({
        data: {
          id,
          organizationId: orgId,
          roomId: lookup('room', l.room_id),
          roomLabel: String(l.room_id),
          subjectName: l.subject,
          subjectId: subject?.id,
          teacherId: userIdOfPerson(l.teacher_id),
          groupName: l.group_name,
          groupId: group?.id,
          days: String(l.days).split(',').map((d) => Number(d.trim())).filter((d) => d >= 1 && d <= 7),
          startTime: l.start,
          endTime: l.end,
          expectedStudents: l.expected_students ?? 0,
        },
      });
    await remember('lesson_rule', l.id, id);
    stat('lessons').imported++;
  }

  // ===== 5. Ommaviy jadvallar =====
  async function bulk(entity: string, rows: Row[], toData: (r: Row, id: string) => Record<string, any>, create: (data: any[]) => Promise<unknown>) {
    const fresh = rows.filter((r) => !lookup(entity, r.id));
    stat(entity).skipped += rows.length - fresh.length;
    if (!fresh.length) return;
    const data = fresh.map((r) => ({ id: randomUUID(), r })).map(({ id, r }) => ({ id, ...toData(r, id) }));
    if (!DRY) {
      for (let i = 0; i < data.length; i += 500) await create(data.slice(i, i + 500));
      await prisma.legacyImportMap.createMany({
        data: fresh.map((r, i) => ({ organizationId: orgId!, source: SOURCE, entity, legacyId: String(r.id), targetId: data[i].id })),
      });
    }
    fresh.forEach((r, i) => map.set(`${entity}:${r.id}`, data[i].id));
    stat(entity).imported += fresh.length;
  }
  const roomOf = (label: any) => lookup('room', label);

  await bulk(
    'teacher_arrivals',
    all('select * from teacher_arrivals'),
    (r) => ({
      organizationId: orgId,
      roomId: roomOf(r.xona_id),
      roomLabel: String(r.xona_id),
      date: new Date(`${r.sana}T00:00:00.000Z`),
      subjectName: r.dars,
      lessonStart: r.dars_boshlanishi,
      expectedTeacherName: r.kutilgan_oqituvchi,
      teacherName: r.oqituvchi_ismi,
      teacherId: userIdOfPerson(r.person_id) ?? teacherByName.get(normalizeName(r.oqituvchi_ismi)),
      arrivedAt: new Date(r.kirgan_vaqt),
      lateMinutes: r.kechikish_daqiqa,
      isExact: !!r.aniq,
    }),
    (d) => prisma.teacherArrival.createMany({ data: d, skipDuplicates: true }),
  );
  await bulk(
    'student_attendance',
    all('select * from student_attendance'),
    (r) => ({
      organizationId: orgId,
      roomId: roomOf(r.xona_id),
      roomLabel: String(r.xona_id),
      date: new Date(`${r.sana}T00:00:00.000Z`),
      subjectName: r.dars,
      lessonStart: r.dars_boshlanishi,
      studentId: studentIdOfPerson(r.person_id),
      personName: r.ism,
      firstSeenAt: new Date(r.birinchi_korildi),
    }),
    (d) => prisma.studentFaceAttendance.createMany({ data: d }),
  );
  await bulk(
    'reports',
    all('select * from reports'),
    (r) => ({
      organizationId: orgId,
      roomId: roomOf(r.xona_id),
      roomLabel: String(r.xona_id),
      observedAt: new Date(r.vaqt),
      subjectName: r.dars,
      teacherName: r.oqituvchi_ismi,
      teacherId: r.oqituvchi_ismi ? teacherByName.get(normalizeName(r.oqituvchi_ismi)) : undefined,
      lateMinutes: r.kechikish_daqiqa,
      studentCount: r.oquvchilar_soni,
      expectedStudents: r.kutilgan_oquvchilar,
      status: r.holat,
    }),
    (d) => prisma.classroomObservation.createMany({ data: d }),
  );
  await bulk(
    'violations',
    all('select * from violations'),
    (r) => ({
      organizationId: orgId,
      roomId: roomOf(r.xona_id),
      roomLabel: String(r.xona_id),
      occurredAt: new Date(r.vaqt),
      type: r.turi,
      description: r.tavsif,
      snapshotPath: copyFile(r.snapshot_path),
      status: r.status ?? 'new',
      reviewedBy: r.reviewed_by,
      reviewedAt: r.reviewed_at ? new Date(r.reviewed_at) : null,
      note: r.note,
    }),
    (d) => prisma.classroomViolation.createMany({ data: d }),
  );

  // ===== 6. Tanilmagan yuzlar =====
  const photosByUnknown = new Map<number, Row[]>();
  for (const p of all('select * from unknown_photos')) {
    if (!photosByUnknown.has(p.unknown_id)) photosByUnknown.set(p.unknown_id, []);
    photosByUnknown.get(p.unknown_id)!.push(p);
  }
  for (const u of all('select * from unknown_faces')) {
    if (lookup('unknown_face', u.id)) {
      stat('unknown_faces').skipped++;
      continue;
    }
    const id = randomUUID();
    if (!DRY)
      await prisma.unknownFace.create({
        data: {
          id,
          organizationId: orgId,
          roomLabel: String(u.xona_id),
          firstSeenAt: new Date(u.first_seen),
          lastSeenAt: new Date(u.last_seen),
          sightings: u.sightings,
          embedding: Buffer.from(u.embedding),
          status: u.status,
          photos: {
            create: (photosByUnknown.get(u.id) ?? [])
              .map((p) => ({ filePath: copyFile(p.path), createdAt: new Date(p.created_at) }))
              .filter((p): p is { filePath: string; createdAt: Date } => !!p.filePath),
          },
        },
      });
    await remember('unknown_face', u.id, id);
    stat('unknown_faces').imported++;
  }

  // ===== 7. Audit log =====
  await bulk(
    'audit_log',
    all('select * from audit_log'),
    (r) => ({
      organizationId: orgId,
      action: `maktab.${r.action}`,
      entity: 'maktab',
      entityId: r.target ?? null,
      metadata: { username: r.username, detail: r.detail, legacy: true },
      ipAddress: r.ip,
      createdAt: new Date(r.vaqt),
    }),
    (d) => prisma.auditLog.createMany({ data: d }),
  );

  // ===== 8. Sozlamalar / ko'chirilmaydiganlar =====
  const settings = all('select * from settings');
  if (settings.length) {
    if (!DRY) {
      mkdirSync(uploadsDir, { recursive: true });
      writeFileSync(join(uploadsDir, 'settings.json'), JSON.stringify(Object.fromEntries(settings.map((s) => [s.key, s.value])), null, 2));
    }
    notes.push(`settings: ${settings.length} ta kalit uploads/maktab/settings.json ga yozildi (schoolhub sozlamalariga qo'lda moslang)`);
  }
  const webUsers = all('select username, role from users');
  if (webUsers.length)
    notes.push(`Maktab web foydalanuvchilari (${webUsers.map((u) => `${u.username}/${u.role}`).join(', ')}) ko'chirilmadi — schoolhub'da yangi hisob oching`);

  console.log('\nNatija:');
  for (const [k, v] of Object.entries(stats)) console.log(`  ${k.padEnd(18)} yangi: ${v.imported}  o'tkazib yuborilgan: ${v.skipped}`);
  if (notes.length) console.log('\nEslatmalar:\n' + notes.map((n) => `  - ${n}`).join('\n'));
  db.close();
}

main()
  .catch((e) => {
    console.error('Xato:', e.message ?? e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

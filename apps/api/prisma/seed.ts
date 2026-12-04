import { PrismaClient, UserRole, StudentStatus, LessonType } from '@prisma/client';
import { ORG_PERMISSIONS } from '@schoolhub/shared';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

/** Demo lavozim stavkalari — oylik, so‘m. */
const DEMO_POSITION_SALARY: Record<string, number> = {
  Direktor: 8_000_000,
  Moderator: 5_000_000,
  'Qabul bo‘limi': 4_000_000,
  Buxgalter: 5_500_000,
  'O‘qituvchi': 4_500_000,
  'Sinf rahbari': 4_200_000,
  'O‘quv ishlari bo‘yicha o‘rinbosar': 6_500_000,
  'Avtobus haydovchisi': 4_000_000,
  Mexanik: 4_500_000,
};

function demoSalary(position: string | undefined) {
  if (!position) return 0;
  return DEMO_POSITION_SALARY[position] ?? 0;
}

/** Jadvali bor demo hodimlarga joriy oy ish kunlari uchun keldi/ketdi. */
async function ensureDemoAttendance(organizationId: string) {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const staff = await prisma.user.findMany({
    where: { organizationId, role: { notIn: [UserRole.STUDENT, UserRole.PARENT, UserRole.SUPER_ADMIN] } },
    select: { id: true },
  });
  for (const person of staff) {
    const schedules = await prisma.staffWorkSchedule.findMany({
      where: { organizationId, userId: person.id, isActive: true },
    });
    if (!schedules.length) continue;
    for (let day = 1; day <= today; day++) {
      const date = new Date(year, month, day);
      const schedule = schedules.find((s) => s.dayOfWeek === date.getDay());
      if (!schedule) continue;
      const dayStart = new Date(year, month, day, 0, 0, 0);
      const dayEnd = new Date(year, month, day, 23, 59, 59);
      const existing = await prisma.staffAttendanceRecord.findFirst({
        where: {
          userId: person.id,
          scheduleId: schedule.id,
          checkType: 'CHECK_IN',
          isVerified: true,
          checkedAt: { gte: dayStart, lte: dayEnd },
        },
      });
      if (existing) continue;
      const [inH, inM] = schedule.startTime.split(':').map(Number);
      const [outH, outM] = schedule.endTime.split(':').map(Number);
      const common = {
        organizationId,
        userId: person.id,
        scheduleId: schedule.id,
        verifyMethod: 'FACE_ID' as const,
        gpsLat: schedule.locationLat,
        gpsLng: schedule.locationLng,
        distanceMeters: 0,
        isVerified: true,
        scheduleDeltaMinutes: 0,
        summaryText: 'Demo davomat',
      };
      await prisma.staffAttendanceRecord.create({
        data: { ...common, checkType: 'CHECK_IN', checkedAt: new Date(year, month, day, inH || 9, inM || 0) },
      });
      await prisma.staffAttendanceRecord.create({
        data: { ...common, checkType: 'CHECK_OUT', checkedAt: new Date(year, month, day, outH || 18, outM || 0) },
      });
    }
  }
}

const YHQ_QUESTIONS = [
  {
    topic: 'Umumiy qoidalar',
    textUz: 'Qizil chiroq yonganda haydovchi nima qilishi kerak?',
    textRu: 'Что должен делать водитель при красном сигнале светофора?',
    textEn: 'What should a driver do at a red traffic light?',
    options: ['To\'xtashi kerak', 'Sekin harakatlanishi mumkin', 'Boshqa yo\'nalishga burilishi mumkin', 'Signal berib o\'tishi mumkin'],
    correctIndex: 0,
  },
  {
    topic: 'Belgilar',
    textUz: '"To\'xtash taqiqlangan" belgisi qanday ko\'rinishda?',
    textRu: 'Как выглядит знак "Остановка запрещена"?',
    textEn: 'What does the "No stopping" sign look like?',
    options: ['Ko\'k doira', 'Qizil doira', 'Sariq uchburchak', 'Yashil kvadrat'],
    correctIndex: 1,
  },
  {
    topic: 'Tezlik',
    textUz: 'Aholi punktlarida yengil avtomobillar uchun maksimal tezlik?',
    textRu: 'Максимальная скорость легковых автомобилей в населённых пунктах?',
    textEn: 'Max speed for cars in residential areas?',
    options: ['40 km/s', '60 km/s', '70 km/s', '90 km/s'],
    correctIndex: 2,
  },
  {
    topic: 'Chorraha',
    textUz: 'Chorraxada birinchi o\'tish huquqiga ega bo\'ladi:',
    textRu: 'На перекрёстке право проезда первым имеет:',
    textEn: 'At an intersection, who has the right of way first?',
    options: ['O\'ngdan kelgan', 'Chapdan kelgan', 'Asosiy yo\'ldan kelgan', 'Tezroq kelgan'],
    correctIndex: 2,
  },
  {
    topic: 'Tibbiy yordam',
    textUz: 'YHQda birinchi tibbiy yordamda nafas olishni tiklash usuli?',
    textRu: 'Метод восстановления дыхания при первой помощи на ДТП?',
    textEn: 'First aid breathing recovery method?',
    options: ['Yuzga suv sepish', 'Sun\'iy nafas olish', 'Ko\'tarib yurish', 'Issiq choy berish'],
    correctIndex: 1,
  },
];

async function main() {
  console.log('Seeding database...');

  const UZ_REGIONS: Array<{ code: string; name: string }> = [
    { code: 'QQR', name: 'Qoraqalpog\'iston Respublikasi' },
    { code: 'AND', name: 'Andijon viloyati' },
    { code: 'BUX', name: 'Buxoro viloyati' },
    { code: 'FAR', name: 'Farg\'ona viloyati' },
    { code: 'JIZ', name: 'Jizzax viloyati' },
    { code: 'XOR', name: 'Xorazm viloyati' },
    { code: 'NAM', name: 'Namangan viloyati' },
    { code: 'NAV', name: 'Navoiy viloyati' },
    { code: 'QAS', name: 'Qashqadaryo viloyati' },
    { code: 'SAM', name: 'Samarqand viloyati' },
    { code: 'SIR', name: 'Sirdaryo viloyati' },
    { code: 'SUR', name: 'Surxondaryo viloyati' },
    { code: 'TAS', name: 'Toshkent viloyati' },
    { code: 'TSH', name: 'Toshkent shahri' },
  ];

  let region: Awaited<ReturnType<typeof prisma.region.upsert>> | null = null;
  for (const r of UZ_REGIONS) {
    const upserted = await prisma.region.upsert({
      where: { code: r.code },
      update: { name: r.name },
      create: { name: r.name, code: r.code },
    });
    if (r.code === 'TSH') region = upserted;
  }

  if (!region) {
    throw new Error('Demo region seed failed');
  }

  const district = await prisma.district.upsert({
    where: { regionId_name: { regionId: region.id, name: 'Chilonzor tumani' } },
    update: {},
    create: { regionId: region.id, name: 'Chilonzor tumani' },
  });

  const org = await prisma.organization.upsert({
    where: { slug: 'demo-maktab' },
    update: {
      name: 'SchoolHub Demo Maktab',
      email: 'info@example.com',
      regionId: region.id,
      districtId: district.id,
      lockedPermissions: [],
      defaultBaseSalary: 4_000_000,
      defaultSalaryPeriod: 'MONTH',
      positionSalaryRates: Object.fromEntries(
        Object.entries(DEMO_POSITION_SALARY).map(([position, amount]) => [position, { amount, period: 'MONTH' }]),
      ),
    },
    create: {
      name: 'SchoolHub Demo Maktab',
      slug: 'demo-maktab',
      licenseNo: 'LIC-2024-001',
      inn: '123456789',
      phone: '+998712345678',
      email: 'info@example.com',
      address: 'Toshkent sh., Chilonzor tumani',
      regionId: region.id,
      districtId: district.id,
      lockedPermissions: [],
      plan: 'PRO',
      defaultBaseSalary: 4_000_000,
      defaultSalaryPeriod: 'MONTH',
      positionSalaryRates: Object.fromEntries(
        Object.entries(DEMO_POSITION_SALARY).map(([position, amount]) => [position, { amount, period: 'MONTH' }]),
      ),
      subscriptions: { create: { plan: 'PRO', startsAt: new Date() } },
      branches: {
        create: { name: 'Asosiy filial', address: 'Chilonzor-1', phone: '+998712345678' },
      },
    },
    include: { branches: true },
  });

  const branch = org.branches[0];

  const superHash = await bcrypt.hash('admin123', 10);
  const directorHash = await bcrypt.hash('Director123!', 10);
  const staffHash = await bcrypt.hash('Staff123!', 10);
  const instructorHash = await bcrypt.hash('Driver123!', 10);
  const studentHash = await bcrypt.hash('Student123!', 10);

  const users = [
    { phone: '+998901000001', login: 'superadmin', passwordHash: superHash, firstName: 'Super', lastName: 'Admin', role: UserRole.SUPER_ADMIN, organizationId: null, position: 'Super Admin', permissions: [] },
    { phone: '+998901000002', login: 'demo-director', passwordHash: directorHash, firstName: 'Ali', lastName: 'Valiyev', role: UserRole.DIRECTOR, organizationId: org.id, branchId: branch.id, position: 'Direktor', baseSalary: demoSalary('Direktor'), salaryPeriod: 'MONTH' as const, permissions: ORG_PERMISSIONS },
    { phone: '+998901000017', login: 'demo-moderator', passwordHash: staffHash, firstName: 'Malika', lastName: 'Yusupova', role: UserRole.MODERATOR, organizationId: org.id, branchId: branch.id, position: 'Moderator', permissions: ['FLEET_MANAGE', 'VEHICLES_MANAGE', 'CRM_MANAGE', 'SCHEDULE_MANAGE', 'SCHEDULE_VIEW', 'REPORTS_VIEW', 'STUDENTS_MANAGE', 'GROUPS_MANAGE', 'CAMERAS_VIEW'] },
    { phone: '+998901000003', login: 'demo-registrar', passwordHash: staffHash, firstName: 'Dilnoza', lastName: 'Karimova', role: UserRole.REGISTRAR, organizationId: org.id, branchId: branch.id, position: 'Qabul bo‘limi', permissions: ['STUDENTS_MANAGE', 'GROUPS_MANAGE', 'CRM_MANAGE', 'SCHEDULE_MANAGE', 'SCHEDULE_VIEW'] },
    { phone: '+998901000004', login: 'demo-accountant', passwordHash: staffHash, firstName: 'Sardor', lastName: 'Rahimov', role: UserRole.ACCOUNTANT, organizationId: org.id, branchId: branch.id, position: 'Buxgalter', permissions: ['PAYMENTS_MANAGE', 'REPORTS_VIEW', 'SCHEDULE_VIEW'] },
    { phone: '+998901000005', login: 'demo-teacher', passwordHash: staffHash, firstName: 'Nodira', lastName: 'Toshmatova', role: UserRole.TEACHER, organizationId: org.id, branchId: branch.id, position: 'O‘qituvchi', permissions: ['LMS_MANAGE', 'SCHEDULE_VIEW', 'STUDENTS_MANAGE'] },
    { phone: '+998901000018', login: 'demo-class-teacher', passwordHash: staffHash, firstName: 'Aziza', lastName: 'Nazarova', role: UserRole.CLASS_TEACHER, organizationId: org.id, branchId: branch.id, position: 'Sinf rahbari', permissions: ['STUDENTS_MANAGE', 'GROUPS_MANAGE', 'SCHEDULE_MANAGE', 'SCHEDULE_VIEW'] },
    { phone: '+998901000006', login: 'demo-driver', passwordHash: instructorHash, firstName: 'Jasur', lastName: 'Mirzayev', role: UserRole.DRIVER, organizationId: org.id, branchId: branch.id, position: 'Avtobus haydovchisi', permissions: ['SCHEDULE_VIEW', 'FLEET_MANAGE'] },
    { phone: '+998901000007', login: 'demo-driver-2', passwordHash: instructorHash, firstName: 'Bobur', lastName: 'Saidov', role: UserRole.DRIVER, organizationId: org.id, branchId: branch.id, position: 'Avtobus haydovchisi', permissions: ['SCHEDULE_VIEW', 'FLEET_MANAGE'] },
    { phone: '+998901000016', login: 'demo-mechanic', passwordHash: instructorHash, firstName: 'Sardor', lastName: 'Umarov', role: UserRole.MECHANIC, organizationId: org.id, branchId: branch.id, position: 'Mexanik', permissions: ['VEHICLES_MANAGE', 'FLEET_MANAGE', 'REPORTS_VIEW', 'SCHEDULE_VIEW', 'SCHEDULE_MANAGE'] },
    { phone: '+998901000019', login: 'demo-marketolog', passwordHash: staffHash, firstName: 'Nilufar', lastName: 'Ergasheva', role: UserRole.MARKETOLOG, organizationId: org.id, branchId: branch.id, position: 'Marketolog', permissions: ['CRM_MANAGE', 'NOTIFICATIONS_SEND', 'REPORTS_VIEW', 'STUDENTS_MANAGE', 'SCHEDULE_VIEW'] },
    { phone: '+998901000020', login: 'demo-head-teacher', passwordHash: staffHash, firstName: 'Dilshod', lastName: 'Qodirov', role: UserRole.HEAD_TEACHER, organizationId: org.id, branchId: branch.id, position: 'O‘quv ishlari bo‘yicha o‘rinbosar', permissions: [] },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { phone: u.phone },
      update: {
        role: u.role,
        position: u.position,
        baseSalary: demoSalary(u.position),
        salaryPeriod: 'MONTH',
        hasCustomSalaryRate: false,
        permissions: u.permissions,
        organizationId: u.organizationId,
        branchId: u.branchId ?? undefined,
        login: (u as { login?: string }).login,
        passwordHash: (u as { passwordHash?: string }).passwordHash,
        onboardingStatus: 'APPROVED' as const,
        isActive: true,
        authAllowPassword: Boolean((u as { passwordHash?: string }).passwordHash),
        authAllowFaceId: true,
        authAllowFingerprint: false,
        faceIdEnrolled: true,
      },
      create: { ...u, baseSalary: demoSalary(u.position), salaryPeriod: 'MONTH' } as never,
    });
  }

  const teacher = await prisma.user.findUnique({ where: { phone: '+998901000005' } });
  const instructor1 = await prisma.user.findUnique({ where: { phone: '+998901000006' } });
  const instructor2 = await prisma.user.findUnique({ where: { phone: '+998901000007' } });
  const groupLeader = await prisma.user.findUnique({ where: { phone: '+998901000018' } });

  const course = await prisma.course.upsert({
    where: { id: '00000000-0000-0000-0000-000000000001' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000001',
      organizationId: org.id,
      category: 'B',
      name: 'B toifa — Yengil avtomobil',
      theoryHours: 40,
      practicalHours: 20,
      price: 2500000,
      modules: {
        create: [
          { title: 'YHQ umumiy qoidalar', orderIndex: 1, content: 'Yo\'l harakati qoidalari asoslari', durationMin: 45 },
          { title: 'Yo\'l belgilari', orderIndex: 2, content: 'Ogohlantiruvchi va taqiqlovchi belgilar', durationMin: 60 },
          { title: 'Chorraha qoidalari', orderIndex: 3, content: 'Chorrahalarda harakatlanish tartibi', durationMin: 40 },
          { title: 'Birinchi tibbiy yordam', orderIndex: 4, content: 'YHQda tibbiy yordam ko\'rsatish', durationMin: 30 },
        ],
      },
    },
    include: { modules: true },
  });

  // ── Maktab: o‘quv yili, fanlar, xonalar ──
  const now = new Date();
  const yearStart = now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1;
  const yearName = `${yearStart}–${yearStart + 1}`;
  const termDates = [
    [`${yearStart}-09-02`, `${yearStart}-11-01`],
    [`${yearStart}-11-10`, `${yearStart}-12-28`],
    [`${yearStart + 1}-01-12`, `${yearStart + 1}-03-20`],
    [`${yearStart + 1}-03-30`, `${yearStart + 1}-05-25`],
  ];
  await prisma.academicYear.updateMany({ where: { organizationId: org.id }, data: { isCurrent: false } });
  const academicYear = await prisma.academicYear.upsert({
    where: { organizationId_name: { organizationId: org.id, name: yearName } },
    update: { isCurrent: true },
    create: {
      organizationId: org.id,
      name: yearName,
      startDate: new Date(`${yearStart}-09-02`),
      endDate: new Date(`${yearStart + 1}-05-25`),
      isCurrent: true,
      terms: {
        create: termDates.map(([a, b], i) => ({ number: i + 1, name: `${i + 1}-chorak`, startDate: new Date(a), endDate: new Date(b) })),
      },
    },
  });
  const DEMO_SUBJECTS: Array<[string, string, string, number]> = [
    ['Matematika', 'Mat', '#2563eb', 5],
    ['Ona tili', 'Ona', '#16a34a', 3],
    ['Ingliz tili', 'Ing', '#db2777', 3],
    ['Fizika', 'Fiz', '#ea580c', 2],
    ['Tarix', 'Tar', '#a16207', 2],
    ['Informatika', 'Inf', '#0891b2', 2],
  ];
  const subjects = [];
  for (const [name, shortName, color] of DEMO_SUBJECTS) {
    subjects.push(await prisma.subject.upsert({
      where: { organizationId_name: { organizationId: org.id, name } },
      update: {},
      create: { organizationId: org.id, name, shortName, color },
    }));
  }
  const room = await prisma.room.upsert({
    where: { organizationId_name: { organizationId: org.id, name: '204-xona' } },
    update: {},
    create: { organizationId: org.id, branchId: branch.id, name: '204-xona', capacity: 30 },
  });
  await prisma.room.upsert({
    where: { organizationId_name: { organizationId: org.id, name: 'Fizika laboratoriyasi' } },
    update: {},
    create: { organizationId: org.id, branchId: branch.id, name: 'Fizika laboratoriyasi', capacity: 24, kind: 'LAB' },
  });

  const group = await prisma.group.upsert({
    where: { id: '00000000-0000-0000-0000-000000000010' },
    update: {
      name: '7-A',
      gradeLevel: 7,
      letter: 'A',
      category: '',
      academicYearId: academicYear.id,
      roomId: room.id,
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
      leaderId: groupLeader?.id,
      theoryTeacherId: teacher!.id,
      maxStudents: 30,
      confirmedAt: new Date(),
    },
    create: {
      id: '00000000-0000-0000-0000-000000000010',
      organizationId: org.id,
      branchId: branch.id,
      name: '7-A',
      gradeLevel: 7,
      letter: 'A',
      category: '',
      academicYearId: academicYear.id,
      roomId: room.id,
      theoryTeacherId: teacher!.id,
      leaderId: groupLeader?.id,
      maxStudents: 30,
      confirmedAt: new Date(),
      startDate: academicYear.startDate,
      endDate: academicYear.endDate,
    },
  });
  for (const [i, [, , , hours]] of DEMO_SUBJECTS.entries()) {
    await prisma.classSubject.upsert({
      where: { groupId_subjectId: { groupId: group.id, subjectId: subjects[i].id } },
      update: {},
      create: { groupId: group.id, subjectId: subjects[i].id, teacherId: i === 0 ? teacher!.id : null, hoursPerWeek: hours },
    });
  }

  // ── Qo‘ng‘iroq jadvali va 7-A haftalik jadvali ──
  const DEMO_PERIODS = [
    ['08:30', '09:15'], ['09:25', '10:10'], ['10:20', '11:05'],
    ['11:20', '12:05'], ['12:15', '13:00'], ['13:10', '13:55'],
  ];
  const periodCount = await prisma.lessonPeriod.count({ where: { organizationId: org.id } });
  if (periodCount === 0) {
    await prisma.lessonPeriod.createMany({
      data: DEMO_PERIODS.map(([startTime, endTime], idx) => ({ organizationId: org.id, number: idx + 1, startTime, endTime })),
    });
  }
  // [kun, dars, fan indeksi] — fan indeksi DEMO_SUBJECTS tartibida
  const DEMO_TIMETABLE: Array<[number, number, number]> = [
    [1, 1, 0], [1, 2, 1], [1, 3, 2], [1, 4, 4],
    [2, 1, 0], [2, 2, 3], [2, 3, 1], [2, 4, 5],
    [3, 1, 0], [3, 2, 2], [3, 3, 1], [3, 4, 3],
    [4, 1, 0], [4, 2, 4], [4, 3, 2], [4, 4, 5],
    [5, 1, 0], [5, 2, 1],
  ];
  for (const [dayOfWeek, periodNumber, si] of DEMO_TIMETABLE) {
    await prisma.timetableEntry.upsert({
      where: { groupId_dayOfWeek_periodNumber: { groupId: group.id, dayOfWeek, periodNumber } },
      update: {},
      create: {
        organizationId: org.id,
        academicYearId: academicYear.id,
        groupId: group.id,
        subjectId: subjects[si].id,
        teacherId: si === 0 ? teacher!.id : null,
        roomId: si === 3 ? null : room.id,
        dayOfWeek,
        periodNumber,
      },
    });
  }

  await prisma.vehicle.upsert({
    where: { id: '00000000-0000-0000-0000-000000000020' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000020',
      organizationId: org.id,
      branchId: branch.id,
      plateNumber: '01A123BC',
      category: 'B',
      brand: 'Chevrolet',
      model: 'Cobalt',
      year: 2022,
    },
  });

  await prisma.gpsDevice.upsert({
    where: { imei: '860123456789012' },
    update: { lastLat: 41.3194, lastLng: 61.0742, lastSeenAt: new Date() },
    create: {
      organizationId: org.id,
      vehicleId: '00000000-0000-0000-0000-000000000020',
      imei: '860123456789012',
      provider: 'Teltonika',
      lastLat: 41.3194,
      lastLng: 61.0742,
      lastSeenAt: new Date(),
    },
  });

  await prisma.trainingRoute.upsert({
    where: { id: '00000000-0000-0000-0000-000000000030' },
    update: {},
    create: {
      id: '00000000-0000-0000-0000-000000000030',
      organizationId: org.id,
      name: 'Hazorasp amaliy marshrut',
      description: 'Hazorasp tumani yo\'llari',
      waypoints: [
        { lat: 41.3194, lng: 61.0742 },
        { lat: 41.3280, lng: 61.0920 },
        { lat: 41.3120, lng: 61.1050 },
      ],
      geofenceRadius: 500,
    },
  });

  await prisma.vehicle.update({
    where: { id: '00000000-0000-0000-0000-000000000020' },
    data: {
      defaultRouteId: '00000000-0000-0000-0000-000000000030',
      assignedInstructorId: instructor1!.id,
    },
  });

  await prisma.crmLead.createMany({
    data: [
      { organizationId: org.id, firstName: 'Rustam', lastName: 'Aliyev', phone: '+998901111111', source: 'Instagram', category: 'B', status: 'LEAD', assignedToId: instructor1!.id },
      { organizationId: org.id, firstName: 'Gulnora', lastName: 'Ergasheva', phone: '+998902222222', source: 'Telegram', category: 'B', status: 'LEAD' },
    ],
    skipDuplicates: true,
  });

  await prisma.courseModule.createMany({
    data: [
      { courseId: course.id, title: 'YHQ 3D animatsiya — Chiroqlar', orderIndex: 10, contentType: 'ANIMATION_3D', videoUrl: 'https://example.com/yhq/chiroqlar-3d.mp4', durationMin: 15 },
      { courseId: course.id, title: 'DYHXX imtihon trenejyori', orderIndex: 11, contentType: 'SIMULATOR', isSimulator: true, dyhxxStandard: true, durationMin: 120 },
      { courseId: course.id, title: 'Video dars — Yo\'l belgilari', orderIndex: 12, contentType: 'VIDEO', videoUrl: 'https://example.com/yhq/belgilar.mp4', durationMin: 45 },
    ],
    skipDuplicates: true,
  });

  const studentPhones = ['+998901000010', '+998901000011', '+998901000012'];
  const studentLogins = ['demo-student-aziz', 'demo-student-malika', 'demo-student-sherzod'];
  for (let i = 0; i < studentPhones.length; i++) {
    const phone = studentPhones[i];
    await prisma.user.upsert({
      where: { phone },
      update: {
        login: studentLogins[i],
        passwordHash: studentHash,
      },
      create: {
        phone,
        login: studentLogins[i],
        passwordHash: studentHash,
        firstName: ['Aziz', 'Malika', 'Sherzod'][i],
        lastName: ['Karimov', 'Nazarova', 'Tursunov'][i],
        role: UserRole.STUDENT,
        organizationId: org.id,
        branchId: branch.id,
      },
    });

    const user = await prisma.user.findUnique({ where: { phone } });
    await prisma.student.upsert({
      where: { id: `00000000-0000-0000-0000-00000000010${i}` },
      update: { userId: user!.id },
      create: {
        id: `00000000-0000-0000-0000-00000000010${i}`,
        organizationId: org.id,
        branchId: branch.id,
        userId: user!.id,
        groupId: group.id,
        firstName: ['Aziz', 'Malika', 'Sherzod'][i],
        lastName: ['Karimov', 'Nazarova', 'Tursunov'][i],
        phone,
        category: 'B',
        status: StudentStatus.ACTIVE,
        enrolledAt: new Date(),
        totalFee: 2500000,
        paidAmount: i === 0 ? 2500000 : i === 1 ? 1250000 : 0,
      },
    });
  }

  const seedPayments: Array<{ studentId: string; amount: number; daysAgo: number }> = [
    { studentId: '00000000-0000-0000-0000-000000000100', amount: 2500000, daysAgo: 20 },
    { studentId: '00000000-0000-0000-0000-000000000101', amount: 1250000, daysAgo: 5 },
  ];
  for (const sp of seedPayments) {
    const paidAt = new Date();
    paidAt.setDate(paidAt.getDate() - sp.daysAgo);
    const existing = await prisma.payment.findFirst({
      where: {
        organizationId: org.id,
        studentId: sp.studentId,
        amount: sp.amount,
        status: 'COMPLETED',
      },
    });
    if (!existing) {
      await prisma.payment.create({
        data: {
          organizationId: org.id,
          studentId: sp.studentId,
          amount: sp.amount,
          provider: 'CASH',
          status: 'COMPLETED',
          paidAt,
          description: 'Seed — kurs to‘lovi',
        },
      });
    }
  }

  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  const tomorrowEnd = new Date(tomorrow);
  tomorrowEnd.setHours(11, 0, 0, 0);

  await prisma.schedule.create({
    data: {
      branchId: branch.id,
      groupId: group.id,
      instructorId: instructor1!.id,
      vehicleId: '00000000-0000-0000-0000-000000000020',
      lessonType: LessonType.THEORY,
      title: 'YHQ umumiy qoidalar',
      startAt: tomorrow,
      endAt: tomorrowEnd,
      location: 'Auditoriya 1',
    },
  });

  for (const q of YHQ_QUESTIONS) {
    await prisma.testQuestion.create({ data: { ...q, category: 'B' } });
  }

  for (let i = 0; i < 15; i++) {
    const base = YHQ_QUESTIONS[i % YHQ_QUESTIONS.length];
    await prisma.testQuestion.create({
      data: {
        topic: base.topic,
        textUz: `${base.textUz} (savol ${i + 6})`,
        textRu: base.textRu,
        textEn: base.textEn,
        options: base.options,
        correctIndex: base.correctIndex,
        category: 'B',
      },
    });
  }

  for (let day = 1; day <= 5; day++) {
    await prisma.staffWorkSchedule.upsert({
      where: {
        id: `00000000-0000-0000-0000-00000000005${day}`,
      },
      update: {
        locationLat: 41.3194,
        locationLng: 61.0742,
        radiusMeters: 10,
        isActive: true,
      },
      create: {
        id: `00000000-0000-0000-0000-00000000005${day}`,
        organizationId: org.id,
        userId: instructor1!.id,
        branchId: branch.id,
        dayOfWeek: day,
        startTime: '09:00',
        endTime: '18:00',
        locationName: 'Hazorasp — asosiy ofis',
        locationLat: 41.3194,
        locationLng: 61.0742,
        radiusMeters: 10,
      },
    });
  }

  await ensureDemoAttendance(org.id);

  console.log('Seed completed!');
  console.log(`Organization: ${org.name} (${org.id})`);
  console.log('Panel: superadmin / admin123 | demo-director / Director123!');
  console.log('Staff: demo-moderator|demo-registrar|demo-accountant|demo-teacher|demo-class-teacher|demo-head-teacher|demo-marketolog / Staff123!');
  console.log('Mobil o\'quvchi: demo-student-aziz / Student123!');
  console.log('Avtobus haydovchisi: demo-driver / Driver123!');
  console.log('Mexanik: demo-mechanic / Driver123!');

  const cameraUsers = await prisma.user.findMany({
    where: { role: { in: [UserRole.DIRECTOR, UserRole.MODERATOR] } },
    select: { id: true, role: true, permissions: true, organization: { select: { lockedPermissions: true } } },
  });
  for (const u of cameraUsers) {
    if (u.role === UserRole.DIRECTOR) {
      const locked = Array.isArray(u.organization?.lockedPermissions)
        ? (u.organization!.lockedPermissions as string[])
        : [];
      await prisma.user.update({
        where: { id: u.id },
        data: { permissions: ORG_PERMISSIONS.filter((p) => !locked.includes(p)) },
      });
      continue;
    }
    const perms = Array.isArray(u.permissions) ? [...(u.permissions as string[])] : [];
    if (perms.length && !perms.includes('CAMERAS_VIEW')) {
      await prisma.user.update({
        where: { id: u.id },
        data: { permissions: [...perms, 'CAMERAS_VIEW'] },
      });
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

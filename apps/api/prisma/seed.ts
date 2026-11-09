import { PrismaClient, UserRole, StudentStatus, LessonType } from '@prisma/client';
import { ORG_PERMISSIONS } from '@avtomaktab/shared';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

/** Demo lavozim stavkalari — oylik, so‘m. */
const DEMO_POSITION_SALARY: Record<string, number> = {
  Direktor: 8_000_000,
  Moderator: 5_000_000,
  Registrator: 4_000_000,
  Buxgalter: 5_500_000,
  "Nazariy o'qituvchi": 4_500_000,
  'Guruh rahbari': 4_200_000,
  Instruktor: 6_000_000,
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
    where: { slug: 'demo-avtomaktab' },
    update: {
      name: 'Avtomaktab',
      email: 'info@mcontrol.uz',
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
      name: 'Avtomaktab',
      slug: 'demo-avtomaktab',
      licenseNo: 'LIC-2024-001',
      inn: '123456789',
      phone: '+998712345678',
      email: 'info@mcontrol.uz',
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
  const instructorHash = await bcrypt.hash('Instructor123!', 10);
  const studentHash = await bcrypt.hash('Student123!', 10);

  const users = [
    { phone: '+998901000001', login: 'superadmin', passwordHash: superHash, firstName: 'Super', lastName: 'Admin', role: UserRole.SUPER_ADMIN, organizationId: null, position: 'Super Admin', permissions: [] },
    { phone: '+998901000002', login: 'demo-director', passwordHash: directorHash, firstName: 'Ali', lastName: 'Valiyev', role: UserRole.DIRECTOR, organizationId: org.id, branchId: branch.id, position: 'Direktor', baseSalary: demoSalary('Direktor'), salaryPeriod: 'MONTH' as const, permissions: ORG_PERMISSIONS },
    { phone: '+998901000017', login: 'demo-moderator', passwordHash: staffHash, firstName: 'Malika', lastName: 'Yusupova', role: UserRole.MODERATOR, organizationId: org.id, branchId: branch.id, position: 'Moderator', permissions: ['FLEET_MANAGE', 'VEHICLES_MANAGE', 'CRM_MANAGE', 'SCHEDULE_MANAGE', 'SCHEDULE_VIEW', 'REPORTS_VIEW', 'STUDENTS_MANAGE', 'GROUPS_MANAGE', 'CAMERAS_VIEW'] },
    { phone: '+998901000003', login: 'demo-registrar', passwordHash: staffHash, firstName: 'Dilnoza', lastName: 'Karimova', role: UserRole.REGISTRAR, organizationId: org.id, branchId: branch.id, position: 'Registrator', permissions: ['STUDENTS_MANAGE', 'GROUPS_MANAGE', 'CRM_MANAGE', 'SCHEDULE_MANAGE', 'SCHEDULE_VIEW'] },
    { phone: '+998901000004', login: 'demo-accountant', passwordHash: staffHash, firstName: 'Sardor', lastName: 'Rahimov', role: UserRole.ACCOUNTANT, organizationId: org.id, branchId: branch.id, position: 'Buxgalter', permissions: ['PAYMENTS_MANAGE', 'REPORTS_VIEW', 'SCHEDULE_VIEW'] },
    { phone: '+998901000005', login: 'demo-theory', passwordHash: staffHash, firstName: 'Nodira', lastName: 'Toshmatova', role: UserRole.THEORY_TEACHER, organizationId: org.id, branchId: branch.id, position: 'Nazariy o\'qituvchi', permissions: ['LMS_MANAGE', 'SCHEDULE_VIEW', 'STUDENTS_MANAGE'] },
    { phone: '+998901000018', login: 'demo-group-leader', passwordHash: staffHash, firstName: 'Aziza', lastName: 'Nazarova', role: UserRole.GROUP_LEADER, organizationId: org.id, branchId: branch.id, position: 'Guruh rahbari', permissions: ['STUDENTS_MANAGE', 'GROUPS_MANAGE', 'SCHEDULE_MANAGE', 'SCHEDULE_VIEW'] },
    { phone: '+998901000006', login: 'demo-instructor', passwordHash: instructorHash, firstName: 'Jasur', lastName: 'Mirzayev', role: UserRole.INSTRUCTOR, organizationId: org.id, branchId: branch.id, position: 'Instruktor', permissions: ['SCHEDULE_VIEW', 'FLEET_MANAGE'] },
    { phone: '+998901000007', login: 'demo-instructor-2', passwordHash: instructorHash, firstName: 'Bobur', lastName: 'Saidov', role: UserRole.INSTRUCTOR, organizationId: org.id, branchId: branch.id, position: 'Instruktor', permissions: ['SCHEDULE_VIEW', 'FLEET_MANAGE'] },
    { phone: '+998901000016', login: 'demo-mechanic', passwordHash: instructorHash, firstName: 'Sardor', lastName: 'Umarov', role: UserRole.MECHANIC, organizationId: org.id, branchId: branch.id, position: 'Mexanik', permissions: ['VEHICLES_MANAGE', 'FLEET_MANAGE', 'REPORTS_VIEW', 'SCHEDULE_VIEW', 'SCHEDULE_MANAGE'] },
    { phone: '+998901000019', login: 'demo-marketolog', passwordHash: staffHash, firstName: 'Nilufar', lastName: 'Ergasheva', role: UserRole.MARKETOLOG, organizationId: org.id, branchId: branch.id, position: 'Marketolog', permissions: ['CRM_MANAGE', 'NOTIFICATIONS_SEND', 'REPORTS_VIEW', 'STUDENTS_MANAGE', 'SCHEDULE_VIEW'] },
    { phone: '+998901000020', login: 'demo-practice-desk', passwordHash: staffHash, firstName: 'Dilshod', lastName: 'Qodirov', role: UserRole.PRACTICE_DESK, organizationId: org.id, branchId: branch.id, position: 'Poligon operatori', permissions: ['SCHEDULE_VIEW', 'SCHEDULE_MANAGE'] },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { phone: u.phone },
      update: {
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

  const group = await prisma.group.upsert({
    where: { id: '00000000-0000-0000-0000-000000000010' },
    update: {
      startDate: new Date(),
      endDate: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000),
      leaderId: groupLeader?.id,
      theoryTeacherId: teacher!.id,
    },
    create: {
      id: '00000000-0000-0000-0000-000000000010',
      organizationId: org.id,
      branchId: branch.id,
      courseId: course.id,
      name: 'B-2026-01',
      category: 'B',
      theoryTeacherId: teacher!.id,
      leaderId: groupLeader?.id,
      maxStudents: 24,
      startDate: new Date(),
      endDate: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000),
      instructors: {
        create: [
          { instructorId: instructor1!.id },
          { instructorId: instructor2!.id },
        ],
      },
    },
  });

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

  const student1 = await prisma.student.findFirst({
    where: { organizationId: org.id, phone: '+998901000010' },
  });
  if (student1 && instructor1) {
    const lessonStart = new Date();
    lessonStart.setHours(lessonStart.getHours() - 1);
    const lessonEnd = new Date();
    lessonEnd.setHours(lessonEnd.getHours() + 2);
    await prisma.lessonBooking.upsert({
      where: { id: '00000000-0000-0000-0000-000000000040' },
      update: {
        status: 'CONFIRMED',
        startAt: lessonStart,
        endAt: lessonEnd,
        vehicleId: '00000000-0000-0000-0000-000000000020',
      },
      create: {
        id: '00000000-0000-0000-0000-000000000040',
        organizationId: org.id,
        studentId: student1.id,
        instructorId: instructor1.id,
        vehicleId: '00000000-0000-0000-0000-000000000020',
        routeId: '00000000-0000-0000-0000-000000000030',
        startAt: lessonStart,
        endAt: lessonEnd,
        status: 'CONFIRMED',
      },
    });
  }

  for (const inst of [instructor1!, instructor2!]) {
    for (let d = 1; d <= 5; d++) {
      await prisma.instructorAvailability.upsert({
        where: { instructorId_dayOfWeek: { instructorId: inst.id, dayOfWeek: d } },
        update: {},
        create: {
          instructorId: inst.id,
          dayOfWeek: d,
          startTime: '09:00',
          endTime: '18:00',
          isActive: true,
        },
      });
    }
  }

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
  console.log('Staff: demo-moderator|demo-registrar|demo-accountant|demo-theory|demo-group-leader / Staff123!');
  console.log('Mobil o\'quvchi: demo-student-aziz / Student123!');
  console.log('Mobil instruktor: demo-instructor / Instructor123!');
  console.log('Mexanik: demo-mechanic / Instructor123!');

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

# SchoolHub — MControl (avtomaktab) loyihasini xususiy maktablarga moslashtirish rejasi

> Manba: `/Users/temur/Downloads/schoolhub` — `avtomaktab` reposining to‘liq nusxasi
> (commit `ebf919b`, branch `feature/ui-audit-fixes`, commit qilinmagan mobile o‘zgarishlari bilan).
> Hajm: API 35 modul (~43 000 qator TS), Prisma 68 model + 40 enum, web-admin 85 `.tsx`, mobile 116 `.dart`.

---

## 5-bosqich, 6-band: oylik to‘lov — billing (bajarildi)

Migratsiya `20261211120000_monthly_billing`. `Invoice` — o‘quvchi × oy (`period` "YYYY-MM", unikal): asosiy summa,
chegirma (+sabab), yakuniy summa, to‘langan, holat (`UNPAID`/`PARTIAL`/`PAID`/`CANCELLED`), muddat (`dueDate`).
Narx: `Group.monthlyFee` (sinf), `Student.monthlyFee` — shaxsiy (bo‘sh bo‘lsa sinf narxi). Maktab sozlamalari:
`siblingDiscountPercent` (default 0%), `invoiceDueDay` (default 10), `billingAutoGenerate` (default yoqilgan).
Aka-uka: umumiy vasiysi (`StudentGuardian`) bor faol o‘quvchilar ichida 2-farzanddan boshlab chegirma (qabul sanasi bo‘yicha).
To‘lovlar hisoblarga FIFO taqsimlanadi (eng eski oy birinchi), ortiqchasi avans bo‘lib keyingi hisobga tushadi
(`billing/invoice-allocation.util.ts`; naqd/karta, Click, Payme, Uzum, Uzum Nasiya, Paynet — callback tranzaksiyasi ichida).
`Student.totalFee`/`paidAmount` qoldirildi, lekin endi kesh: totalFee = bekor qilinmagan hisoblar yig‘indisi (qo‘lda
yozilmaydi; migratsiya eski kurs narxini 0 qildi), paidAmount = COMPLETED to‘lovlar. Qarz = totalFee − paidAmount =
to‘lanmagan hisoblar qoldig‘i — eski hisobotlar, Paynet balansi, qarzdorlar ro‘yxati o‘zgarishsiz to‘g‘ri ishlaydi.
API (`/organizations/:id/billing`): `settings` (GET/PATCH), `generate` (oy, ixtiyoriy sinf; idempotent),
`overview` (sinflar kesimi), `invoices` (sinf/oy/holat/`DEBT`/muddati o‘tgan/qidiruv), `students/:id`,
`invoices/:id` (chegirma/izoh), `invoices/:id/cancel` (to‘lov qayta taqsimlanadi), `reminders` (SMS asosiy vasiyga,
kuniga bittadan). Har 6 soatda joriy oy hisoblari avtomatik yaratiladi (advisory lock). Bo‘lib to‘lash
(`POST /payments/installments`) olib tashlandi; intizom “kechikkan to‘lov” va SMS eslatma hisoblarga o‘tdi.
Web: “To‘lovlar” → “Oylik hisoblar” (standart tab): sinf × oy jadvali, hisob yaratish, sozlamalar, qarzdorlar,
to‘lov qabul qilish, chegirma, bekor qilish; sinf formasida “Oylik to‘lov”; o‘quvchi formasida “Shaxsiy oylik to‘lov”
(eski “To‘lov summasi” o‘rniga); o‘quvchi kartasi “To‘lovlar” tabida oylik hisoblar.
Mobil: o‘quvchi va ota-ona moliya ekranlarida oylik narx, hisoblangan/to‘langan/qarz/avans va oylik hisoblar ro‘yxati;
onlayn to‘lov (qarz summasi) o‘zgarishsiz. Seed: 7-A — 2 500 000 so‘m/oy, chegirma 10%; joriy oy: Aziz to‘langan,
Malika qisman (chegirmali), Sherzod to‘lanmagan.

Qaror (soddalik uchun): penya yo‘q; yangi qabul qilingan o‘quvchiga to‘liq oy hisobi (kerak bo‘lsa chegirma/bekor);
naqd to‘lov ham FIFO — aniq oyga bog‘lanmaydi; sozlama o‘zgarishi faqat yangi hisoblarga ta’sir qiladi.
Qolgan: ota-ona ilovadan to‘lay olmaydi (faqat `/pay/s/{token}` havolasi); penya; oy o‘rtasida qabul uchun proporsional
hisob; provayder callbacklari (Click/Payme/Uzum/Paynet) real imzoli so‘rov bilan sinalmagan (faqat tip tekshiruvi);
`PaymentInstallment` jadvali bazada qoldi (ishlatilmaydi); hisob-faktura PDF; hisobotlarda oylar kesimi.

## 5-bosqich, 7-band: ota-ona kabineti (bajarildi)

Migratsiya `20261210120000_student_guardians`. `StudentGuardian` — ota-ona (`User`, rol `PARENT`) ↔ o‘quvchi,
ko‘pga-ko‘p; `relation` (ona/ota/vasiy/boshqa, enum `GuardianRelation`), `isPrimary` (asosiy vasiy — SMS shu raqamga).
Bitta ota-onaning bir nechta farzandi bo‘lishi mumkin — aka-uka chegirmasi (billing) shu bog‘lanish orqali topiladi.
API (`apps/api/src/guardians`): `/organizations/:id/students/:studentId/guardians` — ro‘yxat, qo‘shish (telefon bo‘yicha
PARENT hisobi topiladi yoki yaratiladi: login `ota-ona-XXXXXXX`, tasodifiy parol), asosiy qilish/turini o‘zgartirish,
ajratish (farzandi qolmasa hisob nofaol), `reset-password`. Ruxsat: direktor, moderator, registrator, sinf rahbari
(faqat o‘z sinfi); o‘zgartirish uchun `STUDENTS_MANAGE`. Ota-ona: `/app/parent/children`,
`/app/parent/children/:id/{attendance,grades,timetable,finance}`; `assertStudentAccess` PARENT’ga faqat o‘z farzandini ochadi.
PARENT mobil ilovaga kira oladi (`APP_ROLES`) va bildirishnomalar/push oladi (`NOTIFICATION_INBOX_ROLES`).
Davomat: dars qoldirilganda bildirishnoma o‘quvchi bilan birga barcha faol ota-onalarga ham boradi; `ABSENCE_SMS`
yoqilgan bo‘lsa SMS asosiy vasiy raqamiga (vasiy yo‘q bo‘lsa — o‘quvchining o‘ziga), kuniga bittadan ko‘p emas.
Web: o‘quvchi kartasida “Ota-onalar” bo‘limi (qo‘shish, ajratish, asosiy qilish, login/parol, yangi parol).
Mobil: PARENT uchun `ParentHomeScreen` — farzandlar almashtirgichi, davomat/qarz ko‘rsatkichlari, bugungi darslar,
davomat, baholar, dars jadvali va to‘lovlar (faqat ko‘rish); `GradesScreen`/`AttendanceScreen`/`TimetableScreen`
`apiPath` bilan qayta ishlatildi; uz/ru/en matnlar. Seed: `demo-parent / Parent123!` — 7-A dagi Aziz va Malikaning onasi.

Qolgan: ota-ona ilovadan to‘lov qila olmaydi (to‘lov endpointlari faqat STUDENT; billing bosqichida); baho qo‘yilganda
ota-onaga bildirishnoma yo‘q; ota-ona o‘zi parolni o‘zgartirish/OTP bilan kirish sinalmagan; web’da ota-onalar ro‘yxati
(alohida sahifa) va o‘quvchilar ro‘yxatida vasiy telefoni ko‘rinmaydi.

## 5-bosqich, 5-band: elektron jurnal — baholar (bajarildi)

Migratsiya `20261209120000_grades`. `LessonGrade` — darsda o‘quvchiga bitta baho (5 ballik, 2–5; turi kundalik
yoki nazorat ishi); `FinalGrade` — chorak (period 1–4) va yillik (period 0) baho, sinf × fan × o‘quv yili.
Baho davomat varag‘ida qo‘yiladi (o‘sha ruxsatlar: dars o‘qituvchisi, sinf rahbari, rahbariyat; 7 kunlik cheklov);
kelmagan yoki sababli o‘quvchiga baho qo‘yilmaydi. Chorak/yillik bahoni fan o‘qituvchisi (`ClassSubject.teacherId`)
yoki rahbariyat qo‘yadi; jadvalda dars baholarining o‘rtachasi (yillik ustunda — chorak baholari o‘rtachasi) ko‘rinadi.
API: davomat varag‘i (`grade`, `gradeKind`), sinf jurnali (`grades`, `gradeAvg`, fan filtri),
`/organizations/:id/grades/{subjects,final}`, `/grades/student/:id`, `/app/grades`.
Web: “Davomat” → “Elektron jurnal” (menyuda “Jurnal”): varaqda baho tugmalari va “Nazorat ishi” belgisi,
jurnalda baholar va o‘rtacha, “Choraklar” tabi; o‘quvchi kartasida “Baholar” tabi.
Mobil: varaqda baho tugmalari va “Nazorat ishi”; o‘quvchi uchun “Baholar” ekrani. Seed: 7-A ga ikkita baho.

Qolgan: baholar ota-onaga yuborilmaydi (ota-ona kabineti bilan); tabel PDF; hisobotlarda o‘zlashtirish (sinf/fan
bo‘yicha o‘rtacha) yo‘q; mobil ilovada xodim uchun chorak baholari ekrani yo‘q (web’da bor).

## 4-bosqich, 5-qism: avtomaktab qoldiqlarini to‘liq olib tashlash (bajarildi)

Migratsiyalar `20261208120000_remove_driving_school`, `20261208130000_drop_practice_area_alert`.

Bazadan olib tashlandi: `Course`, `CourseModule`, `LessonProgress`, `TestQuestion`, `TestAttempt` (YHQ testlari),
`ExamResult`, `Certificate` (GAI imtihoni / guvohnoma), `GroupInstructor`, `Schedule`, `Attendance` (nazariy/amaliy
darslar), `LessonReview` (instruktor baholari); enumlar `GroupKind`, `OfficialExam*`, `TransmissionType`, `FuelType`,
`DriverGenderPreference`, `LessonType`, `CertificateStatus`, `ContentType`, `GpsAlertType.PRACTICE_AREA_ENTER`.
Maydonlar: `Organization.licenseCategories/licenseCategoryPrices/practicalCreateDeadline`, `Student.category/preferred*`,
`Group.category/kind/courseId/theoryTeacherId`, `Vehicle.category`, `CrmLead.category`, `GpsAlert/StudentDisciplineEvent.scheduleId`.
Nomlar: `Vehicle.assignedInstructorId` → `assignedDriverId` (ma’lumot saqlanadi), `InstructorLiveLocation` → `StaffLiveLocation`;
avtobus sig‘imi standart 30. Hujjat turlari: `MEDICAL_083` → `BIRTH_CERTIFICATE` (metrika), `PREV_SCHOOL_REPORT` (oldingi maktab tabeli).

API: `exams`, `lms`, `courses`, qayta tayyorlash, dars eslatmalari (amaliy/nazariy), toifalar (`license-categories`),
`app/instructors` olib tashlandi. Sinf yaratilganda darhol faol (yig‘ish/tasdiqlash yo‘q); o‘qituvchi o‘quvchilarni
o‘zi dars beradigan sinflar bo‘yicha ko‘radi (`ClassSubject`). Hisobotlar maktabga: bugungi darslar (jadvaldan),
o‘quvchilar davomati, o‘qituvchilar yuklamasi (`/reports/teacher-performance`), avtobuslar GPS. Sinf rahbari
“bugun” — dars davomati asosida. Intizom: avtomatik “darsga kelmadi/kechikdi” ballari olib tashlandi (qo‘lda
ogohlantirish va to‘lov kechikishi qoladi). Reyting: faqat xodim baholari. Ommaviy pasport: o‘qituvchilar, avtobuslar.

Web: “Imtihonlar”, “Guruh yig‘ish”, “Qayta tayyorlash”, tashqi amaliy to‘lov sahifasi, sozlamalardagi “Toifalar” va
“Darslar” tablari o‘chirildi; o‘quvchilar ro‘yxati/formasi va kartasidan toifa va haydovchi afzalliklari olib tashlandi;
dashboard, hisobotlar, avtopark (→ “Avtobuslar”), xarita (poligon yo‘q) maktabga moslandi.
Mobil: imtihon/test, qayta tayyorlash, eski darslar ekranlari o‘chirildi; o‘quvchi bosh sahifasi — dars jadvalidan
7 kunlik darslar (eslatma — kunning birinchi darsi oldidan); sinf yaratish — daraja/harf/sinf rahbari; haydovchi
kartasi — avtobus holati (poligon va “mashinadagi o‘quvchilar” yo‘q); 450 dan ortiq ishlatilmaydigan tarjima kaliti tozalandi.

Qolgan: ichki kod nomlarida `instructor` so‘zi bor (masalan `/app/instructor/drive-today`, telematics javobidagi
`instructor` maydonlari) — foydalanuvchiga ko‘rinmaydi; `locations` moduli nomi; `Group` modeli nomi (sinf).

## 4-bosqich, 4-qism: dars bo‘yicha davomat (bajarildi)

Yangi modellar: `Lesson` (o‘tilgan dars — jadvaldagi darsning aniq sanadagi nusxasi: sinf × sana × N-dars,
fan/o‘qituvchi jadvaldan nusxa olinadi, ixtiyoriy mavzu) va `LessonAttendance` (keldi / kechikdi / kelmadi /
sababli + izoh). Dars birinchi marta davomat saqlanganda yaratiladi; keyin baholar ham shunga bog‘lanadi.
Belgilaydi: dars o‘qituvchisi, sinf rahbari (o‘z sinfi), direktor / o‘rinbosar / moderator. Dars boshlanmasdan
belgilab bo‘lmaydi; o‘qituvchi 7 kungacha tuzatadi, eskisini — faqat rahbariyat. Qabul bo‘limi va buxgalter — faqat ko‘radi.
Kelmagan o‘quvchiga ilovada xabar (bir yozuvga bir marta); `ABSENCE_SMS` sozlamasi yoqilsa (standart — o‘chiq,
platforma → tashkilot sozlamalari, SMS guruhi) kartadagi telefonga kuniga bitta SMS.
API: `/organizations/:id/attendance/{day,sheet,report}`, `/attendance/student/:id/{history,stats}`, `/app/attendance/*`.
Web: “Davomat” sahifasi (kun bo‘yicha darslar, varaq oynasi, oylik sinf jurnali + CSV); o‘quvchi kartasidagi
“Davomat” tabi yangi formatda. Mobil: `AttendanceScreen` (o‘qituvchi — kun bo‘yicha darslari va varaq,
o‘quvchi — 30 kunlik tarix va yillik foiz), xodim bosh sahifasi va admin hubdan; admin o‘quvchi tarixi yangilandi.
Olib tashlandi: `schedules` API moduli, web `/schedules` sahifasi, mobil admin jadvali, eski `POST /attendance`
(GPS/QR) va haydovchi/sinf rahbari ekranidagi eski davomat tugmalari, oflayn davomat navbati.

Qolgan: ota-onaga xabar — `StudentGuardian` (5-bosqich, 7-band) bilan; direktor `ABSENCE_SMS` ni o‘zi yoqa olmaydi
(platforma sozlamasi). (Eski `Schedule`/`Attendance` va `StudentLessonsScreen` 5-qismda olib tashlandi.)

## 4-bosqich, 3-qism: haftalik dars jadvali (bajarildi)

Yangi modellar: `LessonPeriod` (qo‘ng‘iroq vaqtlari) va `TimetableEntry` (kun 1–6 × dars × sinf → fan,
o‘qituvchi, xona). Sinf, o‘qituvchi va xona bir vaqtda ikki joyda bo‘lolmaydi — servis tushunarli xabar
beradi, bazada unikal indekslar ham bor. Dars faqat sinf fanlaridan qo‘yiladi; o‘qituvchi va xona
standart holda sinf fani / sinf xonasidan olinadi. Sinfdan fan olib tashlansa, uning jadvaldagi darslari ham o‘chadi.
API: `/lesson-periods`, `/timetable` (sinf/o‘qituvchi/xona bo‘yicha), `/timetable/today` (TV), `/app/timetable` (mobil).
Web: “Dars jadvali” sahifasi (katakli jadval, qo‘ng‘iroqlar oynasi, fan bo‘yicha reja/jadval soatlari).
TV kiosk `/jadval` — bugungi darslar (sinf × dars, joriy dars ajratilgan, sahifalar avtomatik almashadi).
Mobil: “Dars jadvali” ekrani (o‘quvchi — sinfi, o‘qituvchi/sinf rahbari/o‘rinbosar — o‘z darslari).

Qolgan: eski `/schedules` sahifasi va mobil admin jadvali (amaliy darslar qoldig‘i) hali kodda —
davomat qismi (4.4) bilan birga olib tashlanadi; mobil ilovada admin uchun sinf bo‘yicha jadval yo‘q.

## 4-bosqich, 2-qism: sinflar va fanlar (bajarildi)

Yangi modellar: `AcademicYear` + `Term` (choraklar; berilmasa yil 4 ta teng chorakka bo‘linadi),
`Subject`, `Room` (`RoomKind`), `ClassSubject` (sinf × fan × o‘qituvchi × haftalik soat).
`Group` = sinf: `gradeLevel` (1–11), `letter`, `academicYearId`, `roomId`; nomi avtomatik “7-A”;
bitta o‘quv yilida takroriy faol sinf rad etiladi; maktab sinfi darhol faol (yig‘ish/tasdiqlash shart emas).
Sinf hajmi chegarasi 40. API: `academics` moduli (`/academic-years`, `/subjects`, `/rooms`,
`/groups/:id/subjects`, `/teaching-staff`); boshqaruv — direktor, o‘rinbosar, moderator.
Web: “O‘quv jarayoni” sahifasi, “Sinflar” sahifasi (yaratish, tahrir, fanlar oynasi);
menyudan “Guruh yig‘ish” va “Qayta tayyorlash” olib tashlandi (sahifalar hali kodda).
Matnlar: “guruh” → “sinf” (web, API, mobil uz/ru/en). Demo: 2026–2027 yil, 6 fan, 2 xona, 7-A.

Qolgan: mobil sinf yaratish formasida daraja/harf/xona maydonlari yo‘q (nom bilan yaratadi);
`Course`/`CourseModule` (eski nazariy kurs, LMS testlari) hali joyida — baholash/LMS qismida.

## 4-bosqich, 1-qism: rollar (bajarildi)

Qarorlar: to‘lov **faqat oylik**; aka-uka chegirmasi — maktab sozlamasida foiz (standart 0%);
baholash — **5 ballik**.

Rollar: `THEORY_TEACHER`→`TEACHER` (O‘qituvchi), `GROUP_LEADER`→`CLASS_TEACHER` (Sinf rahbari),
`INSTRUCTOR`→`DRIVER` (Avtobus haydovchisi), `PRACTICE_DESK` olib tashlandi (mavjudlari → `MODERATOR`),
yangi `HEAD_TEACHER` (O‘quv ishlari bo‘yicha o‘rinbosar). `REGISTRAR` = “Qabul bo‘limi”.
`WALK_IN_MANAGE` huquqi olib tashlandi. Haydovchida o‘quvchi/guruh huquqi yo‘q (faqat jadval + GPS).
Migratsiya `20261204120000_school_roles` qiymatlarni qayta nomlaydi — mavjud xodimlarning roli saqlanadi.

## 3-bosqich holati (bajarildi)

Eski 7 ta migratsiya, `migrations_archive/` (53 ta) va `upgrade-existing-db.mjs` olib tashlandi.
Endi bitta `00000000000000_baseline` (60 jadval) — toza bazada `migrate deploy` + seed tekshirildi,
sxema bilan farq yo‘q. `db push` skriptlari o‘rniga `db:deploy`; deploy faqat `prisma migrate deploy`.
Poligon qoldig‘i `GpsDevice.lastInsidePracticeAreaId` ham olib tashlandi.

## 2-bosqich holati (bajarildi)

Brend: **SchoolHub**. Paketlar `@schoolhub/*`, mobil `schoolhub_mobile`, ilova nomi “SchoolHub”
(Android/iOS/macOS), kamera agenti `schoolhub_camera_agent` / `SchoolHubCameraAgent.exe`, push kanallari
`schoolhub_*`, web/mobil brend, privacy sahifasi (brend va “автошкола” so‘zlari), login/dashboard/passport
matnlari, demo tashkilot `demo-maktab`.

Ochiq qolganlar:
- **Domen sotib olinmagan.** Web `lib/brand.ts` da `schoolhub.uz` yozilgan (faqat ko‘rinadigan matn);
  mobil API `schoolhub.invalid` da — domen olingach `app_brand.dart` dagi bitta qator o‘zgaradi.
- **Logo** hali eski (`apps/mobile/assets/brand/*`, `apps/web-admin/public/brand/*`, ilova ikonkalari).
- Privacy siyosati — yuridik matn: yangi yuridik shaxs va aloqa manzili bilan tekshirilishi kerak.
- Funksional atamalar (“haydovchilik toifalari”, instruktor, amaliy dars) 4-bosqichda.

## 1-bosqich holati (bajarildi)

**Qaror o‘zgardi:** GPS / telematika, avtopark, yoqilg‘i va mexanik **qoladi** — xususiy maktablarda
o‘quvchilarni olib borib-olib keladigan avtobuslar uchun. `TrainingRoute` ham qoladi (keyin avtobus
marshrutiga aylanadi).

O‘chirildi: `walk-ins`, `bookings`, `integration` (e-avtotalim) modullari; `PracticalWalkIn`,
`LessonBooking`, `InstructorAvailability`, `IntegrationSync`, `PracticeArea`, `PracticalVisit`,
`PracticalLessonMetric`, `StudentLiveLocation` modellari va 5 enum; o‘quvchi telefon joylashuvi va
instruktor “live lesson”; web poligon/yo‘nalish panellari va o‘quvchi kartasidagi “Amaliy” tab;
mobil 8 ekran + o‘quvchi GPS servisi.

4-bosqichda qayta yoziladi (hozir amaliy qismi o‘chirilgan, nazariy qismi ishlaydi): web `schedules`,
`jadval` (TV kiosk), mobil `admin_schedules_screen`, `staff_main_tab` (instruktor bloki),
`student_lessons_screen`; hisobotlar/dashboarddagi poligon ko‘rsatkichlari (hozir 0). Rollar
(`INSTRUCTOR`, `PRACTICE_DESK`, `WALK_IN_MANAGE`) va imtihonlar ham 4-bosqichda.

---

## 0. Ishni boshlashdan OLDIN (xavfsizlik — majburiy)

Bu nusxa hali ham **ishlab turgan MControl** ga bog‘langan. Shularni birinchi navbatda uzish kerak,
aks holda maktab loyihasidagi bitta buyruq avtomaktab mijozlarini buzadi.

| # | Xavf | Hozirgi holat | Nima qilish kerak |
|---|------|---------------|-------------------|
| 1 | Git remote | `origin = github.com/Temur8080/avtomaktab.git` | Yangi repo (`schoolhub`) ochish, `git remote set-url origin …`. Tarixni saqlash yoki `git init` dan boshlashni tanlash |
| 2 | Deploy skripti | `infra/deploy/deploy.py` → `189.74.96.25:/opt/mcontrol` ni **o‘chirib, almashtiradi** | Host/papka/domen/DB nomini o‘zgartirmaguncha ishga tushirmaslik. Yangi server yoki alohida papka + alohida PM2 nomlari |
| 3 | DB | Postgres user/db `mcontrol` / `avtomaktab`, parol `bootstrap.sh` da ochiq yozilgan | Yangi DB nomi (`schoolhub`), parol `.env` dan, skriptdan olib tashlash |
| 4 | Mobil ilova ID | `uz.mcontrol.mobile` (Android + iOS) | `uz.schoolhub.app` — aks holda Store’da MControl ilovasini ustidan yozib yuboradi |
| 5 | Kamera agent / WireGuard | `10.66.0.x`, hub `10.66.0.1`, `mcontrol.uz/api/v1` | Kameralar qoldirilsa — alohida WG tarmoq (`10.67.0.0/24`) va yangi API URL |
| 6 | Commit qilinmagan o‘zgarishlar | `apps/mobile/*` (24 fayl) avtomaktabdan ko‘chib kelgan | Yangi repoga birinchi commit sifatida qo‘shish yoki tashlab yuborish |
| 7 | `.env` | `E_AVTOTALIM_MOCK`, `OTP_MOCK_CODE` va h.k. | Yangi `.env.example` |

---

## 1. Umumiy xulosa: nima qoladi, nima ketadi

Platformaning **~55–60 %** i maktab uchun ham to‘g‘ridan-to‘g‘ri foydali (auth, rollar/huquqlar,
filiallar, o‘quvchilar, to‘lovlar va 6 ta to‘lov provayderi, shartnoma, CRM, xodimlar davomati,
ish haqi, xarajatlar, kameralar, bildirishnomalar, Telegram, hisobotlar, platforma/SaaS boshqaruvi).

**~30 %** i faqat avtomaktabga xos (avtopark, GPS/telematika, yoqilg‘i, amaliy darslar, poligon,
instruktor/mexanik, GAI imtihonlari, e-avtotalim) — **to‘liq olib tashlanadi**.

**~10–15 %** i moslashtiriladi (guruh → sinf, kurs → fan, jadval → dars jadvali, imtihon → baholash).

Maktab uchun eng muhim, lekin hozir **yo‘q** narsalar: **fanlar, o‘quv yili/chorak, baholar jurnali,
uy vazifasi, oylik to‘lov (abonement), ota-ona kabineti (bir nechta farzand)**.

---

## 2. OLIB TASHLANADIGAN bo‘limlar

### 2.1 API modullari (`apps/api/src`)

| Modul | Qator | Nima qiladi | Qaror |
|-------|------:|-------------|-------|
| `telematics` | 4085 | GPS qurilmalar, trek, geofence alertlar, realtime | **O‘chirish** |
| `bookings` | 3497 | Amaliy darsga instruktor + mashina band qilish | **O‘chirish** |
| `locations` | 1583 | O‘quvchi/instruktor jonli lokatsiyasi, “live lesson”, guruh rahbari kuzatuvi | **O‘chirish** (kerak bo‘lsa keyin “maktab avtobusi” sifatida qayta yoziladi) |
| `walk-ins` | 1246 | Poligonda tashqi amaliy (soatbay/aylana to‘lov) | **O‘chirish** |
| `vehicles` | 1032 | Avtopark, ta’mir, texnik ko‘rik | **O‘chirish** |
| `fuel-prepaid` | 372 | Oldindan to‘langan yoqilg‘i | **O‘chirish** |
| `integration` | 183 | e-avtotalim (GAI) sinxronizatsiya | **O‘chirish** (o‘rniga keyinchalik e-maktab/EduPlatform integratsiyasi) |
| `exams` | 934 | GAI rasmiy imtihonlari (nazariy/amaliy), protokol | **Qayta yozish** → `assessments` (nazorat ishlari, chorak/yillik baho) |

`app.module.ts` dan importlarini, `notifications` dagi `GPS_ALERT`, `reports` dagi avtopark/yoqilg‘i
hisobotlarini, `expenses` dagi `FUEL`/`MAINTENANCE` bog‘lanishlarini ham tozalash kerak.

### 2.2 Prisma modellari (68 dan ~22 tasi ketadi)

**To‘liq o‘chiriladi:**
`Vehicle`, `VehicleEvent`, `VehicleServiceRecord`, `GpsDevice`, `GpsTrackPoint`, `GpsAlert`,
`InstructorLiveLocation`, `StudentLiveLocation`, `FuelLocation`, `FuelPrepaidLot`, `PracticeArea`,
`TrainingRoute`, `PracticalLessonMetric`, `PracticalVisit`, `PracticalWalkIn`, `LessonBooking`,
`InstructorAvailability`, `GroupInstructor`, `IntegrationSync`, `Certificate` (GAI guvohnomasi),
`StaffMonitoringSettings` / `StaffDailyActivity` (agar faqat GPS uchun ishlatilsa — tekshirish).

**O‘chiriladigan enumlar:** `TransmissionType`, `FuelType`, `DriverGenderPreference`,
`VehicleStatus`, `VehicleServiceKind`, `VehicleEventType`, `GpsAlertType`, `BookingStatus`,
`PracticalWalkInStatus`, `WalkInPaymentMethod`, `WalkInBillingMode`, `OfficialExamType`,
`OfficialExamStatus`, `CertificateStatus`.

**Maydonlar (model qoladi, maydon ketadi):**
- `Student`: `category`, `preferredTransmission`, `preferredFuelType`, `preferredDriverGender`, `lessonBookings`, `liveLocation`, `certificates`
- `Organization`: `licenseCategories`, `licenseCategoryPrices`, `walkInPracticalHourlyPrices`, `walkInPracticalLapPrices`, `practicalCreateDeadline` va barcha avtopark/GPS relationlari
- `Group`: `category`, `kind` (`RETRAINING`), `instructors`
- `Course`: `category`, `theoryHours`, `practicalHours`
- `Schedule`: `vehicleId`, `instructorId`→`teacherId`, `route`, `routeId`, `practiceAreaId`, `bookingStatus`, `gpsAlerts`, `practicalVisits`, `practicalWalkIn`, `practicalLessonMetric`
- `Payment`: `walkInId`
- `Attendance`: `gpsLat`, `gpsLng`
- Enum `LessonType` (`THEORY`/`PRACTICAL`) — o‘chiriladi, o‘rniga `subjectId`
- Enum `ExpenseCategory`: `FUEL`, `MAINTENANCE` → `FOOD`, `SUPPLIES`, `EVENTS`, `SALARY_EXTRA`
- Enum `DocumentType`: `MEDICAL_083` ketadi; `BIRTH_CERTIFICATE` (metrika), `PREV_SCHOOL_REPORT` (oldingi maktab tabeli) qo‘shiladi; `MEDICAL_086` qoladi

### 2.3 Rollar (`UserRole`)

| Hozir | Qaror |
|-------|-------|
| `INSTRUCTOR` | **O‘chirish** |
| `MECHANIC` | **O‘chirish** |
| `PRACTICE_DESK` (poligon) | **O‘chirish** |
| `THEORY_TEACHER` | → **`TEACHER`** (fan o‘qituvchisi) |
| `GROUP_LEADER` | → **`CLASS_TEACHER`** (sinf rahbari) |
| `REGISTRAR` | → qabul bo‘limi (nomi qoladi yoki `ADMISSIONS`) |
| `DIRECTOR`, `ACCOUNTANT`, `MARKETOLOG`, `MODERATOR`, `SUPPORT`, `SUPER_ADMIN`, `STUDENT`, `PARENT` | Qoladi |
| — | **Yangi:** `HEAD_TEACHER` (o‘quv ishlari bo‘yicha direktor o‘rinbosari / zavuch), ixtiyoriy `PSYCHOLOGIST`, `NURSE` |

Huquqlar (`packages/shared`): `WALK_IN_MANAGE`, `FLEET_MANAGE`, `VEHICLES_MANAGE` — o‘chiriladi;
`LMS_MANAGE` → `HOMEWORK_MANAGE`; yangi: `SUBJECTS_MANAGE`, `GRADES_MANAGE`, `GRADES_VIEW`, `ACADEMIC_YEAR_MANAGE`.

### 2.4 Web-admin sahifalari (`apps/web-admin/src/app/(admin)`)

| Sahifa | Qaror |
|--------|-------|
| `avtopark`, `fleet` | **O‘chirish** |
| `retraining` (Qayta tayyorlash) | **O‘chirish** |
| `group-intake` (Guruh yig‘ish) | → **Qabul / sinflarga taqsimlash** |
| `groups` | → **Sinflar** |
| `exams` | → **Baholash / nazorat ishlari** |
| `[slug]`, `pay`, `jadval` (TV kiosk) | Qoladi — kiosk “bugungi dars jadvali” sifatida juda mos |
| qolganlari | Qoladi, matnlar moslashtiriladi |

Sidebar (`components/AdminClientShell.tsx`): “Kuzatuv” guruhidan `Xarita`, `Avtopark` ketadi;
“O‘quv jarayoni” guruhi qayta tuziladi (2.5 ga qarang).

### 2.5 Mobil ekranlar (`apps/mobile/lib/screens`)

**O‘chiriladi (≈15 ekran):** `fleet_alerts_screen`, `fleet_fuel_screen`, `fleet_map_screen`,
`fleet_tab_shell`, `mechanic_departure_screen`, `mechanic_fleet_manage_screen`,
`mechanic_practical_screen`, `mechanic_work_hub`, `instructor_live_lesson_screen`,
`lesson_booking_screen`, `group_leader_tracking_screen`, `group_leader_swap_screen`,
`admin/admin_walk_ins_tab`, `admin/admin_fleet_admin_screen`, `admin/admin_retraining_screen`.

**Moslashtiriladi:** `student_test_exam_screen` (GAI test → onlayn test/uy vazifasi),
`student_lessons_screen` (→ dars jadvali + baholar), `student_standing_screen` (→ reyting/davomat),
`admin_exams_screen` (→ baholash).

### 2.6 Infra va boshqalar

- `infra/agent-pc` — kamera kerak bo‘lsa qoladi (nomlar, WG tarmoq, API URL o‘zgaradi). Jadval kiosk ham qoladi.
- `apps/camera-agent` — qoladi (maktablarda kamera talabi yuqori), brendi o‘zgaradi.
- `.cursor/skills/mcontrol-agent-pc` — nomini o‘zgartirish.
- `prisma/migrations_archive` va eski migratsiyalar — **yangi bitta baseline** bilan almashtiriladi (prod ma’lumoti yo‘q, tarix kerak emas).
- `seed.ts` — avtomaktab demo ma’lumotlari o‘rniga maktab demo (sinflar, fanlar, o‘qituvchilar).

---

## 3. NOM VA BREND o‘zgarishi

Brend nomi tanlanmagan — quyida `SchoolHub` / `schoolhub.uz` deb yozilgan (bo‘sh: `schoolhub.uz`, `schoolly.uz`, `schooldesk.uz`, `maktably.uz`).

| Joy | Hozir | Yangi |
|-----|-------|-------|
| Root `package.json` | `avtomaktab`, “driving school…” | `schoolhub`, “Private school management platform” |
| Workspace paketlar | `@schoolhub/api`, `@schoolhub/web-admin`, `@schoolhub/shared`, `@schoolhub/camera-agent` | `@schoolhub/*` (barcha importlar — ~127 fayl) |
| Mobile `pubspec.yaml` | `avtomaktab_mobile` | `schoolhub_mobile` (barcha `package:` importlari) |
| Mobile ID | `uz.mcontrol.mobile` | `uz.schoolhub.app` (Android `build.gradle.kts`, iOS `pbxproj`, Firebase `google-services.json` / `GoogleService-Info.plist` — **yangi Firebase loyiha**) |
| `app_brand.dart` | `MControl`, “Haydovchilik maktabi”, `mcontrol.uz` | `SchoolHub`, “Xususiy maktab boshqaruvi”, yangi domen |
| Logo / ikonka | `assets/brand/*`, `web-admin/src/app/icon.png` | Yangi logo |
| l10n (uz/ru/en) | “avtomaktab”, “instruktor”, “haydovchi”, “avtomobil”, “poligon” (≈100 fayl) | Maktab terminlari |
| API | `main.ts` CORS/Swagger nomi, `public-org` domen | Yangi domen |
| Deploy | `/opt/mcontrol`, `mcontrol-api`/`mcontrol-web` PM2, `nginx-mcontrol.conf`, `mcontrol.uz` | `/opt/schoolhub`, `schoolhub-api`/`schoolhub-web`, `nginx-schoolhub.conf` |
| DB | `avtomaktab` / `mcontrol` | `schoolhub` |
| Privacy sahifa | MControl | Yangi brend, yangi yuridik shaxs |
| README | Avtomaktab | Yangi README |

**Atamalar lug‘ati (UI matnlari uchun):**

| Avtomaktab | Maktab |
|------------|--------|
| Guruh | Sinf (masalan 5-“A”) |
| Kurs / toifa (B, C…) | Fan / sinf darajasi (1–11) |
| Nazariy o‘qituvchi | O‘qituvchi |
| Guruh rahbari | Sinf rahbari |
| Amaliy / nazariy dars | Dars (fan bo‘yicha) |
| GAI imtihoni | Nazorat ishi / chorak / yillik baho |
| Guvohnoma | Tabel / attestat (ichki) |
| Kurs narxi (bir martalik) | Oylik to‘lov (abonement) |
| Intizom (o‘quvchi) | Xulq-atvor |

---

## 4. MOSLASHTIRILADIGAN bo‘limlar

| Bo‘lim | Hozir | Maktab uchun o‘zgarish |
|--------|-------|------------------------|
| **Guruhlar → Sinflar** | `Group` (toifa, instruktorlar, max o‘quvchi) | `ClassRoom`/`Grade`: `gradeLevel` (1–11), `letter` (A/B), `academicYearId`, `classTeacherId`, `roomId`. Yil oxirida “keyingi sinfga o‘tkazish” |
| **Kurslar → Fanlar** | `Course` + `CourseModule` (nazariy/amaliy soat) | `Subject` (matematika, ingliz tili…) + `ClassSubject` (sinf × fan × o‘qituvchi × haftalik soat) |
| **Jadval** | `Schedule` — bitta voqea (start/end), mashina, marshrut | Haftalik takrorlanuvchi **dars jadvali**: kun × para × fan × o‘qituvchi × xona; ziddiyat tekshiruvi (o‘qituvchi/xona band). Qo‘ng‘iroq jadvali (para vaqtlari) sozlamada |
| **Davomat** | Dars bo‘yicha, GPS bilan | Har bir para bo‘yicha (kelmadi / kechikdi / sababli). Kelmaganda ota-onaga avtomatik SMS/Telegram/push |
| **To‘lovlar** | `Student.totalFee` / `paidAmount` (bir martalik), bo‘lib to‘lash | **Oylik hisob (invoice)**: har oy avtomatik hisob, aka-uka chegirmasi, imtiyoz, qarzdorlik, penya. Mavjud Click/Payme/Uzum/Paynet integratsiyalari qoladi |
| **Shartnoma** | Avtomaktab shartnoma shabloni | Maktab shartnomasi (ota-ona bilan, o‘quv yili uchun); imzolash oqimi qoladi |
| **CRM** | Arizalar (lead) | Qabul arizalari: sinov darsi, suhbat/test, navbat (waitlist) |
| **Imtihonlar → Baholash** | GAI natijasi, protokol | Nazorat ishi, chorak va yillik baho, tabel PDF |
| **LMS / testlar** | GAI test savollari | Onlayn test + uy vazifasi biriktirish |
| **Intizom** | Kechikish, to‘lov kechikishi, chetlatish | Xulq-atvor yozuvlari, ogohlantirish, ota-onaga xabar |
| **Reyting** | Instruktor reytingi | O‘qituvchi reytingi (ota-ona/o‘quvchi baholaydi) |
| **Ota-ona (`PARENT`)** | Rol bor, kam ishlatiladi | Bitta ota-ona → bir nechta farzand; baho, davomat, to‘lov, xabarlar bitta ilovada |
| **Hisobotlar** | Avtopark, yoqilg‘i, amaliy | Sinf/fan bo‘yicha o‘zlashtirish, davomat %, qarzdorlar, o‘qituvchi yuklamasi |
| **Kamera xonalari** | `CameraRoom` (guruhga bog‘langan) | Sinf xonalari — `Room` modeli bilan birlashtirish |
| **Telegram bot** | Org sozlamasida token bor | Ota-onalar uchun asosiy kanal (baho, davomat, to‘lov eslatmasi) |

---

## 5. YANGI QO‘SHILADIGAN bo‘limlar

### Birinchi navbat (MVP — busiz maktab ishlatmaydi)
1. **O‘quv yili va choraklar** — `AcademicYear`, `Term` (chorak/semestr), ta’til kunlari, bayramlar.
2. **Fanlar va o‘quv rejasi** — `Subject`, `ClassSubject` (haftalik soat, o‘qituvchi).
3. **Xonalar** — `Room` (sig‘im, turi: sinf/laboratoriya/sport zal).
4. **Dars jadvali** — haftalik, ziddiyat tekshiruvi, TV kiosk (`/jadval`) uchun.
5. **Elektron jurnal (baholar)** — `Grade` (o‘quvchi × dars × baho, 5 ballik; tur: kundalik/nazorat/chorak), o‘qituvchi mobil ilovada qo‘yadi.
6. **Oylik to‘lov (billing)** — `Invoice` / `InvoiceLine` (oylik, chegirmalar, qarz), avtomatik eslatma.
7. **Ota-ona kabineti** — `StudentGuardian` (ko‘p-ko‘pga bog‘lanish), mobil va Telegram.

### Ikkinchi navbat
8. **Uy vazifasi** — `Homework`, `HomeworkSubmission` (fayl/rasm yuklash, baholash).
9. **Tabel va hujjatlar** — chorak tabeli PDF, ma’lumotnoma, attestat (ichki).
10. **E’lonlar va xabarlar** — sinfga / maktabga / ota-onalarga.
11. **Qabul jarayoni** — ariza → sinov testi → suhbat → shartnoma → sinfga taqsimlash.
12. **To‘garaklar** (qo‘shimcha mashg‘ulotlar) — alohida to‘lov bilan.

### Keyinroq (ixtiyoriy)
13. Oshxona / ovqatlanish hisobi.
14. Maktab transporti (o‘chirilgan GPS o‘rniga — sodda “avtobus marshruti”).
15. Kutubxona.
16. Tibbiyot kabineti (emlash, tibbiy ma’lumotnoma).
17. Davlat tizimlariga integratsiya (EduPlatform / e-maktab) — `integration` moduli o‘rniga.

---

## 6. Bajarish tartibi (bosqichlar)

| Bosqich | Ish | Natija |
|---------|-----|--------|
| **0. Ajratish** | 0-bo‘limdagi 7 band: yangi repo, deploy/DB/mobile ID/WG ni uzish | Nusxa MControl ga hech qanday ta’sir qila olmaydi |
| **1. Tozalash** | 2-bo‘lim: modullar, modellar, rollar, sahifalar, ekranlarni o‘chirish; `tsc`/`flutter analyze` toza bo‘lguncha bog‘lanishlarni tuzatish | Kichikroq, kompilyatsiya bo‘ladigan loyiha |
| **2. Qayta nomlash** | 3-bo‘lim: paketlar, brend, l10n, infra nomlari | “SchoolHub” sifatida ishga tushadi |
| **3. Yangi baseline migratsiya** | Eski migratsiyalarni olib tashlab, toza sxemadan bitta baseline; yangi seed | Bo‘sh, toza DB |
| **4. Moslashtirish** | 4-bo‘lim: sinf, fan, jadval, davomat, to‘lov (oylik), CRM, ota-ona | Maktab asosiy jarayonlari ishlaydi |
| **5. MVP qo‘shimchalar** | 5-bo‘lim 1–7 | Birinchi maktabga berish mumkin |
| **6. Deploy** | Yangi server yoki alohida papka, domen, SSL, yangi Firebase, Store’ga yangi ilova | Pilot maktab |
| **7. Ikkinchi navbat** | 5-bo‘lim 8–12 | To‘liq mahsulot |

Har bosqich alohida branch + PR; 1- va 2-bosqichni aralashtirmaslik (diff o‘qilishi uchun).

---

## 7. Siz hal qilishingiz kerak bo‘lgan savollar

1. **Brend va domen:** `schoolhub.uz`, `schoolly.uz`, `maktably.uz` yoki boshqa?
2. **To‘lov modeli:** faqat oylik abonementmi, yoki yillik/choraklik ham kerakmi? Aka-uka chegirmasi qanday?
3. **Baholash tizimi:** 5 ballikmi, 100 ballikmi yoki ikkalasi ham (xalqaro dasturli maktablar)?
4. **Kamera va agent PC:** maktablarda ham kerakmi (hozirgi tizim tayyor, faqat brend va tarmoq o‘zgaradi)?
5. **Mobil ilova:** bitta ilova (xodim + o‘quvchi + ota-ona) qoladimi, yoki ota-onalar uchun alohida ilova?
6. **Server:** MControl bilan bir VPS da (alohida papka, port, DB) yoki alohida server?
7. **Git tarixi:** avtomaktab tarixini saqlab qolamizmi yoki toza `git init`?
8. **Xodimlar davomati / ish haqi** (Face ID terminal, soatbay stavka) maktablarda ham kerakmi? (Tavsiya: ha — ayni o‘zi ishlaydi.)

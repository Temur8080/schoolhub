# Aralash (birlashtirilgan) sinflar — tahlil va reja

> Muammo (G‘ayrat school): 5-sinf darsida 6- va 7-sinf o‘quvchilari ham birga o‘qiydi.
> Xususiy maktablarda o‘quvchi soni kam bo‘lgani uchun bir nechta sinf bitta o‘qituvchi bilan, bitta xonada
> dars o‘tishi odatiy holat. Hozirgi tizim buni umuman ifodalay olmaydi.

## 1. Hozirgi holat — nima uchun ishlamaydi

Tizimning butun “o‘quv” qismi **“bitta dars = bitta sinf”** degan farazga qurilgan:

| Joy | Cheklov | Oqibat |
|---|---|---|
| `Student.groupId` ([schema.prisma:519](../apps/api/prisma/schema.prisma#L519)) | O‘quvchi faqat bitta sinfda | Normal — o‘quvchining rasmiy sinfi bitta bo‘lishi kerak, buni o‘zgartirmaymiz |
| `TimetableEntry` `@@unique([academicYearId, dayOfWeek, periodNumber, teacherId])` ([:1583](../apps/api/prisma/schema.prisma#L1583)) | O‘qituvchi bir vaqtda faqat bitta sinfda | 5-, 6-, 7-sinfga bir vaqtda bir o‘qituvchini qo‘yib **bo‘lmaydi** — “… «5-A» sinfida dars beradi” xatosi |
| `TimetableEntry` `@@unique([..., roomId])` ([:1585](../apps/api/prisma/schema.prisma#L1585)) | Xona bir vaqtda bitta sinfga | Uch sinfni bitta xonaga qo‘yib bo‘lmaydi |
| `TimetableService.assertFree` ([timetable.service.ts:142](../apps/api/src/timetable/timetable.service.ts#L142)) | Xuddi shu tekshiruv kodda | — |
| `Lesson` `@@unique([groupId, date, periodNumber])`, `Lesson.groupId` ([:1618](../apps/api/prisma/schema.prisma#L1618)) | O‘tilgan dars bitta sinfga tegishli | Dars mavzusi, davomat, baho — sinflar bo‘yicha bo‘linib ketadi |
| `AttendanceService.sheetStudents(groupId)` ([attendance.service.ts:308](../apps/api/src/attendance/attendance.service.ts#L308)) | Davomat ro‘yxati = bitta sinf o‘quvchilari | O‘qituvchi 3 ta alohida varaq to‘ldirishi kerak (agar jadvalga qo‘ya olsa ham) |
| `GradesService` ([grades.service.ts:140](../apps/api/src/grades/grades.service.ts#L140)) | Baho faqat shu sinf o‘quvchisiga | Birlashgan darsdagi boshqa sinf o‘quvchisiga baho qo‘yib bo‘lmaydi |
| `ClassroomLessonRule.groupId/expectedStudents` (kamera AI) | Bir qoidada bitta sinf, kutilgan son qo‘lda | Xonada 5+6+7 o‘quvchilar ko‘rinsa — “begona o‘quvchi”/noto‘g‘ri `low_attendance` |
| `TimetableService.mine` / `classWeek` ([:303](../apps/api/src/timetable/timetable.service.ts#L303)) | O‘quvchi jadvali `groupId` bo‘yicha | Agar birlashgan dars faqat 5-sinfga yozilsa, 6–7-sinf o‘quvchilari jadvalida u ko‘rinmaydi |
| TV taxta, hisobotlar (`reports.service.ts` — `l.group.name`) | Bitta sinf nomi | “5-A, 6-A, 7-A” deb ko‘rsatilmaydi, o‘qituvchi yuklamasi 3 marta sanaladi |

Hozir maktablar buni aylanib o‘tishga majbur: o‘quvchini “5-sinf”ga ko‘chirib qo‘yish (rasmiy sinfi, to‘lovi,
hisobotlari buziladi) yoki jadvalda o‘qituvchini bo‘sh qoldirish (davomatni hech kim belgilay olmaydi). Ikkisi ham
noto‘g‘ri ma’lumot beradi — “aralashib qolish” shundan.

Eng xavflisi — **o‘quvchi ikki joyda ko‘rinadi**: 6-A o‘quvchisi matematikani 5-A bilan o‘qisa, 6-A ning
matematika darsida u “kelmadi” bo‘lib belgilanadi (ota-onaga SMS ketadi), 5-A darsida esa umuman ro‘yxatda yo‘q —
baho qo‘yib bo‘lmaydi. Maktab uni 5-A ga ko‘chirsa — sinfi, to‘lovi, sinf rahbari, boshqa fanlari buziladi.

## 2. Aniqlangan holat (G‘ayrat school)

Sinflar butunligicha emas, **sinflardan ayrim o‘quvchilar** boshqa sinf darsida o‘qiydi
(6- va 7-sinfning ba’zi o‘quvchilari 5-sinf darsida). O‘quvchining asl sinfi o‘zgarmaydi — faqat ma’lum fan(lar)
bo‘yicha u boshqa sinf bilan o‘qiydi.

## 3. Yechim — “fan bo‘yicha joylashtirish” (o‘quvchi × fan → qaysi sinf bilan o‘qiydi)

Asosiy g‘oya: admin bir marta yozadi — **“Oybek (6-A) Matematikani 5-A bilan o‘qiydi”**. Shundan keyin tizim
o‘zi hisoblaydi:
- 5-A ning har bir matematika darsi ro‘yxatida Oybek bor (“mehmon” belgisi bilan: “Oybek · 6-A”);
- 6-A ning matematika darslari ro‘yxatida Oybek **yo‘q** — “kelmadi” bo‘lib qolmaydi, SMS ketmaydi;
- Oybekning (va ota-onasining) jadvalida matematika 5-A vaqtida, 5-A o‘qituvchisi va xonasi bilan ko‘rinadi;
- jadval o‘zgarsa — hech narsani qayta sozlash kerak emas, hammasi joylashtirishdan kelib chiqadi.

Har bir darsga alohida o‘quvchi qo‘shishdan (slot darajasi) bu ancha qulay va xatosiz: admin 1 ta yozuv kiritadi,
haftasiga 5 ta dars emas.

### 3.1. Ma’lumotlar modeli

```prisma
/// O‘quvchi shu fanni o‘z sinfida emas, boshqa sinf bilan o‘qiydi.
model StudentSubjectPlacement {
  id             String   @id @default(uuid())
  organizationId String
  academicYearId String
  studentId      String
  subjectId      String
  /// Qaysi sinf bilan o‘qiydi (5-A)
  groupId        String
  note           String?
  createdById    String?
  createdAt      DateTime @default(now())

  @@unique([studentId, subjectId, academicYearId])  // bir fan — bitta joy
  @@index([groupId, subjectId])
}
```

Boshqa jadvallar o‘zgarmaydi: `Student.groupId` (rasmiy sinf), `TimetableEntry`, `Lesson`,
`LessonAttendance`, `LessonGrade`, `FinalGrade` — hammasi avvalgidek. Migratsiya faqat yangi jadval qo‘shadi,
mavjud ma’lumotga tegmaydi.

### 3.2. Dars ro‘yxati (roster) qoidasi — bitta umumiy funksiya

```
roster(sinf G, fan S) =
    (G sinf o‘quvchilari − S fanini boshqa sinfda o‘qiydiganlar)
  ∪ (S fanini G bilan o‘qiydigan boshqa sinf o‘quvchilari)   ← “mehmon”
```

Bu bitta `RosterService.forLesson(groupId, subjectId, yearId)` da yoziladi va hamma joy shuni ishlatadi:
davomat varag‘i, baho, chorak varag‘i, sinf hisobotlari, kamera AI. Hozir har servisda alohida
`student.findMany({ groupId })` yozilgan — shu chalkashlik manbai.

O‘tilgan darsda davomat belgilangach, `LessonAttendance` qatorlari tarixni saqlaydi (joylashtirish keyin
o‘zgarsa ham o‘tgan darslar buzilmaydi) — hozirgi `sheetStudents` dagi “belgilanganlar + ro‘yxat” mantig‘i saqlanadi.

### 3.3. Qoidalar
- Joylashtirish faqat sinfda shu fan bo‘lsa (5-A ning `ClassSubject` ida Matematika bor).
- **Vaqt to‘qnashuvi:** 5-A matematikasi vaqtida o‘quvchining o‘z sinfida boshqa fan bo‘lsa — saqlashda
  ogohlantirish: “Oybek Dushanba 2-darsda 6-A da Fizikada ham bor”. Jadval o‘zgarganda ham shu tekshiruv
  (jadval sahifasida “to‘qnashuvlar” ro‘yxati).
- **Baho va chorak:** o‘quvchini haqiqatda o‘qitayotgan o‘qituvchi (5-A matematika) baholaydi. 5-A chorak
  varag‘ida Oybek “6-A” belgisi bilan bor; 6-A matematika chorak varag‘ida u “5-A bilan o‘qiydi” deb faqat
  o‘qish uchun ko‘rinadi. `FinalGrade` o‘quvchi+fan bo‘yicha — o‘zgarmaydi, o‘quvchi kartasida to‘g‘ri chiqadi.
- **Ruxsatlar:** mehmon o‘quvchining davomatini 5-A dars o‘qituvchisi belgilaydi; 6-A sinf rahbari o‘z
  o‘quvchisining barcha darslari (5-A dagisi ham) davomati va bahosini ko‘radi, lekin o‘zgartirmaydi.
- **SMS/bildirishnoma:** kelmaganlik xabari faqat haqiqiy dars ro‘yxati bo‘yicha.
- To‘lov (`Invoice`) — rasmiy sinf bo‘yicha, o‘zgarmaydi.

### 3.4. Maktab sozlamasi — aralash yoki alohida o‘qish (bajarildi)

Har xil tartibli maktablar bor, shuning uchun bu imkoniyat **sozlamadan yoqiladi**:
Sozlamalar → “O‘quv jarayoni” → “Aralashmasdan o‘qiydi” (standart) / “Aralash o‘qiydi”.
`Organization.mixedClassesEnabled` (migratsiya `20261218120000_mixed_classes_setting`, standart `false`),
API: `GET/PATCH /organizations/:id/settings` → `academics.mixedClassesEnabled`.

Sozlama o‘chiq bo‘lsa:
- joylashtirish (placement) yaratish API va UI yopiq (“O‘quvchi → Fanlar”, sinf sahifasidagi bo‘limlar ko‘rinmaydi);
- `RosterService` joylashtirishlarni **e’tiborga olmaydi** — har dars ro‘yxati = o‘z sinfi (hozirgi xulq);
- kamera AI `wrong_class` ogohlantirishi o‘rniga oddiy “begona o‘quvchi” mantig‘i.

Yoqilganda tuzilgan joylashtirishlar o‘chirilsa ham bazada qoladi — qayta yoqilsa tiklanadi.
Allaqachon belgilangan davomat/baholar (`LessonAttendance`/`LessonGrade`) sozlama o‘zgarishidan ta’sirlanmaydi.

## 4. Bosqichlar

### 1-bosqich — Backend (bajarildi, 2026-12-18)

Bajarilgani:
- Migratsiya `20261218130000_student_subject_placement` — `StudentSubjectPlacement` (o‘quvchi × fan × o‘quv yili → sinf).
- `common/roster.service.ts` — `RosterService` (global): `forClassSubject`, `countsFor`, `placementsOf`,
  `studentEntryFilter`. Sozlama o‘chiq bo‘lsa joylashtirishlar e’tiborga olinmaydi.
- `placements/` moduli — `GET /organizations/:id/placements?groupId|studentId` (to‘qnashuvlar bilan),
  `POST` (bir nechta o‘quvchi birdan, bor bo‘lsa yangilanadi; sozlama o‘chiq — 400; o‘z sinfiga / sinfsiz — 400;
  sinfda fan bo‘lmasa — 400; javobda vaqt to‘qnashuvlari ogohlantirish sifatida), `DELETE /:id`.
- Davomat: varaq ro‘yxati roster bo‘yicha, mehmonlarda `guestFrom`; kunlik ro‘yxatdagi `studentCount` roster bo‘yicha;
  saqlashda faqat roster o‘quvchilari; sinf hisobotida boshqa sinfdagi darslar `foreign: true` (faqat o‘sha
  sinf o‘quvchilari yozuvlari), har darsda `group`.
- Baho: chorak varag‘i roster + boshqa sinfga ketganlar (`placedIn`, faqat ko‘rish); kundalik baholar o‘quvchi+fan
  bo‘yicha (qaysi sinf darsida qo‘yilganidan qat’i nazar); chorak bahosini faqat roster o‘quvchisiga qo‘yish mumkin;
  o‘quvchi kartasida fan `withGroup` va o‘sha sinf o‘qituvchisi.
- Jadval: o‘quvchi va ota-ona jadvali `studentWeek` — boshqa sinfdagi fanlar o‘sha vaqt/o‘qituvchi/xona bilan
  (`withGroup`). Eski `classWeek` olib tashlandi.
- Sinov: lokal demo API ustida 18 ta uchidan-uchiga tekshiruv (o‘chiq/yoqilgan sozlama, varaqlar, soni, saqlash,
  chorak, hisobot, tozalash) — hammasi o‘tdi.

Qolgan (keyingi bosqichlarda): sinf rahbari kunlik ro‘yxatida o‘z o‘quvchisining boshqa sinfdagi darsi ko‘rinmaydi
(o‘quvchi tarixida ko‘rinadi); kamera AI hali roster’ga ulanmagan (3-bosqich).

Dastlabki reja:
1. Prisma: `StudentSubjectPlacement` + migratsiya.
2. Joylashtirish CRUD: `GET/POST/DELETE /placements` (sinf yoki o‘quvchi bo‘yicha ro‘yxat), to‘qnashuv tekshiruvi.
3. `RosterService` (3.2) va uni ulash:
   - `attendance.service.ts`: `sheetStudents` ([:308](../apps/api/src/attendance/attendance.service.ts#L308)) → roster;
     `day()` dagi `studentCount`; `classReport` — mehmonlar va boshqa sinfga ketganlar;
     `studentHistory` allaqachon `studentId` bo‘yicha — o‘zgarmaydi; `notifyAbsences` — roster bo‘yicha.
   - `grades.service.ts`: `allowed` ([:140](../apps/api/src/grades/grades.service.ts#L140)) va `finalSheet` → roster;
     `studentSubjects` — joylashtirilgan fan uchun o‘qituvchi 5-A dan.
   - `timetable.service.ts` `mine`/`classWeek` ([:303](../apps/api/src/timetable/timetable.service.ts#L303)):
     o‘quvchi jadvali = o‘z sinfi (joylashtirilgan fanlarsiz) + boshqa sinfdagi fanlari.
   - `reports.service.ts`: sinf davomati roster bo‘yicha.
4. Testlar: 6-A o‘quvchisi 5-A matematikasida — 5-A varag‘ida bor, 6-A varag‘ida yo‘q, SMS 6-A dan ketmaydi,
   baho 5-A da qo‘yiladi, o‘quvchi jadvali to‘g‘ri; to‘qnashuv ogohlantirishi; joylashtirishsiz sinflar o‘zgarmagan.

### 2-bosqich — Web-admin va mobil UI (bajarildi, 2026-12-18)

Bajarilgani (`web-admin/src/components/MixedClasses.tsx`):
- O‘quvchi kartasi → “Boshqa sinf bilan o‘qiydigan fanlar”: ro‘yxat, to‘qnashuv belgisi, “Qaytarish”,
  qo‘shish (o‘z sinfi fanlari × boshqa sinf). Sozlama o‘chiq va yozuv yo‘q bo‘lsa bo‘lim ko‘rinmaydi.
- Sinflar ro‘yxati → har sinfda “aralash o‘qish” tugmasi (sonli belgi bilan) → oyna: ketadigan va keladigan
  o‘quvchilar, ommaviy qo‘shish (o‘quvchilarni belgilash → fan → sinf), to‘qnashuv ogohlantirishi.
- Jurnal: davomat varag‘ida mehmon o‘quvchi sinf belgisi bilan; sinf jurnalida boshqa sinf darslari
  (binafsha, uzuq chiziq, sinf nomi) va CSV’da sinf nomi; choraklar varag‘ida mehmon belgisi va
  boshqa sinfga ketgan o‘quvchi — faqat ko‘rish (baho tanlash yo‘q, saqlashga kirmaydi).
- O‘quvchi baholari (`StudentGrades`): fan ostida “5-A bilan o‘qiydi”.
- Mobil `attendance_screen.dart`: mehmon o‘quvchi yonida sinf belgisi.
- Tuzatish: `POST /placements` ID’larni UUID deb talab qilmaydi (seed/import ID’lari UUID emas).
- Brauzerda demo’da tekshirildi: sozlama → sinf oynasidan 2 o‘quvchi → o‘quvchi kartasi → 5-A varag‘i
  (16 o‘quvchi, mehmon belgisi) → 7-A choraklar (faqat ko‘rish). Demo tozalandi.

Qolgan: mobil jadval ekranida `withGroup` belgisi ko‘rsatilmaydi (dars to‘g‘ri chiqadi, faqat belgisiz);
web jadval sahifasida to‘qnashuvlar ro‘yxati yo‘q (to‘qnashuv biriktirish oynalarida ko‘rinadi).

Dastlabki reja:
- O‘quvchi kartasi → “Fanlar” bo‘limi: har fan uchun “qaysi sinf bilan o‘qiydi” (standart — o‘z sinfi).
- Sinf sahifasi → “Boshqa sinfdan keladigan o‘quvchilar” va “Boshqa sinfga ketadiganlar” ro‘yxati; ommaviy
  qo‘shish (bir nechta o‘quvchini tanlab → fan → sinf).
- Davomat (`attendance/page.tsx`, mobil `attendance_screen.dart`) va baho varaqlarida mehmonlar alohida
  belgilangan (“· 6-A”).
- Jadval sahifasida to‘qnashuvlar ogohlantirishi; o‘quvchi/ota-ona mobil jadvali (backenddan avtomatik).

### 3-bosqich — Kamera AI (SchoolHub tomoni bajarildi, 2026-12-18)

Muhim: jonli tahlil (YOLO, yuz tanish, `low_attendance`, kechikish) hozir **alohida Maktab loyihasida**
(`~/Downloads/Maktab`, `core/analyzer.py`, o‘z bazasi va `lessons` jadvali bilan) ishlaydi. SchoolHub’da
`ClassroomObservation`/`StudentFaceAttendance` va boshqalar faqat import qilingan arxiv. Shuning uchun SchoolHub
tomonida quyidagilar qilindi, Maktab worker’ining o‘zi o‘zgartirilmadi:

- `RosterService.lessonInRoom(org, room, sana, "HH:MM")` — xonada jadval bo‘yicha qaysi dars, qaysi sinf, kimlar
  bo‘lishi kerak (aralash o‘qishda mehmonlar bilan) va `expectedStudents` = ro‘yxat soni.
- `GET /organizations/:id/timetable/room-lesson?roomId=&at=` — shu ma’lumot API’da (Maktab worker’i qo‘lda
  kiritilgan `expected_students` o‘rniga shuni olishi uchun shartnoma).
- `GET /organizations/:id/placements/suggestions?groupId=&days=30` — `StudentFaceAttendance` dagi tanilgan
  o‘quvchi jadval bo‘yicha boshqa sinf darsida ko‘ringan, lekin ro‘yxatda yo‘q → taklif (necha marta, sanalar,
  `canPlace` — sozlama yoqilgan bo‘lsa).
- Web: sinf “aralash o‘qish” oynasida “Kamera kuzatuvi: ro‘yxatda yo‘q o‘quvchilar” bloki va “Biriktirish” tugmasi.
- Sinov: 9 ta API tekshiruvi (sun’iy yuz yozuvlari bilan) + brauzerda bir bosishda biriktirish — o‘tdi, tozalandi.

Qolgan (Maktab worker’ini SchoolHub’ga ulash bosqichida): worker `list_lessons` o‘rniga `room-lesson` dan
foydalanishi va `save_student_seen` yozuvlari SchoolHub’ga tushishi — shundan keyin takliflar jonli bo‘ladi;
`wrong_class` qoidabuzarligini saqlash va bildirishnoma; sozlama o‘chiq bo‘lganda sinflar ro‘yxatida tugma
faqat biriktirish yozuvi bor sinflarda ko‘rinadi (taklif ko‘rish uchun sozlamani yoqish kerak).

Dastlabki reja:
- Kutilgan o‘quvchilar = roster (qo‘lda `expectedStudents` emas) — `low_attendance` noto‘g‘ri chiqmaydi.
- Yuz orqali tanilgan, lekin shu dars roster’ida yo‘q o‘quvchi → `wrong_class` ogohlantirishi
  (“7-A o‘quvchisi 5-A darsida, joylashtirish yo‘q”). Admin bir tugma bilan joylashtirish yaratadi yoki
  o‘quvchini qaytaradi — maktab hozir hujjatlashtirmagan aralashishlarni ham shu topib beradi.

### 3.5-bosqich — Vaqt bo‘yicha joylashtirish (bajarildi, 2026-12-19)

Holat: 5-A da ona tili, shu vaqtda 6-A da rus tili; 5-A ning 10 o‘quvchisi (spec fani rus tili) 6-A rus tili darsiga
o‘tadi, qolganlari ona tilida. Boshqa kunlardagi 5-A ona tili va 5-A ning o‘z rus tili darslariga ular qatnashadi.

- `StudentSubjectPlacement.replacesSubjectId` (migratsiya `20261219120000_placement_replaces_subject`):
  bo‘sh — fan butunlay boshqa sinfda (avvalgi xulq); to‘ldirilgan — faqat o‘z sinfida shu fan darsi bo‘lgan va
  shu vaqtda tanlangan sinfda o‘sha fan darsi bo‘lgan vaqtlarda.
- Yagona qoida `lessonAt` (`roster.service.ts`): o‘quvchi har vaqtda bitta darsda. Joylashtirilgan dars bilan
  bir vaqtdagi o‘z sinfi darsidan avtomatik chiqadi (avval ikki ro‘yxatda turardi → “kelmadi” SMS xavfi).
- Dars ro‘yxati endi vaqtga bog‘liq: davomat varag‘i, kunlik sonlar, kamera `room-lesson`, o‘quvchi/ota-ona jadvali.
  Chorak baholari — vaqt bo‘yicha borganlarni o‘z sinfi qo‘yadi.
- UI: “Qachon” tanlovi — “Fanning hamma darslari” / “Faqat o‘z sinfida «Ona tili» vaqtida”; vaqtlar jadvalda mos
  kelmasa ogohlantirish.
- Sinov: lokal demo’da 17 ta tekshiruv (5-A/7-A), tozalandi.

### 4-bosqich — G‘ayrat ma’lumotlarini tozalash
- Maktabdan ro‘yxat: qaysi o‘quvchi, qaysi fan, qaysi sinf bilan → joylashtirishlar (Excel import yoki
  ommaviy qo‘shish).
- Agar ba’zi o‘quvchilar hozir “5-sinf”ga ko‘chirib qo‘yilgan bo‘lsa — asl sinfiga qaytarish
  (`Invoice.groupId` tarixiy, o‘zgarmaydi).

### Keyinroq (ehtiyoj bo‘lsa)
- Sinfdan mustaqil guruhlar (ingliz tili darajalari, sinf ikkiga bo‘linishi) — `StudyGroup` modeli; joylashtirish
  `groupId` o‘rniga `studyGroupId` ga ham ishora qila oladigan qilib kengaytiriladi.
- Butun sinflarni birlashtirish (5-A + 6-A bitta darsda) — kerak bo‘lsa, `TimetableEntryClass` (M:N).

## 5. Xavflar
- Roster mantig‘ini bitta joyga yig‘ish — davomat, baho, hisobot servislarini qayta ko‘rib chiqish talab qiladi;
  biror joy eski `groupId` so‘rovida qolib ketsa, o‘quvchi yana “ikki joyda” ko‘rinadi → testlar har servis uchun.
- To‘qnashuvni qat’iy taqiqlash emas, ogohlantirish: maktab jadvali “haqiqatda” to‘qnashgan bo‘lishi mumkin
  (o‘quvchi o‘z darsini tashlab ketadi) — buni admin ongli tasdiqlashi kerak.
- Mobil ilova eski versiyasi: javoblarga yangi maydonlar (`guest`, `homeGroup`) qo‘shiladi, eskilari qoladi.

## 6. Tayyorlik mezoni
- “Oybek (6-A) — Matematika — 5-A” bitta yozuv bilan kiritiladi.
- 5-A matematika davomat/baho varag‘ida Oybek “· 6-A” bilan bor; 6-A matematika varag‘ida yo‘q va unga
  “kelmadi” SMS ketmaydi.
- Oybek va ota-onasining jadvalida matematika 5-A vaqtida; davomat va baho kartasida.
- 5-A chorak varag‘ida Oybekka chorak bahosi qo‘yiladi; 6-A sinf hisobotida u to‘g‘ri hisoblanadi.
- Kamera: 5-A darsida Oybek “kutilgan”; joylashtirilmagan begona o‘quvchi — ogohlantirish.

## 7. G‘ayrat school’dan aniqlash kerak
1. ✅ Butun sinf emas — ayrim o‘quvchilar aralashadi.
2. Aralashish fan bo‘yicha doimiymi (masalan Oybek har doim matematikani 5-A bilan o‘qiydi) yoki faqat ayrim
   kunlar/darslarda? (Reja doimiy fan bo‘yicha deb hisoblaydi.)
3. O‘quvchi 5-A darsiga ketganda o‘z sinfida shu vaqtda nima bo‘ladi — o‘sha fan darsimi (jadval mos) yoki boshqa fan?
4. Hozir tizimda bu o‘quvchilar qaysi sinfda — asl sinfidami yoki “5-sinf”ga ko‘chirilganmi?
5. Ro‘yxat: qaysi o‘quvchi, qaysi fan, qaysi sinf bilan (import uchun).

import type { Metadata } from 'next';
import LandingAuthButton from './LandingAuthButton';
import LandingLeadForm from './LandingLeadForm';
import { APP_BRAND } from '@/lib/brand';
import './landing.css';

export const metadata: Metadata = {
    title: 'SchoolHub — kamera AI bilan xususiy maktab boshqaruvi',
    description: 'Yuzni tanib davomat, jonli sinf kameralari, dars jadvali va TV-monitor, elektron jurnal, aralash o‘qish, to‘lovlar (Payme, Click, Uzum), ish haqi, CRM, maktab avtobuslari GPS va ota-onalar ilovasi — bitta tizimda.',
};

function I({ d, size = 22 }: { d: string; size?: number }) {
    return (<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d}/>
    </svg>);
}

const IC = {
    cam: 'M23 7l-7 5 7 5V7zM3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z',
    face: 'M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2',
    users: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
    cal: 'M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
    book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z',
    card: 'M1 4h22v16H1zM1 10h22',
    wallet: 'M20 12V8H6a2 2 0 0 1 0-4h12v4M4 6v12a2 2 0 0 0 2 2h14v-4M18 12a2 2 0 0 0 0 4h4v-4z',
    bus: 'M8 6v6M16 6v6M2 12h20M7 18h.01M17 18h.01M4 4h16a2 2 0 0 1 2 2v12H2V6a2 2 0 0 1 2-2zM5 18v3M19 18v3',
    phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01',
    tv: 'M2 3h20v14H2zM8 21h8M12 17v4',
    chart: 'M3 3v18h18M7 15l4-4 3 3 6-6',
    funnel: 'M22 3H2l8 9.46V19l4 2v-8.54L22 3z',
    branch: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
    shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
    bell: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0',
    clock: 'M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
    check: 'M20 6 9 17l-5-5',
    x: 'M18 6 6 18M6 6l12 12',
    alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
    phone2: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
    tg: 'M21 11.5a8.4 8.4 0 0 1-9 8.4 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.2A8.4 8.4 0 1 1 21 11.5z',
    mail: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6',
    doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15l2 2 4-4',
    pen: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
    pin: 'M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
    shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
    star: 'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
    flag: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',
    fuel: 'M3 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18M3 22h12M15 10h2a2 2 0 0 1 2 2v5a2 2 0 0 0 4 0V8l-3-3M7 7h4',
    upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
    arrow: 'M5 12h14M13 6l6 6-6 6',
    spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8',
};

const CONTACTS = [
    { icon: IC.phone2, label: 'Telefon', value: '+998 33 240 80 80', href: 'tel:+998332408080' },
    { icon: IC.tg, label: 'Telegram', value: '@temur_8080', href: 'https://t.me/temur_8080' },
    { icon: IC.mail, label: 'Email', value: 'temurxon8080@gmail.com', href: 'mailto:temurxon8080@gmail.com' },
];

const PARTNERS = ['Hikvision', 'Dahua', 'IP-kameralar', 'Payme', 'Click', 'Uzum', 'Telegram', 'Android', 'iOS'];

const PAINS = [
    'Davomat qog‘ozda — o‘qituvchi har darsda ro‘yxat o‘qiydi',
    'Ota-ona farzandi darsdan qolganini kechqurun biladi',
    'Jadval Excelda, o‘zgarishlar koridordagi qog‘ozga yetib bormaydi',
    'To‘lovlar daftarda, qarzdorlar qo‘lda hisoblanadi',
    'Kamera bor, lekin kimdir yozuvni ko‘rib o‘tirishi kerak',
    '5–6 ta alohida dastur, ma’lumot har birida qayta kiritiladi',
];
const GAINS = [
    'Kamera sinfni bir necha soniyada tanib, davomatni o‘zi yozadi',
    'Ota-ona telefoniga shu zahoti push-xabar boradi',
    'Jadval o‘zgarsa — koridordagi TV-monitor ham darhol yangilanadi',
    'Payme, Click, Uzum orqali onlayn to‘lov, qarz avtomatik hisoblanadi',
    'Notanish shaxs sinfda paydo bo‘lsa — tizim o‘zi belgilaydi',
    'Hamma narsa bitta kabinetda — ma’lumot bir marta kiritiladi',
];

const MODULE_GROUPS = [
    {
        icon: IC.book,
        title: 'O‘quv jarayoni',
        text: 'Darsdan baholashgacha — hammasi bir-biriga bog‘langan.',
        items: [
            { icon: IC.cal, title: 'Dars jadvali va qo‘ng‘iroqlar', text: 'Haftalik jadval, qo‘ng‘iroq tartibi, xona va o‘qituvchi to‘qnashuvlarini tekshirish.' },
            { icon: IC.book, title: 'Elektron jurnal', text: 'Har darsda davomat va baho, chorak natijalari va o‘zlashtirish.' },
            { icon: IC.shuffle, title: 'Aralash o‘qish', text: 'O‘quvchi ayrim fanlarni boshqa sinf bilan o‘qiydi — davomat va baho to‘g‘ri yoziladi.' },
            { icon: IC.tv, title: 'TV-monitor', text: 'Koridordagi ekranda bugungi jadval, hozirgi dars va tanaffusgacha qolgan vaqt.' },
        ],
    },
    {
        icon: IC.cam,
        title: 'Kuzatuv va xavfsizlik',
        text: 'Kamera AI maktabda nima bo‘layotganini o‘zi ko‘radi.',
        items: [
            { icon: IC.face, title: 'Yuz orqali davomat', text: 'O‘quvchi va xodim yuzidan tanilib, “keldi/ketdi” avtomatik yoziladi.' },
            { icon: IC.cam, title: 'Jonli kameralar', text: 'Barcha xonalar brauzer va telefonda jonli, har bir xona jadvalga bog‘langan.' },
            { icon: IC.pin, title: 'Xodimlar davomati', text: 'Xodim maktab hududida yuz surati bilan ishga kelganini tasdiqlaydi.' },
            { icon: IC.flag, title: 'Intizom', text: 'Ogohlantirish va jarimalar tarixi, sinf rahbari va ota-onaga ko‘rinadi.' },
        ],
    },
    {
        icon: IC.wallet,
        title: 'Moliya',
        text: 'Tushumdan ish haqigacha — hisob-kitob o‘zi bajariladi.',
        items: [
            { icon: IC.card, title: 'Oylik to‘lovlar', text: 'Payme, Click, Uzum, to‘lov havolasi, qarzdorlar ro‘yxati va eslatmalar.' },
            { icon: IC.wallet, title: 'Ish haqi', text: 'Dars soati, davomat va stavka bo‘yicha oylik hisoblanadi, hisob varaqlari.' },
            { icon: IC.chart, title: 'Xarajatlar va hisobotlar', text: 'Tushum, xarajat, qarzdorlik va davomat bo‘yicha oyma-oy hisobotlar.' },
            { icon: IC.pen, title: 'Elektron shartnoma', text: 'Shartnoma ota-onaga yuboriladi va telefonda imzolanadi.' },
        ],
    },
    {
        icon: IC.users,
        title: 'Aloqa va boshqaruv',
        text: 'Ota-ona, xodim va filiallar — bitta kabinetda.',
        items: [
            { icon: IC.phone, title: 'Mobil ilova', text: 'Ota-ona, o‘quvchi va xodim uchun Android va iOS ilova, push-xabarlar.' },
            { icon: IC.funnel, title: 'CRM va qabul', text: 'Instagram, Telegram va saytdan kelgan arizalar bitta voronkada.' },
            { icon: IC.bus, title: 'Avtobuslar GPS', text: 'Avtobuslar xaritada jonli, marshrut, tezlik va yoqilg‘i nazorati.' },
            { icon: IC.branch, title: 'Filiallar va reyting', text: 'Bir nechta filial bitta kabinetda, o‘qituvchilar reytingi va baholash.' },
        ],
    },
];
const MODULE_COUNT = MODULE_GROUPS.reduce((s, g) => s + g.items.length, 0);

const DAY = [
    { time: '07:40', icon: IC.bus, title: 'Avtobus yo‘lda', text: 'Ota-ona avtobus qayerdaligini ilovada ko‘radi.' },
    { time: '08:20', icon: IC.face, title: 'Maktabga kirish', text: 'Kamera o‘quvchini taniydi — ota-onaga “keldi” xabari boradi.' },
    { time: '08:30', icon: IC.users, title: 'Dars boshlandi', text: 'Butun sinf davomati bir necha soniyada yoziladi.' },
    { time: '10:15', icon: IC.alert, title: 'Notanish shaxs', text: 'Begona odam koridorda — ma’muriyat darhol ko‘radi.' },
    { time: '14:00', icon: IC.card, title: 'To‘lov eslatmasi', text: 'Muddati yaqin to‘lovlar uchun ota-onaga eslatma.' },
    { time: '18:00', icon: IC.chart, title: 'Kun yakuni', text: 'Direktor davomat, tushum va qarzni telefonda ko‘radi.' },
];

const ROLES = [
    { icon: IC.chart, title: 'Direktor', items: ['Butun maktab va filiallar bitta dashboardda', 'Moliya, davomat va kameralar', 'Xodimlar reytingi va hisobotlar'] },
    { icon: IC.book, title: 'O‘qituvchi', items: ['Bugungi darslar va jadval', 'Avtomatik davomat, baho qo‘yish', 'Telefondan ishlash'] },
    { icon: IC.users, title: 'Sinf rahbari', items: ['Sinf davomati va baholari', 'Intizom va ota-onalar bilan aloqa', 'Aralash o‘qiydigan o‘quvchilar'] },
    { icon: IC.wallet, title: 'Buxgalter', items: ['To‘lovlar va qarzdorlar', 'Xarajatlar va ish haqi', 'Oylik hisobotlar'] },
    { icon: IC.phone, title: 'Ota-ona', items: ['Kelib-ketish va davomat', 'Baholar, jadval va to‘lovlar', 'Shartnomani telefonda imzolash'] },
    { icon: IC.bus, title: 'Haydovchi va mexanik', items: ['Marshrut va avtobus holati', 'Yoqilg‘i va texnik nazorat', 'O‘quvchilar ro‘yxati'] },
];

const COMPARE: Array<[string, boolean | string, boolean | string, boolean | string]> = [
    ['Kamera orqali yuzni tanib davomat olish', true, false, false],
    ['Darsda kim o‘tirganini real vaqtda ko‘rish', true, false, false],
    ['Notanish shaxs sinfga kirsa — darhol ko‘rinadi', true, false, false],
    ['Jadval + kamera + jurnal bir-biriga bog‘langan', true, false, false],
    ['Aralash o‘qish (fan bo‘yicha boshqa sinf bilan)', true, false, 'Qisman'],
    ['Koridordagi TV-monitorda jonli jadval', true, false, false],
    ['Payme / Click / Uzum orqali onlayn to‘lov', true, 'Qisman', false],
    ['Ish haqini davomat va dars soatidan hisoblash', true, 'Qisman', false],
    ['Shartnomani telefonda elektron imzolash', true, false, false],
    ['Maktab avtobuslari GPS nazorati', true, false, false],
    ['Ota-onalar uchun mobil ilova va push-xabarlar', true, 'Qisman', false],
    ['CRM: Instagram va Telegram arizalari', true, 'Qisman', false],
    ['Bir nechta filial bitta kabinetda', true, 'Qisman', false],
    ['O‘zbek tilida, mahalliy qo‘llab-quvvatlash', true, 'Qisman', true],
];

const STEPS = [
    { icon: IC.tg, title: 'Ariza qoldiring', text: 'Formani to‘ldiring yoki qo‘ng‘iroq qiling — maktabingiz haqida qisqacha so‘raymiz.' },
    { icon: IC.spark, title: 'Bepul namoyish', text: 'Tizimni sizning maktab misolida ko‘rsatamiz va kerakli modullarni tanlaymiz.' },
    { icon: IC.upload, title: 'Ma’lumotlarni ko‘chirish', text: 'O‘quvchilar, sinflar va xodimlar ro‘yxatini mavjud jadval yoki tizimdan ko‘chirib beramiz.' },
    { icon: IC.cam, title: 'Kamera va o‘qitish', text: 'Agentni o‘rnatamiz, kameralarni ulaymiz va xodimlaringizni o‘qitamiz.' },
];

const FAQ = [
    { q: 'Yuzni tanish uchun maxsus kamera kerakmi?', a: 'Yo‘q. Sinfdagi oddiy IP-kameralar (Hikvision, Dahua va boshqalar) yetarli. Maktabdagi kompyuterga SchoolHub agenti o‘rnatiladi va u kameralarni tarmoqda o‘zi topadi.' },
    { q: 'Tizim qanday qilib o‘quvchini taniydi?', a: 'Avval kamera kadrida barcha yuzlar topiladi. So‘ng har bir yuz bazadagi o‘quvchi va xodim suratlari bilan solishtiriladi: tanilganlar ismi bilan, notanishlar esa “Notanish” belgisi bilan ko‘rsatiladi.' },
    { q: 'Mavjud ma’lumotlarimizni ko‘chirib bo‘ladimi?', a: 'Ha. O‘quvchilar, sinflar, xodimlar va boshqa ro‘yxatlarni mavjud jadval yoki boshqa tizimdan ko‘chirishda yordam beramiz — qaytadan qo‘lda kiritish shart emas.' },
    { q: 'O‘quvchi ayrim fanlarni boshqa sinf bilan o‘qisa-chi?', a: 'Aralash o‘qish yoqilsa, o‘quvchi fan bo‘yicha boshqa sinfga biriktiriladi. Rasmiy sinfi o‘zgarmaydi, davomat, baho va jadval esa to‘g‘ri sinfda ko‘rinadi.' },
    { q: 'Ma’lumotlar xavfsizmi?', a: 'Har bir maktab ma’lumotlari alohida. Kameralar va shaxsiy ma’lumotlarni faqat ruxsat berilgan rollar ko‘radi. Kirish login va parol orqali, mobil ilovada esa PIN-kod bilan.' },
    { q: 'Bir nechta filialim bor — bitta tizimda boshqarsa bo‘ladimi?', a: 'Ha. Har bir filialning sinflari, xodimlari, kameralari va moliyasi alohida, direktor esa hammasini bitta kabinetdan ko‘radi.' },
    { q: 'Ota-onalar uchun ilova bormi?', a: 'Ha, Android va iOS uchun ilova bor: davomat, baholar, jadval, to‘lovlar, shartnomalar va push-xabarlar.' },
    { q: 'Narxi qancha?', a: 'Narx o‘quvchilar soni, filiallar va kerakli modullarga bog‘liq. Buyurtma qoldiring — maktabingiz uchun aniq taklif tayyorlaymiz.' },
];

function Cell({ v }: { v: boolean | string }) {
    if (v === true)
        return <span className="lp-yes"><I d={IC.check} size={16}/></span>;
    if (v === false)
        return <span className="lp-no"><I d={IC.x} size={14}/></span>;
    return <span className="lp-part">{v}</span>;
}

function Head({ kicker, title, text, center = true }: { kicker: string; title: React.ReactNode; text?: React.ReactNode; center?: boolean }) {
    return (<div className={`lp-head${center ? '' : ' lp-head-left'}`}>
      <span className="lp-kicker">{kicker}</span>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>);
}

export default function Home() {
    return (<div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a href="#top" className="lp-logo">
            <img src={APP_BRAND.logoSrc} alt="" width={34} height={34}/>
            <span>{APP_BRAND.name}</span>
          </a>
          <nav className="lp-links" aria-label="Bo‘limlar">
            <a href="#kamera">Kamera AI</a>
            <a href="#modullar">Modullar</a>
            <a href="#rollar">Kimlar uchun</a>
            <a href="#taqqoslash">Taqqoslash</a>
            <a href="#savollar">Savollar</a>
            <a href="#aloqa">Aloqa</a>
          </nav>
          <div className="lp-nav-cta">
            <a href="#aloqa" className="lp-btn lp-btn-ghost lp-btn-sm lp-hide-sm">Demo so‘rash</a>
            <LandingAuthButton className="lp-btn lp-btn-primary lp-btn-sm"/>
          </div>
        </div>
      </header>

      <main id="top">
        {/* ── Hero ── */}
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div className="lp-hero-text">
              <span className="lp-pill"><span className="lp-dot"/> Sun’iy intellekt kameralari bilan maktab boshqaruvi</span>
              <h1>Maktabingizni <em>ko‘radigan</em> yagona tizim</h1>
              <p className="lp-lead">
                Kamera har bir o‘quvchini yuzidan taniydi, davomat o‘zi yoziladi, ota-ona shu zahoti xabar oladi.
                Jadval, jurnal, to‘lovlar, ish haqi, CRM va avtobuslar — O‘zbekistondagi xususiy maktablar uchun bitta kabinetda.
              </p>
              <div className="lp-cta">
                <a href="#aloqa" className="lp-btn lp-btn-primary">Bepul namoyish <I d={IC.arrow} size={16}/></a>
                <LandingAuthButton className="lp-btn lp-btn-ghost" big/>
              </div>
              <ul className="lp-ticks">
                <li><I d={IC.check} size={15}/> Oddiy IP-kameralar bilan</li>
                <li><I d={IC.check} size={15}/> Payme · Click · Uzum</li>
                <li><I d={IC.check} size={15}/> Android va iOS ilova</li>
              </ul>
            </div>

            <div className="lp-hero-visual">
              <figure className="lp-window">
                <div className="lp-window-bar">
                  <i/><i/><i/>
                  <span>10-xona · 7-B sinf · Matematika</span>
                  <b><span className="lp-dot lp-dot-red"/> JONLI</b>
                </div>
                <img src="/landing/face-recognition.jpg" alt="Sinf kamerasi: tizim o‘quvchilar va o‘qituvchini yuzidan tanib, ismlarini ko‘rsatmoqda" width={1230} height={694}/>
                <figcaption>
                  <span><i className="sw sw-green"/> O‘qituvchi</span>
                  <span><i className="sw sw-yellow"/> Tanilgan o‘quvchi</span>
                  <span><i className="sw sw-red"/> Notanish</span>
                </figcaption>
              </figure>
              <div className="lp-float lp-float-a">
                <span className="lp-float-ic is-ok"><I d={IC.check} size={18}/></span>
                <div><b>Davomat yozildi</b><small>28 / 30 o‘quvchi · 3 soniya</small></div>
              </div>
              <div className="lp-float lp-float-b">
                <span className="lp-float-ic is-warn"><I d={IC.alert} size={18}/></span>
                <div><b>Notanish shaxs</b><small>2-qavat koridori · hozir</small></div>
              </div>
              <div className="lp-float lp-float-c">
                <span className="lp-float-ic"><I d={IC.bell} size={18}/></span>
                <div><b>Ota-onaga xabar</b><small>“Aziza maktabga keldi · 08:21”</small></div>
              </div>
            </div>
          </div>

          <div className="lp-wrap">
            <div className="lp-stats">
              <div><b>~3 soniya</b><span>butun sinf davomati</span></div>
              <div><b>5–7 daqiqa</b><span>har darsda tejaladi</span></div>
              <div><b>{MODULE_COUNT} modul</b><span>bitta tizimda</span></div>
              <div><b>24/7</b><span>jonli nazorat</span></div>
            </div>
            <div className="lp-partners" aria-label="Ishlaydi">
              <span>Ishlaydi:</span>
              {PARTNERS.map((p) => <b key={p}>{p}</b>)}
            </div>
          </div>
        </section>

        {/* ── Muammo → yechim ── */}
        <section className="lp-sec">
          <div className="lp-wrap">
            <Head kicker="Nega kerak?" title="Odatdagi maktab kuni va SchoolHub bilan" text="Ko‘p maktablar hamon qog‘oz, Excel va bir nechta alohida dasturda ishlaydi. Farqi — har kuni sezilarli."/>
            <div className="lp-vs">
              <div className="lp-vs-col lp-vs-before">
                <h3><span className="lp-vs-ic"><I d={IC.x} size={16}/></span> Hozir</h3>
                <ul>{PAINS.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
              <div className="lp-vs-arrow" aria-hidden><I d={IC.arrow} size={22}/></div>
              <div className="lp-vs-col lp-vs-after">
                <h3><span className="lp-vs-ic"><I d={IC.check} size={16}/></span> SchoolHub bilan</h3>
                <ul>{GAINS.map((p) => <li key={p}>{p}</li>)}</ul>
              </div>
            </div>
          </div>
        </section>

        {/* ── Kamera AI ── */}
        <section id="kamera" className="lp-sec lp-dark">
          <div className="lp-wrap">
            <Head kicker="Kamera AI" title="Sinfni real vaqtda ko‘radigan kamera" text="Kadr ikki bosqichda tahlil qilinadi: avval xonadagi barcha yuzlar topiladi, keyin har biri kimligi aniqlanadi. Natija — jonli davomat va xavfsizlik."/>

            <div className="lp-ai">
              <figure className="lp-ai-shot">
                <span className="lp-ai-n">1</span>
                <img src="/landing/face-detection.jpg" alt="1-bosqich: kamera sinfdagi barcha yuzlarni aniqlab, ramkaga olgan" width={1222} height={692} loading="lazy"/>
                <figcaption>
                  <b>Yuzlarni aniqlash</b>
                  <span>Kadrdagi har bir yuz topiladi — orqa partadagilar va yonga qaraganlar ham. Hali tanilmaganlar vaqtincha <em className="tag tag-red">Notanish</em>.</span>
                </figcaption>
              </figure>
              <figure className="lp-ai-shot">
                <span className="lp-ai-n">2</span>
                <img src="/landing/face-recognition.jpg" alt="2-bosqich: tizim o‘quvchilarni ismi bilan tanidi, o‘qituvchi yashil ramkada" width={1230} height={694} loading="lazy"/>
                <figcaption>
                  <b>Kimligini tanish</b>
                  <span>Har bir yuz bazadagi suratlar bilan solishtiriladi: <em className="tag tag-green">O‘qituvchi</em> <em className="tag tag-yellow">O‘quvchi</em> <em className="tag tag-red">Notanish</em></span>
                </figcaption>
              </figure>
            </div>

            <div className="lp-gain">
              <div><span className="lp-gain-ic"><I d={IC.clock}/></span><b>Davomat o‘zi yoziladi</b><span>O‘qituvchi ro‘yxat o‘qimaydi — darsga vaqt qoladi.</span></div>
              <div><span className="lp-gain-ic"><I d={IC.bell}/></span><b>Ota-onaga xabar</b><span>Farzand darsda yo‘q bo‘lsa — ota-ona darhol biladi.</span></div>
              <div><span className="lp-gain-ic"><I d={IC.shield}/></span><b>Begona shaxs nazorati</b><span>Bazada yo‘q yuz belgilanadi — ma’muriyat ko‘radi.</span></div>
              <div><span className="lp-gain-ic"><I d={IC.cal}/></span><b>Jadvalga bog‘langan</b><span>Qaysi xonada qaysi dars va kim bo‘lishi kerakligini biladi.</span></div>
            </div>
          </div>
        </section>

        {/* ── Modullar ── */}
        <section id="modullar" className="lp-sec">
          <div className="lp-wrap">
            <Head kicker="Modullar" title="Maktab uchun kerak bo‘lgan hamma narsa" text="Qabuldan bitiruvgacha, darsdan to‘lovgacha — barcha jarayonlar bitta tizimda va bir-biriga bog‘langan."/>
            <div className="lp-groups">
              {MODULE_GROUPS.map((g) => (<article key={g.title} className="lp-group">
                  <header>
                    <span className="lp-ic"><I d={g.icon}/></span>
                    <div>
                      <h3>{g.title}</h3>
                      <p>{g.text}</p>
                    </div>
                  </header>
                  <ul>
                    {g.items.map((m) => (<li key={m.title}>
                        <span className="lp-mi"><I d={m.icon} size={18}/></span>
                        <div><b>{m.title}</b><span>{m.text}</span></div>
                      </li>))}
                  </ul>
                </article>))}
            </div>
          </div>
        </section>

        {/* ── Bir kun ── */}
        <section className="lp-sec lp-soft">
          <div className="lp-wrap">
            <Head kicker="Bir kun SchoolHub bilan" title="Ertalabdan kechgacha — hammasi nazoratda"/>
            <ol className="lp-day">
              {DAY.map((d) => (<li key={d.time}>
                  <time>{d.time}</time>
                  <span className="lp-day-ic"><I d={d.icon} size={20}/></span>
                  <b>{d.title}</b>
                  <span>{d.text}</span>
                </li>))}
            </ol>
          </div>
        </section>

        {/* ── Rollar ── */}
        <section id="rollar" className="lp-sec">
          <div className="lp-wrap">
            <Head kicker="Kimlar uchun" title="Har bir rolga o‘z kabineti" text="Har kim faqat o‘ziga kerakli bo‘limlarni ko‘radi — ortiqcha narsa ham, ruxsatsiz ma’lumot ham yo‘q."/>
            <div className="lp-roles">
              {ROLES.map((r) => (<article key={r.title}>
                  <span className="lp-ic"><I d={r.icon}/></span>
                  <h3>{r.title}</h3>
                  <ul>{r.items.map((x) => <li key={x}><I d={IC.check} size={14}/> {x}</li>)}</ul>
                </article>))}
            </div>
          </div>
        </section>

        {/* ── Taqqoslash ── */}
        <section id="taqqoslash" className="lp-sec lp-soft">
          <div className="lp-wrap">
            <Head kicker="Taqqoslash" title="SchoolHub va boshqa yechimlar" text="Odatiy maktab CRM dasturlari va qog‘oz/Excel jurnal bilan solishtiring."/>
            <div className="lp-table-wrap">
              <table className="lp-table">
                <thead>
                  <tr>
                    <th>Imkoniyat</th>
                    <th className="lp-th-us">SchoolHub</th>
                    <th>Oddiy maktab CRM</th>
                    <th>Qog‘oz / Excel</th>
                  </tr>
                </thead>
                <tbody>
                  {COMPARE.map(([name, a, b, c]) => (<tr key={name}>
                      <td>{name}</td>
                      <td className="lp-td-us"><Cell v={a}/></td>
                      <td><Cell v={b}/></td>
                      <td><Cell v={c}/></td>
                    </tr>))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* ── Ulanish ── */}
        <section className="lp-sec">
          <div className="lp-wrap">
            <Head kicker="Ulanish" title="To‘rt qadamda ishga tushiring" text="Hamma texnik ishni o‘zimiz qilamiz — sizdan faqat maktab haqida ma’lumot."/>
            <ol className="lp-steps">
              {STEPS.map((s, i) => (<li key={s.title}>
                  <span className="lp-steps-n">{i + 1}</span>
                  <span className="lp-ic"><I d={s.icon}/></span>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </li>))}
            </ol>
          </div>
        </section>

        {/* ── Savollar ── */}
        <section id="savollar" className="lp-sec lp-soft">
          <div className="lp-wrap lp-faq-grid">
            <Head center={false} kicker="Savollar" title="Ko‘p beriladigan savollar" text={<>Javob topilmadimi? <a href="#aloqa">Bizga yozing</a> — tez javob beramiz.</>}/>
            <div className="lp-faq">
              {FAQ.map((f, i) => (<details key={f.q} open={i === 0}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>))}
            </div>
          </div>
        </section>

        {/* ── Aloqa ── */}
        <section id="aloqa" className="lp-sec">
          <div className="lp-wrap">
            <Head kicker="Aloqa" title="Bepul namoyish va buyurtma" text="Tizimni ulash, narxlar yoki namoyish haqida so‘rang — tez orada siz bilan bog‘lanamiz."/>
            <div className="lp-lead-grid">
              <LandingLeadForm/>
              <aside className="lp-contacts">
                <h3>Biz bilan bog‘lanish</h3>
                {CONTACTS.map((c) => (<a key={c.label} className="lp-contact" href={c.href} target={c.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">
                    <span className="lp-ic"><I d={c.icon} size={20}/></span>
                    <span>
                      <small>{c.label}</small>
                      <b>{c.value}</b>
                    </span>
                  </a>))}
                <p className="lp-contact-hours"><I d={IC.clock} size={16}/> Ish vaqti: Du–Sha, 9:00–19:00</p>
              </aside>
            </div>
          </div>
        </section>

        {/* ── Yakuniy CTA ── */}
        <section className="lp-sec lp-sec-tight">
          <div className="lp-wrap">
            <div className="lp-final">
              <div>
                <h2>Maktabingizni bugunoq nazoratga oling</h2>
                <p>Kabinetingiz tayyor bo‘lsa — tizimga kiring. Hali ulanmagan bo‘lsangiz — <a href="#aloqa">bepul namoyishga yoziling</a>.</p>
              </div>
              <div className="lp-final-cta">
                <a href="#aloqa" className="lp-btn lp-btn-light">Namoyishga yozilish</a>
                <LandingAuthButton className="lp-btn lp-btn-onDark" big/>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-grid">
          <div className="lp-foot-brand">
            <div className="lp-logo">
              <img src={APP_BRAND.logoSrc} alt="" width={30} height={30}/>
              <span>{APP_BRAND.name}</span>
            </div>
            <p>{APP_BRAND.tagline}</p>
          </div>
          <nav aria-label="Bo‘limlar">
            <b>Bo‘limlar</b>
            <a href="#kamera">Kamera AI</a>
            <a href="#modullar">Modullar</a>
            <a href="#rollar">Kimlar uchun</a>
            <a href="#savollar">Savollar</a>
          </nav>
          <nav aria-label="Aloqa">
            <b>Aloqa</b>
            {CONTACTS.map((c) => <a key={c.label} href={c.href} target={c.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{c.value}</a>)}
          </nav>
          <nav aria-label="Hujjatlar">
            <b>Kabinet</b>
            <a href="/login">Tizimga kirish</a>
            <a href="/privacy">Maxfiylik siyosati</a>
          </nav>
        </div>
        <div className="lp-wrap lp-foot-bottom">
          <span>© {new Date().getFullYear()} {APP_BRAND.domain}</span>
          <a href="/privacy">Maxfiylik siyosati</a>
        </div>
      </footer>
    </div>);
}

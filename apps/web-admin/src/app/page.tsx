import type { Metadata } from 'next';
import LandingAuthButton from './LandingAuthButton';
import LandingLeadForm from './LandingLeadForm';
import { APP_BRAND } from '@/lib/brand';
import './landing.css';

export const metadata: Metadata = {
    title: 'SchoolHub — kamera AI bilan xususiy maktab boshqaruvi',
    description: 'Yuzni tanib davomat, real vaqtda sinf nazorati, dars jadvali, jurnal, to‘lovlar (Payme, Click, Uzum), ish haqi, CRM, maktab avtobuslari GPS va ota-onalar ilovasi — bitta tizimda.',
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
    tv: 'M2 7h20v13H2zM17 2l-5 5-5-5',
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
};

const CONTACTS = [
    { icon: IC.phone2, label: 'Telefon', value: '+998 33 240 80 80', href: 'tel:+998332408080' },
    { icon: IC.tg, label: 'Telegram', value: '@temur_8080', href: 'https://t.me/temur_8080' },
    { icon: IC.mail, label: 'Email', value: 'temurxon8080@gmail.com', href: 'mailto:temurxon8080@gmail.com' },
];

const FEATURES = [
    { icon: IC.face, title: 'Yuz orqali davomat', text: 'Kamera o‘quvchi va xodimni yuzidan taniydi — “keldi/ketdi” avtomatik yoziladi, qo‘lda belgilash shart emas.' },
    { icon: IC.cam, title: 'Jonli kameralar', text: 'Barcha sinf va koridor kameralari brauzer yoki telefonda jonli. Har bir xona dars jadvaliga bog‘langan.' },
    { icon: IC.cal, title: 'Dars jadvali va qo‘ng‘iroqlar', text: 'Haftalik jadval, qo‘ng‘iroq tartibi, xonalar band-bo‘shligi, o‘qituvchi to‘qnashuvlarini avtomatik tekshirish.' },
    { icon: IC.book, title: 'Elektron jurnal', text: 'Har bir darsda davomat va baholar. Sinf rahbari, o‘quv ishlari bo‘yicha o‘rinbosar va direktor hammasini ko‘radi.' },
    { icon: IC.users, title: 'O‘quvchilar va ota-onalar', text: 'Shaxsiy kartochka, hujjatlar, vasiylar, shartnomalar va to‘liq tarix — bitta sahifada.' },
    { icon: IC.card, title: 'Oylik to‘lovlar', text: 'Payme, Click, Uzum orqali onlayn to‘lov, avtomatik hisob-kitob, qarzdorlar ro‘yxati va eslatmalar.' },
    { icon: IC.wallet, title: 'Ish haqi', text: 'Dars soati, davomat va stavka bo‘yicha oylik avtomatik hisoblanadi; ommaviy to‘lov va hisob varaqlari.' },
    { icon: IC.bus, title: 'Maktab avtobuslari (GPS)', text: 'Avtobuslar xaritada jonli, marshrut va tezlik nazorati, haydovchi va mexanik uchun alohida panel.' },
    { icon: IC.funnel, title: 'CRM va qabul', text: 'Instagram, Telegram va saytdan kelgan arizalar bitta voronkada — qo‘ng‘iroqdan shartnomagacha.' },
    { icon: IC.phone, title: 'Mobil ilova', text: 'Ota-ona farzandining davomati, bahosi, jadvali va to‘lovlarini telefonda ko‘radi, push-xabar oladi.' },
    { icon: IC.tv, title: 'TV-tablo', text: 'Maktab koridoridagi televizorda bugungi jadval va xonalar — real vaqtda yangilanadi.' },
    { icon: IC.chart, title: 'Hisobotlar va analitika', text: 'Tushum, xarajat, qarzdorlik, davomat va o‘zlashtirish bo‘yicha oyma-oy hisobotlar.' },
];

const COMPARE: Array<[string, boolean | string, boolean | string, boolean | string]> = [
    ['Kamera orqali yuzni tanib davomat olish', true, false, false],
    ['Darsda kim o‘tirganini real vaqtda ko‘rish', true, false, false],
    ['Notanish shaxs sinfga kirsa — darhol ko‘rinadi', true, false, false],
    ['Jadval + kamera + jurnal bir-biriga bog‘langan', true, false, false],
    ['Payme / Click / Uzum orqali onlayn to‘lov', true, 'Qisman', false],
    ['Ish haqini davomat va dars soatidan avtomatik hisoblash', true, 'Qisman', false],
    ['Maktab avtobuslari GPS nazorati', true, false, false],
    ['Ota-onalar uchun mobil ilova va push-xabarlar', true, 'Qisman', false],
    ['CRM: Instagram va Telegram arizalari', true, 'Qisman', false],
    ['Bir nechta filial bitta kabinetda', true, 'Qisman', false],
    ['O‘zbek tilida, mahalliy qo‘llab-quvvatlash', true, 'Qisman', true],
];

const ADVANTAGES = [
    { icon: IC.face, title: 'Davomatni hech kim “to‘g‘rilay” olmaydi', text: 'Jurnaldagi belgi emas — kamera kadri dalil. O‘quvchi darsga kelmagan bo‘lsa, buni tizim ko‘rsatadi, o‘qituvchi yoki o‘quvchi aytgani emas.' },
    { icon: IC.clock, title: 'Har dars boshida 5–7 daqiqa tejaladi', text: 'O‘qituvchi ro‘yxat o‘qimaydi. Kamera bir necha soniyada butun sinfni aniqlaydi, o‘qituvchi faqat tasdiqlaydi.' },
    { icon: IC.shield, title: 'Xavfsizlik — notanish shaxslar nazoratda', text: 'Bazada yo‘q yuz qizil ramka bilan belgilanadi. Begona odam sinf yoki koridorda paydo bo‘lsa, ma’muriyat buni darhol ko‘radi.' },
    { icon: IC.bell, title: 'Ota-ona kutmaydi — darhol biladi', text: 'Farzand maktabga kelgani, darsdan qolgani, bahosi va to‘lov muddati — hammasi telefoniga push-xabar bo‘lib boradi.' },
    { icon: IC.branch, title: 'Hamma narsa bitta tizimda', text: '5–6 ta alohida dastur (Excel, CRM, GPS, kamera, to‘lov) o‘rniga bitta kabinet. Ma’lumot bir marta kiritiladi va hamma joyda ishlaydi.' },
    { icon: IC.doc, title: 'Direktor uchun to‘liq shaffoflik', text: 'Qaysi sinf darsda, qaysi o‘qituvchi kechikdi, qancha tushum va qarz bor — telefondan, istalgan joydan.' },
];

const ROLES = [
    { title: 'Direktor', text: 'Butun maktab, filiallar, moliya va kameralar bitta dashboardda.' },
    { title: 'O‘qituvchi', text: 'Bugungi darslar, avtomatik davomat, baho qo‘yish — telefondan.' },
    { title: 'Sinf rahbari', text: 'O‘z sinfining davomati, baholari va ota-onalar bilan aloqa.' },
    { title: 'Buxgalter', text: 'To‘lovlar, qarzdorlar, xarajatlar va ish haqi hisob-kitobi.' },
    { title: 'Ota-ona', text: 'Farzandining kelib-ketishi, baholari, jadvali va to‘lovlari.' },
    { title: 'Haydovchi', text: 'Marshrut, avtobus holati va o‘quvchilarni olib ketish ro‘yxati.' },
];

const FAQ = [
    { q: 'Yuzni tanish uchun maxsus kamera kerakmi?', a: 'Yo‘q. Sinfdagi oddiy IP-kameralar (Hikvision, Dahua va boshqalar) yetarli. Filialdagi kompyuterga SchoolHub agenti o‘rnatiladi va u kameralarni tarmoqda o‘zi topadi.' },
    { q: 'Tizim qanday qilib o‘quvchini taniydi?', a: 'Avval kamera kadrida barcha yuzlar aniqlanadi (qizil ramka). So‘ng har bir yuz bazadagi o‘quvchi va xodim suratlari bilan solishtiriladi: tanilganlar ismi bilan, notanishlar esa qizil “Notanish” belgisi bilan ko‘rsatiladi.' },
    { q: 'Ma’lumotlar xavfsizmi?', a: 'Har bir maktab ma’lumotlari alohida. Kameralar va shaxsiy ma’lumotlarni faqat ruxsat berilgan rollar (masalan, direktor) ko‘radi. Kirish login va parol orqali.' },
    { q: 'Bir nechta filialim bor — bitta tizimda boshqarsa bo‘ladimi?', a: 'Ha. Har bir filialning sinflari, xodimlari, kameralari va moliyasi alohida, direktor esa hammasini bitta kabinetdan ko‘radi.' },
    { q: 'Ota-onalar uchun ilova bormi?', a: 'Ha, Android va iOS uchun mobil ilova bor: davomat, baholar, jadval, to‘lovlar va push-xabarlar.' },
];

function Cell({ v }: { v: boolean | string }) {
    if (v === true)
        return <span className="lp-yes"><I d={IC.check} size={18}/></span>;
    if (v === false)
        return <span className="lp-no"><I d={IC.x} size={16}/></span>;
    return <span className="lp-part">{v}</span>;
}

export default function Home() {
    return (<div className="lp">
      <header className="lp-nav">
        <div className="lp-wrap lp-nav-in">
          <a href="#top" className="lp-logo">
            <img src={APP_BRAND.logoSrc} alt="" width={34} height={34}/>
            <span>{APP_BRAND.name}</span>
          </a>
          <nav className="lp-links">
            <a href="#kamera">Kamera AI</a>
            <a href="#imkoniyatlar">Imkoniyatlar</a>
            <a href="#afzalliklar">Afzalliklar</a>
            <a href="#taqqoslash">Taqqoslash</a>
            <a href="#savollar">Savollar</a>
            <a href="#aloqa">Aloqa</a>
          </nav>
          <LandingAuthButton className="lp-btn lp-btn-primary lp-btn-sm"/>
        </div>
      </header>

      <main id="top">
        {/* ── Hero ── */}
        <section className="lp-hero">
          <div className="lp-wrap lp-hero-in">
            <div className="lp-hero-text">
              <span className="lp-pill"><span className="lp-dot"/> Sun’iy intellekt kameralar bilan</span>
              <h1>Maktabingizni <em>real vaqtda</em> ko‘ring va boshqaring</h1>
              <p className="lp-lead">
                SchoolHub — O‘zbekistondagi xususiy maktablar uchun yagona platforma. Kamera har bir
                o‘quvchini yuzidan taniydi, davomat o‘zi yoziladi, ota-ona darhol xabar oladi.
                Jadval, jurnal, to‘lovlar, ish haqi, CRM va avtobuslar — bitta kabinetda.
              </p>
              <div className="lp-cta">
                <LandingAuthButton className="lp-btn lp-btn-primary" big/>
                <a href="#kamera" className="lp-btn lp-btn-ghost">Qanday ishlaydi?</a>
              </div>
              <ul className="lp-hero-ticks">
                <li><I d={IC.check} size={16}/> Oddiy IP-kameralar bilan</li>
                <li><I d={IC.check} size={16}/> Payme · Click · Uzum</li>
                <li><I d={IC.check} size={16}/> Android va iOS ilova</li>
              </ul>
            </div>
            <figure className="lp-hero-shot">
              <div className="lp-live"><span className="lp-dot lp-dot-red"/> JONLI · 10-xona</div>
              <img src="/landing/face-recognition.jpg" alt="Sinf kamerasi: tizim o‘quvchilar va o‘qituvchini yuzidan tanib, ismlarini ko‘rsatmoqda" width={1230} height={694}/>
              <figcaption>
                <span><i className="sw sw-green"/> O‘qituvchi</span>
                <span><i className="sw sw-yellow"/> Tanilgan o‘quvchi</span>
                <span><i className="sw sw-red"/> Notanish / tekshirilmoqda</span>
              </figcaption>
            </figure>
          </div>
          <div className="lp-wrap"><div className="lp-stats">
            <div><b>~3 soniya</b><span>butun sinf davomati</span></div>
            <div><b>5–7 daqiqa</b><span>har darsda tejaladi</span></div>
            <div><b>12+ modul</b><span>bitta tizimda</span></div>
            <div><b>24/7</b><span>jonli nazorat</span></div>
          </div></div>
        </section>

        {/* ── Kamera AI ── */}
        <section id="kamera" className="lp-sec lp-dark">
          <div className="lp-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Kamera AI</span>
              <h2>O‘qituvchi sinfni real vaqtda nazorat qiladi</h2>
              <p>Kamera kadri ikki bosqichda tahlil qilinadi: avval xonadagi barcha yuzlar topiladi, keyin har biri kimligi aniqlanadi. Natija — jonli davomat va xavfsizlik.</p>
            </div>

            <div className="lp-step">
              <div className="lp-step-text">
                <span className="lp-step-n">1-bosqich</span>
                <h3>Yuzlarni aniqlash</h3>
                <p>Tizim kameradagi <b>har bir odamning yuzini</b> topadi va ramkaga oladi — oldingi qatordagilarni ham, orqa partadagilarni ham, yonga qarab o‘tirganlarni ham.</p>
                <ul className="lp-list">
                  <li><I d={IC.check} size={16}/> Bir kadrda o‘nlab yuzlar bir vaqtda</li>
                  <li><I d={IC.check} size={16}/> Burchak ostidagi va uzoqdagi yuzlar ham</li>
                  <li><I d={IC.check} size={16}/> Hali tanilmagan yuzlar vaqtincha <span className="tag tag-red">Notanish</span> deb belgilanadi</li>
                </ul>
              </div>
              <figure className="lp-shot">
                <img src="/landing/face-detection.jpg" alt="1-bosqich: kamera sinfdagi barcha yuzlarni aniqlab, qizil ramkaga olgan" width={1222} height={692} loading="lazy"/>
                <figcaption>7-b sinf · 10-xona — barcha yuzlar aniqlandi</figcaption>
              </figure>
            </div>

            <div className="lp-step lp-step-rev">
              <div className="lp-step-text">
                <span className="lp-step-n">2-bosqich</span>
                <h3>Kimligini tanish</h3>
                <p>Har bir yuz bazadagi o‘quvchi va xodim suratlari bilan solishtiriladi. Tanilganlar <b>ismi bilan</b> chiqadi va shu zahoti darsga “keldi” deb yoziladi.</p>
                <ul className="lp-list">
                  <li><span className="tag tag-green">Odilbek</span> yashil — o‘qituvchi/xodim, darsni boshlagan</li>
                  <li><span className="tag tag-yellow">Zulfiya</span> sariq — tanilgan o‘quvchi, davomatga yozildi</li>
                  <li><span className="tag tag-red">Notanish</span> qizil — bazada yo‘q yoki hali tanilmoqda</li>
                </ul>
              </div>
              <figure className="lp-shot">
                <img src="/landing/face-recognition.jpg" alt="2-bosqich: tizim o‘quvchilarni ismi bilan tanidi, o‘qituvchi yashil ramkada" width={1230} height={694} loading="lazy"/>
                <figcaption>Tanish jarayoni boshlandi — ismlar real vaqtda paydo bo‘lmoqda</figcaption>
              </figure>
            </div>

            <div className="lp-gain">
              <div><I d={IC.clock}/><b>Davomat o‘zi yoziladi</b><span>O‘qituvchi ro‘yxat o‘qimaydi — darsga vaqt qoladi.</span></div>
              <div><I d={IC.bell}/><b>Ota-onaga xabar</b><span>Farzand darsda yo‘q bo‘lsa — ota-ona darhol biladi.</span></div>
              <div><I d={IC.alert}/><b>Begona shaxs ogohlantirishi</b><span>Notanish odam sinfda — ma’muriyat ko‘radi.</span></div>
              <div><I d={IC.cal}/><b>Jadvalga bog‘langan</b><span>Qaysi xonada qaysi dars — kamera aniq biladi.</span></div>
            </div>
          </div>
        </section>

        {/* ── Imkoniyatlar ── */}
        <section id="imkoniyatlar" className="lp-sec">
          <div className="lp-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Imkoniyatlar</span>
              <h2>Maktab uchun kerak bo‘lgan hamma narsa</h2>
              <p>Qabuldan bitiruvgacha, darsdan to‘lovgacha — barcha jarayonlar bitta tizimda va bir-biriga bog‘langan.</p>
            </div>
            <div className="lp-grid">
              {FEATURES.map((f) => (<article key={f.title} className="lp-card">
                  <span className="lp-ic"><I d={f.icon}/></span>
                  <h3>{f.title}</h3>
                  <p>{f.text}</p>
                </article>))}
            </div>
          </div>
        </section>

        {/* ── Afzalliklar ── */}
        <section id="afzalliklar" className="lp-sec lp-soft">
          <div className="lp-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Nega SchoolHub?</span>
              <h2>Boshqa tizimlarda yo‘q imkoniyatlar</h2>
              <p>Oddiy maktab dasturlari faqat ma’lumotni saqlaydi. SchoolHub esa maktabda nima bo‘layotganini <b>o‘zi ko‘radi</b> va sizga aytadi.</p>
            </div>
            <div className="lp-adv">
              {ADVANTAGES.map((a) => (<article key={a.title}>
                  <span className="lp-ic lp-ic-teal"><I d={a.icon}/></span>
                  <div>
                    <h3>{a.title}</h3>
                    <p>{a.text}</p>
                  </div>
                </article>))}
            </div>
          </div>
        </section>

        {/* ── Taqqoslash ── */}
        <section id="taqqoslash" className="lp-sec">
          <div className="lp-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Taqqoslash</span>
              <h2>SchoolHub va boshqa yechimlar</h2>
              <p>Odatiy maktab CRM dasturlari va qog‘oz/Excel jurnal bilan solishtiring.</p>
            </div>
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

        {/* ── Rollar ── */}
        <section className="lp-sec lp-soft">
          <div className="lp-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Har kim uchun</span>
              <h2>Har bir rolga o‘z kabineti</h2>
              <p>Har bir foydalanuvchi faqat o‘ziga kerakli bo‘limlarni ko‘radi — ortiqcha narsa yo‘q, ruxsatsiz ma’lumot yo‘q.</p>
            </div>
            <div className="lp-roles">
              {ROLES.map((r) => (<div key={r.title}>
                  <b>{r.title}</b>
                  <span>{r.text}</span>
                </div>))}
            </div>
          </div>
        </section>

        {/* ── Savollar ── */}
        <section id="savollar" className="lp-sec">
          <div className="lp-wrap lp-faq-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Savollar</span>
              <h2>Ko‘p beriladigan savollar</h2>
            </div>
            <div className="lp-faq">
              {FAQ.map((f) => (<details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>))}
            </div>
          </div>
        </section>

        {/* ── Bog‘lanish va buyurtma ── */}
        <section id="aloqa" className="lp-sec lp-soft">
          <div className="lp-wrap">
            <div className="lp-head">
              <span className="lp-kicker">Aloqa</span>
              <h2>Bog‘lanish va buyurtma</h2>
              <p>Tizimni ulash, narxlar yoki demo haqida so‘rang — tez orada siz bilan bog‘lanamiz.</p>
            </div>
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
                <p className="lp-contact-hours">Ish vaqti: Du–Sha, 9:00–19:00</p>
              </aside>
            </div>
          </div>
        </section>

        {/* ── CTA ── */}
        <section className="lp-sec">
          <div className="lp-wrap">
            <div className="lp-final">
              <div>
                <h2>Maktabingizni bugunoq nazoratga oling</h2>
                <p>Kabinetingiz tayyor bo‘lsa — tizimga kiring. Hali ulanmagan bo‘lsangiz — <a href="#aloqa">buyurtma qoldiring</a>.</p>
              </div>
              <LandingAuthButton className="lp-btn lp-btn-light" big/>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-in">
          <div className="lp-logo">
            <img src={APP_BRAND.logoSrc} alt="" width={28} height={28}/>
            <span>{APP_BRAND.name}</span>
          </div>
          <span>© {new Date().getFullYear()} {APP_BRAND.domain} · {APP_BRAND.tagline}</span>
          <div className="lp-foot-links">
            <a href="/privacy">Maxfiylik siyosati</a>
            <a href="/login">Kirish</a>
          </div>
        </div>
      </footer>
    </div>);
}

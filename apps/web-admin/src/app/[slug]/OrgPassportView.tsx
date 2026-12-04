'use client';

import { APP_BRAND } from '@/lib/brand';

export type PassportContact = { role: string; name: string; phone: string };

export type PassportData = {
  name: string;
  slug: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  region: string | null;
  district: string | null;
  inn: string | null;
  licenseNo: string | null;
  logoUrl: string | null;
  primaryColor: string;
  licenseCategories: string[];
  tagline: string;
  about: string;
  telegram: string | null;
  mapUrl: string | null;
  contacts: PassportContact[];
  branches: Array<{ name: string; address: string | null; phone: string | null }>;
  stats: {
    vehicles: number;
    instructors: number;
    groups: number;
    studentsTotal: number;
    studentsLearning: number;
    studentsGraduated: number;
    branches: number;
  };
};

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) {
    return `+${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10)}`;
  }
  return phone;
}

function telHref(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits ? `tel:+${digits}` : undefined;
}

function telegramHref(raw: string) {
  const t = raw.trim();
  if (!t) return null;
  if (t.startsWith('http')) return t;
  if (t.startsWith('t.me/')) return `https://${t}`;
  if (t.startsWith('@')) return `https://t.me/${t.slice(1)}`;
  return `https://t.me/${t.replace(/^\/+/, '')}`;
}

function placeLabel(data: PassportData) {
  return [data.district, data.region].filter(Boolean).join(' · ') || data.address || '';
}

export function OrgPassportView({ data }: { data: PassportData }) {
  const accent = data.primaryColor || '#0f766e';
  const tg = data.telegram ? telegramHref(data.telegram) : null;
  const primaryPhone = data.contacts[0]?.phone || data.phone;
  const place = placeLabel(data);

  const stats = [
    {
      value: data.stats.studentsLearning,
      label: 'Hozir o‘qiyotganlar',
      hint: 'Kursda faol yurgan o‘quvchilar — guruhlarda nazariya va amaliyot bilan',
    },
    {
      value: data.stats.studentsGraduated,
      label: 'Guvohnoma olganlar',
      hint: 'Maktabni muvaffaqiyatli bitirgan o‘quvchilar',
    },
    {
      value: data.stats.vehicles,
      label: 'O‘quv mashinalari',
      hint: 'Amaliy mashg‘ulotlar uchun tayyor o‘quv avtomobillari parki',
    },
    {
      value: data.stats.instructors,
      label: 'Instruktor va o‘qituvchilar',
      hint: 'Nazariya o‘qituvchilari va amaliyot instruktorlari jamoasi',
    },
    {
      value: data.stats.groups,
      label: 'Faol guruhlar',
      hint: 'Hozir ishlayotgan o‘quv guruhlari — qulay jadval bilan',
    },
    {
      value: data.stats.studentsTotal,
      label: 'Umumiy o‘quvchi bazasi',
      hint: 'Tizimga kiritilgan barcha o‘quvchilar — tajriba va ishonch ko‘rsatkichi',
    },
  ];

  return (
    <main className="org-pass" style={{ ['--org-accent' as string]: accent }}>
      <header className="org-pass__hero">
        <div className="org-pass__hero-bg" aria-hidden>
          <span className="org-pass__hero-glow org-pass__hero-glow--a" />
          <span className="org-pass__hero-glow org-pass__hero-glow--b" />
          <span className="org-pass__hero-road" />
          <span className="org-pass__hero-horizon" />
          <svg className="org-pass__hero-mark" viewBox="0 0 240 120" fill="none" aria-hidden>
            <path
              d="M18 78c28-34 62-52 102-52s74 18 102 52"
              stroke="currentColor"
              strokeWidth="2.5"
              opacity="0.35"
            />
            <path
              d="M40 88c22-26 48-40 80-40s58 14 80 40"
              stroke="currentColor"
              strokeWidth="1.5"
              opacity="0.22"
            />
            <circle cx="120" cy="36" r="7" fill="currentColor" opacity="0.45" />
            <rect x="78" y="62" width="84" height="28" rx="10" fill="currentColor" opacity="0.18" />
            <circle cx="94" cy="90" r="9" stroke="currentColor" strokeWidth="2" opacity="0.4" />
            <circle cx="146" cy="90" r="9" stroke="currentColor" strokeWidth="2" opacity="0.4" />
          </svg>
        </div>

        <div className="org-pass__hero-inner">
          {place ? <p className="org-pass__place">{place}</p> : null}
          <p className="org-pass__eyebrow">Rasmiy maktab passporti</p>
          <h1 className="org-pass__brand">{data.name}</h1>
          <p className="org-pass__tagline">{data.tagline}</p>
          <p className="org-pass__hero-note">
            Yozilish, narx va guruhlar haqida — bir qo‘ng‘iroqda. Telegram orqali ham savol berishingiz mumkin.
          </p>
          <div className="org-pass__hero-cta">
            {primaryPhone ? (
              <a className="org-pass__btn org-pass__btn--primary" href={telHref(primaryPhone)}>
                Qo‘ng‘iroq qilish
              </a>
            ) : null}
            {tg ? (
              <a className="org-pass__btn org-pass__btn--ghost" href={tg} target="_blank" rel="noreferrer">
                Telegramga yozish
              </a>
            ) : null}
          </div>
        </div>
      </header>

      <section className="org-pass__section org-pass__stats" aria-label="Statistika">
        <div className="org-pass__wrap">
          <h2 className="org-pass__h2">Nima uchun ishonch bildirishingiz mumkin</h2>
          <p className="org-pass__lead org-pass__lead--rich">
            Pastdagi raqamlar reklama emas — maktabning ishchi tizimidan olinadigan jonli holat.
            Necha kishi hozir o‘qiyotgani, nechta mashina amaliyotga tayyorligi, nechta bitiruvchi
            guvohnomaga chiqqani — shu yerda ko‘rasiz. Shu ochiqlik sizga to‘g‘ri tanlov qilishga yordam beradi.
          </p>
          <div className="org-pass__stat-grid">
            {stats.map((s) => (
              <div key={s.label} className="org-pass__stat">
                <strong>{s.value.toLocaleString('ru-RU')}</strong>
                <span className="org-pass__stat-label">{s.label}</span>
                <span className="org-pass__stat-hint">{s.hint}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="org-pass__section" aria-label="Haqida">
        <div className="org-pass__wrap org-pass__two">
          <div>
            <h2 className="org-pass__h2">Nima uchun biz?</h2>
            <p className="org-pass__about">{data.about}</p>
            {data.licenseCategories.length > 0 && (
              <>
                <h3 className="org-pass__h3">O‘qitiladigan toifalar</h3>
                <div className="org-pass__cats">
                  {data.licenseCategories.map((c) => (
                    <span key={c} className="org-pass__cat">
                      {c}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className="org-pass__meta">
            <h3 className="org-pass__h3">Manzil</h3>
            <p>{data.address || '—'}</p>
            {(data.inn || data.licenseNo) && (
              <>
                <h3 className="org-pass__h3">Rekvizitlar</h3>
                <ul className="org-pass__list">
                  {data.inn ? <li>INN: {data.inn}</li> : null}
                  {data.licenseNo ? <li>Litsenziya: {data.licenseNo}</li> : null}
                </ul>
              </>
            )}
            {data.branches.length > 0 && (
              <>
                <h3 className="org-pass__h3">Filiallar</h3>
                <ul className="org-pass__list">
                  {data.branches.map((b) => (
                    <li key={b.name}>
                      <strong>{b.name}</strong>
                      {b.address ? ` — ${b.address}` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </section>

      <section className="org-pass__section org-pass__contacts" aria-label="Kontaktlar">
        <div className="org-pass__wrap">
          <h2 className="org-pass__h2">Bog‘lanish</h2>
          <p className="org-pass__lead org-pass__lead--on-dark">
            Yozilmoqchimisiz yoki savolingiz bormi? To‘g‘ridan-to‘g‘ri qo‘ng‘iroq qiling — raqamni
            bosish kifoya. Telegram orqali ham tez javob olasiz.
          </p>
          <div className="org-pass__contact-grid">
            {data.contacts.map((c) => (
              <a key={`${c.role}-${c.phone}`} className="org-pass__contact" href={telHref(c.phone)}>
                <span className="org-pass__contact-role">{c.role}</span>
                <strong className="org-pass__contact-name">{c.name}</strong>
                <span className="org-pass__contact-phone">{formatPhone(c.phone)}</span>
                <span className="org-pass__contact-action">Qo‘ng‘iroq</span>
              </a>
            ))}
          </div>
          {tg ? (
            <p className="org-pass__tg">
              Telegram kanal / chat:{' '}
              <a href={tg} target="_blank" rel="noreferrer">
                {data.telegram?.replace(/^https?:\/\//, '')}
              </a>
            </p>
          ) : null}
        </div>
      </section>

      <footer className="org-pass__footer">
        <div className="org-pass__wrap">
          <span>{data.name}</span>
          <span>
            <a href={`/${data.slug}/card`} style={{ color: '#fbbf24', fontWeight: 700 }}>
              Tashrif qog‘ozi / QR
            </a>
            {' · '}
            {APP_BRAND.domain}/{data.slug}
          </span>
        </div>
      </footer>

      {(primaryPhone || tg) && (
        <nav className="org-pass__mobile-bar" aria-label="Tezkor aloqa">
          {primaryPhone ? (
            <a className="org-pass__mobile-bar-btn org-pass__mobile-bar-btn--call" href={telHref(primaryPhone)}>
              Qo‘ng‘iroq
            </a>
          ) : null}
          {tg ? (
            <a
              className="org-pass__mobile-bar-btn org-pass__mobile-bar-btn--tg"
              href={tg}
              target="_blank"
              rel="noreferrer"
            >
              Telegram
            </a>
          ) : null}
        </nav>
      )}
    </main>
  );
}

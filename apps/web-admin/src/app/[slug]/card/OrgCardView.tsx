'use client';

import { useCallback, useState } from 'react';
import type { PassportData } from '../OrgPassportView';

export type PassportCardData = PassportData & {
  passportUrl: string;
  qrDataUrl: string;
};

type CardContact = { role: string; phone: string };

function formatPhone(phone: string) {
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('998')) {
    return `+${digits.slice(0, 3)} ${digits.slice(3, 5)} ${digits.slice(5, 8)} ${digits.slice(8, 10)} ${digits.slice(10)}`;
  }
  return phone;
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('QR yuklanmadi'));
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (lines.length >= maxLines) break;
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length > maxLines) return lines.slice(0, maxLines);
  return lines;
}

async function renderCardPng(opts: {
  name: string;
  place: string;
  phones: CardContact[];
  passportUrl: string;
  qrDataUrl: string;
  qrPngUrl?: string;
}) {
  await document.fonts.ready;

  // ~400 DPI: 90×50 mm → 1417×787 px (aniq chop / yuklash)
  const mm = 15.75;
  const W = Math.round(90 * mm);
  const H = Math.round(50 * mm);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
  if (!ctx) throw new Error('Canvas yo‘q');

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Fon — kontrastliroq
  ctx.fillStyle = '#fffdf8';
  ctx.fillRect(0, 0, W, H);

  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#f59e0b');
  grad.addColorStop(1, '#0f766e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, Math.round(3.2 * mm), H);

  ctx.strokeStyle = 'rgba(11, 31, 28, 0.22)';
  ctx.lineWidth = Math.max(2, 0.35 * mm);
  ctx.strokeRect(1, 1, W - 2, H - 2);

  const leftX = Math.round(5.5 * mm);
  const leftMax = Math.round(48 * mm);
  let y = Math.round(6.2 * mm);

  ctx.fillStyle = '#3f4f4a';
  ctx.font = `700 ${Math.round(2.6 * mm)}px Figtree, system-ui, sans-serif`;
  ctx.fillText('XUSUSIY MAKTAB', leftX, y);
  y += Math.round(5.6 * mm);

  ctx.fillStyle = '#061512';
  ctx.font = `800 ${Math.round(4.6 * mm)}px Syne, Figtree, system-ui, sans-serif`;
  const nameLines = wrapText(ctx, opts.name, leftMax, 2);
  for (const line of nameLines) {
    ctx.fillText(line, leftX, y);
    y += Math.round(5 * mm);
  }
  y += Math.round(0.8 * mm);

  if (opts.place) {
    ctx.fillStyle = '#0b5f58';
    ctx.font = `700 ${Math.round(2.5 * mm)}px Figtree, system-ui, sans-serif`;
    ctx.fillText(opts.place, leftX, y);
    y += Math.round(4.2 * mm);
  }

  const phoneBlock = opts.phones.length * Math.round(6.6 * mm);
  const phoneStart = Math.max(y + Math.round(1.2 * mm), H - Math.round(4.2 * mm) - phoneBlock);
  let py = phoneStart;
  for (const c of opts.phones) {
    ctx.fillStyle = '#3f4f4a';
    ctx.font = `700 ${Math.round(2.15 * mm)}px Figtree, system-ui, sans-serif`;
    ctx.fillText(c.role.toUpperCase(), leftX, py);
    py += Math.round(3 * mm);
    ctx.fillStyle = '#061512';
    ctx.font = `800 ${Math.round(3 * mm)}px Figtree, system-ui, sans-serif`;
    ctx.fillText(formatPhone(c.phone), leftX, py);
    py += Math.round(3.8 * mm);
  }

  let qr: HTMLImageElement;
  try {
    qr = await loadImage(opts.qrPngUrl || opts.qrDataUrl);
  } catch {
    qr = await loadImage(opts.qrDataUrl);
  }

  const qrSize = Math.round(28 * mm);
  const qrX = W - Math.round(4 * mm) - qrSize;
  const qrY = Math.round(5.5 * mm);
  const pad = Math.round(1.2 * mm);

  ctx.fillStyle = '#ffffff';
  roundRect(ctx, qrX - pad, qrY - pad, qrSize + pad * 2, qrSize + pad * 2, Math.round(1.4 * mm));
  ctx.fill();
  ctx.strokeStyle = 'rgba(11, 31, 28, 0.18)';
  ctx.lineWidth = Math.max(1, 0.28 * mm);
  ctx.stroke();

  // QR — smoothing o‘chiriladi (moduallar xira bo‘lmasin)
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, qrX, qrY, qrSize, qrSize);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = '#0b5f58';
  ctx.font = `800 ${Math.round(2.35 * mm)}px Figtree, system-ui, sans-serif`;
  ctx.textAlign = 'center';
  const cx = qrX + qrSize / 2;
  ctx.fillText('QR NI SKANERLANG', cx, qrY + qrSize + Math.round(3.4 * mm));

  ctx.fillStyle = '#3f4f4a';
  ctx.font = `700 ${Math.round(2.05 * mm)}px Figtree, system-ui, sans-serif`;
  const url = opts.passportUrl.replace(/^https?:\/\//, '');
  const urlLines = wrapText(ctx, url, Math.round(34 * mm), 2);
  let uy = qrY + qrSize + Math.round(5.8 * mm);
  for (const line of urlLines) {
    ctx.fillText(line, cx, uy);
    uy += Math.round(2.6 * mm);
  }
  ctx.textAlign = 'left';

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error('PNG yaratilmadi'));
        else resolve(blob);
      },
      'image/png',
    );
  });
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function CardFace({
  data,
  phones,
  place,
}: {
  data: PassportCardData;
  phones: CardContact[];
  place: string;
}) {
  return (
    <article className="org-card" aria-label="Tashrif qog‘ozi">
      <div className="org-card__accent" aria-hidden />
      <div className="org-card__body">
        <div className="org-card__left">
          <p className="org-card__eyebrow">Maktab</p>
          <h2 className="org-card__name">{data.name}</h2>
          {place ? <p className="org-card__place">{place}</p> : null}
          <ul className="org-card__phones">
            {phones.map((c) => (
              <li key={`${c.role}-${c.phone}`}>
                <span>{c.role}</span>
                <strong>{formatPhone(c.phone)}</strong>
              </li>
            ))}
          </ul>
        </div>
        <div className="org-card__right">
          <img className="org-card__qr" src={data.qrDataUrl} alt="Passport QR kod" />
          <p className="org-card__scan">QR ni skanerlang</p>
          <p className="org-card__url">{data.passportUrl.replace(/^https?:\/\//, '')}</p>
        </div>
      </div>
    </article>
  );
}

export function OrgCardView({ data }: { data: PassportCardData }) {
  const phones = data.contacts
    .filter((c) => !/^direktor$/i.test(c.role.trim()))
    .slice(0, 3);
  const place = [data.district, data.region].filter(Boolean).join(', ') || data.address || '';
  const [downloading, setDownloading] = useState(false);

  const downloadPng = useCallback(async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const apiBase = (process.env.NEXT_PUBLIC_API_URL || '/api/v1').replace(/\/$/, '');
      const blob = await renderCardPng({
        name: data.name,
        place,
        phones,
        passportUrl: data.passportUrl,
        qrDataUrl: data.qrDataUrl,
        qrPngUrl: `${apiBase}/public/orgs/${data.slug}/passport-qr.png`,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.slug}-tashrifnoma.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      window.alert('PNG yuklab bo‘lmadi. Qayta urinib ko‘ring.');
    } finally {
      setDownloading(false);
    }
  }, [data, downloading, phones, place]);

  return (
    <main className="org-card-page">
      <div className="org-card-toolbar no-print">
        <div>
          <h1>Tashrif qog‘ozi</h1>
          <p>
            QR skaner → <strong>{data.passportUrl.replace(/^https?:\/\//, '')}</strong>
          </p>
        </div>
        <div className="org-card-toolbar__actions">
          <a className="org-card-btn org-card-btn--ghost" href={`/${data.slug}`}>
            Passport
          </a>
          <button
            type="button"
            className="org-card-btn org-card-btn--ghost"
            onClick={() => void downloadPng()}
            disabled={downloading}
          >
            {downloading ? 'Yuklanmoqda…' : 'QR PNG'}
          </button>
          <button type="button" className="org-card-btn org-card-btn--primary" onClick={() => window.print()}>
            Chop etish / PDF
          </button>
        </div>
      </div>

      <div className="org-card-sheet">
        {[0, 1, 2, 3].map((copy) => (
          <CardFace key={copy} data={data} phones={phones} place={place} />
        ))}
      </div>

      <p className="org-card-hint no-print">
        «QR PNG» — bitta tashrifnoma rasmi. Chop etishda A4 varaqqa 4 ta vizitka (90×50 mm) joylashadi.
        Telefon kamerasi bilan QR ni skanerlang — passport sahifasi ochiladi.
      </p>
    </main>
  );
}

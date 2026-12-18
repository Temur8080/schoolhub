import { formatDate as uzFormatDate, formatDateTime as uzFormatDateTime } from './format';
type Cell = string | number | null | undefined;

// Fayl nomining boshidan (masalan "qarzdorlar_2026-12-01_2026-12-31") jadval sarlavhasi
const SHEET_TITLES: Record<string, string> = {
  'sinflar-tolov': 'Sinflar bo‘yicha to‘lovlar',
  qarzdorlar: 'Qarzdorlar',
  kirimlar: 'Kirimlar tarixi',
  'ish-haqi-qoldiq': 'Ish haqi qoldiqlari',
  'berilgan-ish-haqi': 'Berilgan ish haqi',
  'ish-haqqi': 'Ish haqi',
  xarajatlar: 'Xarajatlar',
  moliya: 'Moliya',
  qabul: 'Qabul',
  'davomat-sinflar': 'Sinflar davomati',
  oqituvchilar: 'O‘qituvchilar yuklamasi',
  transport: 'Transport',
  crm: 'CRM murojaatlari',
  umumiy: 'Umumiy ko‘rsatkichlar',
  davomat: 'Davomat jurnali',
};

export function xlsxTitle(filename: string) {
  const base = filename.replace(/\.(csv|xlsx)$/i, '');
  const dates = (base.match(/\d{4}-\d{2}(-\d{2})?/g) ?? []).map((d) => d.split('-').reverse().join('.'));
  const key = Object.keys(SHEET_TITLES).sort((x, y) => y.length - x.length).find((k) => base.startsWith(k));
  const name = key ? SHEET_TITLES[key] : base.split('_')[0].replace(/-/g, ' ');
  // davomat-5-A-2026-12 → sinf nomini ham qoldiramiz
  const extra = key === 'davomat' ? base.slice(key.length).replace(/\d{4}-\d{2}.*$/, '').replace(/^-|-$/g, '') : '';
  return [name.charAt(0).toUpperCase() + name.slice(1), extra, dates.join(' – ')].filter(Boolean).join(' · ');
}

/** Bezatilgan .xlsx: sarlavha, rangli ustun nomlari, filtr, muzlatilgan sarlavha, raqam formati, kenglik avtomatik. */
export async function downloadXlsx(filename: string, headers: string[], rows: Cell[][]) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SchoolHub';
  const title = xlsxTitle(filename);
  const ws = wb.addWorksheet(title.split(' · ')[0].slice(0, 31).replace(/[\\/?*[\]:]/g, ''), {
    views: [{ state: 'frozen', ySplit: 3, showGridLines: false }],
  });
  const n = headers.length;
  const PRIMARY = 'FF4F6BFF';
  const border = { style: 'thin' as const, color: { argb: 'FFE2E8F0' } };

  // 1-qator: sarlavha, 2-qator: kim/qachon
  ws.mergeCells(1, 1, 1, Math.max(1, n));
  const t = ws.getCell(1, 1);
  t.value = title;
  t.font = { name: 'Calibri', bold: true, size: 15, color: { argb: 'FF1E293B' } };
  t.alignment = { vertical: 'middle' };
  ws.getRow(1).height = 28;
  ws.mergeCells(2, 1, 2, Math.max(1, n));
  const sub = ws.getCell(2, 1);
  const now = new Date();
  sub.value = `SchoolHub · yuklab olingan: ${uzFormatDateTime(now.toISOString())} · ${rows.length} ta qator`;
  sub.font = { name: 'Calibri', italic: true, size: 10, color: { argb: 'FF64748B' } };
  ws.getRow(2).height = 18;

  // 3-qator: ustun nomlari
  const head = ws.getRow(3);
  headers.forEach((h, i) => {
    const c = head.getCell(i + 1);
    c.value = h;
    c.font = { name: 'Calibri', bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: PRIMARY } };
    c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    c.border = { top: border, bottom: border, left: border, right: border };
  });
  head.height = 30;

  rows.forEach((r, ri) => {
    const row = ws.getRow(ri + 4);
    r.forEach((v, ci) => {
      const c = row.getCell(ci + 1);
      c.value = v == null || v === '' ? null : v;
      c.font = { name: 'Calibri', size: 11, color: { argb: 'FF1E293B' } };
      if (typeof v === 'number') {
        c.numFmt = Number.isInteger(v) ? '#,##0' : '#,##0.0#';
        c.alignment = { horizontal: 'right', vertical: 'middle' };
      } else {
        c.alignment = { vertical: 'middle', wrapText: false };
      }
      c.border = { bottom: border };
      if (ri % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F6FF' } };
    });
    row.height = 20;
  });

  // Kenglik: ma'lumot uzunligiga qarab (sarlavha uzun bo'lsa o'raladi)
  headers.forEach((h, i) => {
    let w = Math.min(h.length, 16);
    for (const r of rows) {
      const v = r[i];
      const len = v == null ? 0 : typeof v === 'number' ? v.toLocaleString('en-US').length : String(v).length;
      if (len > w) w = len;
    }
    ws.getColumn(i + 1).width = Math.max(6, Math.min(48, w + 3));
  });
  if (n > 0) ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3 + rows.length, column: n } };

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename.replace(/\.(csv|xlsx)$/i, '')}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function localToday() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export function localMonthStart() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-01`;
}

export function localMonthValue() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}`;
}

export function monthRange(monthValue: string): { from: string; to: string } {
  const m = /^(\d{4})-(\d{2})$/.exec(monthValue.trim());
  if (!m) {
    return { from: localMonthStart(), to: localToday() };
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const from = `${m[1]}-${m[2]}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const to = `${m[1]}-${m[2]}-${String(lastDay).padStart(2, '0')}`;
  return { from, to };
}

const UZ_MONTHS = [
  'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun',
  'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr',
];

export function formatMonthUz(monthValue: string) {
  const m = /^(\d{4})-(\d{2})$/.exec(monthValue.trim());
  if (!m) return monthValue;
  const monthIndex = Number(m[2]) - 1;
  const label = UZ_MONTHS[monthIndex];
  if (!label) return monthValue;
  return `${label} ${m[1]}`;
}

export function formatDateTime(iso: string | null | undefined) {
  return uzFormatDateTime(iso);
}

export function formatDate(iso: string | null | undefined) {
  return uzFormatDate(iso);
}

#!/usr/bin/env node
/**
 * Paynet tester formatidagi 17 ta tekshiruv + HTML hisobot.
 *
 *   PAYNET_URL=... PAYNET_USER=... PAYNET_PASS=... PAYNET_SERVICE_ID=1 \
 *   PAYNET_CLIENT=901234567 PAYNET_MISSING_CLIENT=900000001 \
 *   REPORT_HTML=/path/report.html node scripts/paynet-report.mjs
 *
 * Diqqat: bitta to'lov yaratadi va bekor qiladi (REFUNDED yozuv qoladi) — test o'quvchida ishlating.
 * Bu SchoolHub ichki testi; Paynet rasmiy hisoboti emas.
 */
import { writeFileSync } from 'node:fs';

const URL_ = process.env.PAYNET_URL;
const USER = process.env.PAYNET_USER;
const PASS = process.env.PAYNET_PASS;
const SID = Number(process.env.PAYNET_SERVICE_ID || 1);
const CLIENT = process.env.PAYNET_CLIENT;
const MISSING = process.env.PAYNET_MISSING_CLIENT || '900000001';
const AMOUNT = Number(process.env.PAYNET_AMOUNT || 100000); // tiyin
const OUT = process.env.REPORT_HTML;
if (!URL_ || !USER || !PASS || !CLIENT) {
    console.error('PAYNET_URL, PAYNET_USER, PAYNET_PASS, PAYNET_CLIENT kerak');
    process.exit(2);
}

const auth = (u, p) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
let rid = 0;
async function rpc(method, params, pass = PASS) {
    const id = ++rid;
    const t0 = performance.now();
    const res = await fetch(URL_, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: auth(USER, pass) },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    });
    const json = await res.json().catch(() => null);
    return { ms: Math.round(performance.now() - t0), http: res.status, json };
}
const code = (r) => r.json?.error?.code;
const pad = (n) => String(n).padStart(2, '0');
function tashkent(d = new Date()) {
    const t = new Date(d.getTime() + 5 * 3600e3);
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}

const results = [];
function rec(group, name, method, r, ok, expect) {
    results.push({ group, name, method, ms: r.ms, ok: !!ok, expect, got: r.json?.error ? `error ${code(r)}` : 'result' });
}
const responseFields = {};

const started = performance.now();
const fields = { client_id: CLIENT };
const trn = Number(String(Date.now()).slice(-9));
const time = tashkent();

// 1. Доступ
let r = await rpc('GetInformation', { serviceId: SID, fields }, PASS + '_wrong');
rec('Доступ', 'Неверный пароль', 'GetInformation', r, code(r) === 412, '412');

// 2-4. Поиск клиента
r = await rpc('GetInformation', { serviceId: SID + 999, fields });
rec('Поиск клиента', 'Неверный serviceId', 'GetInformation', r, code(r) === 305, '305');
r = await rpc('GetInformation', { serviceId: SID, fields: { client_id: MISSING } });
rec('Поиск клиента', 'Клиент не найден', 'GetInformation', r, code(r) === 302, '302');
r = await rpc('GetInformation', { serviceId: SID, fields });
rec('Поиск клиента', 'Клиент найден', 'GetInformation', r, r.json?.result?.status === '0', 'status "0"');
responseFields.GetInformation = r.json?.result?.fields || {};
const balBefore = r.json?.result?.fields?.balance;

// 5-9. Платёж
r = await rpc('PerformTransaction', { serviceId: SID, transactionId: trn + 1, transactionTime: time, amount: AMOUNT, fields: { client_id: MISSING } });
rec('Платёж', 'Клиент не найден', 'PerformTransaction', r, code(r) === 302, '302');
r = await rpc('PerformTransaction', { serviceId: SID, transactionId: trn + 2, transactionTime: time, amount: -100, fields });
rec('Платёж', 'Неверная сумма', 'PerformTransaction', r, code(r) === 413, '413');
r = await rpc('PerformTransaction', { serviceId: SID, transactionId: trn, transactionTime: time, amount: AMOUNT, fields });
const providerTrnId = r.json?.result?.providerTrnId;
rec('Платёж', 'Успешный платёж', 'PerformTransaction', r, Number.isInteger(providerTrnId), 'providerTrnId');
responseFields.PerformTransaction = r.json?.result?.fields || {};
r = await rpc('PerformTransaction', { serviceId: SID, transactionId: trn, transactionTime: time, amount: AMOUNT, fields });
rec('Платёж', 'Дубль transactionId', 'PerformTransaction', r, code(r) === 201, '201');
r = await rpc('GetInformation', { serviceId: SID, fields });
rec('Платёж', 'Баланс вырос на сумму платежа', 'GetInformation', r,
    typeof balBefore === 'number' && r.json?.result?.fields?.balance === balBefore + AMOUNT / 100, `balance +${AMOUNT / 100} so'm`);

// 10-11. Статус транзакции
r = await rpc('CheckTransaction', { serviceId: SID, transactionId: trn, transactionTime: time });
rec('Статус транзакции', 'Платёж проведён', 'CheckTransaction', r, r.json?.result?.transactionState === 1 && r.json?.result?.providerTrnId === providerTrnId, 'state 1');
r = await rpc('CheckTransaction', { serviceId: SID, transactionId: trn + 777, transactionTime: time });
rec('Статус транзакции', 'Несуществующий transactionId', 'CheckTransaction', r, code(r) === 203, '203');

// 12. Выписка
const from = tashkent(new Date(Date.now() - 3600e3));
const to = tashkent(new Date(Date.now() + 3600e3));
r = await rpc('GetStatement', { serviceId: SID, dateFrom: from, dateTo: to });
const inSt = (r.json?.result?.statements || []).find((s) => String(s.transactionId) === String(trn));
rec('Выписка', 'Платёж в выписке', 'GetStatement', r, !!inSt && inSt.amount === AMOUNT, 'есть, сумма верна');

// 13-17. Отмена платежа
r = await rpc('CancelTransaction', { serviceId: SID, transactionId: trn, transactionTime: time });
rec('Отмена платежа', 'Отмена платежа', 'CancelTransaction', r, r.json?.result?.transactionState === 2, 'state 2');
r = await rpc('CancelTransaction', { serviceId: SID, transactionId: trn, transactionTime: time });
rec('Отмена платежа', 'Повторная отмена', 'CancelTransaction', r, code(r) === 202, '202');
r = await rpc('CheckTransaction', { serviceId: SID, transactionId: trn, transactionTime: time });
rec('Отмена платежа', 'Статус после отмены', 'CheckTransaction', r, r.json?.result?.transactionState === 2, 'state 2');
r = await rpc('GetStatement', { serviceId: SID, dateFrom: from, dateTo: to });
rec('Отмена платежа', 'Отменённой нет в выписке', 'GetStatement', r,
    !(r.json?.result?.statements || []).some((s) => String(s.transactionId) === String(trn)), 'нет в выписке');
r = await rpc('GetInformation', { serviceId: SID, fields });
rec('Отмена платежа', 'Баланс вернулся', 'GetInformation', r, r.json?.result?.fields?.balance === balBefore, 'balance как до платежа');

const total = ((performance.now() - started) / 1000).toFixed(1);
const passed = results.filter((x) => x.ok).length;
for (const [i, x] of results.entries()) console.log(`${String(i + 1).padStart(2)} ${x.ok ? '✔' : '✘'} ${x.group}: ${x.name} (${x.method}, ${x.ms} мс)`);
console.log(`Итог: ${passed} из ${results.length}, ${total} с`);

if (OUT) {
    const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const groups = [
        ['Доступ', 'Проверка логина и пароля.'],
        ['Поиск клиента', 'Метод GetInformation: услуга и клиент.'],
        ['Платёж', 'Метод PerformTransaction: оплата, ошибки и баланс.'],
        ['Статус транзакции', 'Метод CheckTransaction.'],
        ['Выписка', 'Метод GetStatement: в выписке только успешные транзакции.'],
        ['Отмена платежа', 'Методы CancelTransaction, CheckTransaction, GetStatement и GetInformation после отмены.'],
    ];
    const allOk = passed === results.length;
    const row = (x) => `<div class="check"><span class="mark ${x.ok ? 'ok' : 'bad'}">${x.ok ? '✓' : '✕'}</span><span class="cname">${esc(x.name)}</span><span class="m">${x.method}</span><span class="pill ${x.ok ? 'ok' : 'bad'}">${x.ok ? 'Успех' : 'Ошибка'}</span><span class="ms">${x.ms} мс</span></div>`;
    const groupHtml = groups.map(([g, d]) => {
        const items = results.filter((x) => x.group === g);
        const ok = items.filter((x) => x.ok).length;
        return `<section class="card"><div class="ghead"><b>${g}</b><span class="gdesc">${d}</span><span class="count ${ok === items.length ? 'ok' : 'bad'}">${ok} из ${items.length}</span></div>${items.map(row).join('')}</section>`;
    }).join('');
    const fieldRows = Object.entries(responseFields).flatMap(([m, f]) =>
        Object.entries(f).map(([k, v], i) => `<tr><td class="mono">${i === 0 ? m : ''}</td><td class="mono">${esc(k)}</td><td class="mono">${esc(v)}</td><td class="mono">${typeof v}</td></tr>`)).join('');
    const html = `<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт о проверке Paynet API — SchoolHub</title><style>
@page{size:A4 landscape;margin:10mm}
body{font-family:Inter,Arial,Helvetica,sans-serif;color:#111827;margin:24px;background:#fff}
.sum>div:nth-child(2){flex:1}.ghead b{white-space:nowrap}.count{white-space:nowrap}.sum h2{white-space:nowrap}
.card{border:1px solid #e5e7eb;border-radius:22px;padding:22px 26px;margin-bottom:18px;page-break-inside:avoid}
.tag{display:inline-block;background:#e3f6ea;color:#15803d;border-radius:999px;padding:6px 14px;font-size:13px;font-weight:600}
.chips{margin:12px 0 6px}.chip{display:inline-block;background:#f1f5f9;color:#475569;border-radius:999px;padding:6px 13px;font-size:12px;margin-right:8px}
.mono{font-family:Menlo,Consolas,monospace;font-size:12px;color:#4b5563}
.sum{display:flex;align-items:center;gap:18px;background:${allOk ? '#e3f6ea' : '#fdecec'};border-radius:18px;padding:20px 24px;margin:16px 0}
.big{width:58px;height:58px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;color:${allOk ? '#15803d' : '#dc2626'};flex:0 0 auto}
.sum h2{margin:0;color:${allOk ? '#15803d' : '#b91c1c'};font-size:24px}.sum p{margin:4px 0 0;color:#6b7280}
.stats{margin-left:auto;display:flex;gap:10px}.stat{background:#fff;border-radius:12px;padding:10px 18px;text-align:center;min-width:70px}
.stat b{display:block;font-size:22px}.stat span{font-size:12px;color:#6b7280}
.nums span{display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;border-radius:8px;margin:0 4px 6px 0;font-size:12px;font-weight:600}
.nums .ok{background:#e3f6ea;color:#15803d}.nums .bad{background:#fdecec;color:#dc2626}
.ghead{display:flex;align-items:baseline;gap:10px;margin-bottom:12px}.ghead b{font-size:19px}.gdesc{font-family:Menlo,monospace;font-size:11.5px;color:#6b7280}
.count{margin-left:auto;border-radius:999px;padding:4px 12px;font-size:12px;font-weight:700}.count.ok{background:#e3f6ea;color:#15803d}.count.bad{background:#fdecec;color:#dc2626}
.check{display:flex;align-items:center;gap:14px;border:1px solid #e5e7eb;border-radius:14px;padding:11px 16px;margin-bottom:9px}
.mark{width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700}.mark.ok{background:#e3f6ea;color:#15803d}.mark.bad{background:#fdecec;color:#dc2626}
.cname{font-size:15px;font-weight:500;flex:1}.m{font-family:Menlo,monospace;font-size:12px;color:#6b7280}
.pill{border-radius:999px;padding:6px 0;width:110px;text-align:center;font-size:13px;font-weight:600}.pill.ok{background:#e3f6ea;color:#15803d}.pill.bad{background:#fdecec;color:#dc2626}
.ms{font-family:Menlo,monospace;font-size:12px;color:#6b7280;width:58px;text-align:right}
table{width:100%;border-collapse:collapse;font-size:13px}th{text-align:left;color:#6b7280;font-weight:500;padding:8px 10px;border-bottom:1px solid #e5e7eb}
td{padding:9px 10px;border-bottom:1px solid #e5e7eb}.okt{color:#15803d;font-weight:600}.badt{color:#dc2626;font-weight:600}
h3{margin:18px 0 6px;font-size:16px}.foot{font-size:11px;color:#6b7280;margin-top:8px}
</style></head><body>
<section class="card">
<span class="tag">Отчёт о проверке</span>
<div class="chips"><span class="chip">Многоразовые платежи</span><span class="chip">Отмена: есть</span><span class="chip">Сервис ${SID}</span></div>
<div class="mono">${esc(URL_)} · ${esc(USER)}</div>
<div class="sum"><div class="big">${allOk ? '✓' : '!'}</div><div><h2>${allOk ? 'Все проверки пройдены' : 'Есть ошибки'}</h2><p>Пройдено ${passed} из ${results.length}. Время проверки: ${total} с.</p></div>
<div class="stats"><div class="stat"><b style="color:#15803d">${passed}</b><span>успешно</span></div><div class="stat"><b style="color:#dc2626">${results.length - passed}</b><span>ошибок</span></div><div class="stat"><b>0</b><span>пропущено</span></div></div></div>
<div class="nums">${results.map((x, i) => `<span class="${x.ok ? 'ok' : 'bad'}">${i + 1}</span>`).join('')}</div>
</section>
${groupHtml}
<section class="card"><div class="ghead"><b>Итоговый отчёт</b><span class="gdesc">результаты тестов и поля из ответов</span><span class="count ${allOk ? 'ok' : 'bad'}">${passed} из ${results.length}</span></div>
<p style="color:#6b7280;margin:0 0 6px"><b>${allOk ? 'Все проверки пройдены.' : 'Есть ошибки.'}</b> Пройдено ${passed} из ${results.length}. Время проверки: ${total} с.</p>
<h3>Результаты тестов</h3>
<table><tr><th>№</th><th>Проверка</th><th>Метод</th><th>Результат</th><th>Время</th></tr>
${results.map((x, i) => `<tr><td>${i + 1}</td><td>${esc(x.group)}: ${esc(x.name)}</td><td class="mono">${x.method}</td><td class="${x.ok ? 'okt' : 'badt'}">${x.ok ? 'Успех' : 'Ошибка'}</td><td class="mono">${x.ms} мс</td></tr>`).join('')}
</table>
<h3>Поля в ответах (fields)</h3>
<table><tr><th>Метод</th><th>Поле</th><th>Значение</th><th>Тип</th></tr>${fieldRows}</table>
<p class="foot">Внутренний отчёт SchoolHub в формате Paynet API tester (не официальный отчёт Paynet). Дата: ${tashkent()} (Ташкент). Сумма тестового платежа: ${AMOUNT} тийин (${AMOUNT / 100} сум); balance и amount_due — в сумах; платёж отменён.</p>
</section></body></html>`;
    writeFileSync(OUT, html);
    console.log('HTML:', OUT);
}
process.exit(passed === results.length ? 0 : 1);

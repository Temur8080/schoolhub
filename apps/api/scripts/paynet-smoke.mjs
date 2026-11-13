#!/usr/bin/env node
/**
 * Paynet endpoint smoke test (Paynet tester ssenariylari asosida).
 *
 * Ishlatish:
 *   PAYNET_URL=http://localhost:3001/api/v1/payments/paynet/demo-avtomaktab \
 *   PAYNET_USER=... PAYNET_PASS=... PAYNET_SERVICE_ID=1 \
 *   PAYNET_CLIENT=332408083 PAYNET_MISSING_CLIENT=901112233 \
 *   node scripts/paynet-smoke.mjs
 *
 * Diqqat: haqiqiy to'lov yozuvlari yaratadi va keyin bekor qiladi — faqat test bazada ishlating.
 */
const URL_ = process.env.PAYNET_URL;
const USER = process.env.PAYNET_USER;
const PASS = process.env.PAYNET_PASS;
const SID = Number(process.env.PAYNET_SERVICE_ID || 1);
const CLIENT = process.env.PAYNET_CLIENT;
const MISSING = process.env.PAYNET_MISSING_CLIENT || '900000001';
if (!URL_ || !USER || !PASS || !CLIENT) {
    console.error('PAYNET_URL, PAYNET_USER, PAYNET_PASS, PAYNET_CLIENT kerak');
    process.exit(2);
}

const auth = (u, p) => 'Basic ' + Buffer.from(`${u}:${p}`).toString('base64');
let rpcId = 0;
async function raw(body, { authHeader = auth(USER, PASS), rawBody } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (authHeader) headers.Authorization = authHeader;
    const res = await fetch(URL_, { method: 'POST', headers, body: rawBody ?? JSON.stringify(body) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* keep null */ }
    return { http: res.status, json, text };
}
async function rpc(method, params, opts) {
    const id = ++rpcId;
    const r = await raw({ jsonrpc: '2.0', id, method, params }, opts);
    return { ...r, id };
}

let pass = 0, fail = 0;
function check(name, cond, detail) {
    if (cond) { pass++; console.log(`  ✔ ${name}`); }
    else { fail++; console.log(`  ✘ ${name}\n      ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`); }
}
function envelope(name, r) {
    check(`${name}: HTTP 200`, r.http === 200, `HTTP ${r.http} ${r.text}`);
    check(`${name}: jsonrpc=2.0 va id qaytdi`, r.json?.jsonrpc === '2.0' && r.json?.id === r.id, r.json);
}
const errCode = (r) => r.json?.error?.code;
const TS_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');
function tashkent(d = new Date()) {
    const t = new Date(d.getTime() + 5 * 3600e3);
    return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:${pad(t.getUTCSeconds())}`;
}
const fields = (v) => ({ client_id: v });
const newTrn = () => Number(String(Date.now()).slice(-9) + Math.floor(Math.random() * 90 + 10));

async function main() {
    console.log('\n1. Avtorizatsiya');
    let r = await rpc('GetInformation', { serviceId: SID, fields: fields(CLIENT) }, { authHeader: null });
    envelope('auth yo‘q', r); check('auth yo‘q → 412', errCode(r) === 412, r.json);
    r = await rpc('GetInformation', { serviceId: SID, fields: fields(CLIENT) }, { authHeader: auth(USER, PASS + 'x') });
    check('noto‘g‘ri parol → 412', errCode(r) === 412, r.json);

    console.log('\n2. So‘rov formati');
    r = await raw(null, { rawBody: '{"jsonrpc":"2.0","id":1,' });
    check('buzilgan JSON → HTTP 200 + -32700', r.http === 200 && r.json?.error?.code === -32700, `HTTP ${r.http} ${r.text}`);
    r = await rpc('NoSuchMethod', {});
    envelope('noma’lum metod', r); check('noma’lum metod → -32601', errCode(r) === -32601, r.json);

    console.log('\n3. GetInformation');
    r = await rpc('GetInformation', { serviceId: SID, fields: fields(CLIENT) });
    envelope('mavjud mijoz', r);
    check('mavjud mijoz → status "0"', r.json?.result?.status === '0', r.json);
    check('timestamp formati', TS_RE.test(r.json?.result?.timestamp ?? ''), r.json);
    const f0 = r.json?.result?.fields || {};
    check('fields: name/contract/balance/amount_due', typeof f0.name === 'string' && typeof f0.contract === 'string' && typeof f0.balance === 'number' && typeof f0.amount_due === 'string', f0);
    const balBefore = f0.balance;
    r = await rpc('GetInformation', { serviceId: SID + 999, fields: fields(CLIENT) });
    check('noto‘g‘ri serviceId → 305 (PAYNET_SERVICE_ID o‘rnatilgan bo‘lsa)', errCode(r) === 305, r.json);
    r = await rpc('GetInformation', { serviceId: SID, fields: fields(MISSING) });
    check('mavjud bo‘lmagan mijoz → 302', errCode(r) === 302, r.json);
    r = await rpc('GetInformation', { serviceId: SID });
    check('fields yo‘q → 411', errCode(r) === 411, r.json);

    console.log('\n4. PerformTransaction');
    const trn = newTrn();
    const amount = 100000; // 1 000 so'm (tiyinda)
    const base = { serviceId: SID, transactionTime: tashkent(), fields: fields(CLIENT) };
    r = await rpc('PerformTransaction', { ...base, transactionId: trn, amount });
    envelope('to‘lov', r);
    check('to‘lov → providerTrnId', Number.isInteger(r.json?.result?.providerTrnId), r.json);
    check('to‘lov → timestamp', TS_RE.test(r.json?.result?.timestamp ?? ''), r.json);
    const providerTrnId = r.json?.result?.providerTrnId;
    if (typeof balBefore === 'number') {
        check('balans to‘lov summasiga oshdi', r.json?.result?.fields?.balance === balBefore + amount / 100, { balBefore, after: r.json?.result?.fields });
    }
    r = await rpc('PerformTransaction', { ...base, transactionId: trn, amount });
    check('takroriy transactionId → 201', errCode(r) === 201, r.json);
    r = await rpc('PerformTransaction', { ...base, transactionId: newTrn(), amount: 0 });
    check('amount=0 → 413', errCode(r) === 413, r.json);
    r = await rpc('PerformTransaction', { ...base, transactionId: newTrn(), amount: -500 });
    check('manfiy amount → 413', errCode(r) === 413, r.json);
    r = await rpc('PerformTransaction', { ...base, transactionId: newTrn(), amount: 'abc' });
    check('matnli amount → 413', errCode(r) === 413, r.json);
    r = await rpc('PerformTransaction', { ...base, transactionId: newTrn(), amount, fields: fields(MISSING) });
    check('mavjud bo‘lmagan mijozga to‘lov → 302', errCode(r) === 302, r.json);
    r = await rpc('PerformTransaction', { serviceId: SID, amount, fields: fields(CLIENT) });
    check('transactionId yo‘q → 411', errCode(r) === 411, r.json);
    r = await rpc('PerformTransaction', { ...base, transactionId: newTrn(), amount, transactionTime: '13.11.2026' });
    check('noto‘g‘ri sana → 414', errCode(r) === 414, r.json);

    console.log('\n5. Parallel takroriy so‘rov');
    const ptrn = newTrn();
    const results = await Promise.all(Array.from({ length: 5 }, () =>
        rpc('PerformTransaction', { ...base, transactionId: ptrn, amount })));
    const ok = results.filter((x) => x.json?.result).length;
    const dup = results.filter((x) => errCode(x) === 201).length;
    check('5 ta parallel so‘rovdan faqat 1 tasi bajarildi', ok === 1 && dup === 4, results.map((x) => x.json));

    console.log('\n6. CheckTransaction');
    r = await rpc('CheckTransaction', { serviceId: SID, transactionId: trn, transactionTime: base.transactionTime });
    envelope('tekshirish', r);
    check('bajarilgan → transactionState 1', r.json?.result?.transactionState === 1, r.json);
    check('providerTrnId mos', r.json?.result?.providerTrnId === providerTrnId, r.json);
    r = await rpc('CheckTransaction', { serviceId: SID, transactionId: 999000111, transactionTime: base.transactionTime });
    check('mavjud bo‘lmagan → 203', errCode(r) === 203, r.json);

    console.log('\n7. GetStatement');
    const from = tashkent(new Date(Date.now() - 3600e3));
    const to = tashkent(new Date(Date.now() + 3600e3));
    r = await rpc('GetStatement', { serviceId: SID, dateFrom: from, dateTo: to });
    envelope('hisobot', r);
    const st = r.json?.result?.statements ?? [];
    const row = st.find((s) => String(s.transactionId) === String(trn));
    check('hisobotda tranzaksiya bor', !!row, r.json);
    check('hisobotda summa to‘g‘ri', row?.amount === amount, row);
    r = await rpc('GetStatement', { serviceId: SID, dateFrom: 'bad', dateTo: to });
    check('noto‘g‘ri sana → 414', errCode(r) === 414, r.json);

    console.log('\n8. CancelTransaction');
    for (const t of [trn, ptrn]) {
        r = await rpc('CancelTransaction', { serviceId: SID, transactionId: t, transactionTime: base.transactionTime });
        envelope(`bekor qilish ${t}`, r);
        check('bekor → transactionState 2', r.json?.result?.transactionState === 2, r.json);
    }
    r = await rpc('CancelTransaction', { serviceId: SID, transactionId: trn, transactionTime: base.transactionTime });
    check('qayta bekor qilish → 202', errCode(r) === 202, r.json);
    r = await rpc('CancelTransaction', { serviceId: SID, transactionId: 999000111, transactionTime: base.transactionTime });
    check('mavjud bo‘lmaganni bekor qilish → 203', errCode(r) === 203, r.json);
    r = await rpc('CheckTransaction', { serviceId: SID, transactionId: trn, transactionTime: base.transactionTime });
    check('bekordan keyin Check → 2', r.json?.result?.transactionState === 2, r.json);
    r = await rpc('GetStatement', { serviceId: SID, dateFrom: from, dateTo: to });
    check('bekor qilingan hisobotda yo‘q', !(r.json?.result?.statements ?? []).some((s) => String(s.transactionId) === String(trn)), r.json);
    r = await rpc('GetInformation', { serviceId: SID, fields: fields(CLIENT) });
    check('bekordan keyin balans qaytdi', r.json?.result?.fields?.balance === balBefore, { balBefore, now: r.json?.result?.fields });

    console.log('\n9. ChangePassword');
    r = await rpc('ChangePassword', {});
    check('parol yo‘q → 411', errCode(r) === 411, r.json);
    r = await rpc('ChangePassword', { password: 'short' });
    check('qisqa parol → 401', errCode(r) === 401, r.json);
    const tmpPass = PASS + '_tmp9';
    r = await rpc('ChangePassword', { password: tmpPass });
    envelope('parolni almashtirish', r);
    check('almashtirish → "success"', r.json?.result === 'success', r.json);
    r = await rpc('GetInformation', { serviceId: SID, fields: fields(CLIENT) });
    check('eski parol endi → 412', errCode(r) === 412, r.json);
    r = await rpc('GetInformation', { serviceId: SID, fields: fields(CLIENT) }, { authHeader: auth(USER, tmpPass) });
    check('yangi parol ishlaydi', r.json?.result?.status === '0', r.json);
    r = await rpc('ChangePassword', { password: PASS }, { authHeader: auth(USER, tmpPass) });
    check('asl parol qaytarildi', r.json?.result === 'success', r.json);

    console.log(`\nNatija: ${pass} o‘tdi, ${fail} xato`);
    process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });

import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { createClient } from '@vercel/kv';

const GG = 'https://gotgrib.nl';

// ---------- Vercel KV ----------
let _kv;
function kv() {
  if (!_kv) _kv = createClient({ url: process.env.KV_REST_API_URL, token: process.env.KV_REST_API_TOKEN });
  return _kv;
}

// Store helpers – prefix keys to separate "tables"
async function kvGet(prefix, key) {
  return kv().get(`${prefix}:${key}`);
}
async function kvSet(prefix, key, value) {
  return kv().set(`${prefix}:${key}`, JSON.stringify(value));
}
async function kvDel(prefix, key) {
  return kv().del(`${prefix}:${key}`);
}
async function kvKeys(prefix) {
  return kv().keys(`${prefix}:*`);
}

// Public store accessors
export const codeGet = (key) => kvGet('codes', key);
export const codeSet = (key, val) => kvSet('codes', key, val);
export const codeDel = (key) => kvDel('codes', key);
export const reqGet = (key) => kvGet('req', key);
export const reqSet = (key, val) => kvSet('req', key, val);
export const reqKeys = () => kvKeys('req');
export const ciGet = (key) => kvGet('ci', key);
export const ciSet = (key, val) => kvSet('ci', key, val);

// ---------- GotGrib ----------
function readSetCookie(res, jar) {
  const list = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  for (const c of list) {
    const kv = c.split(';')[0];
    const i = kv.indexOf('=');
    if (i > 0) jar.set(kv.slice(0, i).trim(), kv.slice(i + 1));
  }
}
const cookieStr = (jar) => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

export async function ggLogin() {
  const jar = new Map();
  let res = await fetch(`${GG}/auth/login`, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
  readSetCookie(res, jar);
  const html = await res.text();
  const token = (html.match(/name="_token" value="([^"]+)"/) || [])[1] || '';
  const body = new URLSearchParams({
    _token: token, accounts_id: '16',
    email: process.env.GOTGRIB_ADMIN_EMAIL, password: process.env.GOTGRIB_ADMIN_PASSWORD, remember: 'on',
  });
  res = await fetch(`${GG}/auth/login`, {
    method: 'POST', redirect: 'manual',
    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/x-www-form-urlencoded', 'Cookie': cookieStr(jar) },
    body,
  });
  readSetCookie(res, jar);
  return cookieStr(jar);
}

export async function ggSearch(cookie, q) {
  const res = await fetch(`${GG}/ng/members/list?` + new URLSearchParams({ pageNr: '1', q, extended: 'true' }),
    { headers: { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': cookie } });
  const d = await res.json().catch(() => ({}));
  return d?.data?.list || [];
}

export async function ggSubs(cookie, memberID) {
  const res = await fetch(`${GG}/ng/subscriptions/list?` + new URLSearchParams({ memberID }),
    { headers: { 'X-Requested-With': 'XMLHttpRequest', 'Cookie': cookie } });
  const d = await res.json().catch(() => ({}));
  return d?.data?.subscriptions || [];
}

// ---------- member shaping ----------
export function memberName(m) {
  const n = [m.firstname, m.lastname].filter(Boolean).join(' ').trim();
  return n || m.name || m.fullName || (m.email ? m.email.split('@')[0] : '') || ('Lid ' + (m.memberNr || ''));
}
export function contractKind(name = '') {
  const s = name.toLowerCase();
  if (s.includes('maandelijks')) return 'maandelijks opzegbaar';
  if (s.includes('jaar') || s.includes('maanden') || s.includes('contract')) return 'jaarcontract';
  return 'onbekend';
}
export function euro(x) {
  const n = Math.round(parseFloat(x) * 100) / 100;
  return isFinite(n) ? n.toFixed(2).replace('.', ',') : '';
}
export async function buildMember(cookie, m) {
  const subs = await ggSubs(cookie, m.id);
  const active = subs.find((s) => s.subscription?.status === 'active') || subs[0] || {};
  const st = active.subscriptionType || {};
  const sb = active.subscription || {};
  const fullAbo = st.name || m.subscription_name || '';
  return {
    id: String(m.id),
    memberNr: m.memberNr || '',
    subscriptionId: sb.id ? String(sb.id) : '',
    email: m.email || '',
    name: memberName(m),
    abo: fullAbo.replace(/\s*[-,]\s*(jaar\s*contract|maandelijks\s*opzegbaar|\d+\s*maanden).*$/i, '').trim() || fullAbo || 'Abonnement',
    aboFull: fullAbo,
    contractKind: contractKind(fullAbo),
    price: euro(sb.amount),
    visits: m.total_visits ?? '',
    contractStart: sb.startDate || '',
    gotgribEndDate: sb.endDate || null,
    status: sb.status || '',
    qrToken: memberQrToken(String(m.id), m.memberNr || ''),
  };
}

// ---------- crypto ----------
const SECRET = () => process.env.APP_SECRET || 'dev-secret-change-me';
export const hashCode = (id, code) => crypto.createHmac('sha256', SECRET()).update(norm(id) + '|' + code).digest('hex');
export function sign(payload) {
  const b = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET()).update(b).digest('base64url');
  return b + '.' + sig;
}
export function verifyToken(tok) {
  if (!tok || !tok.includes('.')) return null;
  const [b, sig] = tok.split('.');
  const exp = crypto.createHmac('sha256', SECRET()).update(b).digest('base64url');
  if (exp !== sig) return null;
  try { return JSON.parse(Buffer.from(b, 'base64url').toString()); } catch { return null; }
}
export const genCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0');

// ---------- QR check-in tokens ----------
export function memberQrToken(memberId, memberNr) {
  return sign({ mid: memberId, nr: memberNr, p: 'checkin' });
}
export function verifyQrToken(token) {
  const data = verifyToken(token);
  if (!data || data.p !== 'checkin') return null;
  return data;
}

// ---------- admin ----------
export const adminOk = (pass) => !!process.env.ADMIN_PASS && String(pass) === process.env.ADMIN_PASS;

// ---------- mail ----------
export async function sendMail({ to, subject, text }) {
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: false,
    auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
  });
  await t.sendMail({ from: `Team Champ <${process.env.MAIL_USER}>`, to, subject, text });
}
export async function sendTelegram(text) {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chat, text }),
  }).catch(() => {});
}
export async function sendCodeMail(to, code) {
  await sendMail({
    to, subject: `Je inlogcode: ${code}`,
    text: `Hoi,\n\nJe code om in te loggen bij Mijn Lidmaatschap is: ${code}\n\nDeze code is 10 minuten geldig. Heb je dit niet aangevraagd, negeer dan deze mail.\n\nMet sportieve groet,\nTeam Champ`,
  });
}

// ---------- helpers ----------
export const norm = (s) => String(s || '').trim().toLowerCase();

// ---------- e-mail actie-tokens ----------
export const actionToken = (rid, act) => sign({ rid, act, t: 'admin' });
export const verifyActionToken = (tok) => { const p = verifyToken(tok); return (p && p.t === 'admin') ? p : null; };

// ---------- GotGrib schrijfacties ----------
function xsrfHeader(cookie) {
  const m = (cookie || '').match(/XSRF-TOKEN=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : '';
}
export async function ggPause(cookie, subId, startISO, endISO) {
  const res = await fetch(`${GG}/ng/subscriptionPauze/${subId}`, {
    method: 'POST',
    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json', 'Cookie': cookie, 'X-XSRF-TOKEN': xsrfHeader(cookie) },
    body: JSON.stringify({ pauzeStartDate: startISO, pauzeEndDate: endISO }),
  });
  return { status: res.status, body: (await res.text().catch(() => '')).slice(0, 200) };
}
export async function ggExpire(cookie, subId, endDateISO) {
  const res = await fetch(`${GG}/ng/subscription/expire/${subId}`, {
    method: 'PUT',
    headers: { 'X-Requested-With': 'XMLHttpRequest', 'Content-Type': 'application/json', 'Cookie': cookie, 'X-XSRF-TOKEN': xsrfHeader(cookie) },
    body: JSON.stringify({ endDate: endDateISO, sendMail: false }),
  });
  return { status: res.status, body: (await res.text().catch(() => '')).slice(0, 200) };
}
async function tryGotgribWrite(rec) {
  const subId = rec.member?.subscriptionId;
  if (!subId) return { ok: false, error: 'geen subscriptionId bekend' };
  const cookie = await ggLogin();
  if (rec.type === 'pauze' && rec.payload?.pauzeTotISO) {
    const today = new Date().toISOString().slice(0, 10);
    const r = await ggPause(cookie, subId, today, rec.payload.pauzeTotISO);
    return { ok: /success/i.test(r.body || ''), action: 'pauze', status: r.status, body: r.body };
  }
  return { ok: false, manual: true, error: 'verwerk dit handmatig in GotGrib (auto nog niet aan voor dit type)' };
}

// ---------- goedkeur-logica ----------
export async function handleApproval(id, action, note) {
  const rec = await reqGet(id);
  if (!rec) return { error: 'not_found' };
  if (rec.status !== 'pending') return { ok: true, already: true, rec };

  rec.status = action === 'approve' ? 'approved' : 'rejected';
  rec.handledAt = new Date().toISOString();
  if (note) rec.note = note;

  if (rec.status === 'approved' && process.env.GOTGRIB_WRITE === 'on') {
    rec.gotgrib = await tryGotgribWrite(rec).catch((e) => ({ ok: false, error: String(e && e.message || e) }));
  }
  await reqSet(id, rec);

  if (rec.member?.email) {
    const m = memberMail(rec);
    await sendMail({ to: rec.member.email, subject: m.subject, text: m.text }).catch(() => {});
  }
  return { ok: true, rec };
}

export function memberMail(r) {
  const naam = (r.member?.name || '').split(' ')[0];
  const p = r.payload || {};
  if (r.status === 'rejected') {
    return { subject: 'Over je aanvraag bij Team Champ',
      text: `Beste ${naam},\n\nBedankt voor je aanvraag. We konden deze niet zonder meer verwerken${r.note ? ': ' + r.note : ''}. Neem gerust contact met ons op, dan kijken we samen verder.\n\nMet sportieve groet,\nTeam Champ` };
  }
  if (r.type === 'opzegging') {
    return { subject: 'Bevestiging van je opzegging',
      text: `Beste ${naam},\n\nBedankt voor je bericht. We hebben je opzegging verwerkt. Je laatste trainingsdag is ${p.einddatum || 'zoals aangegeven'}. Tot die tijd ben je van harte welkom om te blijven trainen.\n\nMocht je van gedachten veranderen, dan kun je dit eenvoudig annuleren via je lidmaatschap-pagina.\n\nMet sportieve groet,\nTeam Champ` };
  }
  if (r.type === 'wijziging' || r.type === 'omwissel') {
    const naar = p.nieuwAbo ? ' naar ' + p.nieuwAbo : (p.naar ? ' naar ' + p.naar : '');
    return { subject: 'Bevestiging van je wijziging',
      text: `Beste ${naam},\n\nBedankt voor je bericht. We hebben je wijziging${naar} in orde gemaakt. Zo nodig ontvang je nog een tekenverzoek voor het nieuwe contract.\n\nMet sportieve groet,\nTeam Champ` };
  }
  if (r.type === 'pauze') {
    return { subject: 'Bevestiging van je pauze',
      text: `Beste ${naam},\n\nBedankt voor je bericht en het meegestuurde bewijs. We hebben je pauze in orde gemaakt. Mocht je eerder of later willen herstarten, laat het ons gerust weten.\n\nMet sportieve groet,\nTeam Champ` };
  }
  return { subject: 'Je aanvraag is verwerkt',
    text: `Beste ${naam},\n\nJe aanvraag is verwerkt. Heb je nog vragen, laat het ons gerust weten.\n\nMet sportieve groet,\nTeam Champ` };
}

// ---------- check-in helpers ----------
export function todayKey() {
  return new Date().toISOString().slice(0, 10);
}

export async function registerCheckin(memberId, memberNr, name) {
  const key = todayKey();
  const now = new Date().toISOString();

  // Get today's check-ins
  let today = await ciGet(key) || [];

  // Prevent duplicate check-ins within 30 minutes
  const recent = today.find(c => c.memberId === memberId && (Date.now() - new Date(c.time).getTime()) < 30 * 60 * 1000);
  if (recent) return { ok: true, duplicate: true, checkin: recent };

  const checkin = { memberId, memberNr, name, time: now };
  today.push(checkin);
  await ciSet(key, today);

  // Also update member's personal history
  const mKey = `member-${memberId}`;
  let history = await ciGet(mKey) || [];
  history.unshift({ date: key, time: now });
  if (history.length > 200) history = history.slice(0, 200);
  await ciSet(mKey, history);

  return { ok: true, duplicate: false, checkin };
}

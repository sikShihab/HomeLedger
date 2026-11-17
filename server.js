'use strict';
/**
 * HomeLedger server — zero dependencies (Node 22.13+).
 *  - HTTP JSON API + static files
 *  - SQLite via node:sqlite
 *  - Real-time updates via Server-Sent Events
 *
 * Config (env):  PORT, APP_NAME, DB_PATH, TRUST_PROXY
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const { DatabaseSync } = require('node:sqlite');

const PORT = Number(process.env.PORT) || 3000;
const APP_NAME = process.env.APP_NAME || 'HomeLedger';
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'homeledger.db');
const PUBLIC_DIR = path.join(__dirname, 'public');
const TRUST_PROXY = /^(1|true|yes)$/i.test(process.env.TRUST_PROXY || '');   // set behind Render/Fly/Caddy/nginx so rate limits see real client IPs
const SESSION_DAYS = 365;
const CATEGORIES = ['shopping', 'electricity', 'water', 'internet', 'gas', 'other'];

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS households (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, currency TEXT NOT NULL DEFAULT 'USD', created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS members (
  id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  name TEXT NOT NULL, avatar TEXT, role TEXT NOT NULL DEFAULT 'member',
  can_expense INTEGER NOT NULL DEFAULT 0, can_bill INTEGER NOT NULL DEFAULT 0, can_payment INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL, removed_at TEXT);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, created_at TEXT NOT NULL,
  device_label TEXT, last_seen_at TEXT);
CREATE TABLE IF NOT EXISTS invites (
  id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE, role TEXT NOT NULL DEFAULT 'member', created_by TEXT, created_at TEXT NOT NULL,
  expires_at TEXT, max_uses INTEGER, uses INTEGER NOT NULL DEFAULT 0, revoked_at TEXT);
CREATE TABLE IF NOT EXISTS device_links (
  token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL, used_at TEXT, code_hash TEXT, replace_sessions INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS entries (
  id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  type TEXT NOT NULL, category TEXT NOT NULL, title TEXT NOT NULL, amount_cents INTEGER NOT NULL,
  entry_date TEXT NOT NULL, due_date TEXT, notes TEXT, split TEXT NOT NULL,
  created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_entries_h ON entries(household_id, entry_date);
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  expense_id TEXT REFERENCES entries(id) ON DELETE CASCADE, payer_id TEXT NOT NULL, to_member_id TEXT,
  amount_cents INTEGER NOT NULL, paid_on TEXT NOT NULL, note TEXT, created_by TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_payments_h ON payments(household_id, paid_on);
CREATE INDEX IF NOT EXISTS idx_payments_e ON payments(expense_id);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  member_id TEXT, text TEXT NOT NULL, created_at TEXT NOT NULL);
`);

try { db.exec('ALTER TABLE sessions ADD COLUMN device_label TEXT'); } catch {}
try { db.exec('ALTER TABLE sessions ADD COLUMN last_seen_at TEXT'); } catch {}
try { db.exec('ALTER TABLE device_links ADD COLUMN code_hash TEXT'); } catch {}
try { db.exec('ALTER TABLE device_links ADD COLUMN replace_sessions INTEGER NOT NULL DEFAULT 0'); } catch {}

/* housekeeping: drop expired sessions, used or expired sign-in links */
function purgeStale() {
  try {
    db.prepare('DELETE FROM sessions WHERE created_at < ?').run(new Date(Date.now() - SESSION_DAYS * 864e5).toISOString());
    db.prepare('DELETE FROM device_links WHERE expires_at < ? OR used_at IS NOT NULL').run(new Date(Date.now() - 864e5).toISOString());
  } catch (e) { console.error('purge failed', e.message); }
}
purgeStale(); setInterval(purgeStale, 6 * 3600e3).unref();

/* ───────────── helpers ───────────── */
class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
const nowIso = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const newToken = () => crypto.randomBytes(24).toString('base64url');
const get = (sql, ...a) => db.prepare(sql).get(...a);
const all = (sql, ...a) => db.prepare(sql).all(...a);
const run = (sql, ...a) => db.prepare(sql).run(...a);
function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function reqStr(v, name, max = 80) {
  if (typeof v !== 'string') throw new HttpError(400, `${name} is required`);
  const s = v.trim().replace(/\s+/g, ' ');
  if (!s) throw new HttpError(400, `${name} is required`);
  if (s.length > max) throw new HttpError(400, `${name} is too long (max ${max})`);
  return s;
}
function optStr(v, name, max = 500) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string') throw new HttpError(400, `${name} is invalid`);
  const s = v.trim();
  if (s.length > max) throw new HttpError(400, `${name} is too long (max ${max})`);
  return s || null;
}
function toCents(v, name = 'Amount') {
  const n = typeof v === 'string' ? Number(v.replace(/,/g, '')) : v;
  if (!Number.isFinite(n) || n <= 0 || n > 1e9) throw new HttpError(400, `${name} must be a positive number`);
  return Math.round(n * 100);
}
function dateStr(v, name, optional = false) {
  if ((v == null || v === '') && optional) return null;
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v + 'T00:00:00Z')) ||
      new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) !== v) throw new HttpError(400, `${name} is not a valid date`);
  return v;
}
function monthStr(v) {
  if (typeof v !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new HttpError(400, 'Invalid month');
  return v;
}
function avatarOk(v) {
  if (v == null || v === '') return null;
  if (typeof v !== 'string' || v.length > 300000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v))
    throw new HttpError(400, 'Profile picture must be a PNG, JPEG or WebP image under ~200 KB');
  return v;
}
const bool = (v) => (v ? 1 : 0);

/* simple in-memory rate limiter */
const hits = new Map();
function limit(key, max, windowMs) {
  const t = Date.now();
  const arr = (hits.get(key) || []).filter((x) => t - x < windowMs);
  if (arr.length >= max) throw new HttpError(429, 'Too many attempts — please wait a bit and try again.');
  arr.push(t); hits.set(key, arr);
}
setInterval(() => { const t = Date.now(); for (const [k, v] of hits) if (!v.some((x) => t - x < 3600e3)) hits.delete(k); }, 600e3).unref();

/* ───────────── realtime (SSE) ───────────── */
const streams = new Map();      // householdId -> Set<{res, memberId}>
const tickets = new Map();      // ticket -> {memberId, householdId, exp}
function broadcast(hid, payload) {
  const set = streams.get(hid); if (!set) return;
  const msg = `event: change\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const c of set) c.res.write(msg);
}
function closeStreams(memberId, keepSessionHash = null) {
  for (const [hid, set] of streams) for (const c of [...set]) {
    if (c.memberId === memberId && (!keepSessionHash || c.sessionHash !== keepSessionHash)) {
      try { c.res.end(); } catch {} set.delete(c);
    }
  }
}
function closeSessionStream(sessionHash) {
  for (const [, set] of streams) for (const c of [...set]) {
    if (c.sessionHash === sessionHash) { try { c.res.end(); } catch {} set.delete(c); }
  }
}
setInterval(() => {
  for (const set of streams.values()) for (const c of set) c.res.write(': keepalive\n\n');
  const t = Date.now(); for (const [k, v] of tickets) if (v.exp < t) tickets.delete(k);
}, 25e3).unref();

function logActivity(member, text) {
  run('INSERT INTO activity(household_id, member_id, text, created_at) VALUES (?,?,?,?)', member.household_id, member.id, text, nowIso());
  broadcast(member.household_id, { type: 'change', by: member.id, text });
}

/* ───────────── auth ───────────── */
function deviceLabelFromReq(req) {
  const ua = String(req?.headers?.['user-agent'] || '');
  if (!ua) return 'Unknown device';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) && !/Chromium/.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) && !/Chrome/.test(ua) ? 'Safari' : /node|undici/i.test(ua) ? 'API Client' : 'Browser';
  const os = /iPhone|iPad|iOS/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Device';
  return `${browser} on ${os}`;
}
function newPairCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += chars[bytes[i] % chars.length];
  return out.slice(0, 4) + '-' + out.slice(4);
}
const normCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

function createSession(memberId, req) {
  const token = newToken();
  const t = nowIso();
  run('INSERT INTO sessions(token_hash, member_id, created_at, device_label, last_seen_at) VALUES (?,?,?,?,?)',
    sha(token), memberId, t, deviceLabelFromReq(req), t);
  return token;
}
function auth(req) {
  const m = /^Bearer (\S+)$/.exec(req.headers.authorization || '');
  if (!m) throw new HttpError(401, 'Please sign in');
  const h = sha(m[1]);
  const row = get(`SELECT m.*, s.created_at AS s_created, s.last_seen_at AS s_last_seen FROM sessions s JOIN members m ON m.id = s.member_id
                   WHERE s.token_hash = ? AND m.removed_at IS NULL`, h);
  if (!row || Date.now() - Date.parse(row.s_created) > SESSION_DAYS * 864e5) throw new HttpError(401, 'Session expired — please sign in again');
  const now = nowIso();
  if (!row.s_last_seen || Date.now() - Date.parse(row.s_last_seen) > 60e3) {
    try { run('UPDATE sessions SET last_seen_at=?, device_label=COALESCE(device_label, ?) WHERE token_hash=?', now, deviceLabelFromReq(req), h); } catch {}
  }
  row.session_hash = h;
  return row;
}
const isAdmin = (m) => m.role === 'admin';
function needAdmin(m) { if (!isAdmin(m)) throw new HttpError(403, 'Only admins can do that'); }
function pubMember(m) {
  const adm = m.role === 'admin';
  return { id: m.id, name: m.name, avatar: m.avatar, role: m.role, canExpense: adm, canBill: adm,
           canPayment: adm, removed: !!m.removed_at, joinedAt: m.created_at };
}
function activeAdmins(hid) { return get(`SELECT COUNT(*) c FROM members WHERE household_id=? AND role='admin' AND removed_at IS NULL`, hid).c; }

/* ───────────── domain logic ───────────── */
function entriesWithPaid(hid) {
  return all(`SELECT e.*, COALESCE(SUM(p.amount_cents),0) AS paid_cents FROM entries e
              LEFT JOIN payments p ON p.expense_id = e.id WHERE e.household_id = ? GROUP BY e.id`, hid);
}
function outEntry(e, today, entryPayments = []) {
  const remaining = e.amount_cents - e.paid_cents;
  const overdue = remaining > 0 && !!e.due_date && e.due_date < today;
  return { id: e.id, type: e.type, category: e.category, title: e.title, amount: e.amount_cents, paid: e.paid_cents,
           remaining, date: e.entry_date, due: e.due_date, notes: e.notes, split: JSON.parse(e.split),
           createdBy: e.created_by, createdAt: e.created_at,
           payers: entryPayments.map((p) => ({ id: p.id, memberId: p.payer_id, amount: p.amount_cents, date: p.paid_on })),
           status: remaining <= 0 ? 'paid' : e.paid_cents > 0 ? 'partial' : 'pending', overdue };
}
function computeBalances(members, entries, payments) {
  const net = new Map(members.map((m) => [m.id, 0]));
  const byId = new Map(entries.map((e) => [e.id, e]));
  for (const p of payments) {
    net.set(p.payer_id, (net.get(p.payer_id) || 0) + p.amount_cents);
    if (p.to_member_id) net.set(p.to_member_id, (net.get(p.to_member_id) || 0) - p.amount_cents);
    else {
      const e = byId.get(p.expense_id); if (!e) continue;
      // Split in whole cents; the remainder goes to the first people in a stable order, so balances always sum to exactly zero.
      const split = [...JSON.parse(e.split)].sort(); const base = Math.floor(p.amount_cents / split.length); let extra = p.amount_cents - base * split.length;
      for (const id of split) { net.set(id, (net.get(id) || 0) - base - (extra-- > 0 ? 1 : 0)); }
    }
  }
  const balances = members.map((m) => ({ memberId: m.id, net: net.get(m.id) || 0 }));
  const cred = balances.filter((b) => b.net > 0).map((b) => ({ ...b })).sort((a, b) => b.net - a.net);
  const debt = balances.filter((b) => b.net < 0).map((b) => ({ memberId: b.memberId, net: -b.net })).sort((a, b) => b.net - a.net);
  const suggestions = [];
  let i = 0, j = 0;
  while (i < cred.length && j < debt.length) {
    const amt = Math.min(cred[i].net, debt[j].net);
    if (amt > 0) suggestions.push({ from: debt[j].memberId, to: cred[i].memberId, amount: amt });
    cred[i].net -= amt; debt[j].net -= amt;
    if (cred[i].net <= 0) i++; if (debt[j].net <= 0) j++;
  }
  return { balances, suggestions };
}
function shiftMonth(m, delta) {
  const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

function buildState(member, month, today) {
  const hid = member.household_id;
  const household = get('SELECT id, name, currency FROM households WHERE id=?', hid);
  const memberRows = all('SELECT * FROM members WHERE household_id=? ORDER BY removed_at IS NOT NULL, created_at', hid);
  const rawEntries = entriesWithPaid(hid);
  const rawPayments = all('SELECT * FROM payments WHERE household_id=?', hid);
  const payByEntry = new Map();
  for (const p of rawPayments) {
    if (!p.expense_id) continue;
    if (!payByEntry.has(p.expense_id)) payByEntry.set(p.expense_id, []);
    payByEntry.get(p.expense_id).push(p);
  }

  const inMonth = (e, m) => e.entry_date.slice(0, 7) === m;
  const sumCat = (m) => {
    const out = {}; for (const c of CATEGORIES) out[c] = { total: 0, paid: 0 };
    let total = 0, paid = 0;
    for (const e of rawEntries) if (inMonth(e, m)) {
      const p = Math.min(e.paid_cents, e.amount_cents);
      out[e.category].total += e.amount_cents; out[e.category].paid += p; total += e.amount_cents; paid += p;
    }
    return { total, paid, pending: total - paid, byCategory: out };
  };
  const totals = sumCat(month);
  const trend = [];
  for (let i = 5; i >= 0; i--) {
    const m = shiftMonth(month, -i); const s = sumCat(m);
    trend.push({ month: m, total: s.total, byCategory: Object.fromEntries(CATEGORIES.map((c) => [c, s.byCategory[c].total])) });
  }
  const monthEntryIds = new Set(rawEntries.filter((e) => inMonth(e, month)).map((e) => e.id));
  const contributions = {};
  for (const p of rawPayments) if (p.expense_id && monthEntryIds.has(p.expense_id)) contributions[p.payer_id] = (contributions[p.payer_id] || 0) + p.amount_cents;

  const entries = rawEntries.filter((e) => inMonth(e, month)).map((e) => outEntry(e, today, payByEntry.get(e.id) || []))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const open = rawEntries.map((e) => outEntry(e, today, payByEntry.get(e.id) || [])).filter((e) => e.remaining > 0)
    .sort((a, b) => (a.due || '9999') < (b.due || '9999') ? -1 : 1);
  const overdue = open.filter((e) => e.overdue);

  const titles = new Map(rawEntries.map((e) => [e.id, e.title]));
  const payments = rawPayments.filter((p) => p.paid_on.slice(0, 7) === month)
    .sort((a, b) => (a.paid_on < b.paid_on ? 1 : a.paid_on > b.paid_on ? -1 : a.created_at < b.created_at ? 1 : -1))
    .map((p) => ({ id: p.id, entryId: p.expense_id, entryTitle: p.expense_id ? titles.get(p.expense_id) : null,
                   payer: p.payer_id, to: p.to_member_id, amount: p.amount_cents, date: p.paid_on, note: p.note, createdBy: p.created_by }));
  const bal = computeBalances(memberRows, rawEntries, rawPayments);
  const activity = all('SELECT id, member_id, text, created_at FROM activity WHERE household_id=? ORDER BY id DESC LIMIT 25', hid)
    .map((a) => ({ id: a.id, memberId: a.member_id, text: a.text, at: a.created_at }));
  const sessionCount = get('SELECT COUNT(*) c FROM sessions WHERE member_id=?', member.id).c;

  return {
    app: { name: APP_NAME }, categories: CATEGORIES, me: pubMember(member), household,
    members: memberRows.map(pubMember), month, today, sessionCount,
    totals: { ...totals, overdueCount: overdue.length, overdueAmount: overdue.reduce((s, e) => s + e.remaining, 0) },
    trend, contributions, entries, open: open.slice(0, 30), payments,
    balances: bal.balances, suggestions: bal.suggestions, activity,
  };
}

function activeMemberIds(hid) { return all('SELECT id FROM members WHERE household_id=? AND removed_at IS NULL', hid).map((r) => r.id); }
function parseSplit(v, hid) {
  const active = activeMemberIds(hid);
  if (v == null) return active;
  if (!Array.isArray(v) || !v.length) throw new HttpError(400, 'Pick at least one person to split between');
  const ids = [...new Set(v)];
  for (const id of ids) if (!active.includes(id)) throw new HttpError(400, 'Split includes someone who is not in the household');
  return ids;
}
const nameOf = (id) => get('SELECT name FROM members WHERE id=?', id)?.name || 'someone';
const money = (hid, cents) => {
  const cur = get('SELECT currency FROM households WHERE id=?', hid).currency;
  try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).format(cents / 100); } catch { return (cents / 100).toFixed(2) + ' ' + cur; }
};

/* ───────────── API routes ───────────── */
const routes = [];
const route = (method, re, handler, { public: pub = false } = {}) => routes.push({ method, re, handler, pub });

route('GET', /^\/api\/config$/, () => ({ appName: APP_NAME, categories: CATEGORIES }), { public: true });

route('POST', /^\/api\/households$/, (req, body, _m, ctx) => {
  limit('create:' + ctx.ip, 10, 3600e3);
  const hname = reqStr(body.householdName, 'Household name', 60);
  const name = reqStr(body.name, 'Your name', 40);
  const currency = /^[A-Za-z]{3}$/.test(body.currency || '') ? body.currency.toUpperCase() : 'USD';
  const avatar = avatarOk(body.avatar);
  return tx(() => {
    const hid = uid(), mid = uid(), t = nowIso();
    run('INSERT INTO households(id,name,currency,created_at) VALUES (?,?,?,?)', hid, hname, currency, t);
    run(`INSERT INTO members(id,household_id,name,avatar,role,can_expense,can_bill,can_payment,created_at) VALUES (?,?,?,?, 'admin', 1,1,1, ?)`, mid, hid, name, avatar, t);
    const token = createSession(mid, req);
    run('INSERT INTO activity(household_id,member_id,text,created_at) VALUES (?,?,?,?)', hid, mid, `${name} created the household`, t);
    return { token };
  });
}, { public: true });

route('POST', /^\/api\/invite\/preview$/, (req, body, _m, ctx) => {
  limit('invprev:' + ctx.ip, 60, 600e3);
  const inv = findInvite(body.token);
  if (!inv) throw new HttpError(404, 'This invitation link is invalid, expired or has been revoked.');
  const h = get('SELECT name FROM households WHERE id=?', inv.household_id);
  return { householdName: h.name, role: inv.role };   // deliberately nothing else
}, { public: true });

function findInvite(token) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
  const inv = get('SELECT * FROM invites WHERE token=? AND revoked_at IS NULL', token);
  if (!inv) return null;
  if (inv.expires_at && inv.expires_at < nowIso()) return null;
  if (inv.max_uses != null && inv.uses >= inv.max_uses) return null;
  return inv;
}

route('POST', /^\/api\/join$/, (req, body, _m, ctx) => {
  limit('join:' + ctx.ip, 20, 3600e3);
  const name = reqStr(body.name, 'Your name', 40);
  const avatar = avatarOk(body.avatar);
  return tx(() => {
    const inv = findInvite(body.token);
    if (!inv) throw new HttpError(404, 'This invitation link is invalid, expired or has been revoked.');
    const mid = uid();
    const adm = inv.role === 'admin' ? 1 : 0;
    run('INSERT INTO members(id,household_id,name,avatar,role,can_expense,can_bill,can_payment,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      mid, inv.household_id, name, avatar, inv.role, adm, adm, adm, nowIso());
    run('UPDATE invites SET uses = uses + 1 WHERE id=?', inv.id);
    const token = createSession(mid, req);
    const m = get('SELECT * FROM members WHERE id=?', mid);
    logActivity(m, `${name} joined the household`);
    return { token };
  });
}, { public: true });

route('POST', /^\/api\/device-login$/, (req, body, _m, ctx) => {
  limit('dev:' + ctx.ip, 20, 600e3);
  if (typeof body.token !== 'string' || !body.token.trim()) throw new HttpError(400, 'Missing code');
  const raw = body.token.trim();
  const codeNorm = normCode(raw);
  return tx(() => {
    const l = get(`SELECT * FROM device_links WHERE (token_hash=? OR (code_hash IS NOT NULL AND code_hash=?)) AND used_at IS NULL AND expires_at > ?`,
      sha(raw), sha(codeNorm), nowIso());
    if (!l) throw new HttpError(404, 'This sign-in link or code is invalid, expired or already used.');
    const m = get('SELECT * FROM members WHERE id=? AND removed_at IS NULL', l.member_id);
    if (!m) throw new HttpError(404, 'This sign-in link is no longer valid.');
    run('UPDATE device_links SET used_at=? WHERE token_hash=?', nowIso(), l.token_hash);
    if (l.replace_sessions) {
      run('DELETE FROM sessions WHERE member_id=?', m.id);
      closeStreams(m.id);
    }
    return { token: createSession(m.id, req) };
  });
}, { public: true });

route('POST', /^\/api\/device-link$/, (req, body, m) => {
  const token = newToken();
  const code = newPairCode();
  const replace = body.singleDevice ? 1 : 0;
  run('INSERT INTO device_links(token_hash, member_id, expires_at, code_hash, replace_sessions) VALUES (?,?,?,?,?)',
    sha(token), m.id, new Date(Date.now() + 15 * 60e3).toISOString(), sha(normCode(code)), replace);
  return { token, code, expiresInMinutes: 15, singleDevice: !!replace };
});

route('GET', /^\/api\/sessions$/, (req, body, m) => {
  return all('SELECT token_hash, device_label, created_at, last_seen_at FROM sessions WHERE member_id=? ORDER BY COALESCE(last_seen_at, created_at) DESC', m.id)
    .map((s) => ({ id: s.token_hash.slice(0, 16), deviceLabel: s.device_label || 'Browser session',
                   createdAt: s.created_at, lastSeenAt: s.last_seen_at || s.created_at, current: s.token_hash === m.session_hash }));
});

route('DELETE', /^\/api\/sessions\/([\w-]+)$/, (req, body, m, ctx) => {
  const rows = all('SELECT token_hash FROM sessions WHERE member_id=?', m.id);
  const target = rows.find((r) => r.token_hash.startsWith(ctx.params[0]));
  if (!target) throw new HttpError(404, 'Device session not found');
  run('DELETE FROM sessions WHERE token_hash=?', target.token_hash);
  closeSessionStream(target.token_hash);
  return { ok: true };
});

route('POST', /^\/api\/sessions\/revoke-others$/, (req, body, m) => {
  run('DELETE FROM sessions WHERE member_id=? AND token_hash!=?', m.id, m.session_hash);
  closeStreams(m.id, m.session_hash);
  return { ok: true };
});

route('POST', /^\/api\/logout$/, (req, body, m) => {
  run('DELETE FROM sessions WHERE token_hash=?', m.session_hash);
  closeSessionStream(m.session_hash);
  return { ok: true };
});

route('GET', /^\/api\/state$/, (req, body, m, ctx) => {
  const month = monthStr(ctx.query.get('month') || new Date().toISOString().slice(0, 7));
  const today = dateStr(ctx.query.get('today') || new Date().toISOString().slice(0, 10), 'today');
  return buildState(m, month, today);
});

route('POST', /^\/api\/stream-ticket$/, (req, body, m) => {
  const t = newToken(); tickets.set(t, { memberId: m.id, householdId: m.household_id, sessionHash: m.session_hash, exp: Date.now() + 60e3 });
  return { ticket: t };
});

/* profile */
route('PATCH', /^\/api\/me$/, (req, body, m) => {
  const name = body.name !== undefined ? reqStr(body.name, 'Name', 40) : m.name;
  const avatar = body.avatar !== undefined ? avatarOk(body.avatar) : m.avatar;
  run('UPDATE members SET name=?, avatar=? WHERE id=?', name, avatar, m.id);
  broadcast(m.household_id, { type: 'change', by: m.id });
  return { ok: true };
});

/* household settings */
route('PATCH', /^\/api\/household$/, (req, body, m) => {
  needAdmin(m);
  const h = get('SELECT * FROM households WHERE id=?', m.household_id);
  const name = body.name !== undefined ? reqStr(body.name, 'Household name', 60) : h.name;
  let currency = h.currency;
  if (body.currency !== undefined) {
    if (!/^[A-Za-z]{3}$/.test(body.currency)) throw new HttpError(400, 'Currency must be a 3-letter code');
    currency = body.currency.toUpperCase();
  }
  run('UPDATE households SET name=?, currency=? WHERE id=?', name, currency, h.id);
  logActivity(m, `${m.name} updated household settings`);
  return { ok: true };
});

/* members */
route('PATCH', /^\/api\/members\/([\w-]+)$/, (req, body, m, ctx) => {
  needAdmin(m);
  const t = get('SELECT * FROM members WHERE id=? AND household_id=? AND removed_at IS NULL', ctx.params[0], m.household_id);
  if (!t) throw new HttpError(404, 'Member not found');
  let role = t.role;
  if (body.role !== undefined) {
    if (!['admin', 'member'].includes(body.role)) throw new HttpError(400, 'Invalid role');
    if (t.role === 'admin' && body.role === 'member' && activeAdmins(m.household_id) <= 1) throw new HttpError(400, 'The household needs at least one admin');
    role = body.role;
  }
  const adm = role === 'admin' ? 1 : 0;
  run('UPDATE members SET role=?, can_expense=?, can_bill=?, can_payment=? WHERE id=?', role, adm, adm, adm, t.id);
  logActivity(m, `${m.name} updated role for ${t.name} to ${role}`);
  return { ok: true };
});

route('POST', /^\/api\/members\/([\w-]+)\/transfer-admin$/, (req, body, m, ctx) => {
  needAdmin(m);
  const t = get('SELECT * FROM members WHERE id=? AND household_id=? AND removed_at IS NULL', ctx.params[0], m.household_id);
  if (!t) throw new HttpError(404, 'Member not found');
  if (t.id === m.id) throw new HttpError(400, 'You are already an admin');
  tx(() => {
    run("UPDATE members SET role='admin', can_expense=1, can_bill=1, can_payment=1 WHERE id=?", t.id);
    run("UPDATE members SET role='member', can_expense=0, can_bill=0, can_payment=0 WHERE id=?", m.id);
  });
  logActivity(m, `${m.name} switched admin role to ${t.name}`);
  return { ok: true };
});

route('DELETE', /^\/api\/members\/([\w-]+)$/, (req, body, m, ctx) => {
  const t = get('SELECT * FROM members WHERE id=? AND household_id=? AND removed_at IS NULL', ctx.params[0], m.household_id);
  if (!t) throw new HttpError(404, 'Member not found');
  const self = t.id === m.id;
  if (!self) needAdmin(m);
  if (t.role === 'admin' && activeAdmins(m.household_id) <= 1) throw new HttpError(400, 'Make someone else an admin first — a household needs at least one admin');
  tx(() => {
    run('UPDATE members SET removed_at=? WHERE id=?', nowIso(), t.id);
    run('DELETE FROM sessions WHERE member_id=?', t.id);
    run('DELETE FROM device_links WHERE member_id=?', t.id);
  });
  logActivity(m, self ? `${t.name} left the household` : `${m.name} removed ${t.name}`);
  closeStreams(t.id);
  return { ok: true };
});

/* invites */
route('GET', /^\/api\/invites$/, (req, body, m) => {
  needAdmin(m);
  return all('SELECT * FROM invites WHERE household_id=? ORDER BY created_at DESC LIMIT 50', m.household_id).map((i) => ({
    id: i.id, token: i.token, role: i.role, createdAt: i.created_at, expiresAt: i.expires_at, maxUses: i.max_uses, uses: i.uses,
    createdBy: nameOf(i.created_by),
    status: i.revoked_at ? 'revoked' : i.expires_at && i.expires_at < nowIso() ? 'expired' : i.max_uses != null && i.uses >= i.max_uses ? 'used up' : 'active',
  }));
});
route('POST', /^\/api\/invites$/, (req, body, m) => {
  needAdmin(m);
  const role = body.role === 'admin' ? 'admin' : 'member';
  const hours = body.expiresInHours == null ? null : Number(body.expiresInHours);
  if (hours != null && (!Number.isFinite(hours) || hours <= 0 || hours > 24 * 365)) throw new HttpError(400, 'Invalid expiry');
  const maxUses = body.maxUses == null || body.maxUses === '' ? null : Math.floor(Number(body.maxUses));
  if (maxUses != null && (!Number.isFinite(maxUses) || maxUses < 1 || maxUses > 1000)) throw new HttpError(400, 'Invalid max uses');
  const id = uid(), token = newToken();
  run('INSERT INTO invites(id,household_id,token,role,created_by,created_at,expires_at,max_uses) VALUES (?,?,?,?,?,?,?,?)',
    id, m.household_id, token, role, m.id, nowIso(), hours ? new Date(Date.now() + hours * 3600e3).toISOString() : null, maxUses);
  logActivity(m, `${m.name} created an invitation link`);
  return { id, token };
});
route('DELETE', /^\/api\/invites\/([\w-]+)$/, (req, body, m, ctx) => {
  needAdmin(m);
  const r = run('UPDATE invites SET revoked_at=? WHERE id=? AND household_id=? AND revoked_at IS NULL', nowIso(), ctx.params[0], m.household_id);
  if (!r.changes) throw new HttpError(404, 'Invitation not found');
  logActivity(m, `${m.name} revoked an invitation link`);
  return { ok: true };
});

/* entries (expenses & bills) */
function entryInput(body, m, partial = null) {
  const type = body.type !== undefined ? body.type : partial?.type;
  if (!['expense', 'bill'].includes(type)) throw new HttpError(400, 'Type must be expense or bill');
  const category = body.category !== undefined ? body.category : partial?.category;
  if (!CATEGORIES.includes(category)) throw new HttpError(400, 'Pick a valid category');
  return {
    type, category,
    title: body.title !== undefined ? reqStr(body.title, 'Title', 80) : partial.title,
    amount: body.amount !== undefined ? toCents(body.amount) : partial.amount_cents,
    date: body.date !== undefined ? dateStr(body.date, 'Date') : partial.entry_date,
    due: body.due !== undefined ? dateStr(body.due, 'Due date', true) : partial?.due_date ?? null,
    notes: body.notes !== undefined ? optStr(body.notes, 'Notes', 500) : partial?.notes ?? null,
  };
}
route('POST', /^\/api\/entries$/, (req, body, m) => {
  needAdmin(m);
  const e = entryInput(body, m);
  const split = parseSplit(body.split, m.household_id);
  return tx(() => {
    const id = uid(), t = nowIso();
    run('INSERT INTO entries(id,household_id,type,category,title,amount_cents,entry_date,due_date,notes,split,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
      id, m.household_id, e.type, e.category, e.title, e.amount, e.date, e.due, e.notes, JSON.stringify(split), m.id, t, t);
    // optional: already paid by someone
    if (body.paidBy) {
      const payer = get('SELECT * FROM members WHERE id=? AND household_id=? AND removed_at IS NULL', body.paidBy, m.household_id);
      if (!payer) throw new HttpError(400, 'Unknown payer');
      const paid = body.paidAmount == null || body.paidAmount === '' ? e.amount : toCents(body.paidAmount, 'Paid amount');
      if (paid > e.amount) throw new HttpError(400, 'Paid amount is more than the total');
      run('INSERT INTO payments(id,household_id,expense_id,payer_id,amount_cents,paid_on,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)',
        uid(), m.household_id, id, payer.id, paid, body.paidOn ? dateStr(body.paidOn, 'Paid date') : e.date, m.id, t);
    }
    logActivity(m, `${m.name} added ${e.type === 'bill' ? 'a bill' : 'an expense'}: ${e.title} (${money(m.household_id, e.amount)})`);
    return { id };
  });
});
function ownEntry(m, id) {
  needAdmin(m);
  const e = get('SELECT * FROM entries WHERE id=? AND household_id=?', id, m.household_id);
  if (!e) throw new HttpError(404, 'Entry not found');
  return e;
}
route('PATCH', /^\/api\/entries\/([\w-]+)$/, (req, body, m, ctx) => {
  const cur = ownEntry(m, ctx.params[0]);
  const e = entryInput(body, m, cur);
  const paid = get('SELECT COALESCE(SUM(amount_cents),0) s FROM payments WHERE expense_id=?', cur.id).s;
  if (e.amount < paid) throw new HttpError(400, `Amount can't be lower than what's already paid (${money(m.household_id, paid)})`);
  const split = body.split !== undefined ? parseSplit(body.split, m.household_id) : JSON.parse(cur.split);
  run('UPDATE entries SET type=?,category=?,title=?,amount_cents=?,entry_date=?,due_date=?,notes=?,split=?,updated_at=? WHERE id=?',
    e.type, e.category, e.title, e.amount, e.date, e.due, e.notes, JSON.stringify(split), nowIso(), cur.id);
  logActivity(m, `${m.name} edited ${e.title}`);
  return { ok: true };
});
route('DELETE', /^\/api\/entries\/([\w-]+)$/, (req, body, m, ctx) => {
  const cur = ownEntry(m, ctx.params[0]);
  run('DELETE FROM entries WHERE id=?', cur.id);
  logActivity(m, `${m.name} deleted ${cur.title}`);
  return { ok: true };
});

route('POST', /^\/api\/entries\/([\w-]+)\/mark-paid$/, (req, body, m, ctx) => {
  const e = ownEntry(m, ctx.params[0]);
  const hid = m.household_id;
  const payerId = body.payer || m.id;
  const payer = get('SELECT * FROM members WHERE id=? AND household_id=? AND removed_at IS NULL', payerId, hid);
  if (!payer) throw new HttpError(400, 'Unknown payer');
  const paid = get('SELECT COALESCE(SUM(amount_cents),0) s FROM payments WHERE expense_id=?', e.id).s;
  const remaining = e.amount_cents - paid;
  if (remaining <= 0) throw new HttpError(400, 'This entry is already paid');
  const amount = body.amount == null || body.amount === '' ? remaining : toCents(body.amount);
  if (amount > remaining) throw new HttpError(400, `That's more than what's left to pay (${money(hid, remaining)})`);
  const date = body.date ? dateStr(body.date, 'Date') : e.entry_date;
  const note = optStr(body.note, 'Note', 200);
  run('INSERT INTO payments(id,household_id,expense_id,payer_id,amount_cents,paid_on,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
    uid(), hid, e.id, payer.id, amount, date, note, m.id, nowIso());
  logActivity(m, `${payer.name} paid ${money(hid, amount)} for ${e.title}`);
  return { ok: true };
});

route('POST', /^\/api\/entries\/([\w-]+)\/mark-unpaid$/, (req, body, m, ctx) => {
  const e = ownEntry(m, ctx.params[0]);
  const hid = m.household_id;
  const r = body.paymentId
    ? run('DELETE FROM payments WHERE id=? AND expense_id=? AND household_id=?', body.paymentId, e.id, hid)
    : run('DELETE FROM payments WHERE expense_id=? AND household_id=?', e.id, hid);
  if (!r.changes) throw new HttpError(400, 'This entry has no recorded payment to undo');
  logActivity(m, `${m.name} marked ${e.title} as unpaid`);
  return { ok: true };
});

/* payments */
route('POST', /^\/api\/payments$/, (req, body, m) => {
  needAdmin(m);
  const hid = m.household_id;
  const payerId = body.payer || m.id;
  const payer = get('SELECT * FROM members WHERE id=? AND household_id=? AND removed_at IS NULL', payerId, hid);
  if (!payer) throw new HttpError(400, 'Unknown payer');
  const amount = toCents(body.amount);
  const date = dateStr(body.date, 'Date');
  const note = optStr(body.note, 'Note', 200);
  return tx(() => {
    if (body.entryId) {
      const e = get('SELECT * FROM entries WHERE id=? AND household_id=?', body.entryId, hid);
      if (!e) throw new HttpError(404, 'Bill not found');
      const paid = get('SELECT COALESCE(SUM(amount_cents),0) s FROM payments WHERE expense_id=?', e.id).s;
      if (amount > e.amount_cents - paid) throw new HttpError(400, `That's more than what's left to pay (${money(hid, e.amount_cents - paid)})`);
      run('INSERT INTO payments(id,household_id,expense_id,payer_id,amount_cents,paid_on,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        uid(), hid, e.id, payer.id, amount, date, note, m.id, nowIso());
      logActivity(m, `${payer.name} paid ${money(hid, amount)} for ${e.title}`);
    } else if (body.to) {
      const to = get('SELECT * FROM members WHERE id=? AND household_id=?', body.to, hid);
      if (!to || to.id === payer.id) throw new HttpError(400, 'Pick someone else to settle up with');
      run('INSERT INTO payments(id,household_id,payer_id,to_member_id,amount_cents,paid_on,note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)',
        uid(), hid, payer.id, to.id, amount, date, note, m.id, nowIso());
      logActivity(m, `${payer.name} paid ${to.name} ${money(hid, amount)} to settle up`);
    } else throw new HttpError(400, 'Choose a bill or a person to pay');
    return { ok: true };
  });
});
route('DELETE', /^\/api\/payments\/([\w-]+)$/, (req, body, m, ctx) => {
  needAdmin(m);
  const p = get('SELECT * FROM payments WHERE id=? AND household_id=?', ctx.params[0], m.household_id);
  if (!p) throw new HttpError(404, 'Payment not found');
  run('DELETE FROM payments WHERE id=?', p.id);
  logActivity(m, `${m.name} marked a ${money(m.household_id, p.amount_cents)} payment as unpaid`);
  return { ok: true };
});

/* CSV export */
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
route('GET', /^\/api\/export\.csv$/, (req, body, m, ctx) => {
  const month = monthStr(ctx.query.get('month') || new Date().toISOString().slice(0, 7));
  const rows = [['Date', 'Type', 'Category', 'Title', 'Amount', 'Paid', 'Remaining', 'Due', 'Notes']];
  for (const e of entriesWithPaid(m.household_id).filter((e) => e.entry_date.slice(0, 7) === month).sort((a, b) => (a.entry_date < b.entry_date ? -1 : 1)))
    rows.push([e.entry_date, e.type, e.category, e.title, (e.amount_cents / 100).toFixed(2), (e.paid_cents / 100).toFixed(2),
               ((e.amount_cents - e.paid_cents) / 100).toFixed(2), e.due_date || '', e.notes || '']);
  return { __raw: rows.map((r) => r.map(csvCell).join(',')).join('\n'), type: 'text/csv; charset=utf-8', filename: `${APP_NAME}-${month}.csv` };
});

/* ───────────── HTTP server ───────────── */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
const SEC = {
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > 1e6) { reject(new HttpError(413, 'Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { const v = JSON.parse(Buffer.concat(chunks).toString('utf8')); resolve(v && typeof v === 'object' ? v : {}); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { ...SEC, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body);
}

function clientIp(req) {
  if (TRUST_PROXY) {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (xff.length) return xff[xff.length - 1];   // last hop = the address our own proxy saw; earlier entries can be forged
  }
  return req.socket.remoteAddress || '?';
}

/* static files: gzip + ETag, cached in memory (the whole app is ~100 KB) */
const staticCache = new Map();
function loadStatic(file) {
  const st = fs.statSync(file); const hit = staticCache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit;
  const raw = fs.readFileSync(file); const ext = path.extname(file);
  const entry = { mtime: st.mtimeMs, raw, etag: '"' + sha(raw).slice(0, 20) + '"',
    gz: /^\.(html|js|css|svg|json|webmanifest)$/.test(ext) && raw.length > 800 ? zlib.gzipSync(raw, { level: 9 }) : null };
  staticCache.set(file, entry); return entry;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = clientIp(req);
  try {
    if (url.pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
    if (url.pathname === '/api/events' && req.method === 'GET') {
      const t = tickets.get(url.searchParams.get('ticket') || '');
      if (!t || t.exp < Date.now()) throw new HttpError(401, 'Invalid stream ticket');
      tickets.delete(url.searchParams.get('ticket'));
      res.writeHead(200, { ...SEC, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      res.write('retry: 3000\n\n');
      const c = { res, memberId: t.memberId, sessionHash: t.sessionHash };
      if (!streams.has(t.householdId)) streams.set(t.householdId, new Set());
      streams.get(t.householdId).add(c);
      req.on('close', () => streams.get(t.householdId)?.delete(c));
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const match = r.re.exec(url.pathname); if (!match) continue;
        const body = req.method === 'GET' || req.method === 'DELETE' ? {} : await readBody(req);
        const member = r.pub ? null : auth(req);
        const out = r.handler(req, body, member, { params: match.slice(1), query: url.searchParams, ip });
        if (out && out.__raw !== undefined) {
          res.writeHead(200, { ...SEC, 'Content-Type': out.type, 'Content-Disposition': `attachment; filename="${out.filename.replace(/[^\w.-]/g, '_')}"`, 'Cache-Control': 'no-store' });
          return res.end(out.__raw);
        }
        return sendJson(res, 200, out);
      }
      throw new HttpError(404, 'Not found');
    }
    // static files
    if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Method not allowed');
    let rel; try { rel = decodeURIComponent(url.pathname); } catch { throw new HttpError(400, 'Bad request'); }
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (rel.includes('\0') || !file.startsWith(PUBLIC_DIR + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404, { ...SEC, 'Content-Type': 'text/plain' }); return res.end('Not found');
    }
    const f = loadStatic(file);
    const headers = { ...SEC, 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: f.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, headers); return res.end(); }
    const useGz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const body = useGz ? f.gz : f.raw;
    if (useGz) headers['Content-Encoding'] = 'gzip';
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers); return res.end(req.method === 'HEAD' ? undefined : body);
  } catch (e) {
    if (res.headersSent) return res.end();
    if (e instanceof HttpError) return sendJson(res, e.status, { error: e.message });
    console.error(e); sendJson(res, 500, { error: 'Something went wrong on the server' });
  }
});

if (require.main === module) {
  server.listen(PORT, '0.0.0.0', () => console.log(`${APP_NAME} running on http://localhost:${PORT}`));
  const stop = () => { console.log('Shutting down…'); server.closeAllConnections(); server.close(() => { try { db.close(); } catch {} process.exit(0); }); setTimeout(() => process.exit(0), 3000).unref(); };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
module.exports = { server, db };

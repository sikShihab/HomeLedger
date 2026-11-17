'use strict';
// End-to-end API test. Runs the server on a temp DB and a random port.
const os = require('node:os'), path = require('node:path'), fs = require('node:fs'), assert = require('node:assert/strict');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-'));
process.env.DB_PATH = path.join(tmp, 'test.db');
const { server } = require('../server.js');

let base;
async function call(method, p, body, token) {
  const r = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text(); let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, body: json };
}
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[0]} ${a[1]} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
const fail = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[0]} ${a[1]} expected ${status}, got ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
let passed = 0; const t = (name) => { passed++; console.log('  ✓ ' + name); };

(async () => {
  await new Promise((r) => server.listen(0, r)); base = 'http://127.0.0.1:' + server.address().port;
  const MONTH = '2026-11', TODAY = '2026-11-17';
  const st = (tok) => ok('GET', `/api/state?month=${MONTH}&today=${TODAY}`, null, tok);

  // privacy first: no token → no data
  await fail(401, 'GET', `/api/state?month=${MONTH}`);
  await fail(401, 'GET', '/api/invites');
  t('anonymous visitors cannot read anything');

  // create household
  const { token: adminTok } = await ok('POST', '/api/households', { householdName: 'Rose Villa', name: 'Amina', currency: 'bdt' });
  let s = await st(adminTok);
  assert.equal(s.household.currency, 'BDT'); assert.equal(s.me.role, 'admin'); assert.equal(s.members.length, 1);
  t('create household (admin)');

  // invites
  const inv = await ok('POST', '/api/invites', { role: 'member', expiresInHours: 24, maxUses: 2 }, adminTok);
  const prev = await ok('POST', '/api/invite/preview', { token: inv.token });
  assert.deepEqual(Object.keys(prev).sort(), ['householdName', 'role']);
  await fail(404, 'POST', '/api/invite/preview', { token: 'x'.repeat(32) });
  const { token: bobTok } = await ok('POST', '/api/join', { token: inv.token, name: 'Bob' });
  const { token: carTok } = await ok('POST', '/api/join', { token: inv.token, name: 'Carla' });
  await fail(404, 'POST', '/api/join', { token: inv.token, name: 'Dan' });   // max uses = 2
  t('invite link: preview leaks nothing, join works, max-uses enforced');

  s = await st(adminTok); assert.equal(s.members.length, 3);
  const bob = s.members.find((m) => m.name === 'Bob'), car = s.members.find((m) => m.name === 'Carla'), amina = s.me;

  // strict view-only permissions for non-admin members
  await fail(403, 'GET', '/api/invites', null, bobTok);
  await fail(403, 'PATCH', `/api/members/${car.id}`, { role: 'admin' }, bobTok);
  await fail(403, 'DELETE', `/api/members/${car.id}`, null, bobTok);
  await fail(403, 'PATCH', '/api/household', { name: 'Hacked' }, bobTok);
  await fail(403, 'POST', '/api/entries', { type: 'expense', category: 'shopping', title: 'Nope', amount: 10, date: TODAY }, bobTok);
  await fail(403, 'POST', '/api/payments', { to: amina.id, amount: 10, date: TODAY }, bobTok);
  t('members are strictly view-only and cannot add, edit, or use admin actions');

  // entries added by admin
  const bill = await ok('POST', '/api/entries', { type: 'bill', category: 'electricity', title: 'DESCO Nov', amount: 3000, date: '2026-11-05', due: '2026-11-15' }, adminTok);
  const groc = await ok('POST', '/api/entries', { type: 'expense', category: 'shopping', title: 'Groceries', amount: 90.5, date: '2026-11-10', paidBy: bob.id }, adminTok);
  await ok('POST', '/api/entries', { type: 'bill', category: 'internet', title: 'Wi-Fi', amount: 1200, date: '2026-11-01', due: '2026-12-01', split: [amina.id, bob.id] }, adminTok);
  await fail(400, 'POST', '/api/entries', { type: 'bill', category: 'water', title: 'x', amount: -5, date: '2026-11-01' }, adminTok);
  await fail(400, 'POST', '/api/entries', { type: 'bill', category: 'nope', title: 'x', amount: 5, date: '2026-11-01' }, adminTok);
  await fail(400, 'POST', '/api/entries', { type: 'bill', category: 'gas', title: 'x', amount: 5, date: '2026-13-45' }, adminTok);
  s = await st(bobTok); // view-only member can read full state
  assert.equal(s.totals.total, 300000 + 9050 + 120000);
  assert.equal(s.totals.byCategory.electricity.total, 300000);
  assert.equal(s.totals.byCategory.shopping.paid, 9050);
  assert.equal(s.totals.paid, 9050); assert.equal(s.totals.pending, 300000 + 120000);
  assert.equal(s.totals.overdueCount, 1);
  t('dashboard totals, categories, paid/pending, overdue');

  // admin mark paid & mark unpaid ("he paid, he didn't")
  await ok('POST', `/api/entries/${groc.id}/mark-unpaid`, {}, adminTok);
  s = await st(adminTok);
  assert.equal(s.totals.paid, 0);
  await ok('POST', `/api/entries/${groc.id}/mark-paid`, { payer: bob.id }, adminTok);
  s = await st(adminTok);
  assert.equal(s.totals.paid, 9050);
  await fail(403, 'POST', `/api/entries/${groc.id}/mark-unpaid`, {}, bobTok);
  t('admin can mark entry paid or unpaid ("he paid / he didn\'t")');

  // payments by admin
  await fail(400, 'POST', '/api/payments', { entryId: bill.id, amount: 5000, date: TODAY }, adminTok);  // > remaining
  await ok('POST', '/api/payments', { entryId: bill.id, amount: 1000, date: TODAY, payer: bob.id }, adminTok);
  s = await st(adminTok);
  const e = s.entries.find((x) => x.id === bill.id); assert.equal(e.status, 'partial'); assert.equal(e.remaining, 200000);
  t('payments: partial pay, overpay blocked');

  // balances (Bob paid 90.50 groceries split 3 ways + 1000 of electricity split 3 ways)
  const bb = Object.fromEntries(s.balances.map((b) => [b.memberId, b.net]));
  assert.equal(Object.values(bb).reduce((a, b) => a + b, 0), 0);
  assert.ok(Math.abs(bb[bob.id] - Math.round(9050 + 100000 - (9050 + 100000) / 3)) <= 1);
  assert.ok(s.suggestions.length >= 1 && s.suggestions.every((x) => x.to === bob.id));
  // settle up
  const sug = s.suggestions.find((x) => x.from === amina.id);
  await ok('POST', '/api/payments', { to: bob.id, amount: sug.amount / 100, date: TODAY, payer: amina.id }, adminTok);
  s = await st(adminTok);
  assert.equal(s.balances.find((b) => b.memberId === amina.id).net, 0);
  t('balances & settle-up suggestions');

  // edit/delete rules (admin only)
  await fail(403, 'PATCH', `/api/entries/${bill.id}`, { title: 'Hacked' }, bobTok);
  await fail(403, 'DELETE', `/api/entries/${bill.id}`, null, bobTok);
  await fail(400, 'PATCH', `/api/entries/${bill.id}`, { amount: 5 }, adminTok); // below paid
  await ok('PATCH', `/api/entries/${bill.id}`, { title: 'DESCO November' }, adminTok);
  t('edit/delete admin-only ownership rules');

  // admin role switching (transfer admin to Bob and back to Amina)
  await ok('POST', `/api/members/${bob.id}/transfer-admin`, {}, adminTok);
  await fail(403, 'POST', '/api/entries', { type: 'expense', category: 'other', title: 'Denied', amount: 5, date: TODAY }, adminTok);
  const bobEntry = await ok('POST', '/api/entries', { type: 'expense', category: 'other', title: 'Bob Added', amount: 5, date: TODAY }, bobTok);
  await ok('DELETE', `/api/entries/${bobEntry.id}`, null, bobTok);
  await ok('POST', `/api/members/${amina.id}/transfer-admin`, {}, bobTok);
  await fail(403, 'POST', '/api/entries', { type: 'expense', category: 'other', title: 'Denied', amount: 5, date: TODAY }, bobTok);
  t('admin can switch admin role to another member and back');

  // realtime
  const tk = (await ok('POST', '/api/stream-ticket', null, bobTok)).ticket;
  const ac = new AbortController();
  const sse = await fetch(base + '/api/events?ticket=' + tk, { signal: ac.signal });
  assert.equal(sse.status, 200);
  const reader = sse.body.getReader(); const dec = new TextDecoder();
  const got = new Promise(async (resolve) => { let buf = ''; for (;;) { const { value } = await reader.read(); buf += dec.decode(value); if (buf.includes('event: change')) return resolve(buf); } });
  await ok('POST', '/api/entries', { type: 'expense', category: 'gas', title: 'Cylinder', amount: 15, date: TODAY }, adminTok);
  const msg = await Promise.race([got, new Promise((r) => setTimeout(() => r('TIMEOUT'), 3000))]);
  assert.ok(msg.includes('Cylinder'), 'SSE message: ' + msg);
  await fail(401, 'GET', '/api/events?ticket=' + tk);   // ticket is single use
  t('real-time event delivered via SSE; tickets single-use');

  // multi-device login (token + pairing code) and single-device option
  const dl = await ok('POST', '/api/device-link', {}, bobTok);
  assert.ok(dl.code && dl.code.includes('-'));
  const { token: bob2 } = await ok('POST', '/api/device-login', { token: dl.code });
  assert.equal((await st(bob2)).me.id, bob.id);
  assert.equal((await st(bobTok)).me.id, bob.id); // both devices stay signed in
  const bobSessions = await ok('GET', '/api/sessions', null, bob2);
  assert.equal(bobSessions.length, 2);
  await fail(404, 'POST', '/api/device-login', { token: dl.token }); // single-use
  const dlSingle = await ok('POST', '/api/device-link', { singleDevice: true }, bob2);
  const { token: bob3 } = await ok('POST', '/api/device-login', { token: dlSingle.token });
  assert.equal((await st(bob3)).me.id, bob.id);
  await fail(401, 'GET', `/api/state?month=${MONTH}`, null, bobTok); // previous devices revoked in singleDevice mode
  t('multi-device sign-in via link/code & optional single-device lock');

  // revoke invite
  const inv2 = await ok('POST', '/api/invites', {}, adminTok);
  await ok('DELETE', `/api/invites/${inv2.id}`, null, adminTok);
  await fail(404, 'POST', '/api/join', { token: inv2.token, name: 'Eve' });
  t('revoked invite links stop working');

  // remove member → access gone immediately, stream closed
  await ok('DELETE', `/api/members/${car.id}`, null, adminTok);
  await fail(401, 'GET', `/api/state?month=${MONTH}`, null, carTok);
  s = await st(adminTok); assert.ok(s.members.find((m) => m.id === car.id).removed);
  assert.equal(s.totals.total > 0, true);   // history preserved
  t('removed members lose access instantly; history kept');

  // last admin protection
  await fail(400, 'DELETE', `/api/members/${amina.id}`, null, adminTok);
  await fail(400, 'PATCH', `/api/members/${amina.id}`, { role: 'member' }, adminTok);
  t('last admin cannot be removed/demoted');

  // csv + injection guard
  await ok('POST', '/api/entries', { type: 'expense', category: 'other', title: '=HYPERLINK("x")', amount: 1, date: TODAY }, adminTok);
  const csv = await fetch(base + `/api/export.csv?month=${MONTH}`, { headers: { Authorization: 'Bearer ' + adminTok } }).then((r) => r.text());
  assert.ok(csv.startsWith('Date,Type') && csv.includes(`"'=HYPERLINK`));
  t('CSV export, formula-injection safe');

  // static + path traversal
  assert.equal((await fetch(base + '/..%2Fserver.js')).status, 404);
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);          // malformed escape is a 400, not a 500
  const gz = await fetch(base + '/app.js', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(gz.headers.get('content-encoding'), 'gzip'); assert.ok(gz.headers.get('etag'));
  assert.equal((await fetch(base + '/app.js', { headers: { 'If-None-Match': gz.headers.get('etag') } })).status, 304);
  t('static files: gzip, ETag/304, bad URLs rejected');

  // odd split: 1.00 shared by 3 people must still balance to exactly zero
  const { token: t2 } = await ok('POST', '/api/households', { householdName: 'Odd Cents', name: 'Zed' });
  const i2 = await ok('POST', '/api/invites', { role: 'member' }, t2);
  await ok('POST', '/api/join', { token: i2.token, name: 'Yan' }); await ok('POST', '/api/join', { token: i2.token, name: 'Xia' });
  const me2 = (await st(t2)).me;
  await ok('POST', '/api/entries', { type: 'expense', category: 'other', title: 'Odd', amount: 1, date: TODAY, paidBy: me2.id }, t2);
  const s2 = await st(t2);
  assert.equal(s2.balances.reduce((a, b) => a + b.net, 0), 0);
  const nets = s2.balances.map((b) => b.net).sort((a, b) => a - b);     // the extra cent lands on whoever sorts first, so allow either split
  assert.ok(nets[2] === 66 || nets[2] === 67); assert.ok(nets[0] >= -34 && nets[1] <= -33);
  t('uneven splits balance to exactly zero cents');
  console.log(`\n${passed} groups passed`);
  ac.abort(); server.closeAllConnections(); server.close(); process.exit(0);
})().catch((e) => { console.error('\nFAIL:', e.message); process.exit(1); });

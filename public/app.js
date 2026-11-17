'use strict';
/* HomeLedger frontend — vanilla JS, no build step, CSP-safe (no innerHTML, no inline scripts). */
(() => {
const SVGNS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'path', 'circle', 'rect', 'g', 'line', 'text', 'title']);
const PROPS = ['checked', 'disabled', 'selected', 'value'];
const $ = (s, r = document) => r.querySelector(s);

/* ───────── tiny DOM helper ───────── */
function h(tag, attrs, ...kids) {
  const el = SVG_TAGS.has(tag) ? document.createElementNS(SVGNS, tag) : document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false || PROPS.includes(k)) continue;
    if (k === 'style') { for (const [sk, sv] of Object.entries(v)) sk.startsWith('--') ? el.style.setProperty(sk, sv) : (el.style[sk] = sv); }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  if (attrs) for (const k of PROPS) if (attrs[k] != null) el[k] = attrs[k];
  return el;
}
function add(el, kids) { for (const k of kids.flat(Infinity)) { if (k == null || k === false) continue; el.append(k instanceof Node ? k : document.createTextNode(String(k))); } }

const ICONS = {
  home: ['M3 11l9-8 9 8', 'M5 10v10h5v-6h4v6h5V10'], grid: ['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z'],
  receipt: ['M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z', 'M9 8h6', 'M9 12h6'], wallet: ['M3 7a2 2 0 0 1 2-2h13v4', 'M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z', 'c:16.5,14.5,1'],
  scale: ['M12 3v18', 'M5 21h14', 'M5 7h14', 'M5 7l-3 7a3 3 0 0 0 6 0z', 'M19 7l-3 7a3 3 0 0 0 6 0z'],
  users: ['M16 20v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1', 'c:9.5,8,3.5', 'M21 20v-1a4 4 0 0 0-3-3.9', 'M16 4.2a3.5 3.5 0 0 1 0 6.6'],
  cart: ['M2 3h3l2.4 12h10.2l2-8H6', 'c:9,20,1.2', 'c:17,20,1.2'], zap: ['M13 2L4 14h7l-1 8 9-12h-7z'],
  droplet: ['M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z'], wifi: ['M2 9a15 15 0 0 1 20 0', 'M5.5 12.5a10 10 0 0 1 13 0', 'M9 16a5 5 0 0 1 6 0', 'M12 19.5h.01'],
  flame: ['M12 22a7 7 0 0 0 7-7c0-4-3-6-4-10-2 1.5-3 3-3 4.5-1.5-1-2-3-2-4.5C7 7 5 10 5 15a7 7 0 0 0 7 7z'], dots: ['c:5,12,1.3', 'c:12,12,1.3', 'c:19,12,1.3'],
  plus: ['M12 5v14', 'M5 12h14'], x: ['M6 6l12 12', 'M18 6L6 18'], copy: ['M9 9h11v11H9z', 'M5 15V5a1 1 0 0 1 1-1h9'],
  trash: ['M4 7h16', 'M10 11v6', 'M14 11v6', 'M6 7l1 13h10l1-13', 'M9 7V4h6v3'], edit: ['M4 20h4L19 9l-4-4L4 16z'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  download: ['M12 4v11', 'M7 11l5 5 5-5', 'M5 20h14'], logout: ['M9 4H5v16h4', 'M16 8l4 4-4 4', 'M20 12H9'],
  left: ['M15 5l-7 7 7 7'], right: ['M9 5l7 7-7 7'], camera: ['M4 8h3l2-3h6l2 3h3v11H4z', 'c:12,13.5,3.5'], check: ['M5 12l5 5 9-10'],
  repeat: ['M17 2l4 4-4 4', 'M3 11V9a3 3 0 0 1 3-3h15', 'M7 22l-4-4 4-4', 'M21 13v2a3 3 0 0 1-3 3H3'],
  sun: ['c:12,12,4', 'M12 2v2', 'M12 20v2', 'M4.93 4.93l1.41 1.41', 'M17.66 17.66l1.41 1.41', 'M2 12h2', 'M20 12h2', 'M4.93 19.07l1.41-1.41', 'M17.66 6.34l1.41-1.41'],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
  laptop: ['M4 5h16a1 1 0 0 1 1 1v10H3V6a1 1 0 0 1 1-1z', 'M2 19h20'],
  shield: ['M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
};
function icon(name, cls = 'ico') {
  const svg = h('svg', { class: cls, viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  for (const d of ICONS[name] || []) {
    if (d.startsWith('c:')) { const [cx, cy, r] = d.slice(2).split(','); svg.append(h('circle', { cx, cy, r })); } else svg.append(h('path', { d }));
  }
  return svg;
}
const CAT = {
  shopping: { label: 'Shopping', icon: 'cart' }, electricity: { label: 'Electricity', icon: 'zap' }, water: { label: 'Water', icon: 'droplet' },
  internet: { label: 'Wi-Fi / Internet', icon: 'wifi' }, gas: { label: 'Gas', icon: 'flame' }, other: { label: 'Other', icon: 'dots' },
};
const CURRENCIES = [['USD', 'US dollar'], ['EUR', 'Euro'], ['GBP', 'British pound'], ['BDT', 'Bangladeshi taka'], ['INR', 'Indian rupee'], ['PKR', 'Pakistani rupee'],
  ['LKR', 'Sri Lankan rupee'], ['NPR', 'Nepalese rupee'], ['AED', 'UAE dirham'], ['SAR', 'Saudi riyal'], ['MYR', 'Malaysian ringgit'], ['SGD', 'Singapore dollar'],
  ['IDR', 'Indonesian rupiah'], ['PHP', 'Philippine peso'], ['THB', 'Thai baht'], ['JPY', 'Japanese yen'], ['CNY', 'Chinese yuan'], ['KRW', 'South Korean won'],
  ['CAD', 'Canadian dollar'], ['AUD', 'Australian dollar'], ['NZD', 'New Zealand dollar'], ['CHF', 'Swiss franc'], ['SEK', 'Swedish krona'], ['NOK', 'Norwegian krone'],
  ['DKK', 'Danish krone'], ['TRY', 'Turkish lira'], ['ZAR', 'South African rand'], ['NGN', 'Nigerian naira'], ['KES', 'Kenyan shilling'], ['EGP', 'Egyptian pound'],
  ['BRL', 'Brazilian real'], ['MXN', 'Mexican peso']];

/* ───────── state & theme ───────── */
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };
let token = ls.get('hl_token');
let theme = ls.get('hl_theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
function applyTheme(t) {
  theme = t; ls.set('hl_theme', t);
  document.documentElement.setAttribute('data-theme', t);
}
applyTheme(theme);

const S = { data: null, month: null, page: 'dashboard', filters: { q: '', cat: 'all', status: 'all' }, live: false, config: { appName: 'HomeLedger' }, demoPaid: [true, false, true] };
let es = null, refreshTimer = null, retryTimer = null;
const REDUCED_MOTION = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── 3D tilt + kinetic numbers + scroll rail ───────── */
function tilt3d(el, strength = 6) {
  if (REDUCED_MOTION() || !matchMedia('(pointer: fine)').matches) return el;
  el.classList.add('tilt-3d');
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / Math.max(1, r.width);
    const py = (e.clientY - r.top) / Math.max(1, r.height);
    const rx = ((0.5 - py) * strength).toFixed(2) + 'deg';
    const ry = ((px - 0.5) * strength).toFixed(2) + 'deg';
    el.style.setProperty('--rx', rx);
    el.style.setProperty('--ry', ry);
    el.style.setProperty('--gx', (px * 100).toFixed(1) + '%');
    el.style.setProperty('--gy', (py * 100).toFixed(1) + '%');
  });
  el.addEventListener('pointerleave', () => {
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  });
  return el;
}

function kineticMoney(el, cents) {
  if (REDUCED_MOTION() || !cents) { el.textContent = money(cents); return el; }
  const start = performance.now();
  const dur = 220;
  el.textContent = money(0);
  const step = (now) => {
    const p = Math.min(1, (now - start) / dur);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = money(Math.round(cents * eased));
    if (p < 1) requestAnimationFrame(step);
    else el.textContent = money(cents);
  };
  requestAnimationFrame(step);
  return el;
}

function updateScrollRail() {
  const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const p = Math.min(1, Math.max(0, window.scrollY / max));
  document.documentElement.style.setProperty('--scroll-p', p.toFixed(4));
}

/* ───────── date / money helpers ───────── */
const pad = (n) => String(n).padStart(2, '0');
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const curMonth = () => todayStr().slice(0, 7);
function shiftMonth(m, n) { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; }
function monthLabel(m, short) { const [y, mo] = m.split('-').map(Number); return new Date(y, mo - 1, 1).toLocaleDateString(undefined, short ? { month: 'short' } : { month: 'long', year: 'numeric' }); }
function fmtDate(s) { if (!s) return ''; const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: y !== new Date().getFullYear() ? 'numeric' : undefined }); }
function addMonthsToDate(s, n) { const [y, m, d] = s.split('-').map(Number); const last = new Date(y, m + n, 0).getDate(); const dt = new Date(y, m - 1 + n, Math.min(d, last)); return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`; }
function daysBetween(a, b) { const f = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); }
function timeAgo(iso) { const s = (Date.now() - Date.parse(iso)) / 1000; if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + 'm ago'; if (s < 86400) return Math.floor(s / 3600) + 'h ago'; return Math.floor(s / 86400) + 'd ago'; }
function money(c) {
  const cur = S.data?.household.currency || 'USD';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).format(c / 100); } catch { return (c / 100).toFixed(2) + ' ' + cur; }
}
const compact = (c) => new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(c / 100);

function greeting() { const h24 = new Date().getHours(); return h24 < 5 ? 'Up late' : h24 < 12 ? 'Good morning' : h24 < 18 ? 'Good afternoon' : 'Good evening'; }
function dayLabel(s) {
  const n = daysBetween(S.data.today, s);
  if (n === 0) return 'Today'; if (n === -1) return 'Yesterday';
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}
function emptyState(ic, text, ctaLabel, onClick) {
  return h('div', { class: 'empty' }, h('span', { class: 'empty-ico' }, icon(ic)), h('div', null, text), ctaLabel ? h('button', { class: 'btn sm primary', onclick: onClick }, ctaLabel) : null);
}

/* ───────── data accessors (strict admin-only writes) ───────── */
const D = () => S.data;
const memberById = (id) => D().members.find((m) => m.id === id) || { id: id || '?', name: 'Someone', removed: true };
const activeMembers = () => D().members.filter((m) => !m.removed);
const adminNames = () => activeMembers().filter((m) => m.role === 'admin').map((m) => m.name);
const isAdmin = () => D().me.role === 'admin';
const canAdd = () => isAdmin();
const canPay = () => isAdmin();
const canEdit = () => isAdmin();
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
function avatar(m, size = '') {
  const cls = 'avatar' + (size ? ' ' + size : '');
  if (m.avatar) return h('img', { class: cls, src: m.avatar, alt: m.name || '', referrerpolicy: 'no-referrer' });
  const hue = [...String(m.id)].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return h('span', { class: cls, style: { background: `hsl(${hue} 52% 38%)` }, 'aria-hidden': 'true' }, initials(m.name));
}

/* ───────── network ───────── */
async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: { ...(token && !opts.public ? { Authorization: 'Bearer ' + token } : {}), ...(opts.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (opts.blob && res.ok) return res.blob();
  let data = {}; try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (res.status === 401 && token && !opts.public) { signOutLocal(data.error || 'Please sign in again.'); throw new Error(data.error || 'Signed out'); }
    throw new Error(data.error || 'Something went wrong');
  }
  return data;
}
async function load() {
  S.data = await api(`/state?month=${S.month}&today=${todayStr()}`);
}
async function refresh() { if (!token) return; try { await load(); renderApp(); } catch (e) { if (token) toast(e.message); } }
function scheduleRefresh() { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 150); }

/* ───────── realtime ───────── */
function setLive(on) { S.live = on; document.querySelectorAll('.live').forEach((el) => { el.classList.toggle('on', on); el.lastChild.textContent = on ? 'Live' : 'Offline'; }); }
function closeLive() { clearTimeout(retryTimer); if (es) { es.close(); es = null; } setLive(false); }
async function connectLive() {
  closeLive(); if (!token) return;
  try {
    const { ticket } = await api('/stream-ticket', { method: 'POST' });
    es = new EventSource('/api/events?ticket=' + encodeURIComponent(ticket));
    es.onopen = () => setLive(true);
    es.addEventListener('change', (ev) => {
      let d = {}; try { d = JSON.parse(ev.data); } catch {}
      if (d.text && d.by !== S.data?.me.id) toast(d.text);
      scheduleRefresh();
    });
    es.onerror = () => { setLive(false); if (es) es.close(); es = null; retryTimer = setTimeout(async () => { if (token) { await refresh(); connectLive(); } }, 3000); };
  } catch { retryTimer = setTimeout(connectLive, 5000); }
}

/* ───────── UI primitives ───────── */
function toast(msg) {
  const box = $('#toasts'); while (box.children.length >= 3) box.firstChild.remove();
  const t = h('div', { class: 'toast', role: 'status' }, msg); box.append(t); setTimeout(() => t.remove(), 4500);
}
function modal(title, build) {
  const dlg = h('dialog', { 'aria-label': title });
  const close = () => dlg.close();
  const body = h('div', { class: 'modal-body' });
  let down = null;
  dlg.append(h('div', { class: 'modal-head' }, h('h2', null, title), h('button', { class: 'btn icon ghost', 'aria-label': 'Close', onclick: close }, icon('x'))), body);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('mousedown', (e) => { down = e.target; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && down === dlg) close(); });
  document.body.append(dlg); build(body, close); dlg.showModal();
  if (matchMedia('(pointer: fine)').matches) body.querySelector('input:not([type=file]):not([type=checkbox]):not([type=date]):not([type=number])')?.focus();
  return { close, dlg };
}
function confirmBox(title, msg, okLabel = 'Delete') {
  return new Promise((resolve) => {
    let done = false;
    const { dlg } = modal(title, (body, close) => {
      body.append(h('p', { class: 'muted' }, msg), h('div', { class: 'modal-actions' },
        h('button', { class: 'btn', onclick: () => { done = true; resolve(false); close(); } }, 'Cancel'),
        h('button', { class: 'btn danger solid', onclick: () => { done = true; resolve(true); close(); } }, okLabel)));
    });
    dlg.addEventListener('close', () => { if (!done) resolve(false); });
  });
}
const field = (label, input, hint) => h('div', { class: 'field' }, h('label', null, label), input, hint && h('span', { class: 'tiny faint' }, hint));
async function withBusy(btn, err, fn) {
  btn.disabled = true; err.classList.add('hidden');
  try { await fn(); } catch (e) { err.textContent = e.message; err.classList.remove('hidden'); btn.disabled = false; }
}
function segControl(options, value, onChange) {
  let cur = value;
  const btns = options.map(([v, label]) => h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: () => { cur = v; btns.forEach((b, i) => b.setAttribute('aria-pressed', String(options[i][0] === cur))); onChange && onChange(cur); } }, label));
  return { el: h('div', { class: 'seg', role: 'group' }, btns), get value() { return cur; } };
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copied to clipboard'); }
  catch { const ta = h('textarea', { value: t, style: { position: 'fixed', opacity: '0' } }); document.body.append(ta); ta.select(); try { document.execCommand('copy'); toast('Copied to clipboard'); } catch { toast('Select and copy manually'); } ta.remove(); }
}
function linkBox(url) {
  return h('div', { class: 'stack gap-s' }, h('div', { class: 'linkbox' }, h('code', null, url), h('button', { class: 'btn sm', onclick: () => copyText(url) }, icon('copy'), 'Copy')),
    navigator.share ? h('button', { class: 'btn sm', onclick: () => navigator.share({ title: S.config.appName, url }).catch(() => {}) }, 'Share…') : null);
}
const baseUrl = () => location.origin + location.pathname;
function readAvatar(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp|gif|bmp)$/.test(file.type)) return reject(new Error('Please choose an image file'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Could not read that file'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Could not read that image'));
      img.onload = () => {
        const size = 192, c = document.createElement('canvas'); c.width = c.height = size;
        const s = Math.min(img.width, img.height);
        c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
        resolve(c.toDataURL('image/jpeg', 0.82));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function avatarPicker(name0, avatar0) {
  let value = avatar0 || null, name = name0 || '';
  const holder = h('div');
  const draw = () => holder.replaceChildren(avatar({ id: 'p' + name, name: name || '?', avatar: value }, 'l'));
  const file = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; try { value = await readAvatar(f); draw(); } catch (err) { toast(err.message); } } });
  const el = h('div', { class: 'avatar-pick' }, holder, h('div', { class: 'row wrap' },
    h('button', { type: 'button', class: 'btn sm', onclick: () => file.click() }, icon('camera'), 'Add photo'),
    h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { value = null; draw(); } }, 'Remove'), file));
  draw();
  return { el, get value() { return value; }, setName(n) { name = n; if (!value) draw(); } };
}
function currencySelect(value) {
  const list = CURRENCIES.some(([c]) => c === value) ? CURRENCIES : [[value, value], ...CURRENCIES];
  return h('select', { value }, list.map(([c, n]) => h('option', { value: c }, `${c} — ${n}`)));
}

/* ───────── auth / interactive collage landing ───────── */
function brand() { return h('div', { class: 'brand' }, h('span', { class: 'brand-mark' }, icon('home')), S.config.appName); }
function themeButton(compactBtn = false) {
  return h('button', {
    type: 'button',
    class: compactBtn ? 'btn sm icon' : 'btn sm',
    title: theme === 'dark' ? 'Switch to light paper theme' : 'Switch to dark ink theme',
    'aria-label': theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
    onclick: () => { applyTheme(theme === 'dark' ? 'light' : 'dark'); if (S.data) renderApp(); else route(); },
  }, icon(theme === 'dark' ? 'sun' : 'moon'), compactBtn ? null : (theme === 'dark' ? 'Light theme' : 'Dark theme'));
}

function landingCollage() {
  const demoItems = [
    { cat: 'Electricity', meta: 'Split 3 ways · Due Nov 15', amt: '$84.00' },
    { cat: 'Weekly groceries', meta: 'Paid by Amina · Split 3 ways', amt: '$62.50' },
    { cat: 'Fiber internet', meta: 'Monthly bill · Auto-split', amt: '$45.00' },
  ];
  const stage = h('div', { class: 'collage-stage' });
  const drawSlips = () => {
    const slips = demoItems.map((it, idx) => {
      const paid = S.demoPaid[idx];
      return h('div', {
        class: 'collage-slip',
        role: 'button',
        tabindex: '0',
        onclick: () => { S.demoPaid[idx] = !S.demoPaid[idx]; drawSlips(); },
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.demoPaid[idx] = !S.demoPaid[idx]; drawSlips(); } },
      },
      h('div', null,
        h('div', { style: { fontWeight: '800', fontSize: '14.5px' } }, it.cat),
        h('div', { class: 'tiny', style: { opacity: '0.72' } }, it.meta)),
      h('div', { class: 'row gap-s' },
        h('span', { class: 'num', style: { fontWeight: '700' } }, it.amt),
        h('span', { class: 'stamp ' + (paid ? 'good' : 'warn') }, paid ? 'Paid' : 'Pending')));
    });
    const paidCount = S.demoPaid.filter(Boolean).length;
    stage.replaceChildren(...slips,
      h('div', { class: 'collage-demo-bar' },
        h('span', null, 'Tap any slip to toggle paid / unpaid'),
        h('span', { class: 'num' }, `${paidCount}/3 settled`)));
  };
  drawSlips();
  return tilt3d(stage, 4);
}

function landingShell(form) {
  return h('div', { class: 'landing' }, h('div', { class: 'landing-card' },
    h('div', { class: 'landing-hero' },
      h('div', { class: 'row between' }, brand(), themeButton(true)),
      h('div', { class: 'stack' },
        h('h1', { class: 'kinetic-head' }, 'House bills & shared money, minus the spreadsheet.'),
        h('p', null, 'One admin enters expenses, marks who paid or did not pay, and everyone in the house views live balances across devices.')),
      landingCollage()),
    form));
}

function renderLanding(tab = 'create') {
  closeLive(); document.title = S.config.appName;
  const root = $('#root');
  const tabs = segControl([['create', 'Create household'], ['link', 'I have a link or code']], tab, (v) => renderLanding(v));
  let form;
  if (tab === 'create') {
    const hn = h('input', { type: 'text', maxlength: 60, placeholder: 'e.g. Rose Villa', required: true, autocomplete: 'off' });
    const nm = h('input', { type: 'text', maxlength: 40, placeholder: 'Your name', required: true, autocomplete: 'name' });
    const cur = currencySelect('USD'); const pick = avatarPicker('', null);
    nm.addEventListener('input', () => pick.setName(nm.value));
    const err = h('div', { class: 'err hidden' }); const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Create household');
    form = h('form', { class: 'landing-form', onsubmit: (e) => { e.preventDefault(); withBusy(btn, err, async () => {
      const r = await api('/households', { method: 'POST', public: true, body: { householdName: hn.value, name: nm.value, currency: cur.value, avatar: pick.value } });
      startSession(r.token);
    }); } },
      tabs.el, h('h2', { class: 'kinetic-head' }, 'Start your household'), field('Household name', hn), field('Your name', nm), pick.el,
      field('Currency', cur), err, btn, h('p', { class: 'tiny faint' }, 'You will be the household admin. Invite housemates with a private view-only link or switch admin anytime.'));
  } else {
    const inp = h('input', { type: 'text', placeholder: 'Paste invite link, device link, or 8-char code', autocomplete: 'off' });
    const err = h('div', { class: 'err hidden' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Continue');
    form = h('form', { class: 'landing-form', onsubmit: (e) => {
      e.preventDefault();
      const raw = inp.value.trim();
      const m = /#\/(join|device)\/([\w-]+)/.exec(raw);
      if (m) { location.hash = `#/${m[1]}/${m[2]}`; return; }
      if (/^[A-Za-z0-9]{4}-?[A-Za-z0-9]{4}$/.test(raw)) {
        withBusy(btn, err, async () => {
          const r = await api('/device-login', { method: 'POST', public: true, body: { token: raw } });
          startSession(r.token);
        });
        return;
      }
      if (/^[\w-]{20,}$/.test(raw)) { location.hash = `#/join/${raw}`; return; }
      err.textContent = 'Enter a valid invitation link, device sign-in link, or 8-character pairing code.';
      err.classList.remove('hidden');
    } },
      tabs.el, h('h2', { class: 'kinetic-head' }, 'Join or sign in'),
      h('p', { class: 'muted small' }, 'Paste an invitation link from your admin, or enter a one-time link or 8-character code from another signed-in device.'),
      inp, err, btn);
  }
  root.replaceChildren(landingShell(form));
}

function startSession(t) { token = t; ls.set('hl_token', t); S.data = null; S.month = curMonth(); history.replaceState(null, '', '#/dashboard'); route(); }
function signOutLocal(msg) {
  token = null; ls.del('hl_token'); S.data = null; closeLive();
  document.querySelectorAll('dialog').forEach((d) => d.close());
  if (location.hash) history.replaceState(null, '', location.pathname);
  renderLanding(); if (msg) toast(msg);
}
async function renderJoin(inviteToken) {
  closeLive(); const root = $('#root');
  root.replaceChildren(landingShell(h('div', { class: 'landing-form' }, h('p', { class: 'muted' }, 'Checking your invitation…'))));
  let prev;
  try { prev = await api('/invite/preview', { method: 'POST', public: true, body: { token: inviteToken } }); }
  catch (e) {
    root.replaceChildren(landingShell(h('div', { class: 'landing-form' }, h('h2', null, 'Invitation not valid'), h('p', { class: 'muted' }, e.message),
      h('p', { class: 'muted' }, 'Ask the household admin for a fresh link.'), h('a', { class: 'btn', href: '#/' }, 'Back'))));
    return;
  }
  const nm = h('input', { type: 'text', maxlength: 40, placeholder: 'Your name', required: true, autocomplete: 'name' });
  const pick = avatarPicker('', null); nm.addEventListener('input', () => pick.setName(nm.value));
  const err = h('div', { class: 'err hidden' }); const btn = h('button', { class: 'btn primary', type: 'submit' }, `Join ${prev.householdName}`);
  const form = h('form', { class: 'landing-form', onsubmit: (e) => { e.preventDefault(); withBusy(btn, err, async () => {
    const r = await api('/join', { method: 'POST', public: true, body: { token: inviteToken, name: nm.value, avatar: pick.value } });
    startSession(r.token);
  }); } },
    h('h2', { class: 'kinetic-head' }, `You're invited to ${prev.householdName}`),
    h('p', { class: 'muted small' }, prev.role === 'admin' ? 'You will join as an admin and can add, edit, and mark payments.' : 'You will join with view-only access. Only the household admin adds or edits entries.'),
    field('Your name', nm), pick.el, err, btn, token ? h('a', { class: 'btn ghost', href: '#/dashboard' }, 'Cancel') : null);
  root.replaceChildren(landingShell(form));
}
async function doDeviceLogin(code) {
  $('#root').replaceChildren(landingShell(h('div', { class: 'landing-form' }, h('p', { class: 'muted' }, 'Signing you in…'))));
  try { const r = await api('/device-login', { method: 'POST', public: true, body: { token: code } }); startSession(r.token); }
  catch (e) { history.replaceState(null, '', location.pathname); renderLanding('link'); toast(e.message); }
}

/* ───────── app shell ───────── */
const PAGES = [['dashboard', 'Dashboard', 'grid'], ['expenses', 'Expenses', 'receipt'], ['payments', 'Payments', 'wallet'], ['balances', 'Balances', 'scale'], ['household', 'Household', 'users']];
function shell(content) {
  const nav = () => PAGES.map(([id, label, ic]) => h('a', { href: '#/' + id, 'aria-current': S.page === id ? 'page' : null }, icon(ic), label));
  const me = D().me;
  return h('div', { class: 'app' },
    h('div', { class: 'scroll-rail', 'aria-hidden': 'true' }, h('i')),
    h('aside', { class: 'side' },
      brand(),
      h('nav', { class: 'nav', 'aria-label': 'Main' }, nav()),
      h('div', { class: 'side-tools' },
        themeButton(false),
        h('button', { class: 'me-box', onclick: openProfile },
          avatar(me),
          h('div', { class: 'grow' },
            h('div', { style: { fontWeight: '700', fontSize: '14px' } }, me.name),
            h('div', { class: 'tiny faint' }, me.role === 'admin' ? 'Admin' : 'View-only member'))))),
    h('main', { class: 'main' }, content),
    h('nav', { class: 'bottomnav', 'aria-label': 'Main' }, nav()),
    (S.page === 'dashboard' || S.page === 'expenses') && isAdmin()
      ? h('button', { class: 'fab', 'aria-label': 'Add expense', onclick: () => openEntryModal({ type: 'expense' }) }, icon('plus')) : null);
}
function liveDot() { return h('span', { class: 'live' + (S.live ? ' on' : '') }, h('i'), S.live ? 'Live' : 'Offline'); }
function monthNav() {
  return h('div', { class: 'monthnav' },
    h('button', { class: 'btn icon ghost', 'aria-label': 'Previous month', onclick: () => setMonth(shiftMonth(S.month, -1)) }, icon('left')),
    h('span', { class: 'label' }, monthLabel(S.month)),
    h('button', { class: 'btn icon ghost', 'aria-label': 'Next month', onclick: () => setMonth(shiftMonth(S.month, 1)) }, icon('right')),
    S.month !== curMonth() ? h('button', { class: 'btn sm', onclick: () => setMonth(curMonth()) }, 'This month') : null);
}
async function setMonth(m) { S.month = m; await refresh(); }
function topbar(title, sub, ...actions) {
  return h('div', { class: 'topbar' },
    h('div', null, h('h1', { class: 'kinetic-head' }, title), sub && h('div', { class: 'muted small' }, sub)),
    h('div', { class: 'row wrap' }, liveDot(), ...actions));
}
function roleNotice() {
  if (isAdmin()) return null;
  const admins = adminNames();
  return h('div', { class: 'role-note' },
    h('span', null, `View-only access · Managed by ${admins.length ? admins.join(', ') : 'household admin'}. Only the admin can add, edit, or mark payments.`),
    h('a', { class: 'small', href: '#/household' }, 'Devices & account'));
}
function chapterHead(num, title, sub, action) {
  return h('div', { class: 'chapter-head' },
    h('div', null, h('span', { class: 'chapter-num' }, num), h('span', { class: 'chapter-title' }, title), sub ? h('span', { class: 'chapter-sub', style: { marginLeft: '10px' } }, sub) : null),
    action || null);
}

function renderApp() {
  if (!S.data) return;
  const y = window.scrollY;
  const ae = document.activeElement; const keep = ae && ae.id === 'q' ? { start: ae.selectionStart, end: ae.selectionEnd } : null;
  const pages = { dashboard: pageDashboard, expenses: pageExpenses, payments: pagePayments, balances: pageBalances, household: pageHousehold };
  let content;
  try { content = pages[S.page](); } catch (e) { console.error(e); content = h('div', { class: 'card' }, 'Something went wrong drawing this page: ' + e.message); }
  $('#root').replaceChildren(shell(content));
  document.title = `${D().household.name} · ${S.config.appName}`;
  window.scrollTo(0, y);
  updateScrollRail();
  if (keep) { const q = $('#q'); if (q) { q.focus(); try { q.setSelectionRange(keep.start, keep.end); } catch {} } }
  if (S.page === 'household') {
    if (isAdmin()) loadInvites();
    loadSessions();
  }
}

/* ───────── dashboard ───────── */
function catTile(c, cls = 'tile') { return h('span', { class: `${cls} bg-${c}` }, icon(CAT[c].icon)); }
function payerNames(e) {
  if (!e.payers || !e.payers.length) return '';
  const names = [...new Set(e.payers.map((p) => memberById(p.memberId).name))];
  return names.join(', ');
}

function pageDashboard() {
  const d = D(), t = d.totals, pct = t.total ? Math.round((t.paid / t.total) * 100) : 0;
  const addBtns = isAdmin() ? h('div', { class: 'row wrap add-row' },
    h('button', { class: 'btn primary', onclick: () => openEntryModal({ type: 'expense' }) }, icon('plus'), 'Add expense'),
    h('button', { class: 'btn', onclick: () => openEntryModal({ type: 'bill' }) }, icon('plus'), 'Add bill'),
    h('button', { class: 'btn ghost', onclick: () => openPaymentModal() }, icon('wallet'), 'Record payment')) : null;

  const bigTotal = h('div', { class: 'big num kinetic-num' }, money(t.total));
  const bigPaid = h('div', { class: 'big num kinetic-num', style: { color: 'var(--good)' } }, money(t.paid));
  const bigPending = h('div', { class: 'big num kinetic-num', style: { color: t.pending ? 'var(--warn)' : 'var(--ink)' } }, money(t.pending));
  kineticMoney(bigTotal, t.total);
  kineticMoney(bigPaid, t.paid);
  kineticMoney(bigPending, t.pending);

  const heroTotalCard = tilt3d(h('div', { class: 'card primary-card' },
    h('div', { class: 'kpi-label' }, 'Total household spend · ' + monthLabel(d.month)),
    bigTotal,
    h('div', { class: 'progress', style: { marginTop: '14px' }, role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: { width: pct + '%' } })),
    h('div', { class: 'small', style: { marginTop: '8px', fontWeight: '700' } }, `${pct}% paid · ${d.entries.length} ${d.entries.length === 1 ? 'entry' : 'entries'}`)), 5);

  const heroPaidCard = tilt3d(h('div', { class: 'card' },
    h('div', { class: 'kpi-label' }, 'Total amount paid'),
    bigPaid,
    h('div', { class: 'small muted hint', style: { marginTop: '10px' } }, 'Settled payments toward this month')), 5);

  const heroPendCard = tilt3d(h('div', { class: 'card' },
    h('div', { class: 'kpi-label' }, 'Pending payments'),
    bigPending,
    h('div', { class: 'small', style: { marginTop: '10px' } },
      t.overdueCount ? h('span', { class: 'stamp bad' }, `${t.overdueCount} overdue · ${money(t.overdueAmount)}`) : h('span', { class: 'muted' }, 'Nothing overdue'))), 5);

  return h('div', null,
    topbar(d.household.name, `${greeting()}, ${d.me.name.split(' ')[0]} · ${d.me.role === 'admin' ? 'Admin ledger' : 'View-only ledger'}`, monthNav()),
    roleNotice(),
    addBtns,
    positionBanner(),
    chapterHead('01.', 'Monthly pulse', monthLabel(d.month)),
    h('section', { class: 'hero tilt-stage', 'aria-label': 'Summary' }, heroTotalCard, heroPaidCard, heroPendCard),
    chapterHead('02.', 'Category cut', 'Click a category card to inspect entries'),
    h('section', { class: 'cats', 'aria-label': 'By category' }, d.categories.map((c) => {
      const v = t.byCategory[c]; const share = t.total ? Math.round((v.total / t.total) * 100) : 0;
      const card = h('div', {
        class: 'card cat',
        role: 'button',
        tabindex: '0',
        onclick: () => { S.filters.cat = c; location.hash = '#/expenses'; },
        onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.filters.cat = c; location.hash = '#/expenses'; } },
      },
      catTile(c),
      h('div', { class: 'grow' },
        h('div', { class: 'kpi-label' }, c === 'shopping' ? 'Shopping' : CAT[c].label),
        h('div', { class: 'amt num' }, money(v.total)),
        h('div', { class: 'tiny faint' }, v.total ? `${share}% · ${money(v.total - v.paid)} pending` : 'No entries yet')));
      return card;
    })),
    chapterHead('03.', 'Flow & attention', 'Where money goes and unpaid items'),
    h('div', { class: 'dash2' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, 'Where the money goes'), h('span', { class: 'small muted' }, monthLabel(d.month))),
        breakdown(),
        h('h2', { style: { fontSize: '14px', margin: '22px 0 8px' }, class: 'muted' }, 'Last 6 months'),
        trendChart()),
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, 'Needs attention'), h('a', { class: 'small', href: '#/expenses' }, 'All bills')),
        attentionList())),
    chapterHead('04.', 'Ledger feed', 'Recent entries, member payouts & live activity'),
    h('div', { class: 'dash2' },
      h('div', { class: 'card' },
        h('div', { class: 'card-head' }, h('h2', null, 'Recent this month'), h('a', { class: 'small', href: '#/expenses' }, 'View all')),
        d.entries.length ? h('div', { class: 'list' }, d.entries.slice(0, 6).map((e) => entryRow(e, true))) : emptyState('receipt', 'No expenses recorded for this month yet.', isAdmin() ? 'Add expense' : null, () => openEntryModal({ type: 'expense' }))),
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'Paid by')), contributions()),
        h('div', { class: 'card activity' }, h('div', { class: 'card-head' }, h('h2', null, 'Activity')), activity()))));
}

function positionBanner() {
  const d = D(); if (activeMembers().length < 2) return null;
  const mine = d.balances.find((b) => b.memberId === d.me.id)?.net || 0;
  if (!mine) return null;
  const owe = mine < 0;
  const sug = d.suggestions.find((x) => x.from === d.me.id);
  return h('a', { class: 'position ' + (owe ? 'owe' : 'owed'), href: '#/balances' },
    h('span', { class: 'position-ico' }, icon('scale')),
    h('div', { class: 'grow' },
      h('div', { class: 'position-title' }, owe ? `You owe ${money(-mine)}` : `You are owed ${money(mine)}`),
      h('div', { class: 'tiny muted' }, owe && sug ? `Suggested: pay ${memberById(sug.to).name} ${money(sug.amount)}` : 'Across all months · view balances')),
    icon('right'));
}

function breakdown() {
  const d = D(), t = d.totals;
  if (!t.total) return emptyState('receipt', 'Add your first expense or bill to see where the money goes.', isAdmin() ? 'Add expense' : null, () => openEntryModal({ type: 'expense' }));
  return h('div', null,
    h('div', { class: 'stackbar', role: 'img', 'aria-label': 'Spending by category' }, d.categories.filter((c) => t.byCategory[c].total > 0).map((c) => h('i', { class: 'bg-' + c, title: `${CAT[c].label}: ${money(t.byCategory[c].total)}`, style: { width: (t.byCategory[c].total / t.total) * 100 + '%' } }))),
    h('div', { class: 'legend' }, d.categories.filter((c) => t.byCategory[c].total > 0).map((c) => h('span', null, h('b', { class: 'bg-' + c }), `${CAT[c].label} ${money(t.byCategory[c].total)}`))));
}

function niceMax(v) { const mag = Math.pow(10, Math.floor(Math.log10(v))); const n = v / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag; }
function trendChart() {
  const d = D(); const phone = window.innerWidth < 600; const W = phone ? 340 : 520, H = phone ? 180 : 190, pl = 46, pr = 6, pt = 10, pb = 24, iw = W - pl - pr, ih = H - pt - pb;
  const max = Math.max(...d.trend.map((t) => t.total));
  if (!max) return h('div', { class: 'empty' }, 'No history yet.');
  const nice = niceMax(max);
  const svg = h('svg', { class: 'chart', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'Spending over the last six months' });
  const tip = h('div', { class: 'chart-tip' },
    h('span', { class: 'muted' }, 'Hover or tap a month bar to inspect'),
    h('span', { class: 'num', style: { fontWeight: '700' } }, money(d.totals.total)));
  const showTip = (t) => {
    const top = d.categories.map((c) => [c, t.byCategory[c] || 0]).sort((a, b) => b[1] - a[1])[0];
    tip.replaceChildren(
      h('span', null, monthLabel(t.month) + (top && top[1] > 0 ? ` · Top: ${CAT[top[0]].label} (${money(top[1])})` : '')),
      h('span', { class: 'num', style: { fontWeight: '700' } }, money(t.total)));
  };
  for (let i = 0; i <= 4; i++) {
    const y = pt + ih - (ih * i) / 4;
    svg.append(h('line', { class: 'grid', x1: pl, x2: W - pr, y1: y, y2: y }), h('text', { x: pl - 6, y: y + 4, 'text-anchor': 'end' }, i ? compact((nice * i) / 4) : '0'));
  }
  const bw = iw / d.trend.length, barw = bw * 0.56;
  d.trend.forEach((t, i) => {
    const x = pl + i * bw + (bw - barw) / 2; let yy = pt + ih;
    const g = h('g', {
      class: 'bar-col' + (t.month === d.month ? ' cur' : ''),
      onmouseenter: () => showTip(t),
      onclick: () => setMonth(t.month),
    }, h('title', null, `${monthLabel(t.month)}: ${money(t.total)}`));
    for (const c of d.categories) { const hh = (t.byCategory[c] / nice) * ih; if (hh <= 0) continue; yy -= hh; g.append(h('rect', { class: 'fill-' + c, x, y: yy, width: barw, height: hh })); }
    g.append(h('text', { x: x + barw / 2, y: H - 6, 'text-anchor': 'middle' }, monthLabel(t.month, true)));
    svg.append(g);
  });
  return h('div', { class: 'chart-wrap' }, svg, tip);
}

function dueText(e) {
  if (!e.due) return 'No due date';
  const n = daysBetween(D().today, e.due);
  return n < 0 ? `Overdue by ${-n} day${n === -1 ? '' : 's'}` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`;
}
function dueTone(e) {
  if (e.overdue) return 'bad'; if (!e.due) return 'faint';
  return daysBetween(D().today, e.due) <= 3 ? 'warn' : 'faint';
}
function attentionList() {
  const open = D().open.slice(0, 6);
  if (!open.length) return emptyState('check', 'Nothing pending. You are all caught up.');
  return h('div', { class: 'list' }, open.map((e) => h('div', { class: 'item' }, catTile(e.category),
    h('div', { class: 'grow' }, h('div', { class: 'title' }, e.title), h('div', { class: 'tiny due ' + dueTone(e) }, dueText(e))),
    h('div', { class: 'right' },
      h('div', { class: 'amount' }, money(e.remaining)),
      isAdmin() ? h('div', { class: 'row gap-s', style: { marginTop: '4px', justifyContent: 'flex-end' } },
        h('button', { class: 'btn sm primary', onclick: () => openMarkPaidModal(e) }, 'Mark paid'),
        e.paid > 0 ? h('button', { class: 'btn sm', onclick: () => markUnpaid(e) }, "Didn't pay") : null) : null))));
}
function contributions() {
  const d = D(); const rows = d.members.filter((m) => !m.removed || d.contributions[m.id]).map((m) => [m, d.contributions[m.id] || 0]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.some((r) => r[1])) return h('div', { class: 'empty' }, 'No payments recorded yet.');
  return h('div', { class: 'stack' }, rows.sort((a, b) => b[1] - a[1]).map(([m, v]) => h('div', { class: 'row' }, avatar(m, 's'), h('div', { class: 'grow' }, h('div', { class: 'row between small' }, h('span', null, m.name), h('b', { class: 'num' }, money(v))),
    h('div', { class: 'progress', style: { marginTop: '4px', height: '7px' } }, h('i', { style: { width: (v / max) * 100 + '%', background: 'var(--accent-2)' } }))))));
}
function activity() {
  const a = D().activity; if (!a.length) return h('div', { class: 'empty' }, 'Nothing yet.');
  return h('ul', null, a.slice(0, 8).map((x) => h('li', null, avatar(memberById(x.memberId), 's'), h('div', { class: 'grow small' }, x.text, h('div', { class: 'tiny faint' }, timeAgo(x.at))))));
}

/* ───────── quick mark paid / unpaid ("he paid, he didn't") ───────── */
function openMarkPaidModal(e) {
  if (!isAdmin()) return;
  const d = D();
  modal('Mark as paid', (body, close) => {
    const err = h('div', { class: 'err hidden' });
    const members = activeMembers();
    body.append(
      h('p', { class: 'muted small' }, `Choose who paid ${e.title} (${money(e.remaining)} remaining):`),
      h('div', { class: 'stack gap-s' }, members.map((m) => {
        const btn = h('button', {
          type: 'button',
          class: 'btn ' + (m.id === d.me.id ? 'primary' : ''),
          style: { justifyContent: 'flex-start' },
          onclick: () => withBusy(btn, err, async () => {
            await api(`/entries/${e.id}/mark-paid`, { method: 'POST', body: { payer: m.id } });
            close(); toast(`Marked paid by ${m.name}`); await refresh();
          }),
        }, avatar(m, 's'), `${m.name}${m.id === d.me.id ? ' (me)' : ''} paid full ${money(e.remaining)}`);
        return btn;
      })),
      err,
      h('div', { class: 'modal-actions' },
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { close(); openPaymentModal({ entryId: e.id }); } }, 'Partial or custom payment…'),
        h('button', { type: 'button', class: 'btn sm', onclick: close }, 'Cancel')));
  });
}

async function markUnpaid(e) {
  if (!isAdmin()) return;
  if (e.payers && e.payers.length > 1) {
    modal('Mark unpaid / undo payment', (body, close) => {
      const err = h('div', { class: 'err hidden' });
      body.append(
        h('p', { class: 'muted small' }, `Choose which payment to undo on “${e.title}”, or clear all payments:`),
        h('div', { class: 'stack gap-s' }, e.payers.map((p) => {
          const m = memberById(p.memberId);
          const btn = h('button', {
            type: 'button',
            class: 'btn',
            style: { justifyContent: 'space-between' },
            onclick: () => withBusy(btn, err, async () => {
              await api(`/entries/${e.id}/mark-unpaid`, { method: 'POST', body: { paymentId: p.id } });
              close(); toast(`${m.name} didn't pay — updated`); await refresh();
            }),
          }, h('span', { class: 'row gap-s' }, avatar(m, 's'), `${m.name} (${fmtDate(p.date)})`), h('span', { class: 'num' }, money(p.amount)));
          return btn;
        })),
        err,
        h('div', { class: 'modal-actions' },
          h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel'),
          h('button', { type: 'button', class: 'btn danger solid', onclick: async () => {
            await api(`/entries/${e.id}/mark-unpaid`, { method: 'POST', body: {} });
            close(); toast('Marked as unpaid'); await refresh();
          } }, 'Mark all unpaid')));
    });
    return;
  }
  try {
    await api(`/entries/${e.id}/mark-unpaid`, { method: 'POST', body: {} });
    toast(`Marked “${e.title}” as unpaid`);
    await refresh();
  } catch (err) { toast(err.message); }
}

/* ───────── expenses ───────── */
function statusStamp(e) {
  return e.status === 'paid'
    ? h('span', { class: 'stamp good' }, 'Paid')
    : e.overdue
      ? h('span', { class: 'stamp bad' }, 'Overdue')
      : e.status === 'partial'
        ? h('span', { class: 'stamp warn' }, 'Part-paid')
        : h('span', { class: 'stamp warn' }, 'Pending');
}
function entryRow(e, compactRow = false) {
  const paidBy = payerNames(e);
  const meta = [
    compactRow ? fmtDate(e.date) : null,
    CAT[e.category].label,
    e.type === 'bill' ? 'Bill' : 'Expense',
    paidBy ? `Paid by ${paidBy}` : 'Unpaid',
  ];
  if (e.due && e.remaining > 0) meta.push('Due ' + fmtDate(e.due));
  if (!compactRow && e.split.length > 1) meta.push(`split ${e.split.length} ways`);
  const acts = [];
  if (isAdmin()) {
    if (e.remaining > 0) acts.push(h('button', { class: 'btn sm primary', onclick: () => openMarkPaidModal(e) }, compactRow ? 'Paid' : 'Mark paid'));
    if (e.paid > 0) acts.push(h('button', { class: 'btn sm', title: 'Mark as unpaid (didn’t pay)', onclick: () => markUnpaid(e) }, "Didn't pay"));
    if (!compactRow) {
      acts.push(h('button', { class: 'btn sm ghost icon', title: 'Copy to next month', 'aria-label': 'Copy to next month', onclick: () => openEntryModal({ prefill: e }) }, icon('repeat')));
      acts.push(h('button', { class: 'btn sm ghost icon', title: 'Edit', 'aria-label': 'Edit', onclick: () => openEntryModal({ entry: e }) }, icon('edit')));
      acts.push(h('button', { class: 'btn sm ghost icon danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => deleteEntry(e) }, icon('trash')));
    }
  }
  return h('div', { class: 'item' },
    catTile(e.category),
    h('div', { class: 'grow' },
      h('div', { class: 'title' }, e.title),
      h('div', { class: 'tiny faint' }, meta.filter(Boolean).join(' · ')),
      e.notes && !compactRow ? h('div', { class: 'tiny muted' }, e.notes) : null,
      e.status === 'partial' ? h('div', { class: 'progress', style: { marginTop: '6px', height: '6px', maxWidth: '180px' } }, h('i', { style: { width: (e.paid / e.amount) * 100 + '%' } })) : null),
    h('div', { class: 'right' },
      h('div', { class: 'amount' }, money(e.amount)),
      h('div', { style: { marginTop: '3px' } }, statusStamp(e), e.status === 'partial' ? h('div', { class: 'tiny faint', style: { marginTop: '2px' } }, money(e.remaining) + ' left') : null)),
    acts.length ? h('div', { class: 'actions-cell' }, acts) : null);
}
async function deleteEntry(e) {
  if (!(await confirmBox('Delete this entry?', `“${e.title}” and any payments recorded against it will be removed for everyone.`))) return;
  try { await api('/entries/' + e.id, { method: 'DELETE' }); toast('Deleted'); await refresh(); } catch (err) { toast(err.message); }
}
function pageExpenses() {
  const d = D(); const f = S.filters;
  const list = h('div', { class: 'list' });
  const summary = h('div', { class: 'small muted' });
  const draw = () => {
    const q = f.q.trim().toLowerCase();
    const rows = d.entries.filter((e) => (f.cat === 'all' || e.category === f.cat) && (!q || (e.title + ' ' + (e.notes || '')).toLowerCase().includes(q)) &&
      (f.status === 'all' || (f.status === 'overdue' ? e.overdue : f.status === 'pending' ? e.remaining > 0 : e.status === 'paid')));
    summary.textContent = `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} · ${money(rows.reduce((s, e) => s + e.amount, 0))}`;
    const groups = []; for (const e of rows) { const g = groups[groups.length - 1]; if (g && g.date === e.date) g.rows.push(e); else groups.push({ date: e.date, rows: [e] }); }
    list.replaceChildren(...(rows.length ? groups.map((g) => h('section', { class: 'day' },
      h('div', { class: 'day-head' }, h('span', null, dayLabel(g.date)), h('span', { class: 'num' }, money(g.rows.reduce((t, e) => t + e.amount, 0)))),
      h('div', { class: 'list' }, g.rows.map((e) => entryRow(e)))))
      : [d.entries.length ? h('div', { class: 'empty' }, 'Nothing matches those filters.') : emptyState('receipt', 'No expenses or bills this month yet.', isAdmin() ? 'Add the first one' : null, () => openEntryModal({ type: 'expense' }))]));
  };
  const search = h('input', { id: 'q', type: 'search', class: 'search', placeholder: 'Search…', value: f.q, 'aria-label': 'Search', oninput: (e) => { f.q = e.target.value; draw(); } });
  const cat = h('select', { value: f.cat, 'aria-label': 'Category', onchange: (e) => { f.cat = e.target.value; draw(); } }, h('option', { value: 'all' }, 'All categories'), d.categories.map((c) => h('option', { value: c }, CAT[c].label)));
  const st = h('select', { value: f.status, 'aria-label': 'Status', onchange: (e) => { f.status = e.target.value; draw(); } }, [['all', 'Any status'], ['pending', 'Unpaid / part-paid'], ['overdue', 'Overdue'], ['paid', 'Paid']].map(([v, l]) => h('option', { value: v }, l)));
  draw();
  return h('div', null,
    topbar('Expenses & Bills', isAdmin() ? 'Admin ledger — add, edit, and mark paid or unpaid' : 'View-only ledger for the household', monthNav()),
    roleNotice(),
    h('div', { class: 'row wrap add-row' },
      isAdmin() ? h('button', { class: 'btn primary', onclick: () => openEntryModal({ type: 'expense' }) }, icon('plus'), 'Add expense') : null,
      isAdmin() ? h('button', { class: 'btn', onclick: () => openEntryModal({ type: 'bill' }) }, icon('plus'), 'Add bill') : null,
      h('button', { class: 'btn ghost', onclick: exportCsv }, icon('download'), 'Export CSV')),
    h('div', { class: 'card' }, h('div', { class: 'toolbar' }, search, cat, st), summary, h('div', { class: 'days' }, list)));
}
async function exportCsv() {
  try { const b = await api('/export.csv?month=' + S.month, { blob: true }); const a = h('a', { href: URL.createObjectURL(b), download: `${S.config.appName}-${S.month}.csv` }); document.body.append(a); a.click(); a.remove(); }
  catch (e) { toast(e.message); }
}

function openEntryModal(opts = {}) {
  if (!isAdmin()) { toast('Only the household admin can add or edit entries.'); return; }
  const editing = opts.entry, pre = editing || opts.prefill || { type: opts.type || 'expense' }, me = D().me;
  const title0 = editing ? 'Edit entry' : opts.prefill ? 'Copy to next month' : pre.type === 'bill' ? 'Add a bill' : 'Add an expense';
  modal(title0, (body, close) => {
    let type = pre.type || 'expense', payerTouched = false, splitTouched = false;
    const copy = !!opts.prefill;
    const seg = segControl([['expense', 'Expense'], ['bill', 'Bill']], type, (v) => { type = v; if (!editing && !payerTouched) payer.value = v === 'expense' ? me.id : ''; syncPaid(); });
    const category = h('select', { value: pre.category || 'shopping' }, D().categories.map((c) => h('option', { value: c }, CAT[c].label)));
    const title = h('input', { type: 'text', maxlength: 80, required: true, value: pre.title || '', placeholder: 'e.g. DESCO bill, weekly groceries' });
    const amount = h('input', { type: 'number', step: '0.01', min: '0.01', inputmode: 'decimal', required: true, value: pre.amount ? (pre.amount / 100).toFixed(2) : '', placeholder: '0.00' });
    const date = h('input', { type: 'date', required: true, value: copy ? addMonthsToDate(pre.date, 1) : pre.date || todayStr() });
    const due = h('input', { type: 'date', value: copy && pre.due ? addMonthsToDate(pre.due, 1) : pre.due || '' });
    const payer = h('select', { onchange: () => { payerTouched = true; syncPaid(); } }, h('option', { value: '' }, 'Not paid yet (unpaid)'), activeMembers().map((m) => h('option', { value: m.id }, m.id === me.id ? m.name + ' (me)' : m.name)));
    payer.value = (!editing && !copy && type === 'expense') ? me.id : '';
    const paidAmt = h('input', { type: 'number', step: '0.01', min: '0.01', inputmode: 'decimal', placeholder: 'Full amount' });
    const paidWrap = field('Amount paid so far (optional)', paidAmt, 'Leave empty if the full amount was paid.');
    const syncPaid = () => paidWrap.classList.toggle('hidden', !payer.value);
    const splitIds = new Set(editing ? pre.split : activeMembers().map((m) => m.id));
    const chips = h('div', { class: 'chips' }, activeMembers().map((m) => {
      const cb = h('input', { type: 'checkbox', checked: splitIds.has(m.id), onchange: () => { splitTouched = true; cb.checked ? splitIds.add(m.id) : splitIds.delete(m.id); } });
      return h('label', { class: 'chip' }, cb, avatar(m, 's'), m.name);
    }));
    const notes = h('textarea', { maxlength: 500, placeholder: 'Optional note' }, '');
    notes.value = pre.notes || '';
    const err = h('div', { class: 'err hidden' }); const btn = h('button', { class: 'btn primary', type: 'submit' }, editing ? 'Save changes' : 'Add');

    const editPayStatus = editing ? h('div', { class: 'role-note', style: { marginBottom: 0 } },
      h('span', null, editing.paid > 0 ? `Paid ${money(editing.paid)} (${payerNames(editing) || 'recorded'})` : 'Currently unpaid'),
      editing.paid > 0
        ? h('button', { type: 'button', class: 'btn sm', onclick: async () => { close(); await markUnpaid(editing); } }, "Didn't pay (mark unpaid)")
        : h('button', { type: 'button', class: 'btn sm primary', onclick: () => { close(); openMarkPaidModal(editing); } }, 'Mark paid')) : null;

    body.append(h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); withBusy(btn, err, async () => {
      const b = { type, category: category.value, title: title.value, amount: amount.value, date: date.value, due: due.value || null, notes: notes.value || null };
      if (!editing || splitTouched) { if (!splitIds.size) throw new Error('Pick at least one person to split between'); b.split = [...splitIds]; }
      if (!editing && payer.value) { b.paidBy = payer.value; if (paidAmt.value) b.paidAmount = paidAmt.value; b.paidOn = date.value; }
      await api(editing ? '/entries/' + editing.id : '/entries', { method: editing ? 'PATCH' : 'POST', body: b });
      close(); toast(editing ? 'Changes saved' : 'Added'); S.month = date.value.slice(0, 7); await refresh();
    }); } },
      editing ? editPayStatus : h('div', null, seg.el), field('Category', category), field('Title', title),
      h('div', { class: 'grid2' }, field('Amount', amount), field('Date', date)), field('Due date (optional)', due),
      editing ? null : field('Payment status', payer), editing ? null : paidWrap,
      h('div', { class: 'field' }, h('label', null, 'Split between'), chips, h('span', { class: 'tiny faint' }, 'Costs are shared equally among the people selected.')),
      field('Notes', notes), err, h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel'), btn)));
    syncPaid();
  });
}

/* ───────── payments ───────── */
function openPaymentModal(pre = {}) {
  if (!isAdmin()) { toast('Only the household admin can record payments.'); return; }
  const d = D(), me = d.me;
  modal('Record a payment', (body, close) => {
    let mode = pre.to ? 'settle' : 'bill';
    const seg = segControl([['bill', 'Pay a bill / expense'], ['settle', 'Settle up']], mode, (v) => { mode = v; sync(); });
    const open = d.open;
    const entry = h('select', { onchange: () => { const e = open.find((x) => x.id === entry.value); if (e) amount.value = (e.remaining / 100).toFixed(2); } },
      open.length ? open.map((e) => h('option', { value: e.id }, `${e.title} — ${money(e.remaining)} left`)) : [h('option', { value: '' }, 'No unpaid bills')]);
    if (pre.entryId && open.some((e) => e.id === pre.entryId)) entry.value = pre.entryId;
    const payer = h('select', { onchange: () => fillTo() }, activeMembers().map((m) => h('option', { value: m.id }, m.id === me.id ? m.name + ' (me)' : m.name)));
    payer.value = pre.payer || me.id;
    const to = h('select');
    const fillTo = () => { const cur = to.value; to.replaceChildren(...activeMembers().filter((m) => m.id !== payer.value).map((m) => h('option', { value: m.id }, m.name))); if (pre.to && !cur) to.value = pre.to; else if (cur) to.value = cur; };
    fillTo();
    const amount = h('input', { type: 'number', step: '0.01', min: '0.01', inputmode: 'decimal', required: true, placeholder: '0.00' });
    const first = open.find((e) => e.id === entry.value);
    amount.value = pre.amount ? (pre.amount / 100).toFixed(2) : first && mode === 'bill' ? (first.remaining / 100).toFixed(2) : '';
    const date = h('input', { type: 'date', required: true, value: todayStr() });
    const note = h('input', { type: 'text', maxlength: 200, placeholder: 'Optional (e.g. bKash, cash)' });
    const billWrap = field('Which bill?', entry), toWrap = field('Paying to', to);
    const sync = () => { billWrap.classList.toggle('hidden', mode !== 'bill'); toWrap.classList.toggle('hidden', mode !== 'settle'); };
    const err = h('div', { class: 'err hidden' }); const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Record payment');
    body.append(h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); withBusy(btn, err, async () => {
      const b = { payer: payer.value, amount: amount.value, date: date.value, note: note.value || null };
      if (mode === 'bill') { if (!entry.value) throw new Error('There are no unpaid bills to pay'); b.entryId = entry.value; } else b.to = to.value;
      await api('/payments', { method: 'POST', body: b }); close(); toast('Payment recorded'); await refresh();
    }); } }, seg.el, billWrap, toWrap, field('Paid by', payer), h('div', { class: 'grid2' }, field('Amount', amount), field('Date', date)), field('Note', note), err,
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel'), btn)));
    sync();
  });
}
function pagePayments() {
  const d = D();
  const rows = d.payments.map((p) => {
    const payer = memberById(p.payer), to = p.to ? memberById(p.to) : null;
    return h('div', { class: 'item' }, avatar(payer), h('div', { class: 'grow' },
      h('div', { class: 'title' }, to ? `${payer.name} paid ${to.name}` : `${payer.name} paid ${p.entryTitle || 'a bill'}`),
      h('div', { class: 'tiny faint' }, [fmtDate(p.date), to ? 'Settle up' : 'Bill payment', p.note].filter(Boolean).join(' · '))),
      h('div', { class: 'amount' }, money(p.amount)),
      isAdmin() ? h('button', { class: 'btn sm danger', onclick: async () => {
        if (!(await confirmBox("Mark as unpaid (didn't pay)?", 'This payment will be removed and the bill or balance will reopen.'))) return;
        try { await api('/payments/' + p.id, { method: 'DELETE' }); toast('Marked as unpaid'); await refresh(); } catch (e) { toast(e.message); } } }, "Didn't pay") : null);
  });
  return h('div', null, topbar('Payments', isAdmin() ? 'Record who paid or undo a payment' : 'View-only log of household payments', monthNav()),
    roleNotice(),
    isAdmin() ? h('div', { style: { marginBottom: '14px' } }, h('button', { class: 'btn primary', onclick: () => openPaymentModal() }, icon('plus'), 'Record payment')) : null,
    h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, `Payments in ${monthLabel(d.month)}`), h('span', { class: 'small muted num' }, money(d.payments.reduce((s, p) => s + p.amount, 0)) + ' total')),
      rows.length ? h('div', { class: 'list' }, rows) : emptyState('wallet', 'No payments recorded this month.', isAdmin() ? 'Record payment' : null, () => openPaymentModal())));
}

/* ───────── balances ───────── */
function pageBalances() {
  const d = D(); const rows = d.balances.map((b) => [memberById(b.memberId), b.net]).filter(([m, n]) => !m.removed || n !== 0);
  const mine = d.balances.find((b) => b.memberId === d.me.id)?.net || 0;
  const summary = tilt3d(h('div', { class: 'card mybal ' + (mine < 0 ? 'owe' : mine > 0 ? 'owed' : 'even') },
    h('div', { class: 'kpi-label' }, 'Your position'),
    h('div', { class: 'big num kinetic-num' }, mine === 0 ? 'All settled' : money(Math.abs(mine))),
    h('div', { class: 'small' }, mine < 0 ? 'You owe the household. Once you pay, the admin marks it settled.' : mine > 0 ? 'The household owes you this much.' : 'You do not owe anyone and nobody owes you.')), 4);
  return h('div', null, topbar('Balances', 'Who is owed, and who owes, across all months'),
    roleNotice(),
    summary,
    h('div', { class: 'dash2' },
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'Where everyone stands')),
        h('div', { class: 'list' }, rows.map(([m, n]) => h('div', { class: 'item' }, avatar(m), h('div', { class: 'grow' }, h('div', { class: 'title' }, m.name + (m.id === d.me.id ? ' (you)' : '') + (m.removed ? ' (left)' : '')),
          h('div', { class: 'tiny faint' }, n > 0 ? 'Is owed money' : n < 0 ? 'Owes the household' : 'All settled')),
          h('div', { class: 'bal num ' + (n > 0 ? 'pos' : n < 0 ? 'neg' : '') }, (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n))))))),
      h('div', { class: 'stack' },
        h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'Suggested settle-ups')),
          d.suggestions.length ? h('div', { class: 'list' }, d.suggestions.map((s) => h('div', { class: 'item' }, avatar(memberById(s.from), 's'), h('div', { class: 'grow small' }, `${memberById(s.from).name} pays ${memberById(s.to).name}`),
            h('b', { class: 'num' }, money(s.amount)), isAdmin() ? h('button', { class: 'btn sm primary', onclick: () => openPaymentModal({ to: s.to, payer: s.from, amount: s.amount }) }, 'Record') : null)))
            : h('div', { class: 'empty' }, 'Everyone is settled up.')),
        h('div', { class: 'card small muted' }, h('b', null, 'How this works. '), 'When someone pays a shared cost, everyone in the split owes their equal share back. Positive balances are owed to that person; negative balances are owed by them.'))));
}

/* ───────── household, role switching & multi-device sessions ───────── */
async function loadInvites() {
  const box = $('#invites-box'); if (!box) return;
  try {
    const inv = await api('/invites');
    box.replaceChildren(...(inv.length ? inv.map((i) => h('div', { class: 'item' }, h('span', { class: 'ico-wrap' }, icon('link')), h('div', { class: 'grow' },
      h('div', { class: 'title' }, `${i.role === 'admin' ? 'Admin' : 'View-only member'} link`, ' ', h('span', { class: 'stamp ' + (i.status === 'active' ? 'good' : '') }, i.status)),
      h('div', { class: 'tiny faint' }, `By ${i.createdBy} · ${i.uses}${i.maxUses ? '/' + i.maxUses : ''} used · ` + (i.expiresAt ? 'expires ' + fmtDate(i.expiresAt.slice(0, 10)) : 'no expiry'))),
      i.status === 'active' ? h('div', { class: 'actions-cell' }, h('button', { class: 'btn sm', onclick: () => copyText(`${baseUrl()}#/join/${i.token}`) }, icon('copy'), 'Copy'),
        h('button', { class: 'btn sm danger', onclick: async () => { if (!(await confirmBox('Revoke this link?', 'Nobody will be able to join with it any more. People who already joined stay.', 'Revoke'))) return;
          try { await api('/invites/' + i.id, { method: 'DELETE' }); toast('Link revoked'); loadInvites(); } catch (e) { toast(e.message); } } }, 'Revoke')) : null))
      : [h('div', { class: 'empty' }, 'No invitation links yet.')]));
  } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); }
}

async function loadSessions() {
  const box = $('#sessions-box'); if (!box) return;
  try {
    const list = await api('/sessions');
    box.replaceChildren(...(list.length ? list.map((s) => h('div', { class: 'item' },
      h('span', { class: 'ico-wrap' }, icon('laptop')),
      h('div', { class: 'grow' },
        h('div', { class: 'title' }, s.deviceLabel, ' ', s.current ? h('span', { class: 'stamp accent' }, 'This device') : null),
        h('div', { class: 'tiny faint' }, `Signed in ${fmtDate(s.createdAt.slice(0, 10))} · active ${timeAgo(s.lastSeenAt)}`)),
      !s.current ? h('button', { class: 'btn sm danger', onclick: async () => {
        try { await api('/sessions/' + s.id, { method: 'DELETE' }); toast('Device signed out'); loadSessions(); } catch (e) { toast(e.message); }
      } }, 'Sign out') : null))
      : [h('div', { class: 'empty' }, 'No active sessions.')]));
  } catch (e) { box.replaceChildren(h('div', { class: 'err' }, e.message)); }
}

function openInviteModal() {
  modal('New invitation link', (body, close) => {
    const role = h('select', null, h('option', { value: 'member' }, 'Member (view-only)'), h('option', { value: 'admin' }, 'Co-Admin'));
    const exp = h('select', { value: '168' }, [['24', '1 day'], ['168', '7 days'], ['720', '30 days'], ['', 'Never']].map(([v, l]) => h('option', { value: v }, l)));
    const max = h('input', { type: 'number', min: 1, max: 1000, placeholder: 'Unlimited' });
    const err = h('div', { class: 'err hidden' }); const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Create link');
    body.append(h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); withBusy(btn, err, async () => {
      const r = await api('/invites', { method: 'POST', body: { role: role.value, expiresInHours: exp.value ? Number(exp.value) : null, maxUses: max.value ? Number(max.value) : null } });
      body.replaceChildren(h('p', { class: 'muted small' }, 'Share this link with the person you want to invite. Anyone who opens it can join this household until it expires or you revoke it.'),
        linkBox(`${baseUrl()}#/join/${r.token}`), h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: close }, 'Done')));
      loadInvites();
    }); } }, h('div', { class: 'grid2' }, field('Joins as', role), field('Expires after', exp)), field('Max number of people (optional)', max), err,
      h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel'), btn)));
  });
}

function memberRow(m) {
  const d = D(), self = m.id === d.me.id;
  const roleCtrl = isAdmin()
    ? h('select', { style: { width: 'auto' }, value: m.role, 'aria-label': 'Role', onchange: async (e) => {
        try { await api('/members/' + m.id, { method: 'PATCH', body: { role: e.target.value } }); toast('Role updated'); await refresh(); }
        catch (err) { toast(err.message); await refresh(); }
      } }, h('option', { value: 'member' }, 'Member (view-only)'), h('option', { value: 'admin' }, 'Admin'))
    : h('span', { class: 'stamp ' + (m.role === 'admin' ? 'accent' : '') }, m.role === 'admin' ? 'Admin' : 'View-only');

  const transferBtn = (isAdmin() && !self && m.role === 'member')
    ? h('button', { class: 'btn sm primary', onclick: async () => {
        if (!(await confirmBox('Switch admin role?', `Make ${m.name} the household admin? You will become a view-only member and only ${m.name} will be able to add, edit, or mark payments.`, 'Switch admin'))) return;
        try { await api(`/members/${m.id}/transfer-admin`, { method: 'POST', body: {} }); toast(`Switched admin role to ${m.name}`); await refresh(); }
        catch (err) { toast(err.message); }
      } }, icon('shield'), 'Switch admin to ' + m.name.split(' ')[0])
    : null;

  return h('div', { class: 'item', style: { alignItems: 'flex-start' } },
    avatar(m),
    h('div', { class: 'grow stack gap-s' },
      h('div', { class: 'row wrap' }, h('b', null, m.name), self ? h('span', { class: 'stamp' }, 'You') : null, roleCtrl),
      h('div', { class: 'tiny faint' },
        (m.role === 'admin' ? 'Can add, edit, mark paid/unpaid & manage members' : 'View-only access') + ' · Joined ' + fmtDate(m.joinedAt.slice(0, 10)))),
    h('div', { class: 'actions-cell' },
      transferBtn,
      (isAdmin() || self) ? h('button', { class: 'btn sm danger', onclick: async () => {
        if (!(await confirmBox(self ? 'Leave this household?' : `Remove ${m.name}?`, self ? 'You will lose access. The expenses stay in the household.' : `${m.name} will lose access immediately. Past entries stay.`, self ? 'Leave' : 'Remove'))) return;
        try { await api('/members/' + m.id, { method: 'DELETE' }); if (self) signOutLocal('You left the household.'); else { toast('Member removed'); await refresh(); } } catch (e) { toast(e.message); }
      } }, self ? 'Leave' : 'Remove') : null));
}

function pageHousehold() {
  const d = D();
  const name = h('input', { type: 'text', maxlength: 60, value: d.household.name }); const cur = currencySelect(d.household.currency);
  const err = h('div', { class: 'err hidden' }); const sbtn = h('button', { class: 'btn primary', type: 'submit' }, 'Save settings');
  return h('div', null, topbar('Household', 'Members, admin switching, multi-device sign-in & settings'),
    h('div', { class: 'dash2' },
      h('div', { class: 'stack' },
        h('div', { class: 'card' },
          h('div', { class: 'card-head' }, h('h2', null, `Members (${activeMembers().length})`), h('span', { class: 'tiny faint' }, 'Only admins add or edit')),
          h('div', { class: 'list' }, activeMembers().map(memberRow))),
        isAdmin() ? h('div', { class: 'card' }, h('div', { class: 'card-head' }, h('h2', null, 'Invitation links'), h('button', { class: 'btn sm primary', onclick: openInviteModal }, icon('plus'), 'New link')),
          h('p', { class: 'small muted', style: { marginTop: '-4px' } }, 'Share private invitation links. Housemates join with view-only access unless you switch admin to them.'), h('div', { id: 'invites-box', class: 'list' }, h('div', { class: 'empty' }, 'Loading…')))
          : h('div', { class: 'card small muted' }, 'Only the household admin can create or revoke invitation links.'),
        h('div', { class: 'card' },
          h('div', { class: 'card-head' },
            h('h2', null, 'Active devices'),
            h('button', { class: 'btn sm', onclick: async () => {
              if (!(await confirmBox('Sign out all other devices?', 'Your current browser stays signed in; all other browsers and phones will be signed out.', 'Sign out others'))) return;
              try { await api('/sessions/revoke-others', { method: 'POST', body: {} }); toast('Signed out other devices'); loadSessions(); } catch (e) { toast(e.message); }
            } }, 'Sign out others')),
          h('p', { class: 'small muted', style: { marginTop: '-4px' } }, 'Stay signed in across multiple devices at the same time, or revoke any device individually.'),
          h('div', { id: 'sessions-box', class: 'list' }, h('div', { class: 'empty' }, 'Loading…')))),
      h('div', { class: 'stack' },
        isAdmin() ? h('form', { class: 'card stack', onsubmit: (e) => { e.preventDefault(); withBusy(sbtn, err, async () => { await api('/household', { method: 'PATCH', body: { name: name.value, currency: cur.value } }); toast('Settings saved'); await refresh(); }); } },
          h('h2', null, 'Household settings'), field('Household name', name), field('Currency', cur), err, sbtn) : null,
        h('div', { class: 'card stack' }, h('h2', null, 'Your account'),
          h('div', { class: 'row' }, avatar(d.me, 'l'), h('div', { class: 'grow' }, h('b', null, d.me.name), h('div', { class: 'small muted' }, d.me.role === 'admin' ? 'Admin' : 'View-only member'))),
          h('button', { class: 'btn', onclick: openProfile }, icon('edit'), 'Edit profile & photo'),
          h('button', { class: 'btn primary', onclick: openDeviceLink }, icon('link'), 'Sign in on another device'),
          themeButton(false),
          h('button', { class: 'btn danger', onclick: signOut }, icon('logout'), 'Sign out')))));
}

function openProfile() {
  const me = D().me;
  modal('Your profile', (body, close) => {
    const nm = h('input', { type: 'text', maxlength: 40, required: true, value: me.name }); const pick = avatarPicker(me.name, me.avatar); nm.addEventListener('input', () => pick.setName(nm.value));
    const err = h('div', { class: 'err hidden' }); const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Save');
    body.append(h('form', { class: 'stack', onsubmit: (e) => { e.preventDefault(); withBusy(btn, err, async () => { await api('/me', { method: 'PATCH', body: { name: nm.value, avatar: pick.value } }); close(); toast('Profile updated'); await refresh(); }); } },
      pick.el, field('Name', nm), err, h('div', { class: 'modal-actions' }, h('button', { type: 'button', class: 'btn danger', onclick: () => { close(); signOut(); } }, 'Sign out'), h('span', { class: 'grow' }), h('button', { type: 'button', class: 'btn', onclick: close }, 'Cancel'), btn)));
  });
}

function openDeviceLink() {
  modal('Sign in on another device', (body, close) => {
    const singleCb = h('input', { type: 'checkbox', checked: false });
    const btn = h('button', { class: 'btn primary' }, 'Create one-time link & code');
    const err = h('div', { class: 'err hidden' });
    const wrap = h('div', { class: 'stack' },
      h('p', { class: 'muted small' }, 'Generate a one-time link or 8-character code to sign in as yourself on another phone or computer. Valid for 15 minutes.'),
      h('label', { class: 'switch' }, singleCb, 'Sign out my other devices when used (1 device at a time)'),
      btn, err);
    btn.addEventListener('click', () => withBusy(btn, err, async () => {
      const r = await api('/device-link', { method: 'POST', body: { singleDevice: singleCb.checked } });
      wrap.replaceChildren(
        h('p', { class: 'small muted' }, r.singleDevice ? 'Single-device mode active: using this will sign out your other devices.' : 'Multi-device mode: this device and your new device will both stay signed in.'),
        h('div', { class: 'code-ticket' },
          h('div', null, h('div', { class: 'tiny muted' }, 'Pairing code'), h('strong', null, r.code)),
          h('button', { class: 'btn sm', onclick: () => copyText(r.code) }, icon('copy'), 'Copy code')),
        h('div', { class: 'field' }, h('label', null, 'Or open direct sign-in link'), linkBox(`${baseUrl()}#/device/${r.token}`)),
        h('div', { class: 'modal-actions' }, h('button', { class: 'btn primary', onclick: close }, 'Done')));
    }));
    body.append(wrap);
  });
}
async function signOut() { try { await api('/logout', { method: 'POST' }); } catch {} signOutLocal(); }

/* ───────── routing & boot ───────── */
async function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/'); const p = parts[0] || '', arg = parts[1];
  if (p === 'join' && arg) return renderJoin(arg);
  if (p === 'device' && arg) return doDeviceLogin(arg);
  if (!token) return renderLanding();
  S.page = PAGES.some(([id]) => id === p) ? p : 'dashboard';
  if (!p) history.replaceState(null, '', '#/dashboard');
  if (!S.month) S.month = curMonth();
  if (!S.data) {
    $('#root').replaceChildren(h('div', { class: 'app' }, h('aside', { class: 'side' }, h('div', { class: 'skel', style: { height: '34px' } })), h('main', { class: 'main', 'aria-busy': 'true', 'aria-label': 'Loading your household' }, h('div', { class: 'skel', style: { height: '34px', width: '40%', marginBottom: '20px' } }), h('div', { class: 'hero' }, h('div', { class: 'skel card-skel' }), h('div', { class: 'skel card-skel' }), h('div', { class: 'skel card-skel' })), h('div', { class: 'skel card-skel', style: { height: '260px' } }))));
    try { await load(); } catch (e) { if (!token) return; $('#root').replaceChildren(h('div', { class: 'landing' }, h('div', { class: 'stack', style: { textAlign: 'center' } }, h('div', null, e.message), h('button', { class: 'btn', onclick: route }, 'Try again')))); return; }
    connectLive();
  }
  renderApp();
}
async function boot() {
  try { S.config = await api('/config', { public: true }); } catch {}
  document.title = S.config.appName;
  window.addEventListener('hashchange', route);
  window.addEventListener('scroll', updateScrollRail, { passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'n' || e.metaKey || e.ctrlKey || e.altKey || !token || !S.data || document.querySelector('dialog[open]')) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '') || !isAdmin()) return;
    e.preventDefault(); openEntryModal({ type: 'expense' });
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && token && S.data) refresh(); });
  window.addEventListener('online', () => { if (token) { refresh(); connectLive(); } });
  route();
}
boot();
})();

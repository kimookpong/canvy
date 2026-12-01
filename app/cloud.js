/* Canvy accounts in the editor: Google sign-in, saving diagrams to the account (short links /p/<id>),
   keeping them in sync, and API keys for AI agents. Talks to worker/cloud.mjs.
   Without the Worker (GitHub Pages, python -m http.server) /api/me is missing and none of this shows.
   Loaded before the editor script: the editor calls cloudBoot(), cloudAfterSave() and cloudRenderDocs(). */
'use strict';

const CLOUD = { ready: false, login: false, user: null, timer: null, busy: false, again: false, tab: 'local', list: null, newKey: null };
const CLOUD_TH = {
  'Sign in': 'เข้าสู่ระบบ', 'Continue with Google': 'เข้าสู่ระบบด้วย Google', 'Sign out': 'ออกจากระบบ', 'Account': 'บัญชี',
  'Save diagrams to your account': 'เก็บไดอะแกรมไว้ในบัญชีของคุณ',
  'Sign in with Google to keep diagrams on every device and share them with short links.': 'เข้าสู่ระบบด้วย Google เพื่อเปิดไดอะแกรมได้ทุกเครื่อง และแชร์ด้วยลิงก์สั้น',
  'This browser': 'ในเบราว์เซอร์นี้', 'My account': 'ในบัญชีของฉัน', 'Diagrams in my account': 'ไดอะแกรมในบัญชี',
  'Save to my account': 'บันทึกลงบัญชี', 'Saved to your account': 'บันทึกลงบัญชีแล้ว', 'Saving to your account…': 'กำลังบันทึกลงบัญชี…',
  'Not saved to your account': 'ยังไม่ได้บันทึกลงบัญชี', 'Short link': 'ลิงก์สั้น', 'Copy short link': 'คัดลอกลิงก์สั้น', 'Copy': 'คัดลอก',
  'Sign in with Google to save': 'เข้าสู่ระบบด้วย Google เพื่อบันทึก', 'Make short link': 'สร้างลิงก์สั้น', 'Update the short link': 'อัปเดตลิงก์สั้น', 'Move to my account': 'ย้ายเข้าบัญชีของฉัน', 'Sign in to keep it in your account': 'เข้าสู่ระบบเพื่อเก็บไว้ในบัญชี',
  'Make a short link that always opens the newest version of this diagram. Anyone with the link can view it; only this browser can change it.': 'สร้างลิงก์สั้นที่เปิดเวอร์ชันล่าสุดของไดอะแกรมนี้เสมอ ใครมีลิงก์ก็ดูได้ แต่แก้ได้เฉพาะจากเบราว์เซอร์นี้',
  'Anyone with this link can view the diagram. Changes you make in this browser keep updating it.': 'ใครมีลิงก์นี้ก็ดูไดอะแกรมได้ การแก้ไขในเบราว์เซอร์นี้จะอัปเดตลิงก์ให้อัตโนมัติ',
  'Moved to your account. The short link stays the same.': 'ย้ายเข้าบัญชีแล้ว ลิงก์สั้นยังเหมือนเดิม',
  'Saved to the short link': 'อัปเดตลิงก์สั้นแล้ว', 'Saving to the short link…': 'กำลังอัปเดตลิงก์สั้น…', 'Not saved to the short link': 'ยังไม่ได้อัปเดตลิงก์สั้น',
  'This diagram changed somewhere else. Press Update the short link in Share to keep this version.': 'ไดอะแกรมนี้ถูกแก้จากที่อื่น กด อัปเดตลิงก์สั้น ในหน้าแชร์ เพื่อใช้เวอร์ชันนี้',
  'Save this diagram to your account to get a short link that always opens the newest version. Anyone with the link can view it; only you can change it.': 'บันทึกไดอะแกรมลงบัญชีเพื่อรับลิงก์สั้นที่เปิดเวอร์ชันล่าสุดเสมอ ใครมีลิงก์ก็ดูได้ แต่แก้ได้เฉพาะคุณ',
  'This diagram is in your account. Changes are saved there automatically.': 'ไดอะแกรมนี้อยู่ในบัญชีของคุณ การแก้ไขจะถูกบันทึกให้อัตโนมัติ',
  'API key for AI agents': 'API key สำหรับ AI agent', 'Make a key': 'สร้าง key', 'Make a new key': 'สร้าง key ใหม่', 'Remove key': 'ลบ key',
  'Lets Claude and other AI agents save diagrams to this account. Treat it like a password.': 'ให้ Claude และ AI agent อื่นบันทึกไดอะแกรมลงบัญชีนี้ได้ เก็บไว้เป็นความลับเหมือนรหัสผ่าน',
  'Copy it now: it is shown only once.': 'คัดลอกตอนนี้ key จะแสดงครั้งเดียว', 'No diagrams in your account yet. Open one and press Share → Save to my account.': 'ยังไม่มีไดอะแกรมในบัญชี เปิดไดอะแกรมแล้วกด แชร์ → บันทึกลงบัญชี',
  'Loading…': 'กำลังโหลด…', 'Delete': 'ลบ', 'Sure?': 'แน่ใจ?', 'Signed out': 'ออกจากระบบแล้ว', 'Sign-in was cancelled': 'ยกเลิกการเข้าสู่ระบบ', 'Sign-in failed. Try again.': 'เข้าสู่ระบบไม่สำเร็จ ลองอีกครั้ง',
  'That diagram is gone. Its owner may have deleted it.': 'ไม่พบไดอะแกรมนี้ เจ้าของอาจลบไปแล้ว', 'Could not reach Canvy. Check the connection.': 'เชื่อมต่อ Canvy ไม่ได้ ตรวจสอบอินเทอร์เน็ต',
  'This diagram changed somewhere else. Reopen it from My account, or press Save to my account to keep this version.': 'ไดอะแกรมนี้ถูกแก้จากที่อื่น เปิดใหม่จาก “ในบัญชีของฉัน” หรือกด บันทึกลงบัญชี เพื่อใช้เวอร์ชันนี้',
  'Diagrams in your account open on any device where you sign in. Pictures stay in this browser.': 'ไดอะแกรมในบัญชีเปิดได้ทุกเครื่องที่เข้าสู่ระบบ (รูปภาพจะอยู่ในเบราว์เซอร์นี้เท่านั้น)',
  'Removed from your account': 'ลบออกจากบัญชีแล้ว', 'Short link copied': 'คัดลอกลิงก์สั้นแล้ว', 'Key copied': 'คัดลอก key แล้ว',
  'Use it in Claude Code:': 'ใช้กับ Claude Code:', 'or as CANVY_API_KEY for the local MCP server.': 'หรือตั้งเป็น CANVY_API_KEY ให้ MCP server แบบ local',
  // more diagram types
  'Sequence': 'ลำดับการทำงาน (Sequence)', 'State diagram': 'แผนภาพสถานะ', 'Mind map': 'ผังความคิด', 'ER diagram': 'แผนภาพ ER', 'Class diagram': 'แผนภาพคลาส',
  'Timeline': 'ไทม์ไลน์', 'Gantt chart': 'แกนต์ชาร์ต', 'Kanban board': 'กระดานคันบัง', 'Quadrant chart': 'แผนภาพ 4 ช่อง'
};

const cloudOn = () => CLOUD.ready && (CLOUD.login || CLOUD.user);
const loginUrl = () => '/auth/google?next=' + encodeURIComponent(location.pathname + location.search.replace(/([?&])login=[^&]*&?/, '$1').replace(/[?&]$/, ''));
const shortUrl = id => location.origin + '/p/' + id;
async function cloudFetch(path, opts = {}) {
  const r = await fetch(path, { credentials: 'same-origin', ...opts, headers: { ...(opts.body ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } });
  let j = null; try { j = await r.json(); } catch (_) { }
  return { ok: r.ok, status: r.status, j: j || {} };
}
const savedText = t => { const s = $('#saved'); if (s) s.textContent = T(t); };

async function cloudMe() {
  try {
    const r = await fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok || !(r.headers.get('Content-Type') || '').includes('json')) return;
    const j = await r.json(); CLOUD.ready = true; CLOUD.login = !!j.login; CLOUD.user = j.user || null;
  } catch (_) { }
  renderAcct();
}

/* ---------- account button and popover ---------- */
function renderAcct() {
  const b = $('#acctBtn'); if (!b) return;
  b.hidden = !cloudOn();
  $('#docTabs').hidden = !cloudOn();
  $('#cloudShare').hidden = !CLOUD.ready;
  if (!cloudOn()) return;
  const u = CLOUD.user;
  if (u) { b.classList.add('in'); b.title = u.name + (u.email ? ' · ' + u.email : ''); b.innerHTML = u.picture ? `<img src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span class="ini">${esc((u.name || '?').slice(0, 1).toUpperCase())}</span>`; }
  else { b.classList.remove('in'); b.title = T('Sign in'); b.innerHTML = `<svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.5" r="2.8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M2.8 14c.6-2.7 2.7-4.2 5.2-4.2s4.6 1.5 5.2 4.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span class="hide-sm">${esc(T('Sign in'))}</span>`; }
}
function renderAcctPop() {
  const P = $('#acctPop'), u = CLOUD.user;
  if (!u) {
    P.innerHTML = `<h4>Save diagrams to your account</h4><p class="muted">Sign in with Google to keep diagrams on every device and share them with short links.</p>
      <a class="btn dark gbtn" href="${esc(loginUrl())}"><svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg><span>Continue with Google</span></a>`;
    return;
  }
  const k = u.key, nk = CLOUD.newKey;
  P.innerHTML = `<div class="who">${u.picture ? `<img src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : ''}<div><b class="no-i18n">${esc(u.name || '')}</b><small class="no-i18n">${esc(u.email || '')}</small></div></div>
    <button class="btn sm wide" id="acctList">Diagrams in my account</button>
    <div class="sec"><h5>API key for AI agents</h5><p class="muted">Lets Claude and other AI agents save diagrams to this account. Treat it like a password.</p>
      ${nk ? `<div class="linkrow"><input readonly value="${esc(nk)}" id="acctKey" class="no-i18n"><button class="btn sm dark" id="acctKeyCopy">Copy</button></div><p class="muted warn">Copy it now: it is shown only once.</p>
        <p class="muted">Use it in Claude Code:</p><code class="snip no-i18n">claude mcp add --transport http canvy ${esc(location.origin)}/mcp --header "Authorization: Bearer ${esc(nk)}"</code><p class="muted">or as CANVY_API_KEY for the local MCP server.</p>` : ''}
      <div class="row">${k || nk ? `<button class="btn sm" id="acctKeyNew">Make a new key</button><button class="btn sm ghost" id="acctKeyDel">Remove key</button>` : `<button class="btn sm" id="acctKeyNew">Make a key</button>`}</div></div>
    <button class="btn sm ghost wide" id="acctOut">Sign out</button>`;
  $('#acctList').onclick = () => { P.classList.remove('show'); CLOUD.tab = 'cloud'; closeFloating(); renderDocs(); $('#docsDrawer').classList.add('show'); };
  $('#acctOut').onclick = async () => { await cloudFetch('/auth/logout', { method: 'POST' }); CLOUD.user = null; CLOUD.newKey = null; CLOUD.list = null; CLOUD.tab = 'local'; P.classList.remove('show'); renderAcct(); toast(T('Signed out')); };
  $('#acctKeyNew').onclick = async () => { const r = await cloudFetch('/api/key', { method: 'POST' }); if (!r.ok) { toast(r.j.error || T('Could not reach Canvy. Check the connection.')); return; } CLOUD.newKey = r.j.key; u.key = { created: r.j.created }; renderAcctPop(); };
  if ($('#acctKeyDel')) $('#acctKeyDel').onclick = async () => { const r = await cloudFetch('/api/key', { method: 'DELETE' }); if (r.ok) { CLOUD.newKey = null; u.key = null; renderAcctPop(); } };
  if ($('#acctKeyCopy')) $('#acctKeyCopy').onclick = () => { copyText(CLOUD.newKey, $('#acctKeyCopy'), T('Copied')); toast(T('Key copied')); };
}
function toggleAcct() { const P = $('#acctPop'), show = !P.classList.contains('show'); closeFloating(); if (show) { renderAcctPop(); P.classList.add('show'); } }

/* ---------- the diagrams drawer: "This browser" | "My account" ---------- */
function cloudRenderDocs() {
  if (!cloudOn()) return false;
  $$('#docTabs button').forEach(b => b.classList.toggle('on', b.dataset.dt === CLOUD.tab));
  const note = $('#docsDrawer .note');
  if (note) { if (!note.dataset.local) note.dataset.local = note.textContent; note.textContent = CLOUD.tab === 'cloud' ? T('Diagrams in your account open on any device where you sign in. Pictures stay in this browser.') : T(note.dataset.local); }
  if (CLOUD.tab !== 'cloud') return false;
  const L = $('#docList');
  if (!CLOUD.user) { L.innerHTML = `<div class="note">${esc(T('Sign in with Google to keep diagrams on every device and share them with short links.'))}</div><div style="padding:0 14px"><a class="btn dark sm" href="${esc(loginUrl())}">${esc(T('Continue with Google'))}</a></div>`; return true; }
  if (!CLOUD.list) { L.innerHTML = `<div class="note">${esc(T('Loading…'))}</div>`; cloudFetch('/api/projects').then(r => { CLOUD.list = r.ok ? r.j.projects : []; if (CLOUD.tab === 'cloud' && $('#docsDrawer').classList.contains('show')) renderDocs(); }); return true; }
  L.innerHTML = '';
  if (!CLOUD.list.length) { L.innerHTML = `<div class="note">${esc(T('No diagrams in your account yet. Open one and press Share → Save to my account.'))}</div>`; return true; }
  for (const p of CLOUD.list) {
    const it = document.createElement('div'); it.className = 'item' + (doc && doc.cloud && doc.cloud.id === p.id ? ' on' : '');
    it.innerHTML = `<span class="dot cloud"></span><span class="meta"><b>${esc(p.title)}</b><small>${TX(ago(p.updated))} · <span class="no-i18n">/p/${esc(p.id)}</span></small></span><button class="x lnk" title="${esc(T('Copy short link'))}">⧉</button><button class="x del">${esc(T('Delete'))}</button>`;
    it.onclick = e => { if (e.target.closest('.x')) return; $('#docsDrawer').classList.remove('show'); cloudOpen(p.id); };
    it.querySelector('.lnk').onclick = () => { copyText(shortUrl(p.id)); toast(T('Short link copied')); };
    const x = it.querySelector('.del');
    x.onclick = async () => {
      if (!x.classList.contains('confirm')) { x.classList.add('confirm'); x.textContent = T('Sure?'); setTimeout(() => { x.classList.remove('confirm'); x.textContent = T('Delete'); }, 2500); return; }
      const r = await cloudFetch('/api/projects/' + p.id, { method: 'DELETE' });
      if (r.ok) { CLOUD.list = CLOUD.list.filter(q => q.id !== p.id); for (const m of indexList()) { const d = STORE.get(K.doc(m.id), null); if (d && d.cloud && d.cloud.id === p.id) { delete d.cloud; STORE.set(K.doc(d.id), d); if (doc && doc.id === d.id) delete doc.cloud; } } renderDocs(); toast(T('Removed from your account')); }
    };
    L.appendChild(it);
  }
  return true;
}

/* ---------- opening /app/?p=<id> (the short link sends people here) ---------- */
function localFor(id) { for (const m of indexList()) { const d = STORE.get(K.doc(m.id), null); if (d && d.cloud && d.cloud.id === id) return d; } return null; }
async function fillFrom(p, nd, owner) {
  if (p.code) {
    const d = await unpack(p.code); nd.elements = sanitize(d.e || []); if (STYLES[d.s]) nd.style = d.s; if (d.p) nd.paper = d.p; if (d.k) nd.strokeMode = d.k;
    doc = null; openDoc(nd); fit(); return true;
  }
  nd.elements = []; if (STYLES[p.style]) nd.style = p.style;
  doc = null; openDoc(nd);
  const ok = applyCommand(p.src || '', p.dir ? { dir: p.dir } : {}); sel = new Set(); undoStack = []; fit(); render();
  return ok;
}
async function cloudOpen(id) {
  const mineHere = localFor(id), hdr = mineHere && mineHere.cloud.key ? { 'X-Canvy-Edit': mineHere.cloud.key } : {};
  let r; try { r = await cloudFetch('/api/projects/' + id, { headers: hdr }); } catch (_) { toast(T('Could not reach Canvy. Check the connection.'), 4000); return false; }
  if (!r.ok) { toast(T(r.status === 404 ? 'That diagram is gone. Its owner may have deleted it.' : 'Could not reach Canvy. Check the connection.'), 5000); return false; }
  const p = r.j;
  if (typeof MODE !== 'undefined' && MODE) { const nd = newDoc(p.title); enterReadonly(); await fillFrom(p, nd, false); return true; }
  if (p.mine) {
    const local = localFor(p.id);
    if (local && local.cloud.synced >= p.updated) { if (!doc || doc.id !== local.id) { doc && save(true); doc = null; openDoc(local); } return true; }
    const nd = local || newDoc(p.title); nd.name = p.title; nd.cloud = { id: p.id, synced: p.updated };
    if (!p.account && local && local.cloud.key) nd.cloud.key = local.cloud.key;
    if (!p.code) nd.cloud.rebuilt = true; // drawn here from text an AI saved: not a hand edit until the person changes something
    if (doc) save(true);
    await fillFrom(p, nd, true); save(true);
    return true;
  }
  let name = p.title; if (indexList().some(x => x.name === name)) name += ' (copy)';
  if (doc) save(true);
  await fillFrom(p, newDoc(name), false); save(true);
  toast(TX('Opened “' + name + '”. Your copy is saved in this browser.'), 4000);
  return true;
}

/* ---------- keeping a linked diagram up to date: in the account, or (no sign-in) through its edit key ---------- */
const canSync = d => !!(d && d.cloud && (d.cloud.key || CLOUD.user));
const where = (d, t) => d && d.cloud && d.cloud.key ? t.replace('your account', 'the short link') : t;
function cloudAfterSave() {
  if (!canSync(doc) || (typeof READONLY !== 'undefined' && READONLY)) return;
  if (doc.cloud.stop) { savedText(where(doc, 'Not saved to your account')); return; }
  clearTimeout(CLOUD.timer); CLOUD.timer = setTimeout(() => cloudSync(false), 2500);
}
async function cloudSync(force, extra) {
  const d = doc; if (!canSync(d)) return false;
  if (CLOUD.busy) { CLOUD.again = true; return false; }
  CLOUD.busy = true;
  const say = t => { if (doc === d) savedText(where(d, t)); };
  try {
    const code = await packDoc(), h = await pvId(code + '|' + d.name);
    if (!force && h === d.cloud.h) { say('Saved to your account'); return true; }
    say('Saving to your account…');
    const rebuilt = !!d.cloud.rebuilt && doc === d && !undoStack.length;
    const body = { title: d.name, code, n: d.elements.length, style: d.style, ...(extra || {}) }; if (rebuilt) body.rebuilt = true;
    if (!force) body.base = d.cloud.synced; else { const pv = await ensurePreview(code).catch(() => null); if (pv) body.pv = pv; }
    const r = await cloudFetch('/api/projects/' + d.cloud.id, { method: 'PUT', body: JSON.stringify(body), headers: d.cloud.key ? { 'X-Canvy-Edit': d.cloud.key } : {} });
    if (r.status === 409 && !body.claim) { d.cloud.stop = true; STORE.set(K.doc(d.id), d); say('Not saved to your account'); toast(T(d.cloud.key ? 'This diagram changed somewhere else. Press Update the short link in Share to keep this version.' : 'This diagram changed somewhere else. Reopen it from My account, or press Save to my account to keep this version.'), 7000); return false; }
    if (r.status === 404 || r.status === 403) { delete d.cloud; STORE.set(K.doc(d.id), d); if (doc === d) savedText('Saved in this browser'); return false; }
    if (!r.ok) { say('Not saved to your account'); if (r.j.error && force) toast(r.j.error, 5000); return false; }
    const key = r.j.account ? null : d.cloud.key;
    d.cloud = { id: d.cloud.id, synced: r.j.updated, h }; if (key) d.cloud.key = key; if (rebuilt) d.cloud.rebuilt = true; STORE.set(K.doc(d.id), d);
    if (CLOUD.list) { const it = CLOUD.list.find(q => q.id === d.cloud.id); if (it) { it.title = d.name; it.updated = r.j.updated; } }
    say('Saved to your account');
    return true;
  } catch (_) { say('Not saved to your account'); return false; }
  finally { CLOUD.busy = false; if (CLOUD.again) { CLOUD.again = false; cloudAfterSave(); } }
}
// The Share box's short-link button: make a link (signed in: in the account), move a link-only diagram into the account, or force an update.
async function cloudSaveNew() {
  const c = doc.cloud;
  if (c && c.key && !CLOUD.user && !c.stop) { if (CLOUD.login) location.href = loginUrl(); return null; }
  if (c && c.key && CLOUD.user && !c.stop) { const ok = await cloudSync(true, { claim: true }); if (ok) { CLOUD.list = null; toast(T('Moved to your account. The short link stays the same.'), 4000); } return ok ? shortUrl(doc.cloud.id) : null; }
  if (c) { await cloudSync(true); return shortUrl(doc.cloud.id); }
  if (!els.length) { toast(T('Nothing to export yet')); return null; }
  save(true);
  const code = await packDoc(), pv = await ensurePreview(code).catch(() => null);
  const r = await cloudFetch('/api/projects', { method: 'POST', body: JSON.stringify({ title: doc.name, code, n: els.length, style: doc.style, pv }) });
  if (!r.ok) { toast(r.j.error || T('Could not reach Canvy. Check the connection.'), 5000); return null; }
  doc.cloud = { id: r.j.id, synced: r.j.updated, h: await pvId(code + '|' + doc.name) }; if (r.j.edit_key) doc.cloud.key = r.j.edit_key;
  STORE.set(K.doc(doc.id), doc);
  CLOUD.list = null; savedText(where(doc, 'Saved to your account'));
  return r.j.short_url || shortUrl(r.j.id);
}
function syncCloudShare() {
  if (!CLOUD.ready) return;
  const c = doc && doc.cloud, btn = $('#cloudBtn'), u = CLOUD.user;
  $('#cloudLink').value = c ? shortUrl(c.id) : '';
  $('#cloudCopy').disabled = !c;
  $('#cloudNote').textContent = T(!c ? (u ? 'Save this diagram to your account to get a short link that always opens the newest version. Anyone with the link can view it; only you can change it.' : 'Make a short link that always opens the newest version of this diagram. Anyone with the link can view it; only this browser can change it.')
    : c.key ? 'Anyone with this link can view the diagram. Changes you make in this browser keep updating it.' : 'This diagram is in your account. Changes are saved there automatically.');
  let label = '', show = true;
  if (!c) label = u ? 'Save to my account' : 'Make short link';
  else if (c.stop) label = c.key ? 'Update the short link' : 'Save to my account';
  else if (c.key && u) label = 'Move to my account';
  else if (c.key && CLOUD.login) label = 'Sign in to keep it in your account';
  else show = false;
  btn.textContent = T(label); btn.hidden = !show;
}

/* ---------- start-up: called by the editor's boot() once storage is ready ---------- */
async function cloudBoot() {
  const q = new URLSearchParams(location.search), id = q.get('p'), login = q.get('login');
  if (login) { toast(T(login === 'cancelled' ? 'Sign-in was cancelled' : 'Sign-in failed. Try again.'), 4000); q.delete('login'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
  $('#acctBtn').onclick = toggleAcct;
  $('#docTabs').addEventListener('click', e => { const b = e.target.closest('[data-dt]'); if (!b) return; CLOUD.tab = b.dataset.dt; if (CLOUD.tab === 'cloud') CLOUD.list = null; renderDocs(); });
  $('#cloudBtn').onclick = async () => { const b = $('#cloudBtn'); b.disabled = true; const url = await cloudSaveNew(); b.disabled = false; if (url) { syncCloudShare(); copyText(url); toast(T('Short link copied')); } };
  $('#cloudCopy').onclick = () => { if ($('#cloudLink').value) { copyText($('#cloudLink').value, $('#cloudCopy'), T('Copied')); } };
  $('#btnShare').addEventListener('click', syncCloudShare);
  document.addEventListener('pointerdown', e => { const P = $('#acctPop'); if (P.classList.contains('show') && !e.target.closest('#acctPop,#acctBtn')) P.classList.remove('show'); });
  const me = cloudMe();
  if (!/^[A-Za-z0-9]{8}$/.test(id || '')) return false;
  await me;
  if (!(typeof MODE !== 'undefined' && MODE)) { q.delete('p'); history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : '') + location.hash); }
  return cloudOpen(id);
}

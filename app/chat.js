/* The AI chat panel on the right. Closed until the person opens it.
   Two routes, chosen in the panel's settings:
   - Canvy's default AI: this page -> worker/ai.mjs -> the model. The Worker holds the key and counts questions per day.
   - The person's own AI (anything OpenAI-compatible): this page -> their provider, directly. Their key stays in this
     browser's localStorage (canvy:ai). It is never put in a diagram, a link, a file, the account or a request to Canvy.
   Conversations stay in this browser too, one per diagram.
   Loaded before the editor script, which calls chatOnDoc() when another diagram opens and chatW() to know how much room is left. */
'use strict';

const CHAT = { open: false, view: 'talk', msgs: [], refs: [], docId: null, run: null, status: null, asked: false, showCode: new Set() };
const CHAT_W = 384, CHAT_KEEP = 60;
const CHAT_TH = {
  'AI chat — Shift C': 'แชทกับ AI — Shift C', 'AI chat': 'แชทกับ AI', 'AI settings': 'ตั้งค่า AI', 'New chat': 'เริ่มแชทใหม่', 'Close chat': 'ปิดแชท',
  'What should we draw?': 'วาดอะไรดี', 'Describe it in your own words. You see a preview first, and nothing changes on the canvas until you add it.': 'เล่าเป็นคำพูดของคุณเองได้เลย จะเห็นตัวอย่างก่อน และผืนผ้าใบจะไม่เปลี่ยนจนกว่าคุณจะกดเพิ่ม',
  'Ask, or describe a diagram…': 'ถาม หรือเล่าว่าอยากวาดอะไร…', 'Send': 'ส่ง', 'Stop': 'หยุด', 'Message to the AI': 'ข้อความถึง AI',
  'Ask about this diagram': 'ถามเรื่องไดอะแกรมนี้', 'I can explain it or change it. You see a preview first, and nothing changes until you agree.': 'ให้อธิบายหรือแก้ไขได้ จะเห็นตัวอย่างก่อน และไดอะแกรมจะไม่เปลี่ยนจนกว่าคุณจะตกลง',
  'Change the diagram': 'แก้ไดอะแกรม', 'Changed. Undo takes it back.': 'แก้แล้ว กดย้อนกลับเพื่อคืนของเดิมได้', 'An earlier change': 'การแก้ไขก่อนหน้า', 'The diagram is already like this.': 'ไดอะแกรมเป็นแบบนี้แล้ว', 'Only the positions change.': 'เปลี่ยนเฉพาะตำแหน่ง',
  'Canvy could not read this change. Ask the AI to try again.': 'Canvy อ่านการแก้ไขนี้ไม่ได้ ลองบอกให้ AI ทำใหม่', 'Part of this change could not be read. Check the preview.': 'มีบางส่วนที่อ่านไม่ได้ ตรวจดูตัวอย่างก่อน', 'Locked shapes were left as they are.': 'รูปที่ล็อกไว้ไม่ถูกแก้ไข',
  'Add to canvas': 'เพิ่มลงผืนผ้าใบ', 'Open as new diagram': 'เปิดเป็นไดอะแกรมใหม่', 'Show code': 'ดูโค้ด', 'Hide code': 'ซ่อนโค้ด', 'Copy code': 'คัดลอกโค้ด', 'Drawing…': 'กำลังวาด…', 'Thinking…': 'กำลังคิด…',
  'Canvy could not read this diagram. Ask the AI to try again.': 'Canvy อ่านไดอะแกรมนี้ไม่ได้ ลองบอกให้ AI ทำใหม่', 'Try again': 'ลองอีกครั้ง', 'Stopped': 'หยุดแล้ว', 'The answer was cut off because it was too long.': 'คำตอบถูกตัดเพราะยาวเกินไป',
  'My own AI': 'AI ของฉัน', 'Canvy’s AI': 'AI ของ Canvy', 'Free, with a daily limit. No key needed.': 'ใช้ฟรี มีจำนวนครั้งต่อวัน ไม่ต้องมีคีย์', 'Not available right now.': 'ยังไม่เปิดให้ใช้ตอนนี้',
  'Any service that is OpenAI-compatible, including one on this computer.': 'บริการใดก็ได้ที่เป็น OpenAI-compatible รวมถึงที่รันในเครื่องนี้',
  'Base URL': 'Base URL', 'API key': 'API key', 'Model': 'โมเดล', 'Test': 'ทดสอบ', 'Save': 'บันทึก', 'Remove key': 'ลบคีย์', 'Back to chat': 'กลับไปแชท', 'Which AI answers': 'ให้ AI ตัวไหนตอบ', 'Testing…': 'กำลังทดสอบ…',
  'Leave empty if it needs none': 'เว้นว่างได้ถ้าไม่ต้องใช้', 'Model name': 'ชื่อโมเดล',
  'Your key is kept in this browser only and is sent straight to your provider, never to Canvy. On a shared computer, remove it when you finish.': 'คีย์เก็บไว้ในเบราว์เซอร์นี้เท่านั้น และส่งตรงไปยังผู้ให้บริการของคุณ ไม่ผ่าน Canvy ถ้าใช้เครื่องร่วมกับคนอื่น ให้ลบคีย์เมื่อใช้เสร็จ',
  'Connect an AI to start': 'เชื่อมต่อ AI เพื่อเริ่มใช้งาน', 'Canvy’s own AI is not available here yet. You can use your own: you need its address, a model name and usually a key.': 'AI ของ Canvy ยังไม่เปิดให้ใช้ที่นี่ แต่คุณใช้ AI ของตัวเองได้ โดยต้องมีที่อยู่ ชื่อโมเดล และส่วนใหญ่ต้องมีคีย์', 'Use my own AI': 'ใช้ AI ของฉัน',
  'Before you start': 'ก่อนเริ่มใช้', 'Your messages and the text in this diagram go through Canvy to Typhoon (SCB DataX), which may use them to improve its models. Do not include personal or confidential information.': 'ข้อความของคุณและข้อความในไดอะแกรมนี้จะถูกส่งผ่าน Canvy ไปยัง Typhoon (SCB DataX) ซึ่งอาจนำไปใช้พัฒนาโมเดล อย่าใส่ข้อมูลส่วนบุคคลหรือข้อมูลลับ', 'I understand': 'เข้าใจแล้ว',
  'Enter the full address, starting with https:// (http:// works only for this computer).': 'ใส่ที่อยู่เต็ม ขึ้นต้นด้วย https:// (http:// ใช้ได้เฉพาะเครื่องนี้)', 'Enter the model name.': 'ใส่ชื่อโมเดล', 'Enter the key again: the address has changed.': 'ใส่คีย์อีกครั้ง เพราะที่อยู่เปลี่ยนไป',
  'It works. Saved in this browser.': 'ใช้งานได้ บันทึกในเบราว์เซอร์นี้แล้ว', 'Saved in this browser.': 'บันทึกในเบราว์เซอร์นี้แล้ว', 'Key removed': 'ลบคีย์แล้ว',
  'No questions left today. Come back tomorrow, or use your own AI in settings.': 'วันนี้ใช้ครบแล้ว กลับมาใหม่พรุ่งนี้ หรือใช้ AI ของคุณเองในหน้าตั้งค่า', 'Many people are asking right now. Try again in a moment.': 'ตอนนี้มีคนใช้มาก ลองอีกครั้งในอีกสักครู่',
  'The AI did not answer. Try again.': 'AI ไม่ตอบ ลองอีกครั้ง', 'That message is too long. Shorten it and try again.': 'ข้อความยาวเกินไป ลองย่อให้สั้นลง', 'Canvy’s AI is switched off. You can use your own AI in settings.': 'AI ของ Canvy ปิดอยู่ คุณใช้ AI ของตัวเองได้ในหน้าตั้งค่า',
  'Your provider refused the key. Check it in settings.': 'ผู้ให้บริการไม่ยอมรับคีย์นี้ ตรวจสอบในหน้าตั้งค่า', 'Your provider did not find that address or model. Check both in settings.': 'ผู้ให้บริการไม่พบที่อยู่หรือโมเดลนี้ ตรวจสอบทั้งสองอย่างในหน้าตั้งค่า', 'Your provider says you are over its limit. Wait a little, or check your plan there.': 'ผู้ให้บริการแจ้งว่าใช้เกินกำหนด รอสักครู่ หรือตรวจสอบแพ็กเกจของคุณ',
  'Could not reach your AI. Check the address, and that the service accepts requests from web pages (CORS).': 'ติดต่อ AI ของคุณไม่ได้ ตรวจสอบที่อยู่ และดูว่าบริการนั้นยอมรับคำขอจากหน้าเว็บ (CORS) หรือไม่', 'Could not reach Canvy. Check the connection.': 'ติดต่อ Canvy ไม่ได้ ตรวจสอบอินเทอร์เน็ต'
};
const CHAT_PAT = [
  [/^(\d+) left today$/, m => `เหลือ ${m[1]} ครั้งวันนี้`], [/^(\d+) shapes?, (\d+) arrows?$/, m => `${m[1]} รูป ${m[2]} ลูกศร`],
  [/^A key is saved \((.+)\)$/, m => `บันทึกคีย์ไว้แล้ว (${m[1]})`], [/^Your provider answered with error (\d+)\.$/, m => `ผู้ให้บริการตอบกลับด้วยข้อผิดพลาด ${m[1]}`]
];
const CHAT_IDEAS = { // for an empty canvas, and for one with a drawing
  th: [['ขั้นตอนอนุมัติใบลา', 'ระบบขายของออนไลน์', 'แผนงานเปิดตัวสินค้า'], ['ไดอะแกรมนี้เอาไว้ทำอะไร', 'ตรวจว่ามีขั้นตอนไหนขาดไป', 'ปรับข้อความในกล่องให้สั้นลง']],
  en: [['Leave approval process', 'Online shop architecture', 'Product launch plan'], ['What is this diagram for?', 'Check for missing steps', 'Make the labels shorter']] };

/* ---------- settings kept in this browser ---------- */
const aiConf = () => { const c = LS.get('canvy:ai', null); return c && typeof c === 'object' ? c : {}; };
const aiSave = c => LS.set('canvy:ai', c);
function aiBase(raw) { // a clean base URL, or null
  let u; try { u = new URL(String(raw || '').trim()); } catch (_) { return null; }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname) || u.hostname.endsWith('.localhost');
  if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local)) || u.username || u.password) return null;
  return u.origin + u.pathname.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
}
const ownReady = () => { const c = aiConf(); return !!(aiBase(c.base) && c.model); };
const defaultReady = () => !!(CHAT.status && CHAT.status.enabled);
// which AI answers: what the person picked, or their own when Canvy's is not there
const aiMode = () => { const c = aiConf(); return c.mode === 'own' && ownReady() ? 'own' : defaultReady() ? 'default' : ownReady() ? 'own' : null; };

/* ---------- open, close and make room ---------- */
const chatW = () => CHAT.open && innerWidth > 900 && !document.body.classList.contains('presenting') ? CHAT_W : 0;
const viewW = () => innerWidth - chatW(); // the part of the window the canvas can be seen in
async function toggleChat(show) {
  if (show === undefined) show = !CHAT.open; if (show === CHAT.open || (show && READONLY)) return;
  const before = viewW(); CHAT.open = show;
  document.body.classList.toggle('chat-open', show); $('#chatPanel').hidden = !show; $('#btnChat').setAttribute('aria-expanded', show); $('#btnChat').classList.toggle('on', show);
  view.x += (viewW() - before) / 2; renderView(); renderOverlay(); saveViewSoon();
  if (!show) { $('#btnChat').focus({ preventScroll: true }); return; }
  closeFloating(); chatOnDoc(); chatRender();
  await chatStatus(); chatRender(); const i = $('#chatIn'); if (CHAT.open && i && innerWidth > 640) i.focus();
}
async function chatStatus() {
  try { const r = await fetch('/api/ai', { credentials: 'same-origin', cache: 'no-store' }); CHAT.status = r.ok && /json/.test(r.headers.get('Content-Type') || '') ? await r.json() : { enabled: false }; }
  catch (_) { CHAT.status = CHAT.status || { enabled: false }; }
}

/* ---------- one conversation per diagram ---------- */
const chatKey = id => 'canvy:chat:' + id;
function chatOnDoc() {
  if (!CHAT.open || !doc || CHAT.docId === doc.id) return;
  CHAT.docId = doc.id; CHAT.showCode.clear();
  if (CHAT.run && CHAT.run.docId === doc.id) { CHAT.msgs = CHAT.run.msgs; CHAT.refs = CHAT.run.refs; } else { const s = STORE.get(chatKey(doc.id), null) || {}; CHAT.msgs = s.msgs || []; CHAT.refs = s.refs || []; }
  chatRender();
}
// refs: which element each number in the canvas list stands for; a number keeps its meaning through the conversation
const chatStore = (id, msgs, refs) => { const keep = msgs.filter(m => m.r !== 'e' && m.t).slice(-CHAT_KEEP).map(({ r, t, k, cut }) => ({ r, t, ...(k ? { k } : {}), ...(cut ? { cut } : {}) })); if (keep.length) STORE.set(chatKey(id), { msgs: keep, refs }); else STORE.del(chatKey(id)); };
function chatNew() { if (CHAT.run && CHAT.run.docId === CHAT.docId) CHAT.run.stop.abort(); CHAT.msgs = []; CHAT.refs = []; if (CHAT.run && CHAT.run.docId === CHAT.docId) { CHAT.run.msgs = CHAT.msgs; CHAT.run.refs = CHAT.refs; } CHAT.showCode.clear(); chatStore(CHAT.docId, [], []); CHAT.view = 'talk'; chatRender(); $('#chatIn')?.focus(); }

// the canvas as numbered lines the model can read and point at
function chatCanvas() {
  const KIND = { rect: 'box', cylinder: 'db', person: 'user', diamond: 'decision', hexagon: 'hex', document: 'doc', sticky: 'note', text: 'heading' }, FILL = { lilac: 'purple', butter: 'yellow' };
  const name = (e, n = 200) => String(e.label || '').trim().replace(/\s*\n\s*/g, '\\n').slice(0, n), num = e => { let i = CHAT.refs.indexOf(e.id); if (i < 0) i = CHAT.refs.push(e.id) - 1; return `[${i + 1}]`; };
  const lines = [], loose = [], frame = new Map(); for (const f of frames()) for (const e of contained(f)) if (!frame.has(e.id)) frame.set(e.id, f);
  for (const e of els) {
    if (e.type === 'arrow') continue; const notes = [];
    if (e.type === 'table') { lines.push(`${num(e)} table: ` + (e.rows || []).slice(0, 12).map(r => '| ' + r.join(' | ') + ' |').join(' ')); continue; }
    if (e.type === 'image') { lines.push(`${num(e)} picture (you cannot see it)`); continue; } if (e.type === 'draw') continue;
    if (SHAPES.has(e.type) && e.fill && e.fill !== 'none') notes.push(FILL[e.fill] || e.fill); if (frame.has(e.id)) notes.push('in frame ' + num(frame.get(e.id))); if (e.locked) notes.push('locked');
    lines.push(`${num(e)} ${KIND[e.type] || e.type}: ${name(e) || '(no text)'}${notes.length ? ' (' + notes.join(', ') + ')' : ''}`);
  }
  // an arrow that is not attached (sequence diagrams draw them so) belongs to the shapes it starts and ends under
  const under = p => els.find(e => SHAPES.has(e.type) && Math.abs(center(e)[0] - p[0]) < 26), end = e => `${num(e)} ${name(e, 40)}`;
  for (const a of els) if (a.type === 'arrow') {
    const x = byId(a.start), y = byId(a.end), op = a.ends === 'none' ? '--' : a.ends === 'both' ? '<->' : a.dash ? '..>' : '->', say = (p, q) => `${num(a)} arrow: ${p ? end(p) : '(nothing)'} ${op} ${q ? end(q) : '(nothing)'}${name(a) ? ' : ' + name(a) : ''}`;
    if (x && y) lines.push(say(x, y)); else { const p = x || under(a.points[0]), q = y || under(a.points[a.points.length - 1]); if (p !== q || a.label) loose.push([a.points[0][1], say(p, q)]); }
  }
  lines.push(...loose.sort((p, q) => p[0] - q[0]).map(l => l[1]));
  const picked = selected(); if (picked.length && picked.length < 20) lines.unshift('Selected now ("this", "these"): ' + picked.map(num).join(', '));
  let out = '', i = 0; while (i < lines.length && out.length + lines[i].length < 15800) out += lines[i++] + '\n';
  return i < lines.length ? out + `(${lines.length - i} more items are not listed because the diagram is large. Tell the person you only see part of it.)` : out.trimEnd();
}

/* ---------- asking ---------- */
class AiError extends Error { constructor(text, code) { super(text); this.code = code; } }
const ownError = s => new AiError(s === 401 || s === 403 ? 'Your provider refused the key. Check it in settings.' : s === 404 ? 'Your provider did not find that address or model. Check both in settings.' : s === 429 ? 'Your provider says you are over its limit. Wait a little, or check your plan there.' : `Your provider answered with error ${s}.`);
async function askOwn(conf, messages, signal) {
  let r; try {
    r = await fetch(aiBase(conf.base) + '/chat/completions', { method: 'POST', mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', signal,
      headers: { 'Content-Type': 'application/json', ...(conf.key ? { Authorization: 'Bearer ' + conf.key } : {}) }, body: JSON.stringify({ model: conf.model, messages, stream: true }) });
  } catch (e) { if (e && e.name === 'AbortError') throw e; throw new AiError('Could not reach your AI. Check the address, and that the service accepts requests from web pages (CORS).'); }
  if (!r.ok) throw ownError(r.status);
  return r;
}
async function askDefault(turns, diagram, signal) {
  let r; try { r = await fetch('/api/ai/chat', { method: 'POST', credentials: 'same-origin', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: turns, diagram }) }); }
  catch (e) { if (e && e.name === 'AbortError') throw e; throw new AiError('Could not reach Canvy. Check the connection.'); }
  const left = r.headers.get('X-Canvy-Left'); if (left !== null && CHAT.status) CHAT.status.left = +left;
  if (!r.ok) { const j = await r.json().catch(() => ({}));
    throw new AiError({ day: 'No questions left today. Come back tomorrow, or use your own AI in settings.', busy: 'Many people are asking right now. Try again in a moment.', off: 'Canvy’s AI is switched off. You can use your own AI in settings.', long: 'That message is too long. Shorten it and try again.' }[j.code] || 'The AI did not answer. Try again.', j.code); }
  return r;
}
// Reads a streamed (or plain JSON) chat reply; onText gets the whole text so far. Returns { text, cut }.
async function readReply(r, onText) {
  let text = '', cut = false;
  const take = j => { if (j.error) throw new AiError('The AI did not answer. Try again.'); const c = j.choices && j.choices[0]; if (!c) return; const p = (c.delta && c.delta.content) ?? (c.message && c.message.content); if (typeof p === 'string') text += p; if (c.finish_reason === 'length') cut = true; };
  const clean = () => text.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trimStart();
  if (/application\/json/.test(r.headers.get('Content-Type') || '')) { take(await r.json()); return { text: clean(), cut }; }
  const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
  const line = l => { const m = l.match(/^data:\s?(.*)$/); if (!m || !m[1].trim() || m[1].trim() === '[DONE]') return; let j; try { j = JSON.parse(m[1]); } catch (_) { return; } take(j); };
  for (;;) { const { done, value } = await rd.read(); buf += done ? dec.decode() : dec.decode(value, { stream: true }); const ls = buf.split(/\r?\n/); buf = done ? '' : ls.pop(); const n = text.length; ls.forEach(line); if (text.length !== n && onText) onText(clean()); if (done) break; }
  return { text: clean(), cut };
}
let aiPrompt = null; const loadPrompt = () => aiPrompt || (aiPrompt = import('./ai-prompt.js?v=2').catch(e => { aiPrompt = null; throw e; }));

async function chatSend(text) {
  text = String(text || '').trim(); const mode = aiMode(); if (!text || CHAT.run || !mode || !doc) return;
  if (mode === 'default' && !LS.get('canvy:ai:ok', 0)) return;
  if (text.length > 8000) { toast(T('That message is too long. Shorten it and try again.'), 4000); return; }
  const msgs = CHAT.msgs = CHAT.msgs.filter(m => m.r !== 'e'), id = CHAT.docId;
  msgs.push({ r: 'u', t: text });
  const turns = msgs.slice(-12).map(m => ({ role: m.r === 'u' ? 'user' : 'assistant', content: m.t.slice(0, 8000) })), diagram = chatCanvas();
  const run = CHAT.run = { docId: id, msgs, refs: CHAT.refs, stop: new AbortController() }, ans = { r: 'a', t: '', k: uid(), live: true }; msgs.push(ans);
  const show = () => { if (CHAT.docId === id) chatRender(true); };
  let paint = 0; const soon = t => { ans.t = t; if (!paint) paint = setTimeout(() => { paint = 0; show(); }, 80); };
  $('#chatIn').value = ''; chatRender();
  try {
    let r;
    if (mode === 'own') { let p; try { p = await loadPrompt(); } catch (_) { throw new AiError('Could not reach Canvy. Check the connection.'); } r = await askOwn(aiConf(), p.buildMessages(turns, diagram), run.stop.signal); }
    else r = await askDefault(turns, diagram, run.stop.signal);
    const got = await readReply(r, soon); if (!got.text.trim()) throw new AiError('The AI did not answer. Try again.');
    ans.t = got.text; if (got.cut) ans.cut = true;
  } catch (e) {
    if (e && e.name === 'AbortError') { if (!ans.t && run.msgs === msgs) msgs.splice(msgs.indexOf(ans), 1); msgs.push({ r: 'e', t: 'Stopped', retry: text }); }
    else { if (!ans.t) msgs.splice(msgs.indexOf(ans), 1); msgs.push({ r: 'e', t: e instanceof AiError ? e.message : 'The AI did not answer. Try again.', retry: text }); if (e && e.code === 'off') CHAT.status = { enabled: false }; }
  }
  clearTimeout(paint); delete ans.live; CHAT.run = null;
  if (run.msgs === msgs && (indexList().some(d => d.id === id) || (doc && doc.id === id))) chatStore(id, msgs, run.refs); // not when the chat was cleared or the diagram deleted meanwhile
  show();
}
function chatRetry(m) { const i = CHAT.msgs.map(x => x.r).lastIndexOf('u'); if (i >= 0) CHAT.msgs.splice(i); chatSend(m.retry); }

/* ---------- reading a reply: text and one or more diagrams ---------- */
function splitReply(t, live) {
  const out = [], re = /```([^\n`]*)\n([\s\S]*?)(\n?```|$)/g; let at = 0, m;
  while ((m = re.exec(t))) { if (m.index > at) out.push({ text: t.slice(at, m.index) }); out.push({ code: m[2].trim(), lang: m[1].trim().toLowerCase(), open: live && !m[3] }); at = m.index + m[0].length; if (!m[0]) break; }
  if (at < t.length) out.push({ text: t.slice(at).replace(/```[^\n]*$/, '') });
  return out.filter(p => p.code || p.open || (p.text && p.text.trim()));
}
const drawn = new Map(); // code -> shapes, so a preview is worked out once
function chatDraw(code) {
  const k = props.dir + '|' + code; if (!drawn.has(k)) { if (drawn.size > 40) drawn.clear(); let list = null; try { list = dryRun(() => applyCommand(code)); } catch (_) { } drawn.set(k, list && list.length ? list : null); }
  return drawn.get(k);
}
function chatApply(code) {
  const empty = !els.length; let ok = false; try { ok = applyCommand(code); } catch (_) { }
  if (!ok) { toast(T('Canvy could not read this diagram. Ask the AI to try again.'), 4000); return; }
  if (innerWidth <= 900) toggleChat(false); if (empty) fit();
}
function chatApplyNew(code) {
  const { msgs, refs } = CHAT, nd = newDoc(); chatStore(nd.id, msgs, refs); // the conversation goes on in the new diagram
  openDoc(nd); chatApply(code); save(true);
}
// a change to the drawing: worked out again on the canvas as it is now, then put there as one undo step
function chatApplyEdit(code, key) {
  const r = editResult(code, CHAT.refs, key); if (!r) return; const d = new Map(els.map(e => [e.id, JSON.stringify(e)]));
  pushUndo(); setEls(r.els); const touched = els.filter(e => d.get(e.id) !== JSON.stringify(e) && !e.locked); sel = new Set(touched.filter(e => e.type !== 'arrow').map(e => e.id)); setTool('select');
  if (innerWidth <= 900) toggleChat(false); commit(); 
  const all = unionBox(els); if (all && Math.min((viewW() - 140) / all.w, (innerHeight - 150) / all.h) >= .6) fitBox(all, view.z); else if (touched.length) ensureVisible(unionBox(touched));
  toast(T('Changed. Undo takes it back.'));
}
function chatEditNew(code, key) {
  const r = editResult(code, CHAT.refs, key); if (!r) return; const { msgs, refs } = CHAT, nd = newDoc(doc.name + ' 2'); nd.style = doc.style; nd.elements = r.els; chatStore(nd.id, msgs, refs); openDoc(nd); fit();
}
// the last suggested change follows the canvas: its preview and buttons are drawn again when the drawing changes
let chatT = 0; function chatCanvasChanged() { if (CHAT.open && CHAT.msgs.length && !CHAT.run) { clearTimeout(chatT); chatT = setTimeout(() => chatRender(true), 250); } }

/* ---------- drawing the panel ---------- */
const mk = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const btn = (cls, text, run) => { const b = mk('button', cls, text); b.type = 'button'; b.onclick = run; return b; };
function richText(t) { // plain text with **bold** and `code`; never HTML
  const d = mk('div', 'txt no-i18n'); for (const p of t.trim().split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/)) d.append(/^\*\*.+\*\*$/.test(p) ? mk('b', '', p.slice(2, -2)) : /^`.+`$/.test(p) ? mk('code', '', p.slice(1, -1)) : p); return d;
}
function preview(list) {
  const pv = mk('div', 'pv no-i18n'), keep = els; pv.style.background = S().bg;
  els = list; try { pv.innerHTML = previewSvg(list, 320, 170); } finally { els = keep; } // arrows find their ends in els
  pv.firstChild.setAttribute('width', '100%'); pv.querySelectorAll('[id]').forEach(n => { const o = n.id; n.id = 'pv' + o; pv.querySelectorAll('[clip-path]').forEach(x => { if (x.getAttribute('clip-path') === `url(#${o})`) x.setAttribute('clip-path', `url(#pv${o})`); }); });
  return pv;
}
function codeButtons(c, row, code, key) {
  const on = CHAT.showCode.has(key); row.append(btn('btn sm ghost', on ? 'Hide code' : 'Show code', () => { on ? CHAT.showCode.delete(key) : CHAT.showCode.add(key); chatRender(true); }));
  if (on) row.append(btn('btn sm ghost', 'Copy code', () => { copyText(code); toast(T('Copied')); }));
  c.append(row); if (on) c.append(mk('pre', 'no-i18n', code)); return c;
}
function diagramCard(code, key) {
  const c = mk('div', 'card'), list = chatDraw(code), row = mk('div', 'acts');
  if (list) {
    c.append(preview(list)); const a = list.filter(e => e.type === 'arrow').length, s = list.length - a;
    if (list.every(e => e.type !== 'arrow' || (e.start && e.end))) c.append(mk('small', '', `${s} shape${s === 1 ? '' : 's'}, ${a} arrow${a === 1 ? '' : 's'}`));
    row.append(btn('btn sm dark', 'Add to canvas', () => chatApply(code))); if (els.length) row.append(btn('btn sm', 'Open as new diagram', () => chatApplyNew(code)));
  } else c.append(mk('p', 'bad', 'Canvy could not read this diagram. Ask the AI to try again.'));
  return codeButtons(c, row, code, key);
}
function editCard(code, key, id, last) { // id: this reply's own prefix for new shapes
  const c = mk('div', 'card'), row = mk('div', 'acts');
  if (!last) { c.append(mk('small', '', 'An earlier change')); return codeButtons(c, row, code, key); }
  const r = editResult(code, CHAT.refs, id), diff = r ? editDiff(els, r.els) : [], changed = r && JSON.stringify(r.els) !== JSON.stringify(els);
  if (changed) {
    if (r.els.length) c.append(preview(r.els));
    const ul = mk('ul', 'diff no-i18n'); for (const [s, t] of diff) { const li = mk('li', s === '+' ? 'add' : s === '-' ? 'del' : '', t); li.dataset.s = s === '-' ? '−' : s; ul.append(li); } if (diff.length) c.append(ul); else c.append(mk('small', '', 'Only the positions change.'));
    row.append(btn('btn sm dark', 'Change the diagram', () => chatApplyEdit(code, id)), btn('btn sm', 'Open as new diagram', () => chatEditNew(code, id)));
  } else if (r && !r.bad && !r.locked) c.append(mk('small', '', 'The diagram is already like this.'));
  else if (!r || !r.locked) c.append(mk('p', 'bad', 'Canvy could not read this change. Ask the AI to try again.'));
  if (r && r.locked) c.append(mk('small', '', 'Locked shapes were left as they are.'));
  if (changed && r.bad) c.append(mk('small', 'bad', 'Part of this change could not be read. Check the preview.'));
  return codeButtons(c, row, code, key);
}
function chatRender(streaming) {
  if (!CHAT.open || !doc) return;
  const setup = CHAT.view === 'settings'; $('#chatTalk').hidden = setup; $('#chatSet').hidden = !setup; $('#chatGear').setAttribute('aria-pressed', setup);
  if (setup) return;
  const L = $('#chatLog'), atEnd = L.scrollHeight - L.scrollTop - L.clientHeight < 60, mode = aiMode(), busy = !!CHAT.run, n = document.createDocumentFragment();
  if (!CHAT.msgs.length) {
    const h = mk('div', 'hello');
    if (!mode) { if (CHAT.status) h.append(mk('h4', '', 'Connect an AI to start'), mk('p', '', 'Canvy’s own AI is not available here yet. You can use your own: you need its address, a model name and usually a key.'), btn('btn dark', 'Use my own AI', () => chatSettings('own'))); }
    else { const has = els.length > 0; h.append(mk('h4', '', has ? 'Ask about this diagram' : 'What should we draw?'), mk('p', '', has ? 'I can explain it or change it. You see a preview first, and nothing changes until you agree.' : 'Describe it in your own words. You see a preview first, and nothing changes on the canvas until you add it.'));
      const q = mk('div', 'ideas no-i18n'); for (const t of (CHAT_IDEAS[LANG] || CHAT_IDEAS.en)[has ? 1 : 0]) q.append(btn('', t, () => { $('#chatIn').value = t; $('#chatIn').focus(); })); h.append(q); }
    n.append(h);
  }
  const lastEdit = CHAT.msgs.reduce((n, m, i) => m.r === 'a' && splitReply(m.t).some(p => p.code && isEdit(p.lang, p.code)) ? i : n, -1);
  CHAT.msgs.forEach((m, i) => {
    if (m.r === 'u') { n.append(mk('div', 'me no-i18n', m.t)); return; }
    if (m.r === 'e') { const e = mk('div', 'oops'); e.append(mk('span', '', m.t)); if (m.retry && !busy) e.append(btn('btn sm', 'Try again', () => chatRetry(m))); n.append(e); return; }
    const a = mk('div', 'ai'); if (!m.t) a.append(mk('span', 'wait', 'Thinking…'));
    splitReply(m.t, m.live).forEach((p, j) => a.append(p.text ? richText(p.text) : m.live && p.open ? mk('span', 'wait', 'Drawing…') : isEdit(p.lang, p.code) ? editCard(p.code, i + ':' + j, (m.k || 'm' + i) + j, i === lastEdit) : diagramCard(p.code, i + ':' + j)));
    if (m.cut) a.append(mk('small', '', 'The answer was cut off because it was too long.'));
    n.append(a);
  });
  L.replaceChildren(n); if (atEnd || !streaming) L.scrollTop = L.scrollHeight;
  const ask = mode === 'default' && !LS.get('canvy:ai:ok', 0); $('#chatOk').hidden = !ask; $('#chatForm').hidden = !mode || ask;
  $('#chatWho').textContent = mode === 'own' ? aiConf().model : mode ? 'Typhoon' : '';
  $('#chatLeft').textContent = mode === 'default' && CHAT.status.left !== undefined ? CHAT.status.left + ' left today' : '';
  $('#chatGo').hidden = busy; $('#chatStop').hidden = !busy;
}

/* ---------- settings ---------- */
function chatSettings(pick) {
  const c = aiConf(); CHAT.view = 'settings'; chatRender();
  const on = defaultReady(); $('#aiDefault').disabled = !on; $('#aiDefaultNote').textContent = on ? 'Free, with a daily limit. No key needed.' : 'Not available right now.';
  const own = pick === 'own' || !on || c.mode === 'own'; $('#aiOwn').checked = own; $('#aiDefault').checked = !own;
  $('#aiBase').value = c.base || ''; $('#aiModel').value = c.model || ''; $('#aiKey').value = ''; aiSetMsg(''); aiSyncForm();
  if (own && pick) $('#aiBase').focus();
}
function aiSyncForm() {
  const k = aiConf().key; $('#aiFields').hidden = !$('#aiOwn').checked; $('#aiKeyNote').textContent = k ? `A key is saved (••••${k.length > 12 ? k.slice(-4) : ''})` : ''; $('#aiKeyDel').hidden = !k;
}
function aiSetMsg(t, bad) { const m = $('#aiMsg'); m.textContent = t; m.classList.toggle('bad', !!bad); }
// what the form says, or null after showing what is wrong
function aiRead() {
  const old = aiConf(), base = aiBase($('#aiBase').value), model = $('#aiModel').value.trim(); let key = $('#aiKey').value.trim();
  if (!base) { aiSetMsg('Enter the full address, starting with https:// (http:// works only for this computer).', true); $('#aiBase').focus(); return null; }
  if (!key && old.key) { if (new URL(base).origin !== new URL(aiBase(old.base) || 'https://none.invalid').origin) { aiSetMsg('Enter the key again: the address has changed.', true); $('#aiKey').focus(); return null; } key = old.key; } // never send a saved key to another address
  return { mode: 'own', base, model, ...(key ? { key } : {}) };
}
async function aiModels(c) { // fills the list of model names when the provider has one
  try { const r = await fetch(c.base + '/models', { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10000), headers: c.key ? { Authorization: 'Bearer ' + c.key } : {} }); if (!r.ok) return 0;
    const j = await r.json(), ids = (j.data || j.models || (Array.isArray(j) ? j : [])).map(m => m && (m.id || m.name)).filter(x => typeof x === 'string').slice(0, 500); $('#aiModelList').replaceChildren(...ids.map(id => { const o = mk('option'); o.value = id; return o; })); return ids.length; } catch (_) { return 0; }
}
async function aiSubmit(test) {
  if (!$('#aiOwn').checked) { aiSave({ ...aiConf(), mode: 'default' }); CHAT.view = 'talk'; chatRender(); return; }
  const c = aiRead(); if (!c) return;
  if (test) { aiSetMsg('Testing…'); await aiModels(c); }
  if (!c.model) { aiSetMsg('Enter the model name.', true); $('#aiModel').focus(); return; }
  if (test) {
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 30000);
    try { await readReply(await askOwn(c, [{ role: 'user', content: 'Reply with the word OK.' }], stop.signal)); }
    catch (e) { aiSetMsg(e instanceof AiError ? e.message : 'The AI did not answer. Try again.', true); return; } finally { clearTimeout(t); }
  }
  aiSave(c); $('#aiKey').value = ''; $('#aiBase').value = c.base; aiSyncForm();
  if (test) aiSetMsg('It works. Saved in this browser.'); else { CHAT.view = 'talk'; chatRender(); toast(T('Saved in this browser.')); $('#chatIn')?.focus(); }
}

/* ---------- start-up: called once by the editor's boot() ---------- */
function chatBoot() {
  $('#btnChat').onclick = () => toggleChat(); $('#chatX').onclick = () => toggleChat(false); $('#chatNew').onclick = chatNew;
  $('#chatGear').onclick = () => { if (CHAT.view === 'settings') { CHAT.view = 'talk'; chatRender(); } else chatSettings(); };
  $('#chatBack').onclick = () => { CHAT.view = 'talk'; chatRender(); };
  $('#chatOkBtn').onclick = () => { LS.set('canvy:ai:ok', 1); chatRender(); $('#chatIn').focus(); };
  $('#chatForm').onsubmit = e => { e.preventDefault(); chatSend($('#chatIn').value); }; $('#chatStop').onclick = () => CHAT.run && CHAT.run.stop.abort();
  $('#chatIn').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); chatSend(e.target.value); } });
  $('#chatSet').onsubmit = e => { e.preventDefault(); aiSubmit(false); }; $('#aiTest').onclick = () => aiSubmit(true);
  $('#aiOwn').onchange = $('#aiDefault').onchange = () => { aiSetMsg(''); aiSyncForm(); };
  $('#aiKeyDel').onclick = () => { const c = aiConf(); delete c.key; aiSave(c); $('#aiKey').value = ''; aiSyncForm(); aiSetMsg('Key removed'); };
  // keys pressed in the panel are for the panel, not for the canvas behind it
  $('#chatPanel').addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) { e.stopPropagation(); if (CHAT.view === 'settings') { CHAT.view = 'talk'; chatRender(); } else toggleChat(false); return; } if (!(e.metaKey || e.ctrlKey)) e.stopPropagation(); });
}

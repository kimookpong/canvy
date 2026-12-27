/* Changes the AI chat makes to a drawing that is already there. The AI writes short commands (listed in ai-prompt.js)
   that point at shapes and arrows by number. editResult() works them out on a copy of the canvas, so the person sees the
   outcome first; chat.js puts that copy on the canvas when they agree. Everything the commands do not name keeps its
   place, colour and size. Running the same commands again changes nothing: new shapes get ids that come from the reply. */
'use strict';

const EDIT_VERB = /^(rename|label|shape|type|colou?r|add|insert|connect|delete|remove|tidy)\b/i;
const EDIT_COLOR = { none: 'none', white: 'none', blue: 'blue', green: 'green', purple: 'lilac', violet: 'lilac', lilac: 'lilac', peach: 'peach', orange: 'peach', red: 'peach', pink: 'peach', yellow: 'butter', butter: 'butter' };
const isEdit = (lang, code) => lang === 'edit' || (/^(canvy|text|)$/.test(lang) && EDIT_VERB.test(code) && !/^\w+ ?(->|-\(|--)/.test(code));

// refs[n - 1] is the element id behind number n. Returns { els, bad: lines not understood, locked: lines skipped } or null.
function editResult(code, refs, key) {
  const dir0 = props.dir; let bad = 0, locked = 0;
  try { const out = dryRun(() => { [bad, locked] = editRun(code, refs, key); return true; }, els); return out && { els: out, bad, locked }; }
  catch (e) { console.error(e); return null; } finally { props.dir = dir0; }
}
function editRun(code, refs, key) {
  const fresh = new Map(), LR = editDir() === 'LR'; let bad = 0, locked = 0; // fresh: name in the commands -> new shape, not on the canvas until it has a place
  const clean = s => s.trim().replace(/\s*\((?:none|blue|green|purple|peach|yellow|locked|in frame \[\d+\]|, )+\)$/, '').replace(/^["'“”‘’`](.*)["'“”‘’`]$/, '$1').replace(/\\n/g, '\n').slice(0, 300);
  const idOf = t => key + '_' + t.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24), hash = s => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 99991;
  // a number or a made-up name; models often copy the label after it: "[2] Cart"
  const find = t => { t = t.trim().split(/\s+/)[0].replace(/^[[(#]+|[\])]+$/g, ''); const f = fresh.get(t.toLowerCase()); if (f) return f; return /^\d+$/.test(t) ? byId(refs[t - 1]) : byId(idOf(t)); };
  const free = e => { if (e && e.locked) { locked++; return false; } return true; };
  const kindOf = t => { t = t.trim().toLowerCase(); return Object.hasOwn(PREFIX, t) ? PREFIX[t] : KINDS.some(k => k[0] === t) ? [t, null] : null; };
  const lines = code.split('\n').map(l => l.trim().replace(/^[-*•]\s+|^\d+\.\s+/, '')).filter(l => l && !/^(#|\/\/)/.test(l));
  const cmds = lines.map(l => { const m = l.match(EDIT_VERB); return m ? [m[1].toLowerCase(), l.slice(m[0].length).replace(/^\s*:?\s*/, '').trim()] : null; });
  bad += cmds.filter(c => !c).length;
  const join = (a, b, label, op) => {
    const old = els.find(x => x.type === 'arrow' && x.start === a.id && x.end === b.id);
    if (old) { if (label) old.label = label; return; }
    const id = idOf('a-' + a.id.slice(-10) + '-' + b.id.slice(-10)), el = makeArrow(center(a), center(b), { id, start: a.id, end: b.id, label: label || '', stroke: 'ink', sw: 2, seed: hash(id), ends: op === '--' ? 'none' : op === '<->' ? 'both' : 'end' });
    if (op === '..>') el.dash = true; els.push(el);
  };
  // new shapes first, so that other lines can name them in any order
  for (const c of cmds) if (c && c[0] === 'add') {
    const m = c[1].match(/^(\S+?)\s*:\s*(.+)$/), name = m && m[1].replace(/^\[|\]$/g, ''); if (!m || /^\d+$/.test(name) || !idOf(name)) { bad++; continue; }
    if (byId(idOf(name))) continue; // already added by this reply
    const p = m[2].match(/^([A-Za-z]+)\s*:\s*(.+)$/), q = m[2].match(/^\{(.+)\}$/), k = p && kindOf(p[1]), [type, fill] = k || (q ? PREFIX.decision : ['rect', null]), label = clean(k ? p[2] : q ? q[1] : m[2]);
    const [w, h] = nodeSize({ shape: type, label }), id = idOf(name); fresh.set(name.toLowerCase(), makeShape(type, 0, 0, w, h, { id, label, fill: fill || 'blue', fs: 'm', sw: 2, stroke: 'ink', seed: hash(id) }));
  }
  for (const c of cmds) {
    if (!c || c[0] === 'add') continue; const [verb, rest] = c;
    if (verb === 'tidy') { const d = /down|TB|vertical/i.test(rest) ? 'TB' : /right|LR|horizontal/i.test(rest) ? 'LR' : null; c.tidy = d || (LR ? 'LR' : 'TB'); continue; }
    if (verb === 'delete' || verb === 'remove') {
      for (const t of rest.split(/^[\d\s,#[\]]+$/.test(rest) ? /[\s,]+/ : ',').map(x => x.trim().split(/\s+/)[0]).filter(Boolean)) { const e = find(t); if (!e) { if (!/^\[?#?\d+\]?$/.test(t)) bad++; continue; } if (free(e)) setEls(els.filter(x => x !== e && !(x.type === 'arrow' && !SHAPES_KEEP(e) && (x.start === e.id || x.end === e.id)))); }
      continue;
    }
    if (verb === 'insert') { // a new shape in the middle of an arrow
      const m = rest.match(/^(\S+)\s+(?:on|into|in)\s+(?:arrow\s+)?(\S+)$/i), n = m && find(m[1]), a = m && find(m[2]);
      if (!n || !a || a.type !== 'arrow' || !SHAPES.has(n.type)) { bad++; continue; } if (a.end === n.id || a.start === n.id || !free(a)) continue;
      const to = byId(a.end); if (!byId(a.start) || !to) { bad++; continue; } a.end = n.id; delete a.bend; join(n, to, '', a.ends === 'none' ? '--' : '->'); continue;
    }
    if (verb === 'connect') {
      const label = rest.match(/^([^:]*?)\s*:\s*(.*)$/), path = (label ? label[1] : rest).split(/\s*(-\(.+?\)->|<-+>|-+>|→|=>|\.\.+>|--+)\s*/); let ok = path.length > 2;
      for (let i = 0; ok && i + 2 < path.length; i += 2) { const a = find(path[i]), b = find(path[i + 2]), op = path[i + 1], own = op.match(/^-\((.+)\)->$/);
        if (!a || !b || a.type === 'arrow' || b.type === 'arrow') { ok = false; break; } join(a, b, own ? clean(own[1]) : label ? clean(label[2]) : '', /^<-/.test(op) ? '<->' : /^\.\./.test(op) ? '..>' : /^--+$/.test(op) ? '--' : '->'); }
      if (!ok) bad++; continue;
    }
    const m = rest.match(/^(\[\d+\])\s+[^:]+:\s*(.+)$/) || rest.match(/^(\S+?)\s*(?::|=|\s(?:to|as)\s|->|→|\s)\s*(.*)$/i), e = m && find(m[1]); if (!e) { bad++; continue; } if (!free(e)) continue;
    let v = clean(m[2]);
    if (verb === 'rename' || verb === 'label') {
      if (e.type === 'table' || e.type === 'image' || e.type === 'draw') { bad++; continue; }
      const p = v.match(/^([a-z]+):\s*(.+)$/i); if (p && kindOf(p[1]) && !/^[a-z]+:/i.test(e.label || '')) v = p[2]; // "box: Cart" copied from the list
      if (!v && e.type !== 'arrow') { bad++; continue; } if (e.label !== v) { e.label = v; if (e.type !== 'arrow' && e.type !== 'frame') fitText(e); }
    } else if (verb === 'shape' || verb === 'type') {
      const k = kindOf(v); if (!k || !SHAPES.has(e.type)) { bad++; continue; } if (e.type === k[0]) continue;
      const [cx, cy] = center(e); if (e.type === 'person' && k[0] !== 'person') e.fill = k[1] || 'blue'; if (k[0] === 'person') e.fill = 'none'; e.type = k[0]; delete e.icon; [e.w, e.h] = nodeSize({ shape: e.type, label: e.label || ' ' }); e.x = cx - e.w / 2; e.y = cy - e.h / 2; fitText(e);
    } else { const c = v.toLowerCase(), f = Object.hasOwn(EDIT_COLOR, c) && EDIT_COLOR[c]; if (!f || e.type === 'arrow') { bad++; continue; } e.fill = f; }
  }
  editPlace([...fresh.values()], LR);
  // arrows whose shape was deleted further down
  setEls(els.filter(a => a.type !== 'arrow' || ((!a.start || byId(a.start)) && (!a.end || byId(a.end)))));
  const t = cmds.find(c => c && c.tidy); if (t) { if (els.some(e => e.locked && SHAPES.has(e.type))) locked++; else { props.dir = t.tidy; tidy(false); } }
  return [bad, locked];
}
const SHAPES_KEEP = e => e.type === 'arrow' || e.type === 'frame'; // deleting these leaves other arrows alone
// which way the drawing runs: the way most of its arrows point
function editDir() { let x = 0, y = 0; for (const a of els) if (a.type === 'arrow') { const s = byId(a.start), e = byId(a.end); if (s && e && s !== e) { const p = center(s), q = center(e); if (Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1])) x++; else y++; } } return x === y ? props.dir : x > y ? 'LR' : 'TB'; }
// finds a place for each new shape next to what it is connected to, and makes room when it goes between two shapes
function editPlace(list, LR) {
  const gap = LR ? 100 : 80, near = e => LR ? e.x : e.y, size = e => LR ? e.w : e.h, far = e => near(e) + size(e), mid = e => center(e)[LR ? 1 : 0], ends = (id, side) => els.filter(a => a.type === 'arrow' && a[side === 'in' ? 'end' : 'start'] === id).map(a => byId(a[side === 'in' ? 'start' : 'end'])).filter(e => e && e.id !== id);
  const shift = (from, d) => { const k = LR ? 0 : 1; for (const e of els) {
    if (e.type === 'arrow') { if (e.bend && e.bend[k] >= from) e.bend = e.bend.map((v, i) => i === k ? v + d : v); e.points = e.points.map((p, i) => !e[i ? 'end' : 'start'] && p[k] >= from ? p.map((v, j) => j === k ? v + d : v) : p); }
    else if (e.type === 'draw') { if (Math.min(...e.points.map(p => p[k])) >= from) e.points = e.points.map(p => p.map((v, j) => j === k ? v + d : v)); }
    else if (e.locked) continue; else if (near(e) >= from - 1) { if (LR) e.x += d; else e.y += d; } else if (e.type === 'frame' && far(e) > from) { if (LR) e.w += d; else e.h += d; } } };
  while (list.length) {
    const i = Math.max(0, list.findIndex(n => ends(n.id, 'in').length) >= 0 ? list.findIndex(n => ends(n.id, 'in').length) : list.findIndex(n => ends(n.id, 'out').length)), n = list.splice(i, 1)[0], P = ends(n.id, 'in'), Q = ends(n.id, 'out'), all = [...P, ...Q]; let m, c;
    if (all.length) {
      c = all.reduce((s, e) => s + mid(e), 0) / all.length - (LR ? n.h : n.w) / 2;
      const a = P.length ? Math.max(...P.map(far)) : null, ahead = Q.filter(e => a === null || near(e) >= a), b = ahead.length ? Math.min(...ahead.map(near)) : null;
      if (a !== null && b !== null) { const lack = size(n) + gap * 2 - (b - a); if (lack > 0) shift(b, lack); m = a + (Math.max(b - a, size(n) + gap * 2) - size(n)) / 2; c = ([...P, ...ahead].reduce((s, e) => s + mid(e), 0)) / (P.length + ahead.length) - (LR ? n.h : n.w) / 2; }
      else m = a !== null ? a + gap : b - gap - size(n);
    } else { const u = unionBox(els.filter(e => e.type !== 'arrow')); m = u ? (LR ? u.x : u.y + u.h + gap) : 0; c = u ? (LR ? u.y + u.h + gap : u.x) : 0; }
    let guard = 0; const at = () => { n.x = LR ? m : c; n.y = LR ? c : m; }; at(); while (overlaps(rectOf(n), 24) && guard++ < 60) { c += LR ? n.h * .5 + 20 : n.w * .5 + 20; at(); }
    els.push(n);
  }
}
// what is different, in words: [['+', 'Pay'], ['~', 'Cart → Basket'], ['-', 'Old step']]
function editDiff(a, b) {
  const A = new Map(a.map(e => [e.id, e])), B = new Map(b.map(e => [e.id, e])), text = s => String(s || '').replace(/\s+/g, ' ').trim(), name = (e, M) => { if (e.type !== 'arrow') return text(e.label) || '□'; const end = id => M.has(id) ? text(M.get(id).label) || '□' : '·'; return end(e.start) + (e.label ? ` –${text(e.label)}→ ` : ' → ') + end(e.end); };
  const add = [], ch = [], del = [];
  for (const e of [...b].sort((p, q) => (p.type === 'arrow') - (q.type === 'arrow'))) { const o = A.get(e.id); if (!o) add.push(['+', name(e, B)]); else if (e.type === 'arrow' ? o.label !== e.label || o.start !== e.start || o.end !== e.end : o.label !== e.label) ch.push(['~', `${name(o, A)}  ⇒  ${name(e, B)}`]); else if (o.type !== e.type || o.fill !== e.fill) ch.push(['~', name(e, B)]); }
  for (const e of a) if (!B.has(e.id)) del.push(['-', name(e, A)]);
  return [...add, ...ch, ...del];
}

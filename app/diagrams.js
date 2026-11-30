/* Canvy: more diagram types, typed or pasted like flowcharts (Mermaid-compatible headers).
   sequenceDiagram · stateDiagram · mindmap · erDiagram · classDiagram · timeline · gantt · kanban · quadrantChart
   Loaded before the editor script; everything here runs only when the editor calls it, so editor helpers
   (makeShape, makeArrow, makeTable, fitText, measure, layered, nodeSize, center, unionBox …) are in scope by then. */
'use strict';

const DIAGRAM_TYPES = [
  { re: /^(sequenceDiagram|sequence)$/i, name: 'Sequence', build: s => buildSequence(s) },
  { re: /^(mindmap|mind ?map)$/i, name: 'Mind map', build: s => buildMindmap(s) },
  { re: /^(erDiagram|er)$/i, name: 'ER diagram', build: s => buildEr(s) },
  { re: /^(classDiagram(-v2)?|class)$/i, name: 'Class diagram', build: s => buildClass(s) },
  { re: /^timeline$/i, name: 'Timeline', build: s => buildTimeline(s) },
  { re: /^gantt$/i, name: 'Gantt chart', build: s => buildGantt(s) },
  { re: /^kanban$/i, name: 'Kanban board', build: s => buildKanban(s) },
  { re: /^(quadrantChart|quadrant)$/i, name: 'Quadrant chart', build: s => buildQuadrant(s) }
];
// first meaningful line of a source (skips blank lines, %% comments and Mermaid --- front matter ---)
function diagramHeader(src) {
  const L = String(src).split('\n'); let i = 0;
  while (i < L.length && (!L[i].trim() || /^\s*%%/.test(L[i]))) i++;
  if (L[i] && L[i].trim() === '---') { i++; while (i < L.length && L[i].trim() !== '---') i++; i++; while (i < L.length && (!L[i].trim() || /^\s*%%/.test(L[i]))) i++; }
  return { head: (L[i] || '').trim(), rest: L.slice(i + 1) };
}
function diagramKind(src) {
  const { head } = diagramHeader(src); if (!head) return null;
  if (/^stateDiagram(-v2)?\b|^state$/i.test(head)) return { name: 'State diagram', state: true };
  const word = head.split(/\s+/)[0];
  return DIAGRAM_TYPES.find(t => t.re.test(word) || t.re.test(head)) || null;
}
// body lines without comments; keeps indentation
const bodyLines = src => diagramHeader(src).rest.map(l => l.replace(/\s+%%.*$/, '').replace(/\t/g, '  ')).filter(l => l.trim() && !/^\s*%%/.test(l));
const indentOf = l => l.match(/^\s*/)[0].length;
const dgUnq = s => String(s || '').trim().replace(/^["'`]|["'`]$/g, '').replace(/<br\s*\/?>/gi, '\n').trim();
const DG_CYC = ['blue', 'butter', 'peach', 'lilac', 'green'];
function dgSized(type, label, extra) {
  const [w, h] = nodeSize({ shape: type, label });
  return makeShape(type, 0, 0, w, h, Object.assign({ label, fs: 'm', sw: 2, stroke: 'ink', fill: 'blue' }, extra || {}));
}
const dgText = (x, y, label, fs, bold, extra) => { const t = makeShape('text', x, y, 10, 10, Object.assign({ label, fs: fs || 'm', bold: !!bold, stroke: 'ink' }, extra || {})); fitText(t); return t; };
const dgLink = (a, b, extra) => makeArrow(center(a), center(b), Object.assign({ start: a.id, end: b.id, stroke: 'ink', sw: 2, label: '', ends: 'end' }, extra || {}));
const dgLine = (p1, p2, extra) => makeArrow(p1, p2, Object.assign({ stroke: 'ink', sw: 1, ends: 'none', label: '' }, extra || {}));

/* Called by applyCommand. Returns null when src is not one of these types, else a list of new elements. */
function specialDiagram(src) {
  const k = diagramKind(src); if (!k || k.state) return null;
  const out = k.build(src) || [];
  out.kindName = k.name; return out;
}

/* ---------------- state diagram: becomes nodes + edges for the normal layered layout ---------------- */
function parseState(src) {
  const nodes = new Map(), edges = [], alias = new Map(); let dir = null, starts = 0, ends = 0;
  const node = (raw, side) => {
    let id = raw.trim().replace(/^\[\*\]$/, '[*]'); if (!id) return null;
    if (id === '[*]') { const key = side === 'from' ? '__start' + (starts ? starts : '') : '__end' + (ends ? ends : '');
      if (!nodes.has(key)) nodes.set(key, { key, label: side === 'from' ? 'Start' : 'End', shape: 'pill', explicit: true, fill: side === 'from' ? 'green' : 'peach' });
      return nodes.get(key); }
    const label = alias.get(id) || id;
    if (!nodes.has(id)) nodes.set(id, { key: id, label, shape: /^<<choice>>$/.test(label) ? 'diamond' : 'rect', explicit: false, fill: null });
    return nodes.get(id);
  };
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if ((m = l.match(/^direction\s+(LR|RL|TB|TD|BT)/i))) { dir = /LR|RL/i.test(m[1]) ? 'LR' : 'TB'; continue; }
    if ((m = l.match(/^state\s+"([^"]+)"\s+as\s+(\S+)/i))) { alias.set(m[2], m[1]); const n = nodes.get(m[2]); if (n) n.label = m[1]; continue; }
    if ((m = l.match(/^state\s+(\S+)\s+<<(choice|fork|join)>>/i))) { const n = node(m[1]); n.shape = m[2].toLowerCase() === 'choice' ? 'diamond' : 'pill'; n.fill = m[2].toLowerCase() === 'choice' ? 'butter' : 'lilac'; if (m[2].toLowerCase() !== 'choice') n.label = ' '; n.explicit = true; continue; }
    if (/^(state\s+\S+\s*\{|\}|note\b|end note|classDef|class\s|style\s|--$)/i.test(l)) continue;
    if ((m = l.match(/^(\S+)\s*-->\s*(\S+?)\s*(?::\s*(.+))?$/))) {
      const a = node(m[1], 'from'), b = node(m[2], 'to'); if (!a || !b) continue;
      edges.push({ from: a.key, to: b.key, ends: 'end', label: m[3] ? m[3].trim() : undefined });
      continue;
    }
    if ((m = l.match(/^(\S+)\s*:\s*(.+)$/))) { const n = node(m[1]); n.label = (alias.get(m[1]) || m[1]) + '\n' + m[2].trim(); continue; }
    if (/^[\w฀-๿.-]+$/.test(l)) node(l);
  }
  // edges that loop back (Review -> Draft) are left out of the ranking so the main path reads top to bottom
  const out = new Map([...nodes.keys()].map(k => [k, []])); for (const e of edges) out.get(e.from).push(e);
  const state = new Map(), visit = k => { state.set(k, 1); for (const e of out.get(k)) { const s = state.get(e.to); if (s === 1) e.back = true; else if (!s) visit(e.to); } state.set(k, 2); };
  for (const k of [...nodes.keys()].sort((a, b) => (b.startsWith('__start') ? 1 : 0) - (a.startsWith('__start') ? 1 : 0))) if (!state.get(k)) visit(k);
  return { nodes: [...nodes.values()], edges, headings: [], dir: dir || 'TB' };
}

/* ---------------- sequence ---------------- */
function buildSequence(src) {
  const parts = new Map(), order = [], out = [], msgs = [], blocks = [], stack = [];
  let auto = false, n = 0, title = '';
  const part = (id, label, actor) => { id = id.trim(); if (!parts.has(id)) { parts.set(id, { id, label: label || id, actor: !!actor }); order.push(id); } else if (label) { parts.get(id).label = label; parts.get(id).actor = parts.get(id).actor || !!actor; } return parts.get(id); };
  const ARROW = /^(.+?)\s*(<<-->>|<<->>|-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-]?)\s*(.+?)\s*:\s*(.*)$/;
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if ((m = l.match(/^title\s*:?\s*(.+)$/i))) { title = m[1]; continue; }
    if (/^autonumber\b/i.test(l)) { auto = true; continue; }
    if ((m = l.match(/^(participant|actor)\s+(.+?)(?:\s+as\s+(.+))?$/i))) { part(m[2], m[3] ? dgUnq(m[3]) : dgUnq(m[2]), m[1].toLowerCase() === 'actor'); continue; }
    if (/^(activate|deactivate|create|destroy|box|links?|properties|details)\b/i.test(l)) continue;
    if ((m = l.match(/^note\s+(left of|right of|over)\s+([^:]+):\s*(.+)$/i))) { const who = m[2].split(',').map(s => part(s).id); msgs.push({ note: dgUnq(m[3]), where: m[1].toLowerCase(), who }); continue; }
    if ((m = l.match(/^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/i))) { msgs.push({ open: m[1].toLowerCase(), label: m[1].toLowerCase() === 'rect' ? '' : m[2].trim() }); continue; }
    if ((m = l.match(/^(else|and|option)\b\s*(.*)$/i))) { msgs.push({ divider: m[2].trim() || m[1] }); continue; }
    if (/^end$/i.test(l)) { msgs.push({ close: true }); continue; }
    if ((m = l.match(ARROW))) {
      const from = part(m[1].replace(/[+-]$/, '')), to = part(m[4].replace(/^[+-]/, '')), op = m[2];
      msgs.push({ from: from.id, to: to.id, label: dgUnq(m[5]), dash: op.startsWith('--') || op.startsWith('<<--'), ends: /^<</.test(op) ? 'both' : (op === '->' || op === '-->') ? 'none' : 'end' });
    }
  }
  if (!order.length) return [];
  // columns
  const xs = new Map(); let x = 0; const top = 0, PH = 56;
  for (const id of order) {
    const p = parts.get(id), w = p.actor ? 60 : Math.max(130, Math.ceil(measure(p.label, FS.m, true).w) + 40);
    const el = p.actor ? makeShape('person', 0, top, 60, 96, { label: p.label, fill: 'none', fs: 'm', sw: 2, stroke: 'ink' })
      : makeShape('rect', 0, top, w, PH, { label: p.label, fill: DG_CYC[order.indexOf(id) % DG_CYC.length], fs: 'm', sw: 2, stroke: 'ink', bold: true });
    const gap = Math.max(170, p.actor ? Math.ceil(measure(p.label, FS.m).w) + 60 : w + 50);
    const cx = x + gap / 2; el.x = cx - el.w / 2; if (!p.actor) fitText(el);
    xs.set(id, cx); p.el = el; x += gap;
  }
  // widen columns so message labels fit between neighbours
  for (const mm of msgs) if (mm.from && mm.from !== mm.to) {
    const a = order.indexOf(mm.from), b = order.indexOf(mm.to), lo = Math.min(a, b), hi = Math.max(a, b);
    const need = measure(mm.label || ' ', FS.s).w + 40, have = xs.get(order[hi]) - xs.get(order[lo]);
    if (need > have) { const add = (need - have) / (hi - lo); for (let i = lo + 1; i < order.length; i++) { const id = order[i]; xs.set(id, xs.get(id) + add * Math.min(i - lo, hi - lo)); const p = parts.get(id); p.el.x = xs.get(id) - p.el.w / 2; } }
  }
  const head = Math.max(...order.map(id => { const e = parts.get(id).el; return e.y + e.h + (e.type === 'person' ? 30 : 0); }));
  let y = head + 50; const minX = Math.min(...order.map(id => parts.get(id).el.x)), maxX = Math.max(...order.map(id => parts.get(id).el.x + parts.get(id).el.w));
  for (const mm of msgs) {
    if (mm.open) { stack.push({ kind: mm.open, label: mm.label, y0: y - 6, dividers: [] }); y += 34; continue; }
    if (mm.divider !== undefined) { const b = stack[stack.length - 1]; if (b) { b.dividers.push({ y: y - 4, label: mm.divider }); y += 34; } continue; }
    if (mm.close) { const b = stack.pop(); if (b) { blocks.push({ ...b, y1: y + 2, depth: stack.length }); y += 22; } continue; }
    if (mm.note) {
      const xsN = mm.who.map(id => xs.get(id)), lab = mm.note, w = Math.max(120, Math.ceil(measure(lab, FS.s).w) + 30);
      const s = makeShape('sticky', 0, y, w, 40, { label: lab, fill: 'butter', fs: 's', sw: 1, stroke: 'ink' }); fitText(s); s.h = Math.max(44, s.h);
      if (mm.where === 'over') { const lo = Math.min(...xsN), hi = Math.max(...xsN); s.w = Math.max(s.w, hi - lo + 80); s.x = (lo + hi) / 2 - s.w / 2; }
      else if (mm.where === 'right of') s.x = xsN[0] + 18; else s.x = xsN[0] - 18 - s.w;
      out.push(s); y += s.h + 24; continue;
    }
    const label = (auto ? (++n) + '. ' : '') + (mm.label || '');
    const x1 = xs.get(mm.from), x2 = xs.get(mm.to);
    if (mm.from === mm.to) { out.push(makeArrow([x1 + 2, y], [x1 + 2, y + 30], { stroke: 'ink', sw: 2, ends: 'end', label, bend: [x1 + 70, y + 15], dash: !!mm.dash })); y += 66; continue; }
    const dir = x2 > x1 ? 1 : -1;
    const a = makeArrow([x1 + dir * 4, y], [x2 - dir * 4, y], { stroke: 'ink', sw: 2, ends: mm.ends, label, fs: 's' });
    if (mm.dash) a.dash = true; out.push(a); y += label ? 58 : 44;
  }
  const bottom = y + 10;
  const life = order.map(id => { const p = parts.get(id), e = p.el; return dgLine([xs.get(id), e.y + e.h + (e.type === 'person' ? 40 : 4)], [xs.get(id), bottom], { dash: true }); });
  const frames = blocks.map(b => {
    const inset = 16 * b.depth, f = makeShape('frame', minX - 30 + inset, b.y0, maxX - minX + 60 - 2 * inset, b.y1 - b.y0, { label: b.kind + (b.label ? ': ' + b.label : '') });
    const extra = b.dividers.flatMap(d => [dgLine([f.x, d.y], [f.x + f.w, d.y], { dash: true }), dgText(f.x + 10, d.y + 4, '[' + d.label + ']', 's', false)]);
    return [f, ...extra];
  }).flat();
  const res = [...frames, ...life, ...order.map(id => parts.get(id).el), ...out];
  if (title) res.unshift(dgText(minX, Math.min(...order.map(id => parts.get(id).el.y)) - 70, title, 'l', true));
  return res;
}

/* ---------------- mind map ---------------- */
function mindLabel(t) {
  t = t.replace(/::icon\([^)]*\)/g, '').replace(/^[-*+]\s+/, '').trim(); let m, shape = null;
  const wrap = [[/^[\w-]*\(\((.+)\)\)$/, 'ellipse'], [/^[\w-]*\)\)(.+)\(\($/, 'cloud'], [/^[\w-]*\)(.+)\($/, 'cloud'], [/^[\w-]*\{\{(.+)\}\}$/, 'hexagon'], [/^[\w-]*\[(.+)\]$/, 'rect'], [/^[\w-]*\((.+)\)$/, 'pill']];
  for (const [re, sh] of wrap) if ((m = t.match(re))) { t = m[1]; shape = sh; break; }
  return { label: dgUnq(t), shape };
}
function buildMindmap(src) {
  const lines = bodyLines(src).filter(l => !/^\s*(::icon|:::)/.test(l)); if (!lines.length) return [];
  const root = { ...mindLabel(lines[0]), kids: [], ind: indentOf(lines[0]) }, st = [root];
  for (const l of lines.slice(1)) {
    const ind = indentOf(l), n = { ...mindLabel(l), kids: [], ind };
    while (st.length > 1 && st[st.length - 1].ind >= ind) st.pop();
    st[st.length - 1].kids.push(n); st.push(n);
  }
  if (root.ind >= 0 && lines.slice(1).every(l => indentOf(l) <= root.ind) && lines.length > 1) { // flat list: first line is the root
    root.kids = lines.slice(1).map(l => ({ ...mindLabel(l), kids: [] }));
  }
  const out = [];
  const mk = (n, depth, color) => {
    const shape = n.shape || (depth === 0 ? 'ellipse' : depth === 1 ? 'pill' : 'rect');
    const el = dgSized(shape, n.label, { fill: depth === 0 ? 'peach' : depth === 1 ? color : 'none', bold: depth < 2, fs: depth === 0 ? 'l' : 'm', sw: depth > 1 ? 1 : 2 });
    if (depth === 0) { el.w += 30; el.h += 16; fitText(el); }
    n.el = el; out.push(el); n.kids.forEach(k => mk(k, depth + 1, depth === 0 ? DG_CYC[n.kids.indexOf(k) % DG_CYC.length] : color));
  };
  mk(root, 0, 'blue');
  const GAPX = 70, GAPY = 18;
  const span = n => n.kids.length ? Math.max(n.el.h, n.kids.reduce((s, k) => s + span(k), 0) + GAPY * (n.kids.length - 1)) : n.el.h;
  const place = (n, x, yTop, side) => { // x = edge nearest the parent
    const sp = span(n); n.el.y = yTop + sp / 2 - n.el.h / 2; n.el.x = side > 0 ? x : x - n.el.w;
    let y = yTop + (sp - (n.kids.reduce((s, k) => s + span(k), 0) + GAPY * Math.max(0, n.kids.length - 1))) / 2;
    const nx = side > 0 ? n.el.x + n.el.w + GAPX : n.el.x - GAPX;
    for (const k of n.kids) { place(k, nx, y, side); y += span(k) + GAPY; }
  };
  const r = root.el; r.x = -r.w / 2; r.y = -r.h / 2;
  const right = root.kids.slice(0, Math.ceil(root.kids.length / 2)), left = root.kids.slice(Math.ceil(root.kids.length / 2));
  for (const [side, group] of [[1, right], [-1, left]]) {
    const total = group.reduce((s, k) => s + span(k), 0) + GAPY * Math.max(0, group.length - 1); let y = -total / 2;
    for (const k of group) { place(k, side > 0 ? r.x + r.w + GAPX + 20 : r.x - GAPX - 20, y, side); y += span(k) + GAPY; }
  }
  const lines2 = [];
  const conn = n => n.kids.forEach(k => { lines2.push(dgLink(n.el, k.el, { ends: 'none', sw: n === root ? 3 : 2 })); conn(k); });
  conn(root);
  return [...lines2, ...out];
}

/* ---------------- ER diagram ---------------- */
function buildEr(src) {
  const ents = new Map(), rels = [], order = [];
  const ent = (name, alias) => { if (!ents.has(name)) { ents.set(name, { name, label: alias || name, attrs: [] }); order.push(name); } return ents.get(name); };
  let cur = null;
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if (cur) { if (l === '}') { cur = null; continue; } if ((m = l.match(/^(\S+)\s+(\S+)(?:\s+((?:PK|FK|UK)(?:\s*,\s*(?:PK|FK|UK))*))?(?:\s+"([^"]*)")?/))) cur.attrs.push({ type: m[1], name: m[2], key: (m[3] || '').replace(/\s/g, '') }); continue; }
    if ((m = l.match(/^([\w฀-๿-]+)(?:\["([^"]+)"\])?\s*\{$/))) { cur = ent(m[1], m[2]); continue; }
    if ((m = l.match(/^([\w฀-๿-]+)\s+([|}][|o]|[|}]o|o[|{]|\|\||\}\|)(--|\.\.)([|o][|{]|[|{][|o]|o\{|\|\{)\s+([\w฀-๿-]+)\s*:\s*(.+)$/))) {
      ent(m[1]); ent(m[5]); rels.push({ a: m[1], b: m[5], left: m[2], right: m[4], dash: m[3] === '..', label: dgUnq(m[6]) }); continue;
    }
    if ((m = l.match(/^([\w฀-๿-]+)$/))) ent(m[1]);
  }
  if (!order.length) return [];
  for (const e of ents.values()) {
    const rows = e.attrs.length ? [[e.label, ''], ...e.attrs.map(a => [a.name + (a.key ? '  ' + a.key : ''), a.type])] : [[e.label]];
    e.el = makeTable(rows, [0, 0]); e.el.fill = 'blue'; e.el.sw = 2;
  }
  const edges = rels.map(r => [r.a, r.b]);
  const { pos } = layered(order, k => [ents.get(k).el.w, ents.get(k).el.h], k => rels.filter(r => r.b === k && r.a !== k).map(r => r.a), 'TB', [0, 0], edges);
  for (const [k, q] of pos) { const e = ents.get(k).el; e.x = q.x; e.y = q.y; }
  // tables are wider than boxes: spread the columns a little more
  const arrows = rels.map(r => {
    const manyL = r.left.includes('}'), manyR = r.right.includes('{');
    let a = ents.get(r.a).el, b = ents.get(r.b).el, ends = manyR ? 'crow' : 'none';
    if (manyL && !manyR) { [a, b] = [b, a]; ends = 'crow'; }
    const ar = dgLink(a, b, { ends, label: r.label }); if (r.dash) ar.dash = true; return ar;
  });
  return [...order.map(k => ents.get(k).el), ...arrows];
}

/* ---------------- class diagram ---------------- */
function buildClass(src) {
  const cls = new Map(), order = [], rels = []; let cur = null;
  const clean = s => String(s).replace(/~([^~]+)~/g, '<$1>').trim();
  const C = name => { name = name.trim(); if (!cls.has(name)) { cls.set(name, { name, members: [], tag: '' }); order.push(name); } return cls.get(name); };
  const REL = /^([\w฀-๿~.]+)\s*(?:"([^"]*)"\s*)?(<\|--|--\|>|\*--|--\*|o--|--o|<--|-->|<\.\.|\.\.>|<\|\.\.|\.\.\|>|--|\.\.)\s*(?:"([^"]*)"\s*)?([\w฀-๿~.]+)\s*(?::\s*(.+))?$/;
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if (cur) { if (l === '}') { cur = null; continue; } if ((m = l.match(/^<<(.+)>>$/))) cur.tag = m[1]; else cur.members.push(clean(l)); continue; }
    if ((m = l.match(/^class\s+([\w฀-๿~.]+)(?:\["([^"]+)"\])?\s*(\{)?\s*(\})?$/))) { const c = C(m[1]); if (m[2]) c.label = m[2]; if (m[3] && !m[4]) cur = c; continue; }
    if ((m = l.match(/^<<(.+)>>\s+([\w฀-๿~.]+)$/))) { C(m[2]).tag = m[1]; continue; }
    if (/^(direction|note|classDef|cssClass|callback|click|link|style)\b/i.test(l)) continue;
    if ((m = l.match(REL))) { C(m[1]); C(m[5]); rels.push({ a: m[1], b: m[5], op: m[3], la: m[2], lb: m[4], label: m[6] ? m[6].trim() : '' }); continue; }
    if ((m = l.match(/^([\w฀-๿~.]+)\s*:\s*(.+)$/))) { C(m[1]).members.push(clean(m[2])); continue; }
  }
  if (!order.length) return [];
  for (const c of cls.values()) {
    const title = (c.tag ? '«' + c.tag + '» ' : '') + clean(c.label || c.name), body = c.members.length ? c.members : ['—'];
    const w = Math.max(200, Math.ceil(Math.max(measure(title, FS.m, true).w, ...body.map(b => measure(b, FS.m - 4).w))) + 44);
    c.el = makeShape('card', 0, 0, w, 90, { label: title + '\n' + body.join('\n'), fill: c.tag ? 'lilac' : 'blue', fs: 'm', sw: 2, stroke: 'ink' });
    c.el.h = cardLayout(c.el).h;
  }
  // parent (or whole, or used) above: layout edges point from parent to child
  const R = rels.map(r => {
    const o = r.op; let from = r.a, to = r.b, ends = 'end', dash = /\.\./.test(o), parent = r.a, child = r.b;
    if (o === '<|--' || o === '<|..') { from = r.b; to = r.a; ends = 'tri'; parent = r.a; child = r.b; }
    else if (o === '--|>' || o === '..|>') { from = r.a; to = r.b; ends = 'tri'; parent = r.b; child = r.a; }
    else if (o === '*--' || o === 'o--') { from = r.b; to = r.a; ends = o[0] === '*' ? 'dia' : 'odia'; parent = r.a; child = r.b; }
    else if (o === '--*' || o === '--o') { from = r.a; to = r.b; ends = o[2] === '*' ? 'dia' : 'odia'; parent = r.b; child = r.a; }
    else if (o === '<--' || o === '<..') { from = r.b; to = r.a; parent = r.b; child = r.a; }
    else if (o === '--' || o === '..') ends = 'none';
    const lab = [r.la, r.label, r.lb].filter(Boolean).join('  ');
    return { from, to, ends, dash, parent, child, label: lab };
  });
  const { pos } = layered(order, k => [cls.get(k).el.w, cls.get(k).el.h], k => R.filter(r => r.child === k && r.parent !== k).map(r => r.parent), 'TB', [0, 0], R.map(r => [r.parent, r.child]));
  for (const [k, q] of pos) { const e = cls.get(k).el; e.x = q.x; e.y = q.y; }
  const arrows = R.filter(r => r.from !== r.to).map(r => { const a = dgLink(cls.get(r.from).el, cls.get(r.to).el, { ends: r.ends, label: r.label }); if (r.dash) a.dash = true; return a; });
  return [...order.map(k => cls.get(k).el), ...arrows];
}

/* ---------------- timeline ---------------- */
function buildTimeline(src) {
  let title = '', section = '', sections = []; const periods = [];
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if ((m = l.match(/^title\s+(.+)$/i))) { title = m[1].trim(); continue; }
    if ((m = l.match(/^section\s+(.+)$/i))) { section = m[1].trim(); sections.push(section); continue; }
    if (l.startsWith(':')) { const p = periods[periods.length - 1]; if (p) p.events.push(...l.slice(1).split(/\s+:\s+|\s*:\s*/).map(s => s.trim()).filter(Boolean)); continue; }
    const bits = l.split(/\s+:\s+|\s*:\s*/).map(s => s.trim()).filter(Boolean);
    if (bits.length) periods.push({ label: bits[0], events: bits.slice(1), section });
  }
  if (!periods.length) return [];
  const out = [], W = Math.max(190, ...periods.map(p => Math.min(260, Math.ceil(measure(p.label, FS.m, true).w) + 50))), axisY = 0;
  const colOf = s => sections.length ? DG_CYC[Math.max(0, sections.indexOf(s)) % DG_CYC.length] : null;
  periods.forEach((p, i) => {
    const cx = i * W + W / 2, fill = colOf(p.section) || DG_CYC[i % DG_CYC.length];
    const pill = dgSized('pill', p.label, { fill, bold: true }); pill.x = cx - pill.w / 2; pill.y = axisY - pill.h / 2; p.el = pill; out.push(pill);
    let y = axisY + pill.h / 2 + 34, prev = pill;
    for (const ev of p.events) {
      const c = makeShape('sticky', 0, y, W - 30, 50, { label: ev, fill, fs: 's', sw: 1, stroke: 'ink' }); fitText(c); c.w = Math.max(c.w, W - 30); c.h = Math.max(c.h, 50); c.x = cx - c.w / 2;
      out.push(c); out.push(dgLink(prev, c, { ends: 'none', sw: 1, dash: true })); prev = c; y += c.h + 16;
    }
  });
  const x0 = periods[0].el.x - 50, x1 = periods[periods.length - 1].el.x + periods[periods.length - 1].el.w + 60;
  const axis = dgLine([x0, axisY], [x1, axisY], { ends: 'end', sw: 3 });
  const extras = [];
  if (sections.length) for (const s of sections) { const ps = periods.filter(p => p.section === s); if (!ps.length) continue; extras.push(dgText(ps[0].el.x, axisY - 80, s, 'm', true)); }
  if (title) extras.push(dgText(x0, axisY - (sections.length ? 140 : 100), title, 'l', true));
  return [axis, ...out, ...extras];
}

/* ---------------- gantt ---------------- */
function buildGantt(src) {
  let title = '', section = ''; const tasks = [], byId = new Map(), DAY = 864e5;
  const toDate = s => { const m = String(s).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };
  const dur = s => { const m = String(s).trim().match(/^(\d+(?:\.\d+)?)\s*([dwhm]|days?|weeks?)$/i); if (!m) return null; const u = m[2][0].toLowerCase(); return +m[1] * (u === 'w' ? 7 : u === 'h' ? 1 / 24 : u === 'm' ? 30 : 1) * DAY; };
  let cursor = null;
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if ((m = l.match(/^title\s+(.+)$/i))) { title = m[1].trim(); continue; }
    if (/^(dateFormat|axisFormat|tickInterval|excludes|includes|todayMarker|weekday|inclusiveEndDates|topAxis|displayMode)\b/i.test(l)) continue;
    if ((m = l.match(/^section\s+(.+)$/i))) { section = m[1].trim(); tasks.push({ section }); continue; }
    if (!(m = l.match(/^(.+?)\s*:\s*(.*)$/))) continue;
    const name = m[1].trim(), meta = m[2].split(',').map(s => s.trim()).filter(Boolean), tags = new Set();
    while (meta.length && /^(done|active|crit|milestone)$/i.test(meta[0])) tags.add(meta.shift().toLowerCase());
    let id = null, start = null, end = null;
    if (meta.length >= 3 || (meta.length === 2 && !toDate(meta[0]) && !/^after\s/i.test(meta[0]) && (toDate(meta[1]) || dur(meta[1]) || /^after\s/i.test(meta[1])) && !dur(meta[0]))) id = meta.shift();
    const s0 = meta[0], e0 = meta[1];
    if (meta.length === 1) { start = cursor; end = s0; } else { start = s0; end = e0; }
    let st = null;
    if (start != null && typeof start === 'number') st = start;
    else if (start && (m = String(start).match(/^after\s+(.+)$/i))) st = Math.max(...m[1].split(/\s+/).map(i => byId.get(i)?.end ?? cursor ?? Date.now()));
    else if (start) st = toDate(start);
    if (st == null) st = cursor ?? Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    let en = end && toDate(end) != null ? toDate(end) + (tags.has('milestone') ? 0 : 0) : st + (dur(end || '1d') ?? DAY);
    if (en < st) en = st;
    const t = { name, start: st, end: en, tags, section }; tasks.push(t); if (id) byId.set(id, t); cursor = en;
  }
  const real = tasks.filter(t => t.name);
  if (!real.length) return [];
  const t0 = Math.min(...real.map(t => t.start)), t1 = Math.max(...real.map(t => t.end)), days = Math.max(1, Math.round((t1 - t0) / DAY));
  const dayW = Math.max(6, Math.min(48, 900 / days)), labW = Math.min(320, Math.max(160, ...real.map(t => Math.ceil(measure(t.name, FS.s).w) + 30))), RH = 62;
  const out = [], grid = []; let y = 60;
  const X = t => labW + (t - t0) / DAY * dayW;
  for (const t of tasks) {
    if (!t.name) { out.push(dgText(0, y + 12, t.section, 'm', true)); y += 46; continue; }
    out.push(dgText(8, y + 18, t.name, 's', false));
    if (t.tags.has('milestone')) { const d = makeShape('diamond', X(t.start) - 18, y + 12, 36, 36, { fill: 'peach', sw: 2, stroke: 'ink' }); out.push(d); }
    else {
      const fill = t.tags.has('crit') ? 'peach' : t.tags.has('done') ? 'green' : t.tags.has('active') ? 'blue' : 'lilac';
      const w = Math.max(18, (t.end - t.start) / DAY * dayW), daysN = Math.round((t.end - t.start) / DAY);
      const lab = w > 54 ? (daysN >= 1 ? daysN + 'd' : '') : '';
      out.push(makeShape('rect', X(t.start), y + 6, w, RH - 12, { label: lab, fill, fs: 's', sw: t.tags.has('crit') ? 3 : 2, stroke: 'ink', hatch: t.tags.has('done') || undefined }));
    }
    y += RH;
  }
  // date ticks
  const steps = [1, 2, 7, 14, 30, 61, 91, 182, 365]; const step = steps.find(s => days / s <= 12) || 365;
  const fmt = ms => new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  for (let d = 0; d <= days; d += step) {
    const x = X(t0 + d * DAY); grid.push(dgLine([x, 40], [x, y + 6], { dash: true, sw: 1 })); grid.push(dgText(x - 4, 10, fmt(t0 + d * DAY), 's', false));
  }
  if (title) out.push(dgText(0, -48, title, 'l', true));
  return [...grid, ...out];
}

/* ---------------- kanban ---------------- */
function buildKanban(src) {
  const lines = bodyLines(src); if (!lines.length) return [];
  const base = Math.min(...lines.map(indentOf)), cols = [];
  const lab = t => { t = t.trim().replace(/^[-*+]\s+(\[[ xX]\]\s*)?/, ''); let meta = ''; const mm = t.match(/@\{(.*)\}\s*$/); if (mm) { t = t.slice(0, mm.index).trim(); const a = mm[1].match(/assigned\s*:\s*['"]?([^'",}]+)/), p = mm[1].match(/priority\s*:\s*['"]?([^'",}]+)/); meta = [a && '@' + a[1].trim(), p && p[1].trim()].filter(Boolean).join(' · '); }
    const m = t.match(/^[\w-]*\[(.+)\]$/); return { label: dgUnq(m ? m[1] : t), meta }; };
  for (const l of lines) {
    const t = l.trim();
    if (/^#{1,3}\s+/.test(t)) { cols.push({ ...lab(t.replace(/^#+\s+/, '')), items: [] }); continue; }
    if (indentOf(l) === base && !/^[-*+]\s/.test(t)) cols.push({ ...lab(t.replace(/:$/, '')), items: [] });
    else { if (!cols.length) cols.push({ label: 'To do', items: [] }); cols[cols.length - 1].items.push(lab(t)); }
  }
  const out = [], W = 240, GAP = 30; let x = 0;
  const H = Math.max(260, ...cols.map(c => c.items.reduce((s, it) => s + 22 + Math.max(70, nodeSize({ shape: 'sticky', label: it.label })[1] * .6), 40)));
  cols.forEach((c, i) => {
    const fr = makeShape('frame', x, 0, W, H, { label: c.label + (c.items.length ? '  (' + c.items.length + ')' : '') }); out.push(fr);
    let y = 20;
    for (const it of c.items) {
      const s = makeShape('sticky', x + 16, y, W - 32, 70, { label: it.label + (it.meta ? '\n' + it.meta : ''), fill: DG_CYC[i % DG_CYC.length], fs: 's', sw: 1, stroke: 'ink' }); fitText(s); s.w = W - 32; s.x = x + 16; s.h = Math.max(70, s.h);
      out.push(s); y += s.h + 18;
    }
    fr.h = Math.max(H, y + 10); x += W + GAP;
  });
  const maxH = Math.max(...out.filter(e => e.type === 'frame').map(f => f.h)); out.forEach(e => { if (e.type === 'frame') e.h = maxH; });
  return out;
}

/* ---------------- quadrant chart ---------------- */
function buildQuadrant(src) {
  let title = '', xl = ['', ''], yl = ['', ''], q = ['', '', '', '']; const pts = [];
  for (const raw of bodyLines(src)) {
    const l = raw.trim(); let m;
    if ((m = l.match(/^title\s+(.+)$/i))) title = m[1].trim();
    else if ((m = l.match(/^x-axis\s+(.+?)(?:\s*-->\s*(.+))?$/i))) xl = [dgUnq(m[1]), dgUnq(m[2] || '')];
    else if ((m = l.match(/^y-axis\s+(.+?)(?:\s*-->\s*(.+))?$/i))) yl = [dgUnq(m[1]), dgUnq(m[2] || '')];
    else if ((m = l.match(/^quadrant-([1-4])\s+(.+)$/i))) q[+m[1] - 1] = dgUnq(m[2]);
    else if ((m = l.match(/^(.+?)\s*:\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/))) pts.push({ label: dgUnq(m[1]), x: clamp(+m[2], 0, 1), y: clamp(+m[3], 0, 1) });
  }
  const S0 = 520, half = S0 / 2, out = [];
  // Mermaid numbering: 1 top-right, 2 top-left, 3 bottom-left, 4 bottom-right
  const cells = [[half, 0, 'green', q[0]], [0, 0, 'blue', q[1]], [0, half, 'peach', q[2]], [half, half, 'butter', q[3]]];
  for (const [x, y, fill, label] of cells) {
    out.push(makeShape('rect', x, y, half, half, { label: '', fill, sw: 1, stroke: 'ink' }));
    if (label) out.push(dgText(x + 14, y + 12, label, 's', true));
  }
  out.push(dgLine([0, S0 + 30], [S0, S0 + 30], { ends: 'end', sw: 2 }), dgLine([-30, S0], [-30, 0], { ends: 'end', sw: 2 }));
  if (xl[0]) out.push(dgText(0, S0 + 40, xl[0], 's', false)); if (xl[1]) { const t = dgText(0, S0 + 40, xl[1], 's', false); t.x = S0 - t.w; out.push(t); }
  if (yl[0]) { const t = dgText(0, 0, yl[0], 's', false); t.x = -40 - t.w; t.y = S0 - t.h; out.push(t); }
  if (yl[1]) { const t = dgText(0, 0, yl[1], 's', false); t.x = -40 - t.w; out.push(t); }
  for (const p of pts) {
    const cx = p.x * S0, cy = (1 - p.y) * S0, d = makeShape('ellipse', cx - 9, cy - 9, 18, 18, { label: '', fill: 'lilac', sw: 2, stroke: 'ink' });
    out.push(d, dgText(cx + 14, cy - 12, p.label, 's', false));
  }
  if (title) out.push(dgText(0, -56, title, 'l', true));
  return out;
}

/* templates for the Insert panel / palette, one per type */
const DIAGRAM_SAMPLES = {
  Sequence: 'sequenceDiagram\n  actor U as ผู้ใช้\n  participant W as Web app\n  participant A as API\n  participant D as Database\n  U->>W: กดเข้าสู่ระบบ\n  W->>A: POST /login\n  A->>D: ค้นหาผู้ใช้\n  D-->>A: ข้อมูลผู้ใช้\n  alt รหัสผ่านถูก\n    A-->>W: token\n    W-->>U: เข้าสู่หน้าหลัก\n  else รหัสผ่านผิด\n    A-->>W: 401\n    W-->>U: แจ้งเตือน\n  end',
  'State diagram': 'stateDiagram-v2\n  [*] --> Draft\n  Draft --> Review : submit\n  Review --> Approved : approve\n  Review --> Draft : request changes\n  Approved --> [*]',
  'Mind map': 'mindmap\n  root((Canvy))\n    Draw\n      Shapes\n      Arrows\n      Pen\n    Type\n      Flowcharts\n      Mermaid\n    Share\n      Links\n      README images\n    Present\n      Frames as slides',
  'ER diagram': 'erDiagram\n  CUSTOMER ||--o{ ORDER : places\n  ORDER ||--|{ LINE_ITEM : contains\n  PRODUCT ||--o{ LINE_ITEM : "is in"\n  CUSTOMER {\n    int id PK\n    string name\n    string email\n  }\n  ORDER {\n    int id PK\n    int customer_id FK\n    date created\n  }',
  'Class diagram': 'classDiagram\n  class Animal {\n    +String name\n    +eat() void\n  }\n  class Duck {\n    +swim()\n  }\n  class Fish {\n    -int fins\n  }\n  Animal <|-- Duck\n  Animal <|-- Fish\n  Duck --> Pond : lives in',
  Timeline: 'timeline\n  title แผนเปิดตัวผลิตภัณฑ์\n  section วางแผน\n    ม.ค. : เก็บความต้องการ : ออกแบบ\n    ก.พ. : ต้นแบบ\n  section ลงมือ\n    มี.ค. : พัฒนา : ทดสอบ\n    เม.ย. : เปิดตัว',
  'Gantt chart': 'gantt\n  title Website project\n  dateFormat YYYY-MM-DD\n  section Design\n  Research      :done, r1, 2026-01-05, 7d\n  Wireframes    :active, w1, after r1, 10d\n  section Build\n  Frontend      :f1, after w1, 14d\n  Backend       :crit, b1, after w1, 18d\n  Launch        :milestone, after b1, 0d',
  'Kanban board': 'kanban\n  To do\n    [Write the brief]\n    [Pick a domain]\n  In progress\n    [Design the landing page]@{ assigned: \'Mali\' }\n  Done\n    [Kick-off meeting]',
  'Quadrant chart': 'quadrantChart\n  title Effort vs impact\n  x-axis Low effort --> High effort\n  y-axis Low impact --> High impact\n  quadrant-1 Big bets\n  quadrant-2 Quick wins\n  quadrant-3 Fill-ins\n  quadrant-4 Money pits\n  Dark mode: [0.3, 0.8]\n  Rewrite: [0.85, 0.4]\n  New icons: [0.2, 0.3]'
};

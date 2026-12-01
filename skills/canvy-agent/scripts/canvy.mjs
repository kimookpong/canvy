#!/usr/bin/env node
// Canvy from the command line, for AI agents and scripts. No dependencies (Node 18+).
//
//   node canvy.mjs link  [--title T] [--dir LR|TB] [--style S] [--view] [--no-short] [--file F]   short link + edit link (no key needed)
//   node canvy.mjs save  [--title T] [--dir LR|TB] [--style S] [--id ID [--overwrite]] [--file F]  save → short link
//   node canvy.mjs save  --id ID --edit-key cve_… [--file F]                         update a link made by `link`
//   node canvy.mjs list                                                               diagrams in the account
//   node canvy.mjs get   --id ID                                                      one saved diagram (title, text)
//
// The diagram (Canvy syntax or Mermaid) comes from --file, or from stdin.
// save / list / get need CANVY_API_KEY (Canvy → your picture → API key for AI agents). CANVY_URL changes the server.
import { readFileSync } from 'node:fs';

const BASE = (process.env.CANVY_URL || 'https://canvy.thasala.dev').replace(/\/+$/, '');
const KEY = (process.env.CANVY_API_KEY || '').trim();
const STYLES = ['pencil', 'chalk', 'marker', 'blueprint', 'ink', 'neon'];
const [cmd, ...rest] = process.argv.slice(2);
const opt = {}; for (let i = 0; i < rest.length; i++) { const a = rest[i]; if (!a.startsWith('--')) continue; const k = a.slice(2); opt[k] = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i] : true; }
const die = (msg, code = 1) => { process.stderr.write(msg + '\n'); process.exit(code); };
const out = o => process.stdout.write(JSON.stringify(o, null, 2) + '\n');

function readDiagram() {
  let t = '';
  if (typeof opt.file === 'string') t = readFileSync(opt.file, 'utf8');
  else if (!process.stdin.isTTY) t = readFileSync(0, 'utf8');
  t = t.replace(/^\s*```[a-z]*\s*\n|\n```\s*$/g, '').trim();
  if (!t) die('No diagram. Pass --file diagram.txt or pipe it in.');
  if (t.length > 8000) die(`The diagram is ${t.length} characters; keep it under 8000 (split it in two).`);
  return t;
}
function checkOpts() {
  if (opt.dir && !['LR', 'TB'].includes(opt.dir)) die('--dir is LR or TB');
  if (opt.style && !STYLES.includes(opt.style)) die('--style is one of ' + STYLES.join(', '));
  if (opt.id && !/^[A-Za-z0-9]{8}$/.test(opt.id)) die('--id is the 8-letter id from save or list');
}
async function api(method, path, body) {
  if (!/^cvy_[A-Za-z0-9]{32,64}$/.test(KEY)) die('Set CANVY_API_KEY (Canvy → sign in with Google → your picture → API key for AI agents).', 2);
  const r = await fetch(BASE + path, { method, headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) die(`Canvy answered ${r.status}: ${j.error || r.statusText}`);
  return j;
}

if (cmd === 'link') {
  checkOpts(); const d = readDiagram(), p = ['c=' + encodeURIComponent(d)];
  if (opt.title) p.push('title=' + encodeURIComponent(String(opt.title).slice(0, 120)));
  if (opt.dir) p.push('dir=' + opt.dir); if (opt.style) p.push('style=' + opt.style);
  const res = { edit_url: BASE + '/app/' + (opt.view ? '?view=1' : '') + '#' + p.join('&') };
  if (!opt['no-short']) { // a short link /p/<id> needs no account; the edit key lets this script update it later
    try {
      const r = await fetch(BASE + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: d, title: opt.title || 'Canvy diagram', dir: opt.dir, style: opt.style }), signal: AbortSignal.timeout(8000) });
      const j = await r.json().catch(() => ({}));
      if (r.ok) Object.assign(res, { short_url: j.short_url + (opt.view ? '?view=1' : ''), id: j.id, edit_key: j.edit_key }); else res.short_link_error = j.error || 'Canvy answered ' + r.status;
    } catch (e) { res.short_link_error = 'Could not reach Canvy: ' + (e && e.message || e); }
  }
  out(res);
} else if (cmd === 'save' && opt.id && typeof opt['edit-key'] === 'string') {
  // update a link made without an account (by `link`), using the edit_key it returned
  checkOpts(); const body = { diagram: readDiagram() }; if (opt.title) body.title = String(opt.title); if (opt.dir) body.dir = opt.dir; if (opt.style) body.style = opt.style;
  const r = await fetch(BASE + '/api/projects/' + opt.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Canvy-Edit': opt['edit-key'] }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) die(`Canvy answered ${r.status}: ${j.error || r.statusText}`);
  out({ id: j.id, title: j.title, short_url: j.short_url });
} else if (cmd === 'save') {
  checkOpts(); const body = { diagram: readDiagram() };
  if (opt.title) body.title = String(opt.title); else if (!opt.id) body.title = 'Diagram from AI';
  if (opt.dir) body.dir = opt.dir; if (opt.style) body.style = opt.style;
  if (opt.id && !opt.overwrite) { const cur = await api('GET', '/api/projects/' + opt.id); if (cur.edited) die(`“${cur.title}” was changed by hand in Canvy since it was saved; saving replaces those changes. Ask the person, then add --overwrite.`, 3); }
  const p = opt.id ? await api('PUT', '/api/projects/' + opt.id, body) : await api('POST', '/api/projects', body);
  out({ id: p.id, title: p.title, short_url: p.short_url, view_url: p.short_url + '?view=1' });
} else if (cmd === 'list') {
  const { projects } = await api('GET', '/api/projects');
  out(projects.map(p => ({ id: p.id, title: p.title, updated: new Date(p.updated).toISOString(), short_url: BASE + '/p/' + p.id })));
} else if (cmd === 'get') {
  checkOpts(); if (!opt.id) die('--id is required');
  const p = await api('GET', '/api/projects/' + opt.id);
  out({ id: p.id, title: p.title, mine: p.mine, updated: new Date(p.updated).toISOString(), diagram: p.src, edited_in_canvy: !!p.edited, short_url: p.short_url });
} else {
  die('Usage: canvy.mjs link|save|list|get [--title T] [--dir LR|TB] [--style S] [--id ID] [--file F]  (diagram on stdin or --file)', cmd ? 1 : 0);
}

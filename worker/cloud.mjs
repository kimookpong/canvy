// Canvy accounts: Google sign-in, projects saved to an account, short links (/p/<id>) and API keys for AI agents.
// Storage is Workers KV (binding CLOUD, or the PREVIEWS namespace when CLOUD is not set):
//   sess:<sha(token)>  -> { sub }                       session cookie, 30 days
//   user:<sub>         -> { sub, email, name, picture, created, tok, count }
//   tok:<sha(key)>     -> sub                           API key (shown to the person once; only its hash is kept)
//   proj:<id>          -> { id, owner, title, code, src, dir, style, pv, n, edited, created, updated, kh }
//     owner null = made without signing in: kh is the hash of its edit key, and it expires 400 days after its last change
//     src = text an AI agent saved; code = the drawing from the editor; edited = the owner changed it by hand
//   own:<sub>:<id>     -> ''  with metadata { t, u, n } so a person's list is one KV list call
// Secrets (wrangler secret put): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET. Without them sign-in is simply off.

const SESSION_TTL = 60 * 60 * 24 * 30, MAX_PROJECTS = 500, MAX_CODE = 200 * 1024, MAX_SRC = 20000;
const CODE_RE = /^[A-Za-z0-9_-]+$/, PID_RE = /^[A-Za-z0-9]{8}$/, PV_RE = /^[a-f0-9]{16}$/;
const STYLES = ['pencil', 'chalk', 'marker', 'blueprint', 'ink', 'neon'];
const B62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

const kvOf = env => env.CLOUD || env.PREVIEWS;
const hex = u8 => [...u8].map(b => b.toString(16).padStart(2, '0')).join('');
const randHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));
function newId() { const r = crypto.getRandomValues(new Uint8Array(8)); let s = ''; for (const b of r) s += B62[b % 62]; return s; }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const fail = (status, error) => json({ error }, status);
function cookies(request) { const out = {}; for (const part of (request.headers.get('Cookie') || '').split(';')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); } return out; }
const secure = url => url.protocol === 'https:' ? '; Secure' : '';
const loginReady = env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
const safeNext = n => (typeof n === 'string' && /^\/(?![/\\])[^\s]*$/.test(n) ? n : '/app/');

// ---------- who is asking ----------
export async function whoIs(request, env) {
  const kv = kvOf(env); if (!kv) return null;
  const auth = request.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(cvy_[A-Za-z0-9]{32,64})$/);
  if (m) { const sub = await kv.get('tok:' + await sha(m[1])); return sub ? { sub, via: 'key' } : null; }
  const t = cookies(request).canvy_session;
  if (t && /^[a-f0-9]{64}$/.test(t)) { const s = await kv.get('sess:' + await sha(t), { type: 'json' }); if (s && s.sub) return { sub: s.sub, via: 'cookie' }; }
  return null;
}
// Cookie sign-ins may change things only from Canvy's own pages (stops other sites posting with the cookie).
function sameOrigin(request, url) { const o = request.headers.get('Origin'); return o === url.origin; }

// ---------- Google sign-in ----------
function startLogin(env, url) {
  if (!loginReady(env)) return new Response('Google sign-in is not set up on this server (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).', { status: 503 });
  const state = randHex(16), next = safeNext(url.searchParams.get('next'));
  const q = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: url.origin + '/auth/google/callback', response_type: 'code', scope: 'openid email profile', state, prompt: 'select_account' });
  return new Response(null, { status: 302, headers: {
    Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + q,
    'Set-Cookie': `canvy_oauth=${state}.${encodeURIComponent(next)}; Path=/auth; HttpOnly; SameSite=Lax; Max-Age=600${secure(url)}`,
    'Cache-Control': 'no-store'
  } });
}
function b64urlJson(s) { const b = atob(s.replace(/-/g, '+').replace(/_/g, '/')); return JSON.parse(new TextDecoder().decode(Uint8Array.from(b, c => c.charCodeAt(0)))); }
async function finishLogin(request, env, url) {
  if (!loginReady(env)) return new Response('Google sign-in is not set up', { status: 503 });
  const kv = kvOf(env); if (!kv) return new Response('Storage is not set up', { status: 503 });
  const [state, nextEnc] = (cookies(request).canvy_oauth || '').split('.');
  const next = safeNext(decodeURIComponent(nextEnc || ''));
  const back = (msg) => new Response(null, { status: 302, headers: { Location: next + (next.includes('?') ? '&' : '?') + 'login=' + msg, 'Set-Cookie': `canvy_oauth=; Path=/auth; Max-Age=0${secure(url)}` } });
  if (url.searchParams.get('error')) return back('cancelled');
  if (!state || url.searchParams.get('state') !== state) return back('failed');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: url.searchParams.get('code') || '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: url.origin + '/auth/google/callback', grant_type: 'authorization_code' }) });
  if (!r.ok) return back('failed');
  const tok = await r.json().catch(() => ({}));
  // The ID token came straight from Google's token endpoint over TLS in exchange for our secret,
  // so its claims can be used without checking the signature (OpenID Connect Core 3.1.3.7).
  let c; try { c = b64urlJson(String(tok.id_token || '').split('.')[1] || ''); } catch { return back('failed'); }
  if (c.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(c.iss) || !(c.exp * 1000 > Date.now()) || !c.sub) return back('failed');
  const key = 'user:g' + c.sub, had = await kv.get(key, { type: 'json' });
  const user = { ...(had || { created: Date.now(), count: 0 }), sub: 'g' + c.sub, email: c.email_verified ? c.email : '', name: String(c.name || c.given_name || c.email || '').slice(0, 80), picture: /^https:\/\//.test(c.picture || '') ? c.picture : '' };
  await kv.put(key, JSON.stringify(user));
  const session = randHex(32);
  await kv.put('sess:' + await sha(session), JSON.stringify({ sub: user.sub, t: Date.now() }), { expirationTtl: SESSION_TTL });
  const h = new Headers({ Location: next, 'Cache-Control': 'no-store' });
  h.append('Set-Cookie', `canvy_session=${session}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL}${secure(url)}`);
  h.append('Set-Cookie', `canvy_oauth=; Path=/auth; Max-Age=0${secure(url)}`);
  return new Response(null, { status: 302, headers: h });
}
async function logout(request, env, url) {
  if (!sameOrigin(request, url)) return fail(403, 'Forbidden');
  const t = cookies(request).canvy_session, kv = kvOf(env);
  if (kv && t && /^[a-f0-9]{64}$/.test(t)) await kv.delete('sess:' + await sha(t));
  return json({ ok: true }, 200, { 'Set-Cookie': `canvy_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure(url)}` });
}

// ---------- projects ----------
const meta = p => ({ id: p.id, title: p.title, updated: p.updated, created: p.created, n: p.n || 0, dir: p.dir || null, style: p.style || null });
function clean(body, partial) {
  const o = {};
  if (body.title !== undefined || !partial) o.title = String(body.title || 'Untitled diagram').trim().slice(0, 120) || 'Untitled diagram';
  if (body.code !== undefined) { const c = body.code === null ? null : String(body.code).trim(); if (c !== null && (!c || c.length > MAX_CODE || !CODE_RE.test(c))) return { error: 'code must be a Canvy diagram code (from the editor)' }; o.code = c; }
  if (body.src !== undefined) { const s = String(body.src || ''); if (!s.trim()) return { error: 'diagram is empty' }; if (s.length > MAX_SRC) return { error: `diagram is longer than ${MAX_SRC} characters` }; o.src = s; }
  if (body.dir !== undefined) o.dir = body.dir === 'TB' || body.dir === 'LR' ? body.dir : null;
  if (body.style !== undefined) o.style = STYLES.includes(body.style) ? body.style : null;
  if (body.pv !== undefined) o.pv = PV_RE.test(body.pv || '') ? body.pv : null;
  if (body.n !== undefined) o.n = Math.max(0, Math.min(1e5, body.n | 0));
  return o;
}
// Diagrams without an account get a short link too. Whoever made one holds a private edit key (cve_…, only its hash is
// stored) to keep updating it; it expires after ANON_TTL without changes, and signing in can move it into an account.
const ANON_TTL = 60 * 60 * 24 * 400, ANON_PER_HOUR = 60;
const EDIT_RE = /^cve_[A-Za-z0-9]{32}$/;
const editHash = k => sha('canvy-edit|' + k);
async function anonAllowed(env, request) {
  const kv = kvOf(env), ip = (request && request.headers.get('CF-Connecting-IP')) || 'local', k = 'rl:' + ip + ':' + Math.floor(Date.now() / 36e5);
  const n = +(await kv.get(k) || 0); if (n >= ANON_PER_HOUR) return false;
  await kv.put(k, String(n + 1), { expirationTtl: 3700 }); return true;
}
const putProj = (kv, p) => kv.put('proj:' + p.id, JSON.stringify(p), p.owner ? {} : { expirationTtl: ANON_TTL });
export async function createProject(env, sub, body, request) {
  const kv = kvOf(env), o = clean(body, false); if (o.error) return { status: 400, error: o.error };
  if (o.code == null && o.src == null) return { status: 400, error: 'send code (from the editor) or diagram (Canvy syntax / Mermaid)' };
  let user = null, editKey = null;
  if (sub) {
    user = await kv.get('user:' + sub, { type: 'json' }); if (!user) return { status: 401, error: 'Sign in again' };
    if ((user.count || 0) >= MAX_PROJECTS) return { status: 409, error: `An account can keep ${MAX_PROJECTS} diagrams. Delete some first.` };
  } else {
    if (!await anonAllowed(env, request)) return { status: 429, error: 'Too many new links from here. Try again in an hour.' };
    editKey = 'cve_'; for (const b of crypto.getRandomValues(new Uint8Array(32))) editKey += B62[b % 62];
  }
  let id = newId(); for (let i = 0; i < 3 && await kv.get('proj:' + id); i++) id = newId();
  const now = Date.now(), p = { id, owner: sub || null, code: null, src: null, dir: null, style: null, pv: null, n: 0, ...o, edited: o.code != null, created: now, updated: now };
  if (editKey) p.kh = await editHash(editKey);
  await putProj(kv, p);
  if (sub) {
    await kv.put(`own:${sub}:${id}`, '', { metadata: { t: p.title, u: p.updated, n: p.n } });
    user.count = (user.count || 0) + 1; await kv.put('user:' + sub, JSON.stringify(user));
  }
  return { status: 201, project: p, editKey };
}
async function mayEdit(p, sub, editKey) { return (sub && p.owner === sub) || (!p.owner && !!p.kh && EDIT_RE.test(editKey || '') && await editHash(editKey) === p.kh); }
export async function updateProject(env, sub, id, body, editKey) {
  const kv = kvOf(env); if (!PID_RE.test(id)) return { status: 404, error: 'Not found' };
  const p = await kv.get('proj:' + id, { type: 'json' });
  if (!p) return { status: 404, error: 'Not found' };
  if (!await mayEdit(p, sub, editKey)) return { status: 403, error: 'This diagram belongs to someone else' };
  const o = clean(body, true); if (o.error) return { status: 400, error: o.error };
  if (body.base !== undefined && body.base !== p.updated) return { status: 409, error: 'Changed somewhere else since you opened it', project: meta(p) };
  if (o.src !== undefined && o.code === undefined) o.code = null; // a new text diagram: browsers rebuild it from src
  if (o.code) o.edited = !body.rebuilt; else if (o.src !== undefined) o.edited = false;
  // signing in moves a link-only diagram into the account; its short link stays the same
  let claimed = false;
  if (body.claim && sub && !p.owner) {
    const user = await kv.get('user:' + sub, { type: 'json' }); if (!user) return { status: 401, error: 'Sign in again' };
    if ((user.count || 0) >= MAX_PROJECTS) return { status: 409, error: `An account can keep ${MAX_PROJECTS} diagrams. Delete some first.` };
    p.owner = sub; delete p.kh; user.count = (user.count || 0) + 1; await kv.put('user:' + sub, JSON.stringify(user)); claimed = true;
  }
  Object.assign(p, o, { updated: Math.max(Date.now(), p.updated + 1) });
  await putProj(kv, p);
  if (p.owner) await kv.put(`own:${p.owner}:${id}`, '', { metadata: { t: p.title, u: p.updated, n: p.n || 0 } });
  return { status: 200, project: p, claimed };
}
export async function listProjects(env, sub) {
  const kv = kvOf(env), out = []; let cursor;
  do { const r = await kv.list({ prefix: `own:${sub}:`, cursor }); for (const k of r.keys) { const m = k.metadata || {}; out.push({ id: k.name.split(':')[2], title: m.t || 'Untitled diagram', updated: m.u || 0, n: m.n || 0 }); } cursor = r.list_complete ? null : r.cursor; } while (cursor);
  return out.sort((a, b) => b.updated - a.updated);
}
async function deleteProject(env, sub, id, editKey) {
  const kv = kvOf(env), p = PID_RE.test(id) && await kv.get('proj:' + id, { type: 'json' });
  if (!p) return { status: 404, error: 'Not found' };
  if (!await mayEdit(p, sub, editKey)) return { status: 403, error: 'This diagram belongs to someone else' };
  await kv.delete('proj:' + id);
  if (p.owner) {
    await kv.delete(`own:${p.owner}:${id}`);
    const user = await kv.get('user:' + p.owner, { type: 'json' }); if (user) { user.count = Math.max(0, (user.count || 1) - 1); await kv.put('user:' + p.owner, JSON.stringify(user)); }
  }
  return { status: 200 };
}
const projOut = (p, url, mine) => ({ ...meta(p), code: p.code || null, src: p.src || null, pv: p.pv || null, edited: !!p.edited, mine: !!mine, account: !!p.owner, short_url: url.origin + '/p/' + p.id });

async function projects(request, env, url, rest) {
  const me = await whoIs(request, env), m = request.method, editKey = request.headers.get('X-Canvy-Edit') || '';
  // reading one diagram needs only its link
  if (rest && (m === 'GET' || m === 'HEAD')) {
    const p = PID_RE.test(rest) && await kvOf(env).get('proj:' + rest, { type: 'json' });
    return p ? json(projOut(p, url, await mayEdit(p, me && me.sub, editKey))) : fail(404, 'Not found');
  }
  if (me && me.via === 'cookie' && m !== 'GET' && !sameOrigin(request, url)) return fail(403, 'Forbidden');
  if (!rest && m === 'GET') return me ? json({ projects: await listProjects(env, me.sub) }) : fail(401, 'Sign in first (or send an API key: Authorization: Bearer cvy_…)');
  let body = {};
  if (m === 'POST' || m === 'PUT') { const t = await request.text(); if (t.length > MAX_CODE + 30000) return fail(413, 'Too large'); try { body = JSON.parse(t || '{}'); } catch { return fail(400, 'Send JSON'); } if (body.diagram !== undefined && body.src === undefined) body.src = body.diagram; if (body.direction !== undefined && body.dir === undefined) body.dir = body.direction; }
  let r;
  // no sign-in and no key: a link-only diagram (POST), or changing one with its edit key
  if (!rest && m === 'POST') r = await createProject(env, me && !body.anonymous ? me.sub : null, body, request);
  else if (rest && m === 'PUT') { if (!me && !editKey) return fail(401, 'Sign in, or send the edit key (X-Canvy-Edit) you got when the link was made'); r = await updateProject(env, me && me.sub, rest, body, editKey); }
  else if (rest && m === 'DELETE') { if (me && me.via !== 'cookie') return fail(403, 'Delete diagrams in Canvy itself; API keys cannot delete'); r = await deleteProject(env, me && me.sub, rest, editKey); }
  else return new Response('Method Not Allowed', { status: 405 });
  if (r.error) return json({ error: r.error, project: r.project }, r.status);
  if (!r.project) return json({ ok: true }, r.status);
  const out = projOut(r.project, url, true); if (r.editKey) out.edit_key = r.editKey;
  return json(out, r.status);
}

// ---------- API keys for AI agents ----------
async function apiKey(request, env, url) {
  const me = await whoIs(request, env), kv = kvOf(env);
  if (!me || me.via !== 'cookie') return fail(401, 'Sign in on canvy to manage API keys');
  if (!sameOrigin(request, url)) return fail(403, 'Forbidden');
  const user = await kv.get('user:' + me.sub, { type: 'json' }); if (!user) return fail(401, 'Sign in again');
  if (user.tok) await kv.delete('tok:' + user.tok);
  if (request.method === 'DELETE') { delete user.tok; delete user.tokAt; await kv.put('user:' + me.sub, JSON.stringify(user)); return json({ ok: true }); }
  if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405 });
  let key = 'cvy_'; const r = crypto.getRandomValues(new Uint8Array(40)); for (const b of r) key += B62[b % 62];
  user.tok = await sha(key); user.tokAt = Date.now();
  await kv.put('tok:' + user.tok, me.sub); await kv.put('user:' + me.sub, JSON.stringify(user));
  return json({ key, created: user.tokAt });
}

async function me(request, env) {
  const w = await whoIs(request, env), user = w && await kvOf(env).get('user:' + w.sub, { type: 'json' });
  return json({ login: loginReady(env), user: user ? { name: user.name, email: user.email, picture: user.picture, count: user.count || 0, key: user.tokAt ? { created: user.tokAt } : null } : null });
}

// ---------- /p/<id>: the short link. Chat apps see a picture; people go on to the editor ----------
async function shortPage(env, url, id) {
  const p = PID_RE.test(id) && kvOf(env) ? await kvOf(env).get('proj:' + id, { type: 'json' }) : null;
  if (!p) return new Response('<!DOCTYPE html><meta charset="utf-8"><title>Not found · Canvy</title><body style="font-family:system-ui;padding:40px"><h1>This diagram is gone</h1><p>Its owner may have deleted it. <a href="/app/">Open Canvy</a></p>', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  const name = p.title || 'Canvy diagram', img = p.pv ? url.origin + '/s/' + p.pv + '.jpg' : url.origin + '/og-image.png';
  const desc = 'แผนภาพที่วาดด้วย Canvy · A hand-drawn diagram made with Canvy. Open the link to view it.';
  const go = '/app/?' + new URLSearchParams([...url.searchParams.entries(), ['p', p.id]]);
  return new Response(`<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} · Canvy</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="Canvy"><meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url.origin + '/p/' + p.id)}"><meta property="og:image" content="${esc(img)}">
${p.pv ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ''}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(name)}"><meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/favicon.svg"><script>location.replace(${JSON.stringify(go)}+location.hash)</script>
</head><body style="font-family:system-ui;padding:40px"><p><a href="${esc(go)}">Open “${esc(name)}” in Canvy</a></p></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Returns a Response for the routes it owns, or null.
export async function handleCloud(request, env, url) {
  const p = url.pathname, m = request.method;
  if (p === '/auth/google' && m === 'GET') return startLogin(env, url);
  if (p === '/auth/google/callback' && m === 'GET') return finishLogin(request, env, url);
  if (p === '/auth/logout') return m === 'POST' ? logout(request, env, url) : new Response('Method Not Allowed', { status: 405 });
  const mine = p === '/api/me' || p === '/api/key' || p === '/api/projects' || p.startsWith('/api/projects/');
  if (!mine && !p.startsWith('/p/')) return null;
  if (!kvOf(env) && mine) return p === '/api/me' ? json({ login: false, user: null }) : fail(503, 'Accounts are not set up on this server');
  if (p === '/api/me' && m === 'GET') return me(request, env);
  if (p === '/api/key') return apiKey(request, env, url);
  const pm = p.match(/^\/api\/projects(?:\/([A-Za-z0-9]{8}))?\/?$/);
  if (pm) return projects(request, env, url, pm[1] || null);
  const sm = p.match(/^\/p\/([A-Za-z0-9]{8})$/);
  if (sm && (m === 'GET' || m === 'HEAD')) return shortPage(env, url, sm[1]);
  return null;
}

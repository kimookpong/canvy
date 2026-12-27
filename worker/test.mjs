// Tests for Canvy accounts in the Worker: Google sign-in, projects, short links, API keys and the MCP account tools.
// Run: node worker/test.mjs   (no network: Google and Workers KV are stood in for by worker/testkit.mjs)
import worker from './index.mjs';
import { memKV, fakeGoogle, memDO, fakeModel, sse } from './testkit.mjs';
import { AiQuota } from './ai.mjs';

let failed = 0;
const check = (name, cond, extra = '') => { console.log((cond ? 'ok   ' : 'FAIL ') + name + (cond ? '' : '  ' + extra)); if (!cond) failed++; };
const O = 'https://canvy.example';
const env = { PREVIEWS: memKV(), GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'secret' };
const restore = fakeGoogle('cid', { alice: { sub: '111', email: 'alice@example.com', name: 'Alice' }, bob: { sub: '222', email: 'bob@example.com', name: 'Bob' } });
const call = (path, init = {}) => worker.fetch(new Request(O + path, { redirect: 'manual', ...init }), env);
const cookieOf = r => (r.headers.get('Set-Cookie') || '').split(/,(?=\s*\w+=)/).map(s => s.trim().split(';')[0]);

async function signIn(code, next = '/app/') {
  const a = await call('/auth/google?next=' + encodeURIComponent(next));
  const loc = new URL(a.headers.get('Location')), state = loc.searchParams.get('state'), oauth = cookieOf(a).find(c => c.startsWith('canvy_oauth='));
  const b = await call(`/auth/google/callback?code=${code}&state=${state}`, { headers: { Cookie: oauth } });
  return { start: a, loc, done: b, session: cookieOf(b).find(c => c.startsWith('canvy_session=')) };
}
const js = (session, method, path, body, extra = {}) => call(path, { method, headers: { Cookie: session, Origin: O, 'Content-Type': 'application/json', ...extra }, body: body ? JSON.stringify(body) : undefined });

// sign-in off without secrets
{ const r = await worker.fetch(new Request(O + '/api/me'), { PREVIEWS: memKV() }); const j = await r.json(); check('me: sign-in off without Google secrets', j.login === false && j.user === null); }

const me0 = await (await call('/api/me')).json();
check('me: signed out', me0.login === true && me0.user === null);

const A = await signIn('alice', '/app/?x=1');
check('login: sends people to Google with our client id', A.start.status === 302 && A.loc.host === 'accounts.google.com' && A.loc.searchParams.get('client_id') === 'cid' && A.loc.searchParams.get('redirect_uri') === O + '/auth/google/callback');
check('login: back to the page they came from, with a session cookie', A.done.status === 302 && A.done.headers.get('Location') === '/app/?x=1' && /^canvy_session=[a-f0-9]{64}$/.test(A.session || ''));
check('login: session cookie is HttpOnly + Secure + Lax', /HttpOnly/.test(A.done.headers.get('Set-Cookie')) && /Secure/.test(A.done.headers.get('Set-Cookie')) && /SameSite=Lax/.test(A.done.headers.get('Set-Cookie')));
{ const bad = await call('/auth/google/callback?code=alice&state=nope', { headers: { Cookie: 'canvy_oauth=abc.%2Fapp%2F' } }); check('login: wrong state is refused', bad.status === 302 && /login=failed/.test(bad.headers.get('Location')) && !cookieOf(bad).some(c => c.startsWith('canvy_session=') && c.length > 20)); }
{ const r = await call('/auth/google?next=' + encodeURIComponent('//evil.example/')); const n = decodeURIComponent(cookieOf(r).find(c => c.startsWith('canvy_oauth=')).split('.')[1]); check('login: next must be a path on this site', n === '/app/'); }

const me1 = await (await call('/api/me', { headers: { Cookie: A.session } })).json();
check('me: signed in', me1.user && me1.user.name === 'Alice' && me1.user.email === 'alice@example.com');

// projects
const created = await js(A.session, 'POST', '/api/projects', { title: 'Flow', code: 'zAbc_-123', n: 3 });
const p1 = await created.json();
check('projects: create with editor code', created.status === 201 && /^[A-Za-z0-9]{8}$/.test(p1.id) && p1.short_url === O + '/p/' + p1.id && p1.mine === true);
{ const r = await call('/api/projects', { method: 'POST', headers: { Cookie: A.session, 'Content-Type': 'application/json' }, body: '{"code":"zA"}' }); check('projects: cookie writes need our Origin (CSRF)', r.status === 403); }
{ const r = await js(A.session, 'POST', '/api/projects', { code: 'not valid!' }); check('projects: bad code is refused', r.status === 400); }
const list1 = await (await js(A.session, 'GET', '/api/projects')).json();
check('projects: list', list1.projects.length === 1 && list1.projects[0].title === 'Flow' && list1.projects[0].n === 3);
const pub = await (await call('/api/projects/' + p1.id)).json();
check('projects: anyone with the link can read it', pub.code === 'zAbc_-123' && pub.mine === false);
const B = await signIn('bob');
{ const r = await js(B.session, 'PUT', '/api/projects/' + p1.id, { code: 'zHacked' }); check('projects: only the owner can change it', r.status === 403); }
{ const r = await js(B.session, 'DELETE', '/api/projects/' + p1.id); check('projects: only the owner can delete it', r.status === 403); }
const up = await (await js(A.session, 'PUT', '/api/projects/' + p1.id, { title: 'Flow 2', code: 'zNew', base: p1.updated })).json();
check('projects: owner updates with base', up.title === 'Flow 2' && up.code === 'zNew' && up.updated > p1.updated);
{ const r = await js(A.session, 'PUT', '/api/projects/' + p1.id, { code: 'zOld', base: p1.updated }); check('projects: stale base gives 409', r.status === 409); }

// short link page
{ const r = await call('/p/' + p1.id); const h = await r.text(); check('short link: page with title and redirect to the editor', r.status === 200 && h.includes('<title>Flow 2 · Canvy</title>') && h.includes('/app/?p=' + p1.id)); }
{ const r = await call('/p/' + p1.id + '?view=1'); const h = await r.text(); check('short link: keeps ?view=1', h.includes('/app/?view=1&p=' + p1.id)); }
{ const r = await call('/p/ZZZZZZZZ'); check('short link: unknown id is 404', r.status === 404); }

// API keys and AI agents
{ const r = await call('/api/key', { method: 'POST', headers: { Cookie: A.session } }); check('key: needs our Origin', r.status === 403); }
const key = (await (await js(A.session, 'POST', '/api/key')).json()).key;
check('key: made', /^cvy_[A-Za-z0-9]{40}$/.test(key || ''));
const viaKey = await call('/api/projects', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'From AI', diagram: 'sequenceDiagram\n A->>B: hi', direction: 'TB' }) });
const p2 = await viaKey.json();
check('key: an agent saves a text diagram (no Origin needed)', viaKey.status === 201 && p2.src.startsWith('sequenceDiagram') && p2.code === null && p2.dir === 'TB');
{ const r = await call('/api/key', { method: 'POST', headers: { Authorization: 'Bearer ' + key, Origin: O } }); check('key: cannot make more keys with a key', r.status === 401); }

const mcp = (body, auth) => call('/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) });
{ const r = await (await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' })).json(); check('mcp: without a key only the link tools', r.result.tools.map(t => t.name).join() === 'create_diagram,get_canvy_syntax'); }
{ const r = await (await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'Bearer ' + key)).json(); check('mcp: with a key, save and list too', r.result.tools.map(t => t.name).join() === 'create_diagram,get_canvy_syntax,save_diagram,list_my_diagrams'); }
{ const r = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'Bearer cvy_' + 'x'.repeat(40)); check('mcp: a wrong key is a clear 401', r.status === 401); }
{ const r = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'Bearer some-other-token'); check('mcp: other Authorization headers are ignored', r.status === 200); }
const saved = await (await mcp({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'save_diagram', arguments: { diagram: 'mindmap\n  root((Plan))\n    A', title: 'แผน' } } }, 'Bearer ' + key)).json();
const sid = saved.result?.structuredContent?.id;
check('mcp: save_diagram returns a short link', /^[A-Za-z0-9]{8}$/.test(sid || '') && saved.result.structuredContent.short_url === O + '/p/' + sid, JSON.stringify(saved));
const again = await (await mcp({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'save_diagram', arguments: { diagram: 'a -> b', project_id: sid } } }, 'Bearer ' + key)).json();
const after = await (await call('/api/projects/' + sid)).json();
check('mcp: save_diagram with project_id updates in place', again.result?.structuredContent?.id === sid && after.src === 'a -> b' && after.title === 'แผน');
{ const r = await call('/api/projects/' + sid, { method: 'DELETE', headers: { Authorization: 'Bearer ' + key } }); check('key: cannot delete diagrams', r.status === 403); }
// the owner opens it: the browser stores the drawing (rebuilt), then edits it by hand
await js(A.session, 'PUT', '/api/projects/' + sid, { code: 'zDrawn', rebuilt: true });
check('edited: a drawing rebuilt from text is not a hand edit', (await (await call('/api/projects/' + sid)).json()).edited === false);
await js(A.session, 'PUT', '/api/projects/' + sid, { code: 'zMoved' });
check('edited: a hand edit is marked', (await (await call('/api/projects/' + sid)).json()).edited === true);
{ const r = await (await mcp({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'save_diagram', arguments: { diagram: 'x -> y', project_id: sid } } }, 'Bearer ' + key)).json();
  const still = await (await call('/api/projects/' + sid)).json();
  check('mcp: will not overwrite hand edits without overwrite: true', r.result?.isError === true && /changed by hand/.test(r.result.content[0].text) && still.code === 'zMoved'); }
{ const r = await (await mcp({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'save_diagram', arguments: { diagram: 'x -> y', project_id: sid, overwrite: true } } }, 'Bearer ' + key)).json();
  const now = await (await call('/api/projects/' + sid)).json();
  check('mcp: overwrite: true replaces them', !r.result?.isError && now.src === 'x -> y' && now.code === null && now.edited === false); }
const listed = await (await mcp({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'list_my_diagrams', arguments: {} } }, 'Bearer ' + key)).json();
check('mcp: list_my_diagrams', listed.result?.structuredContent?.projects?.length === 3);
{ const r = await (await mcp({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'save_diagram', arguments: { diagram: 'x', project_id: p1.id } } }, 'Bearer ' + (await (await js(B.session, 'POST', '/api/key')).json()).key)).json(); check('mcp: cannot overwrite someone else\'s diagram', r.result?.isError === true); }
await js(A.session, 'DELETE', '/api/key');
{ const r = await mcp({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'Bearer ' + key); check('key: removed key stops working', r.status === 401); }

// short links without signing in
const anonPost = (body, h = {}) => call('/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(body) });
const an = await (await anonPost({ title: 'No account', code: 'zAnon' })).json();
check('anon: anyone can make a short link and gets an edit key', /^[A-Za-z0-9]{8}$/.test(an.id) && /^cve_[A-Za-z0-9]{32}$/.test(an.edit_key || '') && an.account === false && an.short_url === O + '/p/' + an.id);
check('anon: stored with an expiry, key kept only as a hash', env.PREVIEWS._map.get('proj:' + an.id).ttl > 0 && !env.PREVIEWS._map.get('proj:' + p1.id).ttl && !JSON.stringify(env.PREVIEWS._map.get('proj:' + an.id).v).includes(an.edit_key));
{ const r = await call('/api/projects/' + an.id, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: '{"code":"zX"}' }); check('anon: changing it needs the edit key', r.status === 401); }
{ const r = await call('/api/projects/' + an.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Canvy-Edit': 'cve_' + 'a'.repeat(32) }, body: '{"code":"zX"}' }); check('anon: a wrong edit key is refused', r.status === 403); }
{ const r = await call('/api/projects/' + an.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Canvy-Edit': an.edit_key }, body: JSON.stringify({ code: 'zAnon2', base: an.updated }) }); const j = await r.json(); check('anon: the edit key updates it in place', r.status === 200 && j.code === 'zAnon2' && j.id === an.id); }
{ const g = await (await call('/api/projects/' + an.id, { headers: { 'X-Canvy-Edit': an.edit_key } })).json(), g2 = await (await call('/api/projects/' + an.id)).json(); check('anon: mine only with the edit key', g.mine === true && g2.mine === false); }
{ const r = await js(B.session, 'PUT', '/api/projects/' + an.id, { code: 'zSteal', claim: true }); check('anon: signing in alone cannot claim it', r.status === 403); }
{ const r = await js(B.session, 'PUT', '/api/projects/' + an.id, { code: 'zMine', claim: true }, { 'X-Canvy-Edit': an.edit_key }); const j = await r.json(); const l = await (await js(B.session, 'GET', '/api/projects')).json();
  check('anon: with the key, signing in moves it into the account (same link)', r.status === 200 && j.account === true && j.id === an.id && l.projects.some(p => p.id === an.id)); }
{ const r = await call('/api/projects/' + an.id, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Canvy-Edit': an.edit_key }, body: '{"code":"zOld"}' }); check('anon: once claimed, the old edit key stops working', r.status === 403); }
{ const sd = await (await anonPost({ diagram: 'a -> b', title: 'AI link' })).json(); check('anon: text diagrams too (agents without a key)', sd.src === 'a -> b' && sd.code === null); }
{ const r = await (await mcp({ jsonrpc: '2.0', id: 8, method: 'tools/call', params: { name: 'create_diagram', arguments: { diagram: 'mindmap\n  root((x))', title: 'MM' } } })).json(); const sc = r.result.structuredContent;
  const p = sc.short_url && await (await call('/api/projects/' + sc.short_url.split('/p/')[1])).json();
  check('mcp: create_diagram returns a short link without a key', /\/p\/[A-Za-z0-9]{8}$/.test(sc.short_url || '') && r.result.content[0].text.startsWith('Short link: ') && sc.edit_url.includes('#c=') && p.src.startsWith('mindmap') && p.title === 'MM'); }
{ const env2 = { PREVIEWS: memKV() }; let last; for (let i = 0; i < 61; i++) last = await worker.fetch(new Request(O + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '9.9.9.9' }, body: '{"diagram":"a -> b"}' }), env2);
  const other = await worker.fetch(new Request(O + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '8.8.8.8' }, body: '{"diagram":"a -> b"}' }), env2);
  check('anon: at most 60 new links an hour from one address', last.status === 429 && other.status === 201); }

// delete + sign out
{ const r = await js(A.session, 'DELETE', '/api/projects/' + p1.id); const g = await call('/api/projects/' + p1.id); check('projects: owner deletes', r.status === 200 && g.status === 404); }
{ const r = await js(A.session, 'POST', '/auth/logout'); const m = await (await call('/api/me', { headers: { Cookie: A.session } })).json(); check('logout: ends the session', r.status === 200 && m.user === null); }
// old routes still work
{ const r = await call('/api/share?id=0000000000000000', { method: 'PUT', body: 'zz' }); check('share route still answers', r.status === 409 || r.status === 400); }

// the default AI for the chat panel
{ const base = 'https://api.opentyphoon.ai/v1', asked = []; let mode = 'ok';
  const stop = fakeModel(base, (body, req) => { asked.push({ body, req }); if (mode === 'ok') return new Response(sse('สวัสดี'), { headers: { 'Content-Type': 'text/event-stream' } }); if (mode === 'throw') throw new TypeError('down'); return new Response('secret detail', { status: mode }); });
  const quota = () => memDO(AiQuota), on = { AI_ENABLED: '1', TYPHOON_API_KEY: 'tk-secret', AI_DAILY_ANON: '3', AI_DAILY_USER: '5' };
  const ask = (e, body, headers = {}) => worker.fetch(new Request(O + '/api/ai/chat', { method: 'POST', headers: { Origin: O, 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.1', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }), e);
  const hi = { messages: [{ role: 'user', content: 'hi' }] }, state = async (e, h = {}) => (await worker.fetch(new Request(O + '/api/ai', { headers: { 'CF-Connecting-IP': '1.1.1.1', ...h } }), e)).json();

  for (const [n, e] of [['no key', { AI_ENABLED: '1', AI_QUOTA: quota() }], ['not enabled', { ...on, AI_ENABLED: '0', AI_QUOTA: quota() }]]) {
    const r = await ask({ ...env, ...e }, hi); check(`ai: off with ${n}`, r.status === 503 && (await state({ ...env, ...e })).enabled === false && asked.length === 0); }

  const e1 = { ...env, ...on, AI_QUOTA: quota() }, s0 = await state(e1);
  check('ai: says it is on, which model and how many are left', s0.enabled && s0.model === 'typhoon-v2.5-30b-a3b-instruct' && s0.left === 3 && s0.limit === 3);
  const r1 = await ask(e1, { messages: [{ role: 'user', content: 'วาด flow' }], diagram: '- box: Cart', model: 'gpt-x', max_tokens: 99999 }), t1 = await r1.text();
  check('ai: streams the reply', r1.status === 200 && /event-stream/.test(r1.headers.get('Content-Type')) && t1.includes('[DONE]') && r1.headers.get('X-Canvy-Left') === '2');
  const b1 = asked[0].body;
  check('ai: model, length and instructions are ours, not the caller\'s', b1.model === 'typhoon-v2.5-30b-a3b-instruct' && b1.max_tokens === 2048 && b1.messages[0].role === 'system' && b1.messages[0].content.includes('- box: Cart') && b1.messages.length === 2);
  check('ai: a Thai question asks for a Thai answer', /Write the whole reply in Thai/.test(b1.messages[0].content));
  check('ai: the key goes to the model and never back', asked[0].req.headers.Authorization === 'Bearer tk-secret' && !t1.includes('tk-secret') && !JSON.stringify([...r1.headers]).includes('tk-secret'));

  const n0 = asked.length, bad = await Promise.all([{ messages: [{ role: 'system', content: 'x' }, { role: 'user', content: 'x' }] }, { messages: [] }, { messages: [{ role: 'assistant', content: 'x' }] }, { messages: [{ role: 'user', content: 'x'.repeat(9000) }] }, 'null', '{'].map(b => ask(e1, b)));
  check('ai: bad requests are refused', bad.every(r => r.status === 400) && asked.length === n0 && (await state(e1)).left === 2);
  check('ai: too long is refused', (await ask(e1, 'x'.repeat(500000))).status === 413);
  check('ai: other sites and scripts without an Origin are refused', (await ask(e1, hi, { Origin: 'https://evil.example' })).status === 403 && (await worker.fetch(new Request(O + '/api/ai/chat', { method: 'POST', body: JSON.stringify(hi) }), e1)).status === 403);

  const e2 = { ...env, ...on, AI_QUOTA: quota() }, many = await Promise.all(Array.from({ length: 20 }, () => ask(e2, hi)));
  check('ai: 20 questions at once cannot pass a limit of 3', many.filter(r => r.status === 200).length === 3 && many.filter(r => r.status === 429).length === 17, many.map(r => r.status).join());
  check('ai: the limit is per person', (await ask({ ...e2 }, hi, { 'CF-Connecting-IP': '2.2.2.2' })).status === 200);
  const signed = await signIn('alice'); check('ai: signing in gives a larger limit', (await state(e2, { Cookie: signed.session })).left === 5);

  const e3 = { ...env, ...on, AI_DAILY_ANON: '100', AI_QUOTA: quota() }, burst = await Promise.all(Array.from({ length: 12 }, (_, i) => ask(e3, hi, { 'CF-Connecting-IP': '3.3.3.' + i })));
  const busy = burst.find(r => r.status === 429); check('ai: everyone together stays under the provider\'s limit', burst.filter(r => r.status === 200).length <= 4 && busy && (await busy.json()).code === 'busy');

  const e4 = { ...env, ...on, AI_QUOTA: quota() }; const codes = [];
  for (const m of [500, 429, 'throw']) { mode = m; const r = await ask(e4, hi), j = await r.text(); codes.push(r.status + (/secret/.test(j) ? 'LEAK' : '')); }
  mode = 'ok'; check('ai: a failed answer is not counted and shows no details', codes.join() === '502,429,502' && (await state(e4)).left === 3, codes.join());

  const obj = e4.AI_QUOTA._objs.get('all'); obj._storage._map.set('d:2020-01-01:aold', 9); await ask(e4, hi); await obj.alarm();
  check('ai: counts of past days are forgotten, today\'s are kept', !obj._storage._map.has('d:2020-01-01:aold') && obj._storage._map.size === 1);
  stop(); }

restore();
console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);

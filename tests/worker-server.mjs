// Local stand-in for Cloudflare: serves the site like Workers static assets and sends everything else to the Worker,
// with in-memory KV and a fake Google token endpoint. For browser tests of sign-in and saved diagrams.
// Run: node tests/worker-server.mjs [port]   → prints the URL. Google sign-in codes: "alice", "bob".
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../worker/index.mjs';
import { AiQuota } from '../worker/ai.mjs';
import { memKV, memDO, fakeGoogle, fakeModel, sse } from '../worker/testkit.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const env = { PREVIEWS: memKV(), GOOGLE_CLIENT_ID: 'cid', GOOGLE_CLIENT_SECRET: 'secret', AI_ENABLED: '1', TYPHOON_API_KEY: 'tk-test', AI_DAILY_ANON: '6', AI_QUOTA: memDO(AiQuota) };
// The default AI is faked: the reply depends on a word in the question.
const REPLY = { basket: 'Here is the cart renamed, with a stock check.\n```edit\nrename 2: Basket\nadd new1: decision: In stock?\ninsert new1 on 5\nadd new2: end: Out of stock\nconnect new1 -> new2: no\n```', nonsense: 'Hm.\n```edit\nrename 99: X\npaint it\n```', purpose: 'This diagram shows how a customer pays.', slow: 'late', sequence: 'Here:\n```canvy\nsequenceDiagram\n  A->>B: hi\n  B-->>A: ok\n```', more: 'Added a step.\n```canvy\n{Paid?} -(no)-> Remind customer\n```' };
fakeModel('https://api.opentyphoon.ai/v1', async body => {
  const q = body.messages.at(-1).content, word = Object.keys(REPLY).find(w => q.includes(w)); if (word === 'slow') await new Promise(r => setTimeout(r, 4000)); if (q.includes('broken')) return new Response('no', { status: 500 });
  return new Response(sse(REPLY[word] || 'Here is the **flow**. <img src=x onerror="window.__xss=1">\n```canvy\nuser:Customer -> Cart -> {Paid?}\n{Paid?} -(yes)-> end:Ship\n```\nAnything else?'), { headers: { 'Content-Type': 'text/event-stream' } });
});
fakeGoogle('cid', { alice: { sub: '111', email: 'alice@example.com', name: 'Alice' }, bob: { sub: '222', email: 'bob@example.com', name: 'Bob' } });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.xml': 'application/xml' };
const HIDDEN = /^\/(\.git|\.github|\.wrangler|node_modules|tests|worker|mcp)(\/|$)/;

async function asset(path) {
  if (HIDDEN.test(path)) return null;
  let f = join(ROOT, decodeURIComponent(path));
  try { if ((await stat(f)).isDirectory()) f = join(f, 'index.html'); return { body: await readFile(f), type: TYPES[extname(f)] || 'application/octet-stream' }; } catch { return null; }
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://' + req.headers.host);
  if (req.method === 'GET' || req.method === 'HEAD') {
    if (/^\/app$/.test(url.pathname)) { res.writeHead(307, { Location: '/app/' + url.search }); return res.end(); }
    const a = await asset(url.pathname); if (a) { res.writeHead(200, { 'Content-Type': a.type }); return res.end(req.method === 'HEAD' ? undefined : a.body); }
  }
  const chunks = []; for await (const c of req) chunks.push(c);
  const r = await worker.fetch(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined, redirect: 'manual' }), env);
  const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
  const cookies = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (cookies.length) h['set-cookie'] = cookies;
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
// for tests: everything the server has stored, so they can check that chats are not in it
if (process.env.CANVY_TEST_DUMP) http.createServer((q, r) => r.end(JSON.stringify([...env.PREVIEWS._map]) + JSON.stringify([...env.AI_QUOTA._objs.values()].map(o => [...o._storage._map])))).listen(+process.env.CANVY_TEST_DUMP, '127.0.0.1');
server.listen(+process.argv[2] || 0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port));

// Canvy on Cloudflare Workers: the static site, link previews, README images, accounts (worker/cloud.mjs)
// and the MCP server (Streamable HTTP, stateless) at POST /mcp. Add the URL as a custom connector in Claude.
// With a Canvy API key (Authorization: Bearer cvy_…) the MCP server also offers save_diagram and list_my_diagrams.
import { handleMessage, SERVER_INFO, TOOLS, APP_URL, ACCOUNT_TOOLS, ACCOUNT_TOOL_NAMES, callAccountTool, addShortLink } from '../mcp/core.mjs';
import { handleCloud, whoIs, createProject, updateProject, listProjects } from './cloud.mjs';
import { handleAi } from './ai.mjs';
export { AiQuota } from './ai.mjs';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id, MCP-Protocol-Version, Authorization',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id'
};
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS } });
const MAX_BODY = 64 * 1024;

// ---------- link previews: /s/<id> shows crawlers a picture of the diagram, people go on to the editor ----------
const ID_RE = /^[a-f0-9]{16}$/;
const MAX_IMG = 1.5 * 1024 * 1024, MAX_CODE = 200 * 1024, TTL = 60 * 60 * 24 * 400;
const CODE_RE = /^[A-Za-z0-9_-]+$/;
async function codeId(code) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code)); return [...new Uint8Array(h)].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join(''); }
// Posting to social apps: those apps may drop the #… part of a link, so the diagram itself is stored under its own hash.
async function putShare(request, env, url) {
  if (!env.PREVIEWS) return new Response('Sharing is not set up', { status: 503 });
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  const id = url.searchParams.get('id') || '';
  const code = (await request.text()).trim();
  if (!ID_RE.test(id) || !code || code.length > MAX_CODE || !CODE_RE.test(code)) return new Response('Bad request', { status: 400 });
  if (await codeId(code) !== id) return new Response('id does not match the diagram', { status: 409 });
  await env.PREVIEWS.put('d:' + id, code, { expirationTtl: TTL });
  return new Response(null, { status: 204 });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function imageInfo(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) { const v = new DataView(buf); return { type: 'image/png', w: v.getUint32(16), h: v.getUint32(20) }; }
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: walk to the SOF marker for the size
    let i = 2; while (i + 9 < b.length) { if (b[i] !== 0xff) { i++; continue; } const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { type: 'image/jpeg', h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
      i += 2 + len; }
  }
  return null;
}
async function putPreview(request, env, url) {
  if (!env.PREVIEWS) return new Response('Previews are not set up', { status: 503 });
  const id = url.searchParams.get('id') || '';
  if (!ID_RE.test(id)) return new Response('Bad id', { status: 400 });
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  const len = +request.headers.get('Content-Length') || 0;
  if (len > MAX_IMG) return new Response('Too large', { status: 413 });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_IMG || buf.byteLength < 100) return new Response('Bad size', { status: 413 });
  const info = imageInfo(buf);
  if (!info || info.w !== 1200 || info.h !== 630) return new Response('Expected a 1200x630 PNG or JPEG', { status: 415 });
  let title = ''; try { title = decodeURIComponent(request.headers.get('X-Canvy-Title') || '').slice(0, 120); } catch { }
  const had = await env.PREVIEWS.get('pv:' + id, { type: 'stream' });
  if (had) { if (had.cancel) had.cancel(); return new Response(null, { status: 204 }); }
  await env.PREVIEWS.put('pv:' + id, buf, { metadata: { t: title, ct: info.type }, expirationTtl: TTL });
  return new Response(null, { status: 204 });
}
// ---------- README images: /r/<slot>.png is a picture of a diagram that its owner can keep updating ----------
// The browser that made the slot keeps a random key; only its hash is stored, and only that key can replace the picture.
const SLOT_RE = /^[a-f0-9]{16}$/, KEY_RE = /^[a-f0-9]{32}$/, MAX_README = 2.5 * 1024 * 1024;
const sha = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
function pngSize(buf) { const b = new Uint8Array(buf); if (b.length < 24 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null; const v = new DataView(buf); return { w: v.getUint32(16), h: v.getUint32(20) }; }
async function readmeAuth(request, env, url) {
  if (!env.PREVIEWS) return { res: new Response('README images are not set up', { status: 503 }) };
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return { res: new Response('Forbidden', { status: 403 }) };
  const slot = url.searchParams.get('slot') || '', key = request.headers.get('X-Canvy-Key') || '';
  if (!SLOT_RE.test(slot) || !KEY_RE.test(key)) return { res: new Response('Bad slot or key', { status: 400 }) };
  const kh = await sha('canvy-readme|' + key);
  const cur = await env.PREVIEWS.getWithMetadata('r:' + slot, { type: 'stream' }); if (cur.value && cur.value.cancel) cur.value.cancel();
  if (cur.metadata && cur.metadata.kh !== kh) return { res: new Response('This README image belongs to someone else', { status: 403 }) };
  return { slot, kh, exists: !!cur.metadata, meta: cur.metadata };
}
async function putReadme(request, env, url) {
  const a = await readmeAuth(request, env, url); if (a.res) return a.res;
  const buf = await request.arrayBuffer();
  if (buf.byteLength > MAX_README) return new Response('Too large', { status: 413 });
  const size = pngSize(buf);
  if (!size || size.w < 16 || size.h < 16 || size.w > 4096 || size.h > 4096) return new Response('Expected a PNG up to 4096x4096', { status: 415 });
  let title = ''; try { title = decodeURIComponent(request.headers.get('X-Canvy-Title') || '').slice(0, 120); } catch { }
  await env.PREVIEWS.put('r:' + a.slot, buf, { metadata: { kh: a.kh, t: title, w: size.w, h: size.h, u: Date.now() }, expirationTtl: TTL });
  return new Response(null, { status: 204 });
}
async function putReadmeDiagram(request, env, url) {
  const a = await readmeAuth(request, env, url); if (a.res) return a.res;
  if (!a.exists) return new Response('Upload the picture first', { status: 409 });
  const code = (await request.text()).trim();
  if (!code || code.length > MAX_CODE || !CODE_RE.test(code)) return new Response('Bad diagram', { status: 400 });
  await env.PREVIEWS.put('rc:' + a.slot, code, { expirationTtl: TTL });
  return new Response(null, { status: 204 });
}
async function getReadmeImage(env, slot, request) {
  const r = env.PREVIEWS && SLOT_RE.test(slot) ? await env.PREVIEWS.getWithMetadata('r:' + slot, { type: 'arrayBuffer' }) : null;
  if (!r || !r.value) return new Response('Not found', { status: 404 });
  const etag = '"' + ((r.metadata && r.metadata.u) || 0) + '"';
  const h = { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300', ETag: etag };
  if (request.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: h });
  return new Response(r.value, { headers: h });
}
async function readmePage(env, url, slot) {
  let title = '', code = '';
  if (env.PREVIEWS && SLOT_RE.test(slot)) {
    const r = await env.PREVIEWS.getWithMetadata('r:' + slot, { type: 'stream' }); if (r.value && r.value.cancel) r.value.cancel(); title = (r.metadata && r.metadata.t) || '';
    const c = await env.PREVIEWS.get('rc:' + slot, { type: 'text' }); if (c && CODE_RE.test(c)) code = c;
  }
  return htmlPage(url, { name: title || 'Canvy diagram', img: url.origin + '/r/' + slot + '.png', canonical: url.origin + '/r/' + slot, code, large: true });
}
function htmlPage(url, { name, img, canonical, code, large }) {
  const desc = 'แผนภาพที่วาดด้วย Canvy เปิดลิงก์เพื่อดูและแก้ไขสำเนาของคุณ · A hand-drawn diagram made with Canvy. Open the link to view and edit your own copy.';
  const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} · Canvy</title><meta name="description" content="${esc(desc)}"><meta name="robots" content="noindex">
<meta property="og:type" content="website"><meta property="og:site_name" content="Canvy"><meta property="og:title" content="${esc(name)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}">
<meta property="og:image" content="${esc(img)}">${large ? '' : '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'}<meta property="og:image:alt" content="${esc(name)}">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(name)}"><meta name="twitter:image" content="${esc(img)}">
<link rel="icon" href="/favicon.svg"><script>var D=${JSON.stringify(code)};location.replace('/app/'+location.search+(location.hash||(D?'#d='+D:'')))</script>
</head><body style="font-family:system-ui;padding:40px"><p><a href="/app/">Open in Canvy</a></p></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' } });
}

async function getPreviewImage(env, id) {
  const r = env.PREVIEWS && ID_RE.test(id) ? await env.PREVIEWS.getWithMetadata('pv:' + id, { type: 'arrayBuffer', cacheTtl: 86400 }) : null;
  if (!r || !r.value) return Response.redirect(new URL('/og-image.png', 'https://canvy.thasala.dev').href, 302);
  return new Response(r.value, { headers: { 'Content-Type': (r.metadata && r.metadata.ct) || 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
}
async function sharePage(env, url, id) {
  let title = '', code = '';
  if (env.PREVIEWS && ID_RE.test(id)) {
    const r = await env.PREVIEWS.getWithMetadata('pv:' + id, { type: 'stream', cacheTtl: 86400 }); if (r.value && r.value.cancel) r.value.cancel(); title = (r.metadata && r.metadata.t) || '';
    const c = await env.PREVIEWS.get('d:' + id, { type: 'text', cacheTtl: 86400 }); if (c && CODE_RE.test(c)) code = c;
  }
  return htmlPage(url, { name: title || 'Canvy diagram', img: url.origin + '/s/' + id + '.jpg', canonical: url.origin + '/s/' + id, code });
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const cloud = await handleCloud(request, env, url); if (cloud) return cloud;
    const ai = await handleAi(request, env, url); if (ai) return ai;
    if (url.pathname === '/api/readme' || url.pathname === '/api/readme-diagram') {
      if (request.method !== 'PUT') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'PUT' } });
      return url.pathname === '/api/readme' ? putReadme(request, env, url) : putReadmeDiagram(request, env, url);
    }
    const rm = url.pathname.match(/^\/r\/([a-f0-9]{16})(\.png)?$/);
    if (rm && (request.method === 'GET' || request.method === 'HEAD')) return rm[2] ? getReadmeImage(env, rm[1], request) : readmePage(env, url, rm[1]);
    if (url.pathname === '/api/share') {
      if (request.method === 'PUT') return putShare(request, env, url);
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'PUT' } });
    }
    if (url.pathname === '/api/preview') {
      if (request.method === 'PUT') return putPreview(request, env, url);
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'PUT' } });
    }
    const sm = url.pathname.match(/^\/s\/([a-f0-9]{16})(\.jpg|\.png)?$/);
    if (sm && (request.method === 'GET' || request.method === 'HEAD')) return sm[2] ? getPreviewImage(env, sm[1]) : sharePage(env, url, sm[1]);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (url.pathname === '/mcp' || url.pathname === '/mcp/') {
      // Stateless server: no server-to-client stream, no sessions to end.
      if (request.method === 'GET' || request.method === 'DELETE') return json({ name: SERVER_INFO.title, version: SERVER_INFO.version, transport: 'streamable-http (stateless): send JSON-RPC with POST', tools: TOOLS.map(t => t.name), how_to_connect: 'In Claude: Settings → Connectors → Add custom connector, and paste ' + url.origin + '/mcp' }, 405);
      if (request.method !== 'POST') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST', ...CORS } });
      const text = await request.text();
      if (text.length > MAX_BODY) return json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Request too large' } }, 413);
      let msg;
      try { msg = JSON.parse(text); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
      const app = /\.workers\.dev$|^localhost$|^127\./.test(url.hostname) ? APP_URL : url.origin + '/app/';
      // an API key turns on the tools that save to the person's account
      const sentKey = /^Bearer\s+cvy_/.test(request.headers.get('Authorization') || '');
      const me = sentKey ? await whoIs(request, env) : null;
      if (sentKey && !me) return json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'That Canvy API key is not valid. Make a new one in Canvy: your picture (top right) → API key for AI agents.' } }, 401);
      const short = p => ({ ...p, short_url: url.origin + '/p/' + p.id });
      const api = me && {
        create: async b => { const r = await createProject(env, me.sub, b); return r.error ? r : { project: short(r.project) }; },
        update: async (id, b) => { const r = await updateProject(env, me.sub, id, b); return r.error ? r : { project: short(r.project) }; },
        list: async () => ({ projects: (await listProjects(env, me.sub)).map(short) }),
        get: async id => { const p = /^[A-Za-z0-9]{8}$/.test(id) && await (env.CLOUD || env.PREVIEWS).get('proj:' + id, { type: 'json' }); return !p ? { error: 'No diagram with that id' } : p.owner !== me.sub ? { error: 'That diagram belongs to someone else' } : { project: short(p) }; }
      };
      const one = async m => {
        if (api && m && m.method === 'tools/call' && ACCOUNT_TOOL_NAMES.has(m.params?.name) && 'id' in m)
          return { jsonrpc: '2.0', id: m.id, result: await callAccountTool(m.params.name, m.params.arguments || {}, api) };
        const out = handleMessage(m, app, api ? ACCOUNT_TOOLS : []);
        // create_diagram also gets a short link (no account needed) when storage is set up
        if (m && m.method === 'tools/call' && m.params?.name === 'create_diagram' && out?.result && !out.result.isError && (env.CLOUD || env.PREVIEWS)) {
          const a = m.params.arguments || {};
          try { const r = await createProject(env, null, { src: a.diagram, title: a.title || 'Canvy diagram', dir: a.direction, style: a.style }, request); if (!r.error) addShortLink(out.result, url.origin + '/p/' + r.project.id); } catch { }
        }
        return out;
      };
      if (Array.isArray(msg)) {
        const out = (await Promise.all(msg.map(one))).filter(Boolean);
        return out.length ? json(out) : new Response(null, { status: 202, headers: CORS });
      }
      const out = await one(msg);
      return out ? json(out) : new Response(null, { status: 202, headers: CORS });
    }

    if (url.pathname === '/' || url.pathname === '') {
      return json({
        name: SERVER_INFO.title, version: SERVER_INFO.version,
        mcp_endpoint: url.origin + '/mcp', transport: 'streamable-http (stateless)',
        tools: TOOLS.map(t => t.name), editor: APP_URL,
        how_to_connect: 'In Claude: Settings → Connectors → Add custom connector, and paste the mcp_endpoint URL.'
      });
    }
    return new Response('Not found', { status: 404, headers: CORS });
  }
};

#!/usr/bin/env node
// Canvy MCP server over stdio, for Claude Desktop (as a .mcpb bundle) and Claude Code / other local MCP clients.
// Run:  npx -y github:kimookpong/canvy     or     node mcp/server.mjs
// No dependencies. create_diagram writes links, and asks Canvy for a short link (/p/<id>) unless CANVY_SHORT_LINKS=0. With CANVY_API_KEY set (made in Canvy:
// your picture → API key for AI agents) it also offers save_diagram and list_my_diagrams, which call the Canvy API.
import { handleMessage, ACCOUNT_TOOLS, ACCOUNT_TOOL_NAMES, callAccountTool, addShortLink } from './core.mjs';
import { createInterface } from 'node:readline';

const RAW_KEY = (process.env.CANVY_API_KEY || '').trim(), KEY = /^cvy_[A-Za-z0-9]{32,64}$/.test(RAW_KEY) ? RAW_KEY : '';
if (RAW_KEY && !KEY && !RAW_KEY.startsWith('${')) process.stderr.write('canvy-mcp: CANVY_API_KEY does not look like a Canvy key (cvy_…); saving is off\n');
const BASE = (process.env.CANVY_URL || 'https://canvy.thasala.dev').replace(/\/+$/, '');
const send = m => process.stdout.write(JSON.stringify(m) + '\n');

async function call(method, path, body) {
  try {
    const r = await fetch(BASE + path, { method, headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return { error: j.error || `Canvy answered ${r.status}` };
    return j;
  } catch (e) { return { error: 'Could not reach Canvy: ' + (e && e.message || e) }; }
}
const api = KEY && {
  create: async b => { const j = await call('POST', '/api/projects', b); return j.error ? j : { project: j }; },
  update: async (id, b) => { const j = await call('PUT', '/api/projects/' + id, b); return j.error ? j : { project: j }; },
  list: async () => call('GET', '/api/projects'),
  get: async id => { const j = await call('GET', '/api/projects/' + id); return j.error ? j : j.mine ? { project: j } : { error: 'That diagram belongs to someone else' }; }
};
async function one(m) {
  if (api && m && m.method === 'tools/call' && ACCOUNT_TOOL_NAMES.has(m.params?.name) && 'id' in m)
    return { jsonrpc: '2.0', id: m.id, result: await callAccountTool(m.params.name, m.params.arguments || {}, api) };
  const out = handleMessage(m, undefined, api ? ACCOUNT_TOOLS : []);
  // create_diagram also gets a short link from Canvy (no account needed); CANVY_SHORT_LINKS=0 turns this off
  if (m && m.method === 'tools/call' && m.params?.name === 'create_diagram' && out?.result && !out.result.isError && process.env.CANVY_SHORT_LINKS !== '0') {
    const a = m.params.arguments || {};
    try {
      const r = await fetch(BASE + '/api/projects', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ diagram: a.diagram, title: a.title || 'Canvy diagram', dir: a.direction, style: a.style }), signal: AbortSignal.timeout(5000) });
      if (r.ok) addShortLink(out.result, (await r.json()).short_url);
    } catch { }
  }
  return out;
}

const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
let pending = 0, closed = false;
rl.on('line', async line => {
  line = line.trim(); if (!line) return;
  let msg;
  try { msg = JSON.parse(line); } catch { send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  pending++;
  try {
    if (Array.isArray(msg)) { const out = (await Promise.all(msg.map(one))).filter(Boolean); if (out.length) send(out); }
    else { const out = await one(msg); if (out) send(out); }
  } catch (e) {
    process.stderr.write('canvy-mcp: ' + (e && e.stack || e) + '\n');
    if (msg && 'id' in msg) send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: 'Internal error' } });
  } finally { pending--; if (closed && !pending) process.exit(0); }
});
rl.on('close', () => { closed = true; if (!pending) process.exit(0); });
process.stderr.write('canvy-mcp ready (stdio)' + (KEY ? ', saving to your Canvy account is on' : '') + '\n');

// Canvy's default AI for the chat panel (app/chat.js): the browser asks here, and the Worker asks the model with its own key.
//   GET  /api/ai       -> { enabled, model, limit, left, signed_in }
//   POST /api/ai/chat  { messages: [{ role, content }], diagram } -> the model's reply as server-sent events
// It is off until BOTH are set: the secret TYPHOON_API_KEY (wrangler secret put) and the variable AI_ENABLED = "1".
// The model, the instructions and the reply length are fixed here, so the key cannot be used as a general-purpose AI.
// Nothing people write is stored or logged. People who use their own AI never come through this file.
import { buildMessages, MAX_TURNS, MAX_MESSAGE, MAX_DIAGRAM } from '../app/ai-prompt.js';
import { whoIs } from './cloud.mjs';

const MAX_BODY = 400 * 1024, MAX_TOTAL = 24000, MAX_REPLY_TOKENS = 2048, TIMEOUT = 90000;
// A little under Typhoon's limits for one key (5 a second, 200 a minute), shared by everyone
const PER_SECOND = 4, PER_MINUTE = 180;

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
const fail = (status, code, error, headers) => json({ error, code }, status, headers);
const hash = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
const num = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? n : d; };
const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // days turn over at midnight in Thailand
export const aiReady = env => !!(env.TYPHOON_API_KEY && env.AI_ENABLED === '1' && env.AI_QUOTA);

// Counts questions. One object for the whole site: a Durable Object handles one count at a time, so sending many
// requests at once cannot slip past the limit (Workers KV cannot promise that).
export class AiQuota {
  constructor(state) { this.state = state; this.recent = []; this.line = Promise.resolve(); }
  fetch(request) { const run = this.line.then(() => this.handle(request)); this.line = run.catch(() => { }); return run; }
  async handle(request) {
    const { op, who, day, limit } = await request.json(), st = this.state.storage, key = `d:${day}:${who}`;
    const used = (await st.get(key)) || 0;
    if (op === 'peek') return json({ left: Math.max(0, limit - used) });
    if (op === 'refund') { if (used > 0) await st.put(key, used - 1); return json({ left: Math.max(0, limit - used + 1) }); }
    if (used >= limit) return json({ ok: false, reason: 'day', left: 0 });
    const now = Date.now(); this.recent = this.recent.filter(t => now - t < 60000);
    if (this.recent.length >= PER_MINUTE || this.recent.filter(t => now - t < 1000).length >= PER_SECOND) return json({ ok: false, reason: 'busy', left: limit - used });
    this.recent.push(now); await st.put(key, used + 1);
    if (!(await st.getAlarm())) await st.setAlarm(now + 36e5 * 24);
    return json({ ok: true, left: limit - used - 1 });
  }
  // once a day: forget the counts of past days
  async alarm() {
    const st = this.state.storage, keep = `d:${today()}:`, all = await st.list({ prefix: 'd:' });
    const old = [...all.keys()].filter(k => !k.startsWith(keep));
    for (let i = 0; i < old.length; i += 128) await st.delete(old.slice(i, i + 128));
    if (all.size > old.length) await st.setAlarm(Date.now() + 36e5 * 24);
  }
}
async function quota(env, op, person) {
  const r = await env.AI_QUOTA.get(env.AI_QUOTA.idFromName('all')).fetch('https://quota/', { method: 'POST', body: JSON.stringify({ op, ...person }) });
  return r.json();
}
// Signed-in people are counted by account, others by address. Only a hash that changes every day is kept.
async function personOf(request, env) {
  const me = await whoIs(request, env), day = today();
  if (me && me.via === 'cookie') return { who: 'u' + await hash(day + '|' + me.sub), day, limit: num(env.AI_DAILY_USER, 100), signedIn: true };
  return { who: 'a' + await hash(day + '|' + (request.headers.get('CF-Connecting-IP') || 'local')), day, limit: num(env.AI_DAILY_ANON, 20), signedIn: false };
}

async function chat(request, env, url) {
  if (request.headers.get('Origin') !== url.origin) return fail(403, 'forbidden', 'Forbidden');
  if (!aiReady(env)) return fail(503, 'off', 'The default AI is not switched on');
  if ((+request.headers.get('Content-Length') || 0) > MAX_BODY) return fail(413, 'long', 'Too long');
  const text = await request.text(); if (text.length > MAX_BODY) return fail(413, 'long', 'Too long');
  let body; try { body = JSON.parse(text); } catch { return fail(400, 'bad', 'Send JSON'); }
  const turns = body && Array.isArray(body.messages) ? body.messages.slice(-MAX_TURNS) : [];
  const good = turns.length && turns.every(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim() && m.content.length <= MAX_MESSAGE);
  if (!good || turns[turns.length - 1].role !== 'user') return fail(400, 'bad', 'messages must be user and assistant turns, ending with the user');
  const diagram = typeof body.diagram === 'string' ? body.diagram.slice(0, MAX_DIAGRAM) : '';
  // drop the oldest turns when the conversation gets long
  let total = turns.reduce((n, m) => n + m.content.length, 0); while (turns.length > 1 && total > MAX_TOTAL) total -= turns.shift().content.length;

  const person = await personOf(request, env), q = await quota(env, 'take', person);
  if (!q.ok) return q.reason === 'day' ? fail(429, 'day', 'No questions left today', { 'X-Canvy-Left': '0' }) : fail(429, 'busy', 'Many people are asking right now. Try again in a moment.', { 'Retry-After': '5' });
  let r;
  try {
    r = await fetch((env.AI_BASE_URL || 'https://api.opentyphoon.ai/v1').replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.TYPHOON_API_KEY }, signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ model: env.AI_MODEL || 'typhoon-v2.5-30b-a3b-instruct', stream: true, temperature: 0.3, max_tokens: MAX_REPLY_TOKENS, messages: buildMessages(turns, diagram) })
    });
  } catch (e) { r = null; console.error('ai: could not reach the model', e && e.name); }
  if (!r || !r.ok || !r.body) {
    if (r) { console.error('ai: the model answered', r.status); if (r.body) await r.body.cancel().catch(() => { }); }
    await quota(env, 'refund', person); // a question that got no answer does not count
    return r && r.status === 429 ? fail(429, 'busy', 'Many people are asking right now. Try again in a moment.', { 'Retry-After': '5' }) : fail(502, 'down', 'The AI did not answer');
  }
  return new Response(r.body, { headers: { 'Content-Type': r.headers.get('Content-Type') || 'text/event-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Canvy-Left': String(q.left) } });
}

export async function handleAi(request, env, url) {
  if (url.pathname === '/api/ai') {
    if (request.method !== 'GET') return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET' } });
    if (!aiReady(env)) return json({ enabled: false });
    const p = await personOf(request, env), q = await quota(env, 'peek', p);
    return json({ enabled: true, model: env.AI_MODEL || 'typhoon-v2.5-30b-a3b-instruct', limit: p.limit, left: q.left, signed_in: p.signedIn });
  }
  if (url.pathname === '/api/ai/chat') return request.method === 'POST' ? chat(request, env, url) : new Response('Method Not Allowed', { status: 405, headers: { Allow: 'POST' } });
  return null;
}

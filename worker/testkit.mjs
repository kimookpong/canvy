// Test helpers for the Worker: an in-memory Workers KV and a stand-in for Google's token endpoint.
// Used by worker/test.mjs (API tests) and tests/worker-server.mjs (a local server for browser tests).

export function memKV() {
  const m = new Map();
  const val = (v, type) => v == null ? null : type === 'json' ? JSON.parse(typeof v === 'string' ? v : new TextDecoder().decode(v)) : type === 'arrayBuffer' ? (typeof v === 'string' ? new TextEncoder().encode(v).buffer : v) : type === 'stream' ? new Response(v).body : typeof v === 'string' ? v : new TextDecoder().decode(v);
  return {
    _map: m,
    async get(k, o) { const e = m.get(k); return e ? val(e.v, typeof o === 'string' ? o : o && o.type) : null; },
    async getWithMetadata(k, o) { const e = m.get(k); return e ? { value: val(e.v, typeof o === 'string' ? o : o && o.type), metadata: e.meta || null } : { value: null, metadata: null }; },
    async put(k, v, o = {}) { if (v instanceof ArrayBuffer || ArrayBuffer.isView(v)) v = v instanceof ArrayBuffer ? v.slice(0) : v.buffer.slice(0); m.set(k, { v, meta: o.metadata || null, ttl: o.expirationTtl || 0 }); },
    async delete(k) { m.delete(k); },
    async list({ prefix = '', cursor, limit = 1000 } = {}) {
      const keys = [...m.keys()].filter(k => k.startsWith(prefix)).sort(), start = cursor ? +cursor : 0, page = keys.slice(start, start + limit);
      return { keys: page.map(name => ({ name, metadata: m.get(name).meta })), list_complete: start + limit >= keys.length, cursor: String(start + limit) };
    }
  };
}

const b64u = o => Buffer.from(JSON.stringify(o)).toString('base64url');
// Replaces globalThis.fetch for https://oauth2.googleapis.com/token; the "code" picks the Google account.
export function fakeGoogle(clientId, accounts = {}) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const u = typeof input === 'string' ? input : input.url;
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      const body = new URLSearchParams(init && init.body ? String(init.body) : '');
      const who = accounts[body.get('code')];
      if (!who || body.get('client_id') !== clientId) return new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 });
      const claims = { iss: 'https://accounts.google.com', aud: clientId, exp: Math.floor(Date.now() / 1000) + 3600, email_verified: true, ...who };
      return new Response(JSON.stringify({ id_token: b64u({ alg: 'RS256' }) + '.' + b64u(claims) + '.sig', access_token: 'x' }), { headers: { 'Content-Type': 'application/json' } });
    }
    return real(input, init);
  };
  return () => { globalThis.fetch = real; };
}

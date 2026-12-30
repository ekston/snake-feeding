// Shared feeding log. Anyone can read it; writing needs the PIN stored in the Worker secret PIN.
// Bindings: DB (D1 database), PIN (secret). Tables: see schema.sql.
const ORIGIN = 'https://ekston.github.io';
const HEAD = {
  'Access-Control-Allow-Origin': ORIGIN, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400',
  'Vary': 'Origin', 'Cache-Control': 'no-store',
};
const WINDOW = 15 * 60 * 1000, TRIES = 10;
const reply = (body, status = 200) => Response.json(body, { status, headers: HEAD });
const ID = /^[a-z0-9-]{1,40}$/, FEED = /^(\d{4}-\d{2}-\d{2})_([a-z0-9-]{1,40})$/;
const num = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const text = (v, n) => typeof v === 'string' && v.length <= n;
const realDay = s => { const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };

async function samePin(given, pin) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, pin].map(s => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(a, b);
}
async function state(db) {
  const { results } = await db.prepare(
    "SELECT * FROM (SELECT path, data FROM docs WHERE path LIKE 'feedings/%' ORDER BY path DESC LIMIT 2000) UNION ALL SELECT path, data FROM docs WHERE path LIKE 'snakes/%'").all();
  const out = { snakes: [], feedings: [] };
  for (const r of results) { const [c, id] = r.path.split('/'); out[c].push({ id, data: JSON.parse(r.data) }); }
  return out;
}
const RULES = {
  name: v => text(v, 40) && v.length > 0, size: v => num(v, 1, 1000), every: v => num(v, 1, 365), active: v => typeof v === 'boolean',
  look: v => ['white', 'gold', 'dark'].includes(v), marks: v => text(v, 200), alias: v => text(v, 40), morph: v => text(v, 100),
  note: v => text(v, 300), weight: v => num(v, 1, 100000), photo: v => /^[a-z0-9-]+\.jpg$/.test(v),
};
function checkSnake(d, whole) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return false;
  return Object.entries(d).every(([k, v]) => Object.hasOwn(RULES, k) && RULES[k](v)) && (!whole || ['name', 'size', 'every', 'active'].every(k => k in d));
}

export default {
  async fetch(request, env) {
    try {
      const { pathname } = new URL(request.url);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEAD });
      if (request.method === 'GET' && pathname === '/state') return reply(await state(env.DB));
      if (request.method !== 'POST' || pathname !== '/write') return reply({ error: 'not_found' }, 404);
      if (!env.PIN) return reply({ error: 'no_pin_set' }, 503);

      const ip = request.headers.get('CF-Connecting-IP') || 'unknown', now = Date.now();
      const f = await env.DB.prepare('SELECT COUNT(*) AS n FROM fails WHERE ip = ? AND at > ?').bind(ip, now - WINDOW).first();
      if (f.n >= TRIES) return reply({ error: 'too_many_tries' }, 429);
      const given = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
      let pin = ''; try { pin = decodeURIComponent(given); } catch {}
      if (!pin || !await samePin(pin, env.PIN)) {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM fails WHERE at <= ?').bind(now - WINDOW),
          env.DB.prepare('INSERT INTO fails (ip, at) VALUES (?, ?)').bind(ip, now)]);
        return reply({ error: 'wrong_pin' }, 401);
      }

      if (+(request.headers.get('Content-Length') || 0) > 4096) return reply({ error: 'bad_request' }, 400);
      let body; try { body = JSON.parse((await request.text()).slice(0, 4096)); } catch { return reply({ error: 'bad_request' }, 400); }
      const { op, path, data } = body || {};
      const [c, id, extra] = String(path).split('/'), at = new Date().toISOString();
      const bad = () => reply({ error: 'bad_request' }, 400);
      if (extra !== undefined || !id) return bad();
      const put = d => env.DB.prepare('INSERT INTO docs (path, data, updated) VALUES (?1, ?2, ?3) ON CONFLICT(path) DO UPDATE SET data = ?2, updated = ?3').bind(path, JSON.stringify(d), at).run();

      if (c === 'feedings') {
        const m = FEED.exec(id); if (!m || !realDay(m[1])) return bad();
        if (op === 'delete') await env.DB.prepare('DELETE FROM docs WHERE path = ?').bind(path).run();
        else if (op === 'set') {
          if (!data || !['given', 'fed', 'refused'].includes(data.result) || !num(data.grams, 1, 1000) || !num(data.count, 1, 5) || !(data.note === undefined || text(data.note, 300))) return bad();
          if (!await env.DB.prepare('SELECT 1 FROM docs WHERE path = ?').bind('snakes/' + m[2]).first()) return bad();
          // `given` is when the rat went in. It stays on the entry when the result changes to fed or refused.
          const old = await env.DB.prepare('SELECT data FROM docs WHERE path = ?').bind(path).first();
          const given = (old && JSON.parse(old.data).given) || (data.result === 'given' ? at : null);
          await put({ snake: m[2], date: m[1], result: data.result, grams: data.grams, count: data.count, ...(data.note ? { note: data.note } : {}), ...(given ? { given } : {}), at });
        } else return bad();
      } else if (c === 'snakes' && ID.test(id)) {
        if (op === 'set' && checkSnake(data, true)) await put(data);
        else if (op === 'update' && checkSnake(data, false)) {
          const r = await env.DB.prepare('UPDATE docs SET data = json_patch(data, ?), updated = ? WHERE path = ?').bind(JSON.stringify(data), at, path).run();
          if (!r.meta.changes) return bad();
        } else return bad();
      } else return bad();
      return reply(await state(env.DB));
    } catch (e) {
      console.error(JSON.stringify({ message: 'request failed', error: String(e) }));
      return reply({ error: 'server_error' }, 500);
    }
  },
};

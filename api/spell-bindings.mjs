// Vercel function. The read/write Redis token and publishing key stay on the server.
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

const record = 'arcane:spell-bindings:v1';
const digest = value => createHash('sha256').update(value).digest();
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const url = process.env.KV_REST_API_URL, token = process.env.KV_REST_API_TOKEN;
  if (!url || !token) return res.status(503).json({ error: 'Shared spell storage is not configured.' });
  const redis = async command => {
    const response = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify(command), signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('storage unavailable');
    const data = await response.json();
    if (data.error) throw new Error('storage error');
    return data.result;
  };
  try {
    if (req.method === 'GET') {
      const raw = await redis(['GET', record]);
      return res.json(raw ? JSON.parse(raw) : { version: '', bindings: null });
    }
    if (req.method !== 'PUT') { res.setHeader('Allow','GET, PUT'); return res.status(405).end(); }
    const key = process.env.ARCANE_PUBLISH_KEY;
    if (!key || !timingSafeEqual(digest(req.headers.authorization ?? ''),digest('Bearer ' + key))) return res.status(403).end();
    const { bindings, version } = req.body ?? {};
    if (!bindings || Array.isArray(bindings) || typeof bindings !== 'object' || typeof version !== 'string') return res.status(400).end();
    const entries = Object.entries(bindings);
    if (entries.length < 1 || entries.length > 100 || entries.some(([id,g]) => !/^spell-\d{1,3}$/.test(id) || typeof g !== 'string' || !/^[a-z0-9-]{1,40}$/.test(g)) || new Set(Object.values(bindings)).size !== entries.length) return res.status(400).end();
    const update = { version: randomUUID(), bindings };
    const saved = await redis(['EVAL', "local old=redis.call('GET',KEYS[1]); local ver=''; if old then ver=cjson.decode(old).version end; if ver~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1", 1, record, version, JSON.stringify(update)]);
    return saved === 1 ? res.json(update) : res.status(409).end();
  } catch { return res.status(503).json({error:'Shared spell storage is unavailable.'}); }
}

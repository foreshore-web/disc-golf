import { createHmac, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { clean } from '../public/fields.js';
import { render } from '../public/page.js';
import defaults from './default-content.js';
import { forecast } from './forecast.js';
import { read, write } from './store.js';

const DAY = 86400;
const MAX_IMAGE = 4e6;
const MIN_PASSWORD = 12;
const password = () => { const p = process.env.ADMIN_PASSWORD || ''; return p.length >= MIN_PASSWORD ? p : null; };
let keyFor, key;
const signingKey = () => {
  const p = password();
  if (keyFor !== p) { key = scryptSync(p, 'belfast-session', 32); keyFor = p; }
  return key;
};
const sign = (v) => createHmac('sha256', signingKey()).update(v).digest('base64url');
const same = (a, b) => { const h = (x) => createHmac('sha256', 'cmp').update(String(x)).digest(); return timingSafeEqual(h(a), h(b)); };

function signedIn(req) {
  if (!password()) return false;
  const [exp, mac] = (/(?:^|;\s*)session=([^;]+)/.exec(req.headers.cookie || '')?.[1] || '').split('.');
  return !!mac && same(mac, sign(exp)) && Number(exp) > Date.now() / 1000;
}

// shortcut: login attempts are counted per server instance; add a Vercel Firewall rate limit on /api/login if it gets hammered.
const tries = new Map();
function tooMany(ip) {
  const now = Date.now(), recent = (tries.get(ip) || []).filter((t) => now - t < 15 * 60e3);
  if (tries.size > 5000) tries.clear();
  tries.set(ip, [...recent, now]);
  return recent.length >= 10;
}

async function body(req, limit) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > limit) throw Object.assign(new Error('Too large'), { status: 413 }); chunks.push(c); }
  return Buffer.concat(chunks);
}
const json = async (req) => { try { return JSON.parse(await body(req, 5e5)); } catch (e) { throw e.status ? e : Object.assign(new Error('Bad request'), { status: 400 }); } };

function imageType(b) {
  if (b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'webp';
}
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

async function load() {
  const raw = await read('content.json');
  const saved = raw ? JSON.parse(raw) : { rev: 0 };
  return { rev: saved.rev, content: clean(saved.content, defaults) };
}
async function save(content) {
  const old = await read('content.json');
  await write('content.previous.json', old || JSON.stringify({ content: defaults }), 'application/json');
  const next = { rev: Date.now(), content: clean(content, defaults) };
  await write('content.json', JSON.stringify(next), 'application/json');
  return next;
}

export default async function handler(req, res) {
  const send = (status, data, headers = {}) => {
    const isJson = !Buffer.isBuffer(data) && typeof data !== 'string';
    res.writeHead(status, { 'Content-Type': isJson ? 'application/json' : 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(isJson ? JSON.stringify(data) : data);
  };
  const { pathname } = new URL(req.url, 'http://x');
  const route = `${req.method === 'HEAD' ? 'GET' : req.method} ${pathname}`;
  try {
    if (route === 'GET /') {
      let content;
      // A storage outage should not take the public site down.
      try { ({ content } = await load()); } catch (e) { console.error('content load failed', e); content = clean({}, defaults); }
      return send(200, render(content));
    }
    if (req.method === 'GET' && pathname.startsWith('/media/')) {
      const name = pathname.slice(7);
      const img = /^[\w-]+\.(jpg|png|webp)$/.test(name) && await read('media/' + name);
      return img ? send(200, img, { 'Content-Type': MIME[name.split('.').pop()], 'Cache-Control': 'public, max-age=31536000, immutable' }) : send(404, 'Not found');
    }
    if (route === 'GET /api/forecast') return send(200, await forecast(), { 'Cache-Control': 'public, max-age=900, s-maxage=1800, stale-while-revalidate=7200' });
    const cookie = (v, age) => ({ 'Set-Cookie': `session=${v}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.VERCEL ? '; Secure' : ''}` });
    if (route === 'POST /api/login') {
      if (!password()) return send(503, { error: `Set ADMIN_PASSWORD (${MIN_PASSWORD} characters or more) on the server first.` });
      const ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || '';
      if (tooMany(ip)) return send(429, { error: 'Too many tries. Wait 15 minutes, then try again.' });
      if (!same((await json(req)).password, password())) return send(401, { error: 'That password is not right.' });
      tries.delete(ip);
      const exp = Math.floor(Date.now() / 1000) + 30 * DAY;
      return send(200, { ok: true }, cookie(`${exp}.${sign(String(exp))}`, 30 * DAY));
    }
    if (route === 'POST /api/logout') return send(200, { ok: true }, cookie('', 0));
    if (!pathname.startsWith('/api/')) return send(404, 'Not found');
    if (!signedIn(req)) return send(401, { error: 'Sign in again to continue.' });

    if (route === 'GET /api/content') return send(200, await load());
    if (route === 'PUT /api/content') {
      const { rev, content } = await json(req);
      if (!content || typeof content !== 'object') return send(400, { error: 'Nothing to publish.' });
      if ((await load()).rev !== rev) return send(409, { error: 'Someone else published since you opened this page. Reload to get their changes.' });
      return send(200, await save(content));
    }
    if (route === 'POST /api/restore') {
      const prev = await read('content.previous.json');
      return prev ? send(200, await save(JSON.parse(prev).content)) : send(404, { error: 'There is no earlier version yet.' });
    }
    if (route === 'POST /api/upload') {
      const img = await body(req, MAX_IMAGE), ext = imageType(img);
      if (!ext) return send(415, { error: 'Use a JPG, PNG or WebP photo.' });
      const name = `${randomUUID()}.${ext}`;
      await write('media/' + name, img, MIME[ext]);
      return send(200, { src: '/media/' + name });
    }
    return send(404, { error: 'Not found' });
  } catch (e) {
    if (!e.status) console.error(route, e);
    return send(e.status || 500, { error: e.status ? e.message : 'The server could not finish that. Try again in a minute.' });
  }
}

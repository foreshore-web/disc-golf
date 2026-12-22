import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.ADMIN_PASSWORD = 'correct horse battery';
process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), 'bdg-'));
const { default: handler } = await import('./lib/app.js');
const server = createServer(handler).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
test.after(() => server.close());
const base = `http://127.0.0.1:${server.address().port}`;
let cookie = '';
const call = (p, method = 'GET', body) => fetch(base + p, { method, headers: { cookie }, body: body && (Buffer.isBuffer(body) ? body : JSON.stringify(body)) });

test('site: signed-out visitors can read but not edit', async () => {
  const html = await (await call('/')).text();
  for (const s of ['Hang Man', 'square.link', 'docs.google.com/forms', 'clubhouse.webp', 'harvesthosts']) assert.ok(html.includes(s), s);
  assert.equal((await call('/api/content', 'PUT', { rev: 0, content: {} })).status, 401);
  assert.equal((await call('/api/upload', 'POST', Buffer.from('x'))).status, 401);
  cookie = `session=${Math.floor(Date.now() / 1000) + 999}.forged`;
  assert.equal((await call('/api/content')).status, 401);
  assert.equal((await call('/api/login', 'POST', { password: 'nope' })).status, 401);
});

test('admin: publish, conflict, cleaning, undo, upload', async () => {
  const r = await call('/api/login', 'POST', { password: 'correct horse battery' });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/);
  cookie = r.headers.get('set-cookie').split(';')[0];
  const { rev, content } = await (await call('/api/content')).json();
  assert.equal(content.contact.facebook.startsWith('https://'), true);

  content.passes.items[0].price = 12;
  content.passes.items[0].link = 'javascript:alert(1)';
  content.passes.items[2].show = 'yes';
  content.passes.items.push({ show: true, name: 'Twilight pass', kind: 'other', price: 0, perks: ['After 5'] });
  content.team.items = [{ name: 'Sam Example', role: 'Host' }];
  content.hero.title = '<script>x</script>';
  content.photos.items = [{ src: 'https://evil.test/a.png', alt: '' }];
  content.course.holes.pop();
  content.extra = 1;
  const saved = await (await call('/api/content', 'PUT', { rev, content })).json();
  assert.equal(saved.content.passes.items[0].price, 12);
  assert.equal(saved.content.passes.items[0].link, '');
  assert.equal(saved.content.photos.items[0].src, '');
  assert.equal(saved.content.course.holes.length, 18);
  assert.equal('extra' in saved.content, false);
  const html = await (await call('/')).text();
  assert.ok(html.includes('$12') && html.includes('&lt;script&gt;x') && !html.includes('<script>x'));

  assert.ok(html.includes('Twilight pass') && html.includes('Price coming soon'));
  assert.ok(!html.includes('Half-year') && !html.includes('Sam Example') && !html.includes('Ankit'));
  const undone = await (await call('/api/restore', 'POST')).json();
  assert.equal(undone.content.passes.items[0].price, 10);
  Object.assign(saved, await (await call('/api/content', 'PUT', { rev: undone.rev, content })).json());

  assert.equal((await call('/api/content', 'PUT', { rev, content })).status, 409);
  await new Promise((ok) => setTimeout(ok, 5));
  const second = await (await call('/api/content', 'PUT', { rev: saved.rev, content: { ...saved.content, hero: { title: 'Two', text: '' } } })).json();
  assert.equal(second.content.hero.text, '');
  assert.equal((await (await call('/api/restore', 'POST')).json()).content.hero.title, '<script>x</script>');

  assert.equal((await call('/api/upload', 'POST', Buffer.from('<svg onload=x>'))).status, 415);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const { src } = await (await call('/api/upload', 'POST', png)).json();
  const img = await call(src);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.equal((await call('/media/..%2fcontent.json')).status, 404);
});

test('login: stops guessing', async () => {
  let last; for (let i = 0; i < 12; i++) last = await call('/api/login', 'POST', { password: 'guess' + i });
  assert.equal(last.status, 429);
});

test('forecast: groups readings into local days', async () => {
  const { summarise } = await import('./lib/forecast.js');
  const at = (time, t, extra) => ({ time, data: { instant: { details: { air_temperature: t, wind_speed: 10 } }, ...extra } });
  const six = (code, max, min, mm) => ({ next_6_hours: { summary: { symbol_code: code }, details: { air_temperature_max: max, air_temperature_min: min, precipitation_amount: mm } } });
  const days = summarise([
    at('2026-07-02T02:00:00Z', 12, six('cloudy', 13, 9, 0)), // still July 1 on the Island
    at('2026-07-02T12:00:00Z', 15, six('lightrain', 24, 15, 3)),
    at('2026-07-02T18:00:00Z', 22, six('clearsky_day', 23, 14, 1)),
  ]);
  assert.deepEqual(days.map((d) => d.date), ['Jul 1', 'Jul 2']);
  assert.deepEqual([days[1].high, days[1].low, days[1].text, days[1].wet, days[1].wind], [24, 14, 'Rain', 4, 36]);
});

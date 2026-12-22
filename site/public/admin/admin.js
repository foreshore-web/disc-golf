import { SECTIONS, blank, clean, isUrl } from '/fields.js';
import { render } from '/page.js';

const $ = (s) => document.querySelector(s);
const DRAFT = 'draft';
let live, draft, rev, openKey = 'status', dirty = false;

// Tiny element helper. Text is always set as text, never as HTML.
const h = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) k in e && k !== 'list' ? (e[k] = v) : v != null && e.setAttribute(k, v);
  e.append(...kids.flat().filter((x) => x != null));
  return e;
};
async function api(path, method = 'GET', body) {
  let r;
  try { r = await fetch('/api/' + path, { method, body: body instanceof Blob ? body : body && JSON.stringify(body) }); }
  catch { throw new Error('No connection. Your changes are safe on this device, so try again in a minute.'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'That did not work. Try again in a minute.'), { status: r.status });
  return data;
}
const say = (t, bad) => { $('#state').textContent = t; $('#state').className = bad ? 'err' : ''; };

let timer;
function changed() {
  dirty = JSON.stringify(draft) !== JSON.stringify(live);
  $('#publish').disabled = !dirty;
  say(dirty ? 'Changes not published yet' : 'Everything is published');
  try { dirty ? localStorage.setItem(DRAFT, JSON.stringify({ rev, draft })) : localStorage.removeItem(DRAFT); } catch {}
  clearTimeout(timer); timer = setTimeout(preview, 500);
}
function preview() {
  const frame = $('#preview');
  frame.onload = () => frame.contentDocument.getElementById(SECTIONS.find((s) => s.key === openKey)?.anchor)?.scrollIntoView({ behavior: 'instant' });
  frame.srcdoc = render(clean(draft, live), { preview: true });
}

let uid = 0;
function field(f, obj, redraw) {
  const id = 'f' + uid++, set = (v) => { obj[f.key] = v; changed(); };
  const help = f.help && h('p', { className: 'help', id: id + 'h', textContent: f.help });
  const wrap = (...kids) => h('div', { className: 'field' }, h('label', { htmlFor: id, textContent: f.label }), help, ...kids);
  if (f.type === 'area') return wrap(h('textarea', { id, value: obj[f.key], maxLength: f.max, oninput: (e) => set(e.target.value) }));
  if (f.type === 'number') {
    const err = h('p', { className: 'err', role: 'alert' });
    return wrap(h('input', { id, type: 'number', inputMode: 'numeric', min: f.min, max: f.max, value: obj[f.key], oninput: (e) => {
      const v = e.target.value, ok = v !== '' && +v >= f.min && +v <= f.max;
      e.target.setAttribute('aria-invalid', !ok); err.textContent = ok ? '' : `Enter a number from ${f.min} to ${f.max}.`;
      if (ok) set(Math.round(+v));
    } }), err);
  }
  if (f.type === 'url') {
    const err = h('p', { className: 'err', role: 'alert' });
    return wrap(h('input', { id, type: 'url', placeholder: 'https://', value: obj[f.key], onchange: (e) => {
      let v = e.target.value.trim(); if (v && !/^[a-z]+:/i.test(v)) v = 'https://' + v;
      const ok = isUrl(v); e.target.setAttribute('aria-invalid', !ok); err.textContent = ok ? '' : 'Paste a full web address that starts with https://';
      if (ok) { e.target.value = v; set(v); }
    } }), err);
  }
  if (f.type === 'toggle') return h('div', { className: 'field' }, h('label', { className: 'switch' }, h('input', { id, type: 'checkbox', checked: obj[f.key], onchange: (e) => set(e.target.checked) }), h('span', { textContent: f.label })), help);
  if (f.type === 'choice') return h('fieldset', {}, h('legend', { textContent: f.label }), help, h('div', { className: 'choices' }, f.options.map(([v, l]) => h('label', {}, h('input', { type: 'radio', name: id, checked: obj[f.key] === v, onchange: () => set(v) }), h('span', { textContent: l })))));
  if (f.type === 'image') {
    const err = h('p', { className: 'err', role: 'alert' });
    return wrap(obj[f.key] ? h('img', { className: 'pic', src: obj[f.key], alt: '' }) : null, h('input', { id, type: 'file', accept: 'image/*', onchange: async (e) => {
      const file = e.target.files[0]; if (!file) return;
      e.target.disabled = true; err.textContent = ''; say('Uploading photo');
      try { obj[f.key] = (await api('upload', 'POST', await shrink(file))).src; redraw(); changed(); }
      catch (x) { e.target.disabled = false; err.textContent = x.message; changed(); }
    } }), err, obj[f.key] ? h('button', { type: 'button', className: 'add', textContent: 'Remove photo', onclick: () => { obj[f.key] = ''; redraw(); changed(); } }) : null);
  }
  if (f.type === 'strings' || f.type === 'list') return rows(f, obj);
  return wrap(h('input', { id, type: 'text', maxLength: f.max, value: obj[f.key], oninput: (e) => set(e.target.value) }));
}

function rows(f, obj) {
  const box = h('div', { className: 'rows' }), list = obj[f.key], simple = f.type === 'strings';
  const move = (i, d) => { list.splice(i + d, 0, list.splice(i, 1)[0]); draw(); changed(); box.children[i + d]?.querySelector(`[data-d="${d}"]:not(:disabled)`)?.focus(); };
  const draw = () => box.replaceChildren(...list.map((row, i) => {
    const name = `${f.item} ${i + 1}`;
    const tools = h('div', { className: 'tools' }, simple ? null : h('b', { textContent: name[0].toUpperCase() + name.slice(1) + (row.name ? `: ${row.name}` : '') }), f.fixed ? null : [
      h('button', { type: 'button', textContent: '↑', 'aria-label': `Move ${name} up`, 'data-d': -1, disabled: !i, onclick: () => move(i, -1) }),
      h('button', { type: 'button', textContent: '↓', 'aria-label': `Move ${name} down`, 'data-d': 1, disabled: i === list.length - 1, onclick: () => move(i, 1) }),
      h('button', { type: 'button', className: 'del', textContent: 'Remove', 'aria-label': `Remove ${name}`, onclick: () => { if (simple || confirm(`Remove ${name}?`)) { list.splice(i, 1); draw(); changed(); add.focus(); } } })]);
    if (simple) return h('div', { className: 'item compact' }, h('input', { type: 'text', maxLength: f.max, value: row, 'aria-label': name, oninput: (e) => { list[i] = e.target.value; changed(); } }), tools);
    return h('div', { className: 'item' + (f.key === 'holes' ? ' hole' : '') }, tools, f.fields.map((g) => field(g, row, draw)));
  }));
  const add = h('button', { type: 'button', className: 'add', textContent: `Add ${/^[aeiou]/.test(f.item) ? 'an' : 'a'} ${f.item}`, onclick: () => {
    list.push(simple ? '' : blank(f.fields)); draw(); changed(); box.lastChild.querySelector('input:not([type=checkbox]),textarea').focus();
  } });
  draw();
  return h('fieldset', {}, h('legend', { textContent: f.label }), box, f.fixed ? null : add);
}

// Phone photos are far too big for a web page, so shrink them here first.
async function shrink(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('This photo cannot be opened. Save it as a JPG and try again.'); }
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('This photo could not be prepared. Try another one.')), 'image/webp', .84));
}

function build() {
  $('#form').replaceChildren(...SECTIONS.map((s) => {
    const body = h('div', { className: 'body' }), draw = () => body.replaceChildren(...[s.help && h('p', { className: 'help', textContent: s.help }), ...s.fields.map((f) => field(f, draft[s.key], draw))].filter(Boolean));
    draw();
    const d = h('details', { name: 'section', open: s.key === openKey }, h('summary', { textContent: s.label }), body);
    d.addEventListener('toggle', () => { if (d.open && openKey !== s.key) { openKey = s.key; preview(); } });
    return d;
  }), h('button', { type: 'button', className: 'btn line undo', textContent: 'Undo last publish', onclick: async () => {
    if (!confirm('Put the site back to how it was before your last publish? Changes you have not published will be lost.')) return;
    try { take(await api('restore', 'POST')); build(); changed(); say('Earlier version is back on the site'); } catch (e) { fail(e); }
  } }));
}
const take = (d) => { live = d.content; rev = d.rev; draft = structuredClone(live); };
const fail = (e) => { if (e.status === 401) return login(); say(e.message, true); };

function login() { $('#app').hidden = true; $('#login').hidden = false; $('#pw').focus(); }
async function start() {
  let data;
  try { data = await api('content'); } catch (e) { login(); if (e.status !== 401) $('#login-err').textContent = e.message; return; }
  take(data);
  try {
    const kept = JSON.parse(localStorage.getItem(DRAFT));
    if (kept && (kept.rev === rev || confirm('The site was published from somewhere else since you started editing. Keep your unpublished changes anyway? They will replace that version when you publish.'))) draft = clean(kept.draft, live);
  } catch {}
  $('#login').hidden = true; $('#app').hidden = false;
  build(); changed(); preview();
}

$('#login').onsubmit = async (e) => {
  e.preventDefault(); const b = e.submitter || $('#login .btn'); b.disabled = true; $('#login-err').textContent = '';
  try { await api('login', 'POST', { password: $('#pw').value }); $('#pw').value = ''; await start(); } catch (x) { $('#login-err').textContent = x.message; $('#pw').focus(); }
  b.disabled = false;
};
$('#pw-show').onchange = (e) => { $('#pw').type = e.target.checked ? 'text' : 'password'; };
$('#logout').onclick = async () => { try { await api('logout', 'POST'); login(); } catch (e) { fail(e); } };
$('#show').onclick = (e) => { const on = document.body.classList.toggle('previewing'); e.target.setAttribute('aria-pressed', on); e.target.textContent = on ? 'Edit' : 'Preview'; };
$('#publish').onclick = async () => {
  const bad = document.querySelector('[aria-invalid=true]');
  if (bad) { bad.closest('details').open = true; bad.focus(); return say('Fix the marked field first', true); }
  $('#publish').disabled = true; say('Publishing');
  const sent = JSON.stringify(draft);
  try {
    const d = await api('content', 'PUT', { rev, content: JSON.parse(sent) });
    live = d.content; rev = d.rev;
    // Only refresh the form if nothing was typed while the request was in flight.
    if (JSON.stringify(draft) === sent) { draft = structuredClone(live); const y = $('#form').scrollTop; build(); $('#form').scrollTop = y; }
    changed(); if (!dirty) say('Published');
  } catch (e) { $('#publish').disabled = false; fail(e); }
};
addEventListener('beforeunload', (e) => { if (dirty) e.preventDefault(); });
start();

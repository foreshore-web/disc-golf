const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const preview = document.documentElement.classList.contains('preview');
const holes = JSON.parse($('#holes').textContent);
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// Menu
const menu = $('#menu'), links = $('#links');
const setMenu = (on) => { menu.setAttribute('aria-expanded', on); links.classList.toggle('open', on); };
menu.onclick = () => setMenu(menu.getAttribute('aria-expanded') !== 'true');
links.onclick = () => setMenu(false);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && links.classList.contains('open')) { setMenu(false); menu.focus(); } });

// Dock appears once the hero has scrolled away
new IntersectionObserver(([e]) => document.body.classList.toggle('docked', !e.isIntersecting)).observe($('.hero'));

// Hole picker: trees and signs stay in step
const cards = $('#cards'), signs = $$('.sign'), trees = $$('.forest button'), forest = $('.forest');
let current = 1;
const mark = (n) => {
  if (n === current) return;
  current = n;
  trees.forEach((t, i) => i + 1 === n ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current'));
  const t = trees[n - 1];
  forest.scrollTo({ left: t.offsetLeft - forest.clientWidth / 2 + t.offsetWidth / 2, behavior: calm ? 'auto' : 'smooth' });
};
const centre = (el) => el.offsetLeft - signs[0].offsetLeft;
let target = 0;
trees.forEach((t, i) => t.onclick = () => { target = i + 1; mark(target); cards.scrollTo({ left: centre(signs[i]), behavior: calm ? 'auto' : 'smooth' }); });
let settle;
cards.addEventListener('scroll', () => {
  clearTimeout(settle); settle = setTimeout(() => { target = 0; }, 1500); // for browsers without scrollend
  if (target) return;
  const x = cards.scrollLeft;
  // The ends cannot reach the centre on wide screens, so snap the marker to them.
  if (x <= 2) return mark(1);
  if (x >= cards.scrollWidth - cards.clientWidth - 2) return mark(19);
  let best = 0; signs.forEach((s, i) => { if (Math.abs(centre(s) - x) < Math.abs(centre(signs[best]) - x)) best = i; });
  mark(best + 1);
}, { passive: true });
cards.addEventListener('scrollend', () => { target = 0; });

// Pass calculator
const calc = $('.calc');
if (calc) {
  const rounds = $('#rounds'), day = +calc.dataset.day, year = +calc.dataset.year;
  const work = () => {
    const n = +rounds.value, cost = n * day, member = cost >= year;
    $('#rounds-n').textContent = n;
    rounds.style.setProperty('--f', (n - 1) / 59);
    $('#verdict').textContent = cost === year ? `Same price either way: $${year}. The membership adds the perks.`
      : member ? `Day passes would cost $${cost}. The membership saves you $${cost - year}.`
      : `Day passes cost $${cost}. The membership pays off from day ${Math.ceil(year / day)}.`;
  };
  rounds.oninput = work; work();
}

// Story: each year changes the grove
const story = $('.story'), tabs = $$('.years button'), panels = $$('.year-text > div');
const step = (n, focus) => {
  story.dataset.step = n;
  tabs.forEach((t, i) => { t.setAttribute('aria-selected', i === n); t.tabIndex = i === n ? 0 : -1; });
  panels.forEach((p, i) => p.classList.toggle('off', i !== n));
  if (focus) tabs[n].focus();
};
tabs.forEach((t, i) => {
  t.onclick = () => step(i);
  t.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) step((i + d + tabs.length) % tabs.length, true); };
});

// Red or blue tees, and a scorecard for each
let tee = 'red';
const parOf = (n) => tee === 'blue' ? holes[n - 1].bluePar : holes[n - 1].par;
const cardKey = () => tee === 'blue' ? 'card-blue' : 'card';
const showCard = () => {
  const card = store.get(cardKey()) || {}; let total = 0;
  holes.forEach((_, i) => { const v = card[i + 1]; $(`[data-you="${i + 1}"]`).textContent = v || ''; total += v || 0; });
  $('[data-you="total"]').textContent = total || '';
};
const setTee = (t) => {
  tee = t; $('.course').dataset.tee = t; store.set('tee', t);
  $$('[data-red]').forEach((e) => { e.textContent = e.dataset[t]; });
  $$('.forest [data-h]').forEach((e) => e.setAttribute('height', e.dataset.h.split(',')[t === 'blue' ? 1 : 0]));
  showCard();
};
$$('[name=tee]').forEach((r) => r.onchange = () => setTee(r.value));
if (store.get('tee') === 'blue') { $('[name=tee][value=blue]').checked = true; setTee('blue'); } else showCard();

// Forecast, fetched when the footer is close
const SKY = {
  sun: '<circle cx="16" cy="16" r="6.500" class="s"/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M7 7l2.500 2.500M22.500 22.500L25 25M25 7l-2.500 2.500M9.500 22.500L7 25" class="r"/>',
  partly: '<circle cx="12" cy="12" r="6" class="s"/><path d="M11 26a5 5 0 01.500-10A7 7 0 0125 17.500a4.300 4.300 0 010 8.500z"/>',
  cloud: '<path d="M9 25a6 6 0 01.600-12A8.500 8.500 0 0126 15a5 5 0 010 10z"/>',
  fog: '<path d="M9 19a5 5 0 01.600-10A8 8 0 0125 11a4 4 0 011 8z"/><path d="M6 23h20M9 27h14" class="r"/>',
};
SKY.rain = '<path d="M9 19a5.500 5.500 0 01.600-11A8 8 0 0125 10a4.500 4.500 0 011 9z"/><path d="M11 22l-2 5M17 22l-2 5M23 22l-2 5" class="w"/>';
SKY.snow = SKY.rain.replace(/<path d="M11.*/, '<g class="f"><circle cx="10" cy="24" r="1.800"/><circle cx="16" cy="27" r="1.800"/><circle cx="22" cy="24" r="1.800"/></g>');
SKY.storm = SKY.rain.replace(/<path d="M11.*/, '<path d="M17 18l-5 7h4l-2 6 7-8h-4l2-5z" class="s"/>');
const weather = $('#forecast');
const showWeather = async () => {
  try {
    const r = await fetch('/api/forecast'); if (!r.ok) throw new Error(r.status);
    const days = await r.json(); if (!days.length) throw new Error('empty');
    weather.innerHTML = days.map((d) => `<li><b>${d.day}<small>${d.date}</small></b><svg viewBox="0 0 32 32" aria-hidden="true">${SKY[d.icon]}</svg><span class="sky">${d.text}${d.wet ? `, ${d.wet} mm` : ''}</span><span class="deg"><strong><span class="sr">High </span>${d.high}°</strong> <span class="sr">Low </span>${d.low}°</span><span class="wind">Wind ${d.wind} km/h</span></li>`).join('');
  } catch { weather.outerHTML = '<p>The forecast is not loading right now. Check again in a little while.</p>'; }
  weather.removeAttribute('aria-busy');
};
new IntersectionObserver((es, o) => { if (es.some((e) => e.isIntersecting)) { o.disconnect(); showWeather(); } }, { rootMargin: '600px' }).observe(weather);

// 3D course. The page works without it, so failures only leave the still picture.
async function start() {
  if (preview) return;
  const { createGame } = await import('/game.js');
  const hero = $('.hero'), canvas = $('#scene'), ui = $('#game');
  const month = new Date().getMonth();
  const season = [11, 0, 1, 2].includes(month) ? 'winter' : month >= 8 ? 'fall' : 'summer';
  const el = Object.fromEntries(['n', 'name', 'info', 'msg', 'tip', 'pad', 'card', 'term', 'score', 'total', 'next', 'again', 'throw', 'left', 'right', 'exit', 'sound'].map((k) => [k, $('#g-' + k)]));
  let hole = 0, opener, msgTimer;
  const say = (t) => { el.msg.textContent = t; clearTimeout(msgTimer); msgTimer = setTimeout(() => { el.msg.textContent = ''; }, 2600); };

  const game = createGame(canvas, {
    holes, season, calm,
    onLie({ feet, throws }) { el.info.textContent = `Par ${parOf(hole)}, ${feet} ft, throw ${throws + 1}`; el.pad.hidden = false; },
    onPower(p) { el.throw.style.setProperty('--p', p); if (p) el.tip.classList.add('gone'); },
    onThrow() { el.pad.hidden = true; el.tip.classList.add('gone'); },
    onSay: say,
    onDone(throws) {
      const d = throws - parOf(hole);
      const term = throws === 1 ? 'Ace!' : d <= -3 ? 'Albatross' : { '-2': 'Eagle', '-1': 'Birdie', 0: 'Par', 1: 'Bogey', 2: 'Double bogey' }[d] || `${d} over par`;
      const card = store.get(cardKey()) || {}; card[hole] = throws; store.set(cardKey(), card); showCard();
      const played = Object.keys(card).filter((k) => holes[k - 1]), diff = played.reduce((a, k) => a + card[k] - parOf(k), 0);
      el.term.textContent = holes[hole - 1].name;
      el.score.textContent = term;
      el.total.textContent = `${throws} throw${throws > 1 ? 's' : ''}. Your card: ${diff === 0 ? 'even' : diff > 0 ? '+' + diff : diff} through ${played.length}.`;
      el.next.textContent = hole < 18 ? `Hole ${hole + 1}: ${holes[hole].name}` : 'One more round';
      el.card.hidden = false; el.pad.hidden = true; el.msg.textContent = ''; el.score.focus({ preventScroll: true });
    },
  });
  if (!game) return;
  canvas.game = game;
  hero.dataset.season = season;
  hero.classList.add('live');

  const outside = $$('body > *').filter((n) => n !== ui && n !== hero && n.tagName !== 'SCRIPT').concat($('.bar'), $('.hero-text'));
  const play = (n) => {
    hole = n;
    const h = holes[n - 1];
    $('#g-hole').dataset.tee = tee; el.n.textContent = n; el.name.textContent = h.name; el.card.hidden = true;
    $('#game input[value="0"]').checked = true;
    game.play(n, tee);
  };
  const open = (n, from) => {
    opener = from;
    scrollTo({ top: 0, behavior: 'instant' });
    document.body.classList.add('playing');
    outside.forEach((x) => { x.inert = true; });
    ui.hidden = false; el.tip.classList.remove('gone');
    play(n); el.throw.focus({ preventScroll: true });
  };
  const close = (to) => {
    document.body.classList.remove('playing');
    outside.forEach((x) => { x.inert = false; });
    ui.hidden = true; game.ambient();
    if (to) $(to).scrollIntoView({ behavior: 'instant' });
    else opener?.scrollIntoView({ block: 'center', behavior: 'instant' });
    opener?.focus({ preventScroll: true });
  };
  $$('[data-play]').forEach((b) => { b.hidden = false; b.onclick = () => open(+b.dataset.play, b); });
  el.exit.onclick = () => close();
  el.next.onclick = () => { if (hole < 18) { play(hole + 1); el.throw.focus(); } else close('#clubhouse'); };
  el.again.onclick = () => { play(hole); el.throw.focus(); };
  el.sound.onclick = () => { const on = el.sound.getAttribute('aria-pressed') !== 'true'; el.sound.setAttribute('aria-pressed', on); game.sound(on); };
  $$('[name=curve]').forEach((r) => r.onchange = () => game.curve(+r.value));

  // Hold buttons, for people who would rather not drag
  const hold = (b, on, off) => { b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); on(); }); b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); };
  hold(el.left, () => game.turn(-1), () => game.turn(0)); hold(el.right, () => game.turn(1), () => game.turn(0));
  hold(el.throw, () => game.charge(true), () => game.charge(false));
  const keys = (down) => (e) => {
    if (ui.hidden) return;
    if (down && e.key === 'Escape') return close();
    if (e.target.name === 'curve') return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); game.turn(down ? (e.key === 'ArrowLeft' ? -1 : 1) : 0); }
    if ((e.key === ' ' || e.key === 'Enter') && e.target === el.throw) { e.preventDefault(); if (!e.repeat) game.charge(down); }
  };
  addEventListener('keydown', keys(true)); addEventListener('keyup', keys(false));

  $('.seasons').hidden = false;
  $(`[name=season][value=${season}]`).checked = true;
  $$('[name=season]').forEach((r) => r.onchange = () => { hero.dataset.season = r.value; game.season(r.value); });
}
const idle = window.requestIdleCallback || ((f) => setTimeout(f, 200));
idle(() => start().catch((e) => console.warn('3D course unavailable', e)));

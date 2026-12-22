// Seven-day forecast for the course itself, from MET Norway (free for business use, CC BY 4.0, credit shown on the page).
const URL = 'https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=46.0446&lon=-62.8398';
const ZONE = 'America/Halifax';
const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
const local = (t) => { const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, hour: +p.hour }; };

const KINDS = [['thunder', 'storm', 'Thunderstorms'], ['sleet', 'snow', 'Sleet'], ['snow', 'snow', 'Snow'], ['rain', 'rain', 'Rain'], ['fog', 'fog', 'Fog'], ['partlycloudy', 'partly', 'Some cloud'], ['cloudy', 'cloud', 'Cloudy'], ['fair', 'partly', 'Mostly clear'], ['clear', 'sun', 'Clear']];

export function summarise(series) {
  const days = new Map();
  for (const { time, data } of series) {
    const { date, hour } = local(time), next = data.next_1_hours || data.next_6_hours, d = data.instant.details;
    if (!days.has(date)) days.set(date, { temps: [], wind: 0, wet: 0, gap: 99, code: '' });
    const day = days.get(date), six = data.next_6_hours?.details || {};
    day.temps.push(d.air_temperature);
    // Later days only have a reading every six hours, so use the high and low between readings too.
    if (!data.next_1_hours && hour < 18) day.temps.push(...[six.air_temperature_max, six.air_temperature_min].filter(Number.isFinite));
    day.wind = Math.max(day.wind, d.wind_speed || 0);
    day.wet += next?.details?.precipitation_amount || 0;
    const symbol = (data.next_6_hours || next)?.summary?.symbol_code, gap = Math.abs(hour - 11);
    if (symbol && gap < day.gap) { day.gap = gap; day.code = symbol; }
  }
  return [...days].filter(([, d]) => d.code).slice(0, 7).map(([date, d], i) => {
    const noon = new Date(date + 'T12:00:00Z'), [, icon, text] = KINDS.find(([k]) => d.code.includes(k)) || KINDS[6];
    return {
      day: i ? noon.toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' }) : 'Today',
      date: noon.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }),
      icon, text, high: Math.round(Math.max(...d.temps)) + 0, low: Math.round(Math.min(...d.temps)) + 0, wind: Math.round(d.wind * 3.6), wet: Math.round(d.wet),
    };
  });
}

let cache = { at: 0 };
export async function forecast() {
  if (Date.now() - cache.at < 30 * 60e3) return cache.days;
  try {
    // MET Norway asks sites to say who they are. Set WEATHER_CONTACT to the site's address when it goes live.
    const r = await fetch(URL, { headers: { 'User-Agent': `forecast-widget/1.0 ${process.env.WEATHER_CONTACT || ''}`.trim() }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error('weather ' + r.status);
    cache = { at: Date.now(), days: summarise((await r.json()).properties.timeseries) };
  } catch (e) {
    if (!cache.days || Date.now() - cache.at > 6 * 3600e3) throw e;
  }
  return cache.days;
}

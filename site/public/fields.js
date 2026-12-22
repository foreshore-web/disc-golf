// Describes the admin form, and doubles as the server's whitelist of what may be saved.
// Types: toggle, text, area, number, url, image, choice, strings (list of text), list (list of groups).
const t = (key, label, help) => ({ key, label, help, type: 'text', max: 200 });
const area = (key, label, help) => ({ key, label, help, type: 'area', max: 1200 });
const num = (key, label, min, max, help) => ({ key, label, help, type: 'number', min, max });
const url = (key, label, help) => ({ key, label, help, type: 'url' });
const image = (key, label) => ({ key, label, type: 'image' });
const strings = (key, label, item) => ({ key, label, item, type: 'strings', max: 200 });
const toggle = (key, label, help) => ({ key, label, help, type: 'toggle' });
const list = (key, label, item, fields, extra) => ({ key, label, item, fields, type: 'list', ...extra });

export const SECTIONS = [
  { key: 'status', label: 'Open or closed', help: 'Shows at the top of the site. Change it when the weather does.', anchor: 'top', fields: [
    { key: 'state', label: 'Course is', type: 'choice', options: [['open', 'Open'], ['limited', 'Limited'], ['closed', 'Closed']] },
    t('label', 'Short label', 'For example: Open year-round'), t('note', 'Notice', 'Appears as a bar across the site. Leave empty to hide it.')] },
  { key: 'hero', label: 'Top of page', anchor: 'top', fields: [t('title', 'Headline'), area('text', 'Intro')] },
  { key: 'events', label: 'Events', help: 'This section stays hidden until you add an event.', anchor: 'events', fields: [t('title', 'Heading'),
    list('items', 'Events', 'event', [t('title', 'Event name'), t('when', 'When', 'For example: Saturday, May 9, 10 am'), area('text', 'Details'), url('link', 'Sign-up link')])] },
  { key: 'passes', label: 'Passes and prices', anchor: 'passes', fields: [t('title', 'Heading'),
    list('items', 'Passes', 'pass', [toggle('show', 'Show on the site'), t('name', 'Name'),
      { key: 'kind', label: 'Type', type: 'choice', help: 'The "how many days will you play" slider compares the single day pass with the full year.', options: [['day', 'Single day'], ['year', 'Full year'], ['other', 'Other']] },
      num('price', 'Price ($)', 0, 10000, 'Leave at 0 to show "Price coming soon".'), t('term', 'Dates or terms', 'For example: January 1 to December 31'), strings('perks', 'What is included', 'line'),
      url('link', 'Checkout link', 'Leave empty if it is not sold online. The button then emails you.')]),
    area('finePrint', 'Fine print'), t('groupTitle', 'Groups heading'), area('groupText', 'Groups text')] },
  { key: 'course', label: 'Holes', anchor: 'course', fields: [t('title', 'Heading'), area('text', 'Intro'),
    list('holes', 'Holes', 'hole', [t('name', 'Name'), num('par', 'Red par', 2, 9), num('feet', 'Red distance (feet)', 60, 1500), num('bluePar', 'Blue par', 2, 9), num('blueMetres', 'Blue distance (metres)', 20, 450)], { fixed: 18 })] },
  { key: 'photos', label: 'Photos', help: 'This section stays hidden until you add a photo.', anchor: 'photos', fields: [t('title', 'Heading'),
    list('items', 'Photos', 'photo', [image('src', 'Photo'), t('alt', 'What is in the photo?', 'Read aloud to people who cannot see it.')])] },
  { key: 'know', label: 'Before you come', anchor: 'know', fields: [t('title', 'Heading'), list('items', 'Tips', 'tip', [t('title', 'Tip'), area('text', 'Details')])] },
  { key: 'story', label: 'Our story', anchor: 'story', fields: [t('title', 'Heading'), list('steps', 'Years', 'year', [t('year', 'Year'), t('title', 'Title'), area('text', 'What happened')], { fixed: 4 })] },
  { key: 'team', label: 'Team', anchor: 'team', fields: [toggle('show', 'Show on the site', 'Appears once this is on and there is at least one person.'), t('title', 'Heading'), area('text', 'Intro'),
    list('items', 'People', 'person', [t('name', 'Name'), t('role', 'Role'), image('photo', 'Photo'), area('bio', 'About them')])] },
  { key: 'clubhouse', label: 'Clubhouse', anchor: 'clubhouse', fields: [t('title', 'Heading'), area('text', 'Text'), image('image', 'Photo'), t('imageAlt', 'What is in the photo?'), area('finePrint', 'Fine print')] },
  { key: 'reviews', label: 'Reviews', anchor: 'reviews', fields: [t('title', 'Heading'), t('rating', 'Rating out of 5'), t('ratingNote', 'Where the rating is from'), strings('ranks', 'Rankings', 'ranking'),
    list('items', 'Quotes', 'quote', [area('quote', 'Quote'), t('who', 'UDisc name'), t('note', 'About them')])] },
  { key: 'stay', label: 'Camping and nearby', anchor: 'stay', fields: [t('title', 'Heading'), area('text', 'Text'), url('link', 'Harvest Hosts link'), t('nearbyTitle', 'Nearby heading'), strings('nearby', 'Places nearby', 'place')] },
  { key: 'contact', label: 'Contact and links', anchor: 'visit', fields: [t('title', 'Heading'), t('address', 'Address'), t('phone', 'Phone'), t('email', 'Email'), t('hours', 'Hours'), t('hoursNote', 'Hours disclaimer'),
    url('waiver', 'Waiver form link'), url('facebook', 'Facebook link'), url('instagram', 'Instagram link'), url('udisc', 'UDisc link')] },
];

// An empty row for a list, used when someone presses Add.
export const blank = (fields) => Object.fromEntries(fields.map((g) => [g.key, { toggle: true, number: g.min, choice: g.options?.at(-1)[0], strings: [], list: [] }[g.type] ?? '']));

export const isUrl = (v) => v === '' || /^https?:\/\/[^\s"'<>]+$/i.test(v);
export const isImage = (v) => v === '' || /^\/(img|media)\/[\w.-]+$/.test(v);

const cleanField = (f, v, d) => {
  if (v === undefined) v = d;
  const str = (x, max) => (typeof x === 'string' ? x : '').trim().slice(0, max);
  switch (f.type) {
    case 'toggle': return v === true;
    case 'number': { const n = Math.round(Number(v)); return v !== '' && v != null && Number.isFinite(n) ? Math.min(f.max, Math.max(f.min, n)) : d ?? f.min; }
    case 'choice': return f.options.some(([o]) => o === v) ? v : f.options[0][0];
    case 'url': { const s = str(v, 600); return isUrl(s) ? s : ''; }
    case 'image': { const s = str(v, 200); return isImage(s) ? s : ''; }
    case 'strings': return (Array.isArray(v) ? v : d ?? []).slice(0, 60).map((x) => str(x, f.max)).filter(Boolean);
    case 'list': {
      const rows = Array.isArray(v) && (!f.fixed || v.length === f.fixed) ? v : d ?? [];
      return rows.slice(0, 60).map((row, i) => Object.fromEntries(f.fields.map((g) => [g.key, cleanField(g, row?.[g.key], d?.[i]?.[g.key])])));
    }
    default: return typeof v === 'string' ? str(v, f.max) : d ?? '';
  }
};

// Missing fields fall back to the defaults, unknown ones are dropped.
export const clean = (input, defaults) => Object.fromEntries(SECTIONS.map((s) => [s.key,
  Object.fromEntries(s.fields.map((f) => [f.key, cleanField(f, input?.[s.key]?.[f.key], defaults[s.key][f.key])]))]));

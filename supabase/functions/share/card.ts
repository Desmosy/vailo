// The Story Card and the link preview, drawn with satori.
//
// Made to make people curious: the photograph, how high it goes, when, and
// that a group is forming, but not the cost, the plan or who is in. Those are
// behind the link. Nobody's face or name is shown.
//
// No box-shadow or blur anywhere: resvg's blur filter made one card take
// about a second of CPU, which is the edge function's whole budget.
//
// Instagram covers roughly the top 250px and bottom 280px of a story with its
// own buttons, so nothing that matters sits there.

export type CardSize = 'story' | 'og';
export const SIZES: Record<CardSize, { width: number; height: number }> = {
  story: { width: 1080, height: 1920 },
  og: { width: 1200, height: 630 },
};

// "8 days · Fast pace": the Pace sits with the length, so nobody joins a
// fast plan thinking it's a stroll.
const daysLine = (d: CardData) =>
  `${d.days === 1 ? 'Day hike' : `${d.days} days`}${d.pace ? ` · ${d.pace[0].toUpperCase()}${d.pace.slice(1)} pace` : ''}`;

export type CardData = {
  id: string;
  title: string;
  region: string;
  when: string;
  days: number;
  altitude: number | null;
  womenOnly: boolean;
  going: number;
  spotsLeft: number | null;
  closed: boolean;
  member: boolean;
  /** Staff switched on a Route Pack for this trek. */
  routePack: boolean;
  /** The Trek Plan's Pace, when the Host has made one. */
  pace: 'relaxed' | 'steady' | 'fast' | null;
  photo: string | null;
  link: string;
};

// The poster inks from src/components/Poster.tsx.
const INK: Record<string, { bg: string; fg: string }> = {
  everest: { bg: '#1F3FD6', fg: '#FFFFFF' },
  annapurna: { bg: '#E8472A', fg: '#FFFFFF' },
  langtang: { bg: '#155F43', fg: '#FFFFFF' },
  manaslu: { bg: '#191613', fg: '#FFFFFF' },
  mustang: { bg: '#F5B81E', fg: '#191613' },
  kathmandu: { bg: '#F27FA0', fg: '#191613' },
  other: { bg: '#6C5CE0', fg: '#FFFFFF' },
};
const REGION_NAME: Record<string, string> = {
  everest: 'Everest',
  annapurna: 'Annapurna',
  langtang: 'Langtang',
  manaslu: 'Manaslu',
  mustang: 'Mustang',
  kathmandu: 'Kathmandu Valley',
  other: 'Nepal',
};
const PAPER = '#FFFFFF';
const INK_DARK = '#191613';

type Style = Record<string, string | number>;
type Node = { type: string; props: { style?: Style; children?: unknown; [k: string]: unknown } };

function h(type: string, style: Style, ...children: unknown[]): Node {
  const kids = children.flat().filter((c) => c != null && c !== false && c !== '');
  return { type, props: { style: { display: 'flex', ...style }, children: kids.length === 1 ? kids[0] : kids } };
}

function img(src: string, style: Style): Node {
  return { type: 'img', props: { src, style: { display: 'flex', ...style } } };
}

const headline = (d: CardData) => (d.member ? "i'm going.\ncome with us?" : "who's\ncoming?");

/** "4,773 m", or the length when the altitude isn't known. */
function bigNumber(d: CardData) {
  if (d.altitude) return { value: `${d.altitude.toLocaleString('en-US')} m`, label: 'Highest point' };
  return { value: d.days === 1 ? '1 day' : `${d.days} days`, label: 'On the trail' };
}

function placesLine(d: CardData) {
  if (d.closed) return null;
  if (d.spotsLeft == null) return 'Room for more';
  if (d.spotsLeft === 0) return 'Waitlist open';
  return d.spotsLeft === 1 ? '1 place left' : `${d.spotsLeft} places left`;
}

/** Faceless people: one per person going, up to five, then "+N". */
function people(d: CardData, size: number, fg: string, bg: string) {
  const shown = Math.min(d.going, 5);
  const svg = (fill: string) =>
    `data:image/svg+xml;base64,${btoa(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="${fill}"/><circle cx="20" cy="15.5" r="7" fill="${bg}" fill-opacity="0.55"/><path d="M6.5 35c2.2-7.2 7.3-11 13.5-11s11.3 3.8 13.5 11" fill="${bg}" fill-opacity="0.55"/></svg>`,
    )}`;
  return h(
    'div',
    { alignItems: 'center' },
    ...Array.from({ length: shown }, (_, i) =>
      img(svg(fg), { width: size, height: size, borderRadius: size, border: `${Math.round(size * 0.07)}px solid ${bg}`, marginLeft: i === 0 ? 0 : -size * 0.3 }),
    ),
  );
}

function goingLabel(d: CardData) {
  if (d.going === 0) return 'Be the first';
  return d.going > 5 ? `+${d.going - 5} more going` : `${d.going} going`;
}

export function cardElement(d: CardData, size: CardSize): Node {
  return size === 'story' ? story(d) : preview(d);
}

function story(d: CardData): Node {
  const ink = INK[d.region] ?? INK.other;
  const big = bigNumber(d);
  const places = placesLine(d);
  const W = 1080;
  const pad = 84;
  const titleSize = d.title.length <= 22 ? 64 : d.title.length <= 40 ? 52 : 44;

  // satori doesn't take padding out of a box's width, so the page is an
  // explicitly sized box inside a full-size background.
  return h(
    'div',
    { width: W, height: 1920, backgroundColor: ink.bg, color: ink.fg, fontFamily: 'Sans' },
    h(
    'div',
    { width: W - pad * 2, height: 1920 - 250 - 290, marginLeft: pad, marginTop: 250, flexDirection: 'column' },
    // Who's coming?
    h('div', { fontFamily: 'Dela', fontSize: 112, lineHeight: 1.02, letterSpacing: -3, whiteSpace: 'pre-wrap' }, headline(d)),
    // The photograph, pasted on like a print.
    h(
      'div',
      { marginTop: 56, padding: 18, backgroundColor: PAPER, transform: 'rotate(-2.2deg)', flexDirection: 'column' },
      d.photo ? img(d.photo, { width: W - pad * 2 - 36, height: 470, objectFit: 'cover' }) : h('div', { width: W - pad * 2 - 36, height: 470, backgroundColor: ink.bg }),
      h(
        'div',
        { paddingTop: 18, paddingBottom: 4, paddingLeft: 6, paddingRight: 6, justifyContent: 'space-between', alignItems: 'center', color: INK_DARK, fontSize: 30, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase' },
        h('div', {}, REGION_NAME[d.region] ?? 'Nepal'),
        h('div', {}, d.routePack ? 'Route Pack included' : d.womenOnly ? 'Women only' : d.days === 1 ? 'Day hike' : `${d.days} days`),
      ),
    ),
    // The trek's name.
    h('div', { marginTop: 64, fontFamily: 'Dela', fontSize: titleSize, lineHeight: 1.08, letterSpacing: -1, textTransform: 'lowercase' }, d.title),
    // How high, and when.
    h(
      'div',
      { marginTop: 40, justifyContent: 'space-between', alignItems: 'flex-end' },
      h(
        'div',
        { flexDirection: 'column' },
        h('div', { fontSize: 28, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase', opacity: 0.8 }, big.label),
        h('div', { fontFamily: 'Dela', fontSize: 120, lineHeight: 1, letterSpacing: -4, marginTop: 6 }, big.value),
      ),
      h(
        'div',
        { flexDirection: 'column', alignItems: 'flex-end', paddingBottom: 10 },
        h('div', { fontSize: 40, fontWeight: 700 }, d.when),
        h('div', { fontSize: 30, fontWeight: 500, opacity: 0.8, marginTop: 4 }, daysLine(d)),
      ),
    ),
    // Push the rest to the bottom of the safe area.
    h('div', { flexGrow: 1, minHeight: 28 }),
    h(
      'div',
      { justifyContent: 'space-between', alignItems: 'center' },
      h('div', { alignItems: 'center' }, people(d, 76, ink.fg, ink.bg), h('div', { marginLeft: 20, fontSize: 34, fontWeight: 700 }, goingLabel(d))),
      places
        ? h('div', { backgroundColor: ink.fg, color: ink.bg, borderRadius: 999, paddingLeft: 28, paddingRight: 28, paddingTop: 14, paddingBottom: 14, fontSize: 32, fontWeight: 700 }, places)
        : null,
    ),
    // The link, and a nudge to follow it.
    h(
      'div',
      { marginTop: 40, flexDirection: 'column', alignItems: 'flex-start' },
      h('div', { fontSize: 30, fontWeight: 500, opacity: 0.85, marginBottom: 14 }, 'The plan, the cost and who’s in:'),
      h(
        'div',
        { width: W - pad * 2, justifyContent: 'space-between', alignItems: 'center' },
        h(
          'div',
          { backgroundColor: PAPER, color: INK_DARK, borderRadius: 18, paddingLeft: 30, paddingRight: 30, paddingTop: 20, paddingBottom: 20, fontSize: d.link.length > 34 ? 24 : 36, fontWeight: 700 },
          d.link,
        ),
        h('div', { fontFamily: 'Dela', fontSize: 44, letterSpacing: -1 }, 'vailo'),
      ),
    ),
    ),
  );
}

function preview(d: CardData): Node {
  const ink = INK[d.region] ?? INK.other;
  const big = bigNumber(d);
  const places = placesLine(d);
  const titleSize = d.title.length <= 22 ? 44 : d.title.length <= 40 ? 36 : 30;

  return h(
    'div',
    { width: 1200, height: 630, backgroundColor: ink.bg, color: ink.fg, fontFamily: 'Sans' },
    d.photo ? img(d.photo, { width: 520, height: 630, objectFit: 'cover' }) : h('div', { width: 520, height: 630 }),
    h(
      'div',
      { flexDirection: 'column', width: 680 - 112, height: 630 - 112, margin: 56 },
      h('div', { fontFamily: 'Dela', fontSize: 64, lineHeight: 1.02, letterSpacing: -2, whiteSpace: 'pre-wrap' }, d.member ? "i'm going.\ncome with us?" : "who's coming?"),
      h('div', { marginTop: 22, fontFamily: 'Dela', fontSize: titleSize, lineHeight: 1.1, textTransform: 'lowercase', opacity: 0.92 }, d.title),
      h('div', { flexGrow: 1 }),
      h(
        'div',
        { alignItems: 'flex-end', justifyContent: 'space-between' },
        h(
          'div',
          { flexDirection: 'column' },
          h('div', { fontSize: 20, fontWeight: 700, letterSpacing: 2, textTransform: 'uppercase', opacity: 0.8 }, big.label),
          h('div', { fontFamily: 'Dela', fontSize: 76, lineHeight: 1, letterSpacing: -2, marginTop: 4 }, big.value),
        ),
        h(
          'div',
          { flexDirection: 'column', alignItems: 'flex-end', paddingBottom: 6 },
          h('div', { fontSize: 30, fontWeight: 700 }, d.when),
          h('div', { fontSize: 22, opacity: 0.8, marginTop: 2 }, `${daysLine(d)}${d.womenOnly ? ' · Women only' : ''}`),
        ),
      ),
      h(
        'div',
        { marginTop: 28, alignItems: 'center', justifyContent: 'space-between' },
        h('div', { alignItems: 'center' }, people(d, 48, ink.fg, ink.bg), h('div', { marginLeft: 14, fontSize: 24, fontWeight: 700 }, goingLabel(d))),
        places
          ? h('div', { backgroundColor: ink.fg, color: ink.bg, borderRadius: 999, paddingLeft: 20, paddingRight: 20, paddingTop: 10, paddingBottom: 10, fontSize: 22, fontWeight: 700 }, places)
          : null,
      ),
    ),
  );
}

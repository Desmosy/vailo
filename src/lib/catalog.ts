import type { Difficulty, Experience, Gender, Region } from './types';

export const REGIONS: {
  id: Region;
  name: string;
  short: string;
  /** Pastel used for the dot on chips and the soft wash behind a trek page. */
  tint: string;
}[] = [
  { id: 'everest', name: 'Everest region', short: 'Everest', tint: '#8FB4E3' },
  { id: 'annapurna', name: 'Annapurna region', short: 'Annapurna', tint: '#EFA58C' },
  { id: 'langtang', name: 'Langtang', short: 'Langtang', tint: '#9CC06A' },
  { id: 'manaslu', name: 'Manaslu', short: 'Manaslu', tint: '#7FB8C8' },
  { id: 'mustang', name: 'Mustang', short: 'Mustang', tint: '#E3B062' },
  { id: 'kathmandu', name: 'Kathmandu Valley', short: 'Kathmandu', tint: '#E6C24F' },
  { id: 'other', name: 'Elsewhere in Nepal', short: 'Elsewhere', tint: '#B9B4A6' },
];

export const region = (id: Region) => REGIONS.find((r) => r.id === id) ?? REGIONS[6];

export const DIFFICULTY: Record<Difficulty, { label: string; hint: string }> = {
  easy: { label: 'Easy', hint: 'Up to 5 hours a day on clear paths' },
  moderate: { label: 'Moderate', hint: '5 to 7 hours a day, some steep climbs' },
  hard: { label: 'Hard', hint: 'Long days above 4,000 m' },
  strenuous: { label: 'Strenuous', hint: 'High passes, remote, 7+ hour days' },
};

/** The two choices a host makes about the guide slot when posting a trek. */
export const GUIDE_CHOICE: Record<'open' | 'none', { label: string; detail: string }> = {
  open: {
    label: 'Keep a place for a guide',
    detail: 'One place in the group is held for a guide. Invite one after you post, or let guides offer.',
  },
  none: { label: 'No guide', detail: 'No place is held. We still recommend a licensed guide.' },
};

export const GUIDE_REMINDER =
  'Take a licensed guide. Many routes require one and the rules change, so check the current ones with the Nepal Tourism Board.';

export const EXPERIENCE: Record<Experience, string> = {
  new: 'New to trekking',
  some: 'Some experience',
  seasoned: 'Seasoned',
};

/** What each level means, for hosts choosing a minimum. */
export const MIN_LEVEL: Record<Experience, { label: string; detail: string }> = {
  new: { label: 'Anyone', detail: 'Open to people on their first multi-day trek.' },
  some: { label: 'Some experience', detail: 'At least one multi-day trek, or been above 3,000 m.' },
  seasoned: { label: 'Seasoned', detail: 'Four or more multi-day treks, or been above 5,000 m.' },
};

/** Mirrors the database: the level from multi-day treks and highest altitude. */
export function experienceOf(multidayTreks: number, maxAltitude: number | null): Experience {
  const alt = maxAltitude ?? 0;
  if (multidayTreks >= 4 || alt >= 5000) return 'seasoned';
  if (multidayTreks >= 1 || alt >= 3000) return 'some';
  return 'new';
}

export const FITNESS: Record<number, string> = {
  1: 'Getting started',
  2: 'Walks often',
  3: 'Fit',
  4: 'Very fit',
  5: 'Trains hard',
};

export const GENDER: Record<Gender, string> = {
  woman: 'Woman',
  man: 'Man',
  non_binary: 'Non-binary',
  prefer_not_to_say: 'Prefer not to say',
};

export type Route = {
  key: string;
  name: string;
  region: Region;
  start_point: string;
  days: number;
  max_altitude_m: number;
  difficulty: Difficulty;
  /** The usual overnight stops and their rough heights in metres. */
  stops: [place: string, metres: number][];
  /** Entry permits the route normally needs. Rules change, so the page says to check. */
  permits: string[];
  /** Who needs a guide on this route, in one line. Checked against official sources on 3 Dec 2026 (docs/research/route-facts.md). */
  guide: string;
};

/**
 * Well-known routes. They fill in the create form and give a trek page its
 * altitude profile. Heights are the commonly quoted figures, rounded.
 */
export const ROUTES: Route[] = [
  {
    key: 'ebc', name: 'Everest Base Camp', region: 'everest', start_point: 'Lukla', days: 12, max_altitude_m: 5364, difficulty: 'hard',
    stops: [['Lukla', 2860], ['Phakding', 2610], ['Namche Bazaar', 3440], ['Tengboche', 3860], ['Dingboche', 4410], ['Lobuche', 4940], ['Gorak Shep', 5160], ['Base Camp', 5364]],
    permits: ['Sagarmatha National Park entry', 'Khumbu Pasang Lhamu Rural Municipality trek card'],
    guide: 'Foreigners: the national rule lists a licensed guide, but the Khumbu municipality does not require one here. Nepali citizens don’t need a guide.',
  },
  {
    key: 'gokyo', name: 'Gokyo Lakes', region: 'everest', start_point: 'Lukla', days: 12, max_altitude_m: 5357, difficulty: 'hard',
    stops: [['Lukla', 2860], ['Namche Bazaar', 3440], ['Dole', 4040], ['Machhermo', 4470], ['Gokyo', 4790], ['Gokyo Ri', 5357]],
    permits: ['Sagarmatha National Park entry', 'Khumbu Pasang Lhamu Rural Municipality trek card'],
    guide: 'Foreigners: the national rule lists a licensed guide, but the Khumbu municipality does not require one here. Nepali citizens don’t need a guide.',
  },
  {
    key: 'abc', name: 'Annapurna Base Camp', region: 'annapurna', start_point: 'Pokhara', days: 9, max_altitude_m: 4130, difficulty: 'moderate',
    stops: [['Nayapul', 1070], ['Ghandruk', 1940], ['Chhomrong', 2170], ['Bamboo', 2310], ['Deurali', 3230], ['Machapuchare BC', 3700], ['Annapurna BC', 4130]],
    permits: ['Annapurna Conservation Area permit', 'TIMS card (foreigners, through a registered agency)'],
    guide: 'Foreigners need a licensed guide on this route (rule since April 2023). Nepali citizens don’t.',
  },
  {
    key: 'circuit', name: 'Annapurna Circuit', region: 'annapurna', start_point: 'Besisahar', days: 14, max_altitude_m: 5416, difficulty: 'hard',
    stops: [['Besisahar', 760], ['Chame', 2670], ['Pisang', 3200], ['Manang', 3540], ['Yak Kharka', 4050], ['Thorong Phedi', 4450], ['Thorong La', 5416], ['Muktinath', 3760]],
    permits: ['Annapurna Conservation Area permit', 'TIMS card (foreigners, through a registered agency)'],
    guide: 'Foreigners need a licensed guide on this route (rule since April 2023). Nepali citizens don’t.',
  },
  {
    key: 'poon-hill', name: 'Poon Hill', region: 'annapurna', start_point: 'Nayapul, Pokhara', days: 4, max_altitude_m: 3210, difficulty: 'easy',
    stops: [['Nayapul', 1070], ['Tikhedhunga', 1540], ['Ghorepani', 2860], ['Poon Hill', 3210], ['Tadapani', 2630], ['Ghandruk', 1940]],
    permits: ['Annapurna Conservation Area permit', 'TIMS card (foreigners, through a registered agency)'],
    guide: 'Foreigners need a licensed guide on this route (rule since April 2023). Nepali citizens don’t.',
  },
  {
    key: 'mardi', name: 'Mardi Himal', region: 'annapurna', start_point: 'Kande, Pokhara', days: 5, max_altitude_m: 4500, difficulty: 'moderate',
    stops: [['Kande', 1770], ['Forest Camp', 2550], ['Low Camp', 2990], ['High Camp', 3580], ['Mardi Himal BC', 4500]],
    permits: ['Annapurna Conservation Area permit', 'TIMS card (foreigners, through a registered agency)'],
    guide: 'Foreigners need a licensed guide on this route (rule since April 2023). Nepali citizens don’t.',
  },
  {
    key: 'langtang', name: 'Langtang Valley', region: 'langtang', start_point: 'Syabrubesi', days: 8, max_altitude_m: 4773, difficulty: 'moderate',
    stops: [['Syabrubesi', 1500], ['Lama Hotel', 2470], ['Langtang village', 3430], ['Kyanjin Gompa', 3870], ['Kyanjin Ri', 4773]],
    permits: ['Langtang National Park entry', 'TIMS card (foreigners, through a registered agency)'],
    guide: 'Foreigners need a licensed guide on this route (rule since April 2023). Nepali citizens don’t.',
  },
  {
    key: 'manaslu', name: 'Manaslu Circuit', region: 'manaslu', start_point: 'Machha Khola', days: 14, max_altitude_m: 5106, difficulty: 'strenuous',
    stops: [['Machha Khola', 870], ['Jagat', 1340], ['Deng', 1860], ['Namrung', 2630], ['Samagaun', 3530], ['Samdo', 3875], ['Dharamsala', 4460], ['Larkya La', 5106], ['Bimthang', 3590]],
    permits: ['Manaslu restricted area permit (through a registered agency)', 'Manaslu Conservation Area permit', 'Annapurna Conservation Area permit', 'TIMS card (foreigners, through a registered agency)'],
    guide: 'Foreigners need a licensed guide and a registered agency; since March 2026 one person can get the permit alone, and a guide leads at most 7.',
  },
  {
    key: 'shivapuri', name: 'Shivapuri day hike', region: 'kathmandu', start_point: 'Budhanilkantha gate', days: 1, max_altitude_m: 2732, difficulty: 'moderate',
    stops: [],
    permits: ['Shivapuri Nagarjun National Park entry'],
    guide: 'Foreigners, including SAARC visitors, need a park nature guide. Nepali citizens don’t.',
  },
];

export const routeOf = (key?: string | null) => ROUTES.find((r) => r.key === key);

/** Months (0 = January) usually considered trekking season in most of Nepal. */
export const SEASON: Record<'good' | 'fair', number[]> = { good: [2, 3, 4, 9, 10], fair: [1, 8, 11] };

// Mustang lies north of the main range, in its rain shadow. The monsoon that closes most
// of Nepal in summer barely reaches it, and winter is the hard season there instead.
const SEASON_RAIN_SHADOW: typeof SEASON = { good: [4, 5, 6, 7, 8, 9], fair: [2, 3, 10] };

/** Months (0 = January) that are usually good or fair for trekking in a region. Approximate. */
export function seasonFor(regionId: string): { months: typeof SEASON; note: string } {
  return regionId === 'mustang'
    ? { months: SEASON_RAIN_SHADOW, note: 'Dark green months are the usual season here, light green the shoulder months. Mustang is in the rain shadow of the Himalaya, so summer is usually dry here while the rest of Nepal has the monsoon. Winter is cold and windy, and lodges higher up may close.' }
    : { months: SEASON, note: 'Dark green months are the usual main seasons in most of Nepal, light green the shoulder months.' };
}

/** Review tags, the same list as review_tags() in the database. Pick up to 3. */
export const REVIEW_TAGS = {
  good: ['Reliable', 'Good company', 'Good pace', 'Well prepared', 'Helpful', 'Calm when it got hard', 'Knows the route'],
  bad: ['Often late', 'Unprepared', 'Hard to reach', 'Did not pull their weight'],
} as const;

/** Tags for a Company Review. Same list as company_review_tags() in the database. */
export const COMPANY_REVIEW_TAGS = {
  good: ['Well organised', 'Fair price', 'Clear about costs', 'Good porters', 'Good guide', 'Looked after us', 'Easy to reach'],
  bad: ['Disorganised', 'Hidden costs', 'Hard to reach', 'Porters overloaded', 'Late or no-show'],
} as const;

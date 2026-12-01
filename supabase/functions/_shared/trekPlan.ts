// The Trek Plan's numbers: each day's distance, climb, hours and sleeping
// height, the altitude warnings, and the Pace. Used by the `route-pack`
// function (which saves them) and by the app's plan editor (a live preview),
// so both always agree. No imports: it runs in Deno and in the app.

/** The Pace rules, in one place. A reviewing Guide advises; Staff change them. */
export const PACE_RULES = {
  /** Every day this many hours or less, and no altitude warning. */
  relaxedHours: 5,
  steadyHours: 7,
  /** Above this height, sleeping more than maxGain higher than the night before is a warning. */
  altitudeFloor: 3000,
  maxGain: 500,
  /** Ignore climbs smaller than this when adding up a day's ups and downs (satellite noise). */
  climbStep: 20,
};

export type Pace = 'relaxed' | 'steady' | 'fast';
export const PACE_RANK: Record<Pace, number> = { relaxed: 0, steady: 1, fast: 2 };

/** The parts of a Route Pack the numbers need. */
export type PlanPack = {
  /** Every 100 m along the trail: [km, metres, ...]. */
  profile: number[][];
  places: { id: string; kind: string; name: string; km: number; ele?: number }[];
  stages: { to: string }[];
  /** Where groups leave the trail for the night, e.g. "Pokhara". */
  off_trail?: string;
};

export type PlanDay = {
  day: number;
  kind: 'walk' | 'rest' | 'travel' | 'walk_in' | 'walk_out';
  from: string;
  to: string;
  km: number;
  up_m: number;
  down_m: number;
  /** Rough walking time, from distance, climb and descent. */
  hours: number;
  /** Where the group sleeps after this day, or null after the last day. */
  sleep: { name: string; ele: number | null } | null;
  /** How a day off the trail joins it, e.g. "jeep to Jhinu Danda, then walk". */
  via?: string;
  warning?: string;
};

export type PlanResult = {
  days: PlanDay[];
  pace: Pace;
  reasons: string[];
  warnings: number;
  topSleep: number;
  longestHours: number;
  /** The biggest jump in sleeping height above the altitude floor, in metres. */
  maxJump: number;
};

export const stopsOf = (pack: PlanPack) => pack.places.filter((p) => p.kind === 'village').sort((a, b) => a.km - b.km);

const round5 = (h: number) => Math.round(h * 2) / 2;

/** Rough walking time: 4 km an hour, plus an hour per 400 m up and 800 m down. */
export const walkHours = (km: number, up: number, down: number) => Math.max(1, round5(km / 4 + up / 400 + down / 800));
const m = (n: number) => `${Math.round(n).toLocaleString('en-US')} m`;

/** Metres up and down between two points on the trail, in walking order. */
export function climb(pack: PlanPack, fromKm: number, toKm: number) {
  const pts = pack.profile.filter((p) => p[0] >= Math.min(fromKm, toKm) - 0.05 && p[0] <= Math.max(fromKm, toKm) + 0.05);
  if (fromKm > toKm) pts.reverse();
  let up = 0;
  let down = 0;
  let ref = pts[0]?.[1] ?? 0;
  for (const p of pts) {
    const dz = p[1] - ref;
    if (dz >= PACE_RULES.climbStep) {
      up += dz;
      ref = p[1];
    } else if (dz <= -PACE_RULES.climbStep) {
      down -= dz;
      ref = p[1];
    }
  }
  return { up: Math.round(up / 10) * 10, down: Math.round(down / 10) * 10 };
}

/**
 * Works out a plan. `nights` has one entry per Night of the Event: a Stop id,
 * or null for a night off the trail. Day 1 ends at night 1, and the last day
 * (after the last night) walks out.
 */
export function planDays(pack: PlanPack, nights: (string | null)[]): PlanResult {
  const stops = stopsOf(pack);
  const byId = new Map(stops.map((s) => [s.id, s]));
  const head = stops[0];
  const offName = pack.off_trail ?? 'Off the trail';
  const where = (id: string | null | undefined) => (id ? (byId.get(id) ?? null) : null);

  const days: PlanDay[] = [];
  let maxJump = 0;
  let prevSleep: number | null = head?.ele ?? null;
  for (let i = 0; i <= nights.length; i++) {
    const a = where(i === 0 ? null : nights[i - 1]);
    const b = where(i === nights.length ? null : nights[i]);
    const day = i + 1;
    const sleep = i === nights.length ? null : b ? { name: b.name, ele: b.ele ?? null } : { name: offName, ele: null };
    let kind: PlanDay['kind'];
    let fromKm: number | null = null;
    let toKm: number | null = null;
    if (!a && !b) kind = 'travel';
    else if (a && b && a.id === b.id) kind = 'rest';
    else if (!a && b) {
      kind = b.id === head.id ? 'travel' : 'walk_in';
      fromKm = head.km;
      toKm = b.km;
    } else if (a && !b) {
      kind = a.id === head.id ? 'travel' : 'walk_out';
      fromKm = a.km;
      toKm = head.km;
    } else {
      kind = 'walk';
      fromKm = a!.km;
      toKm = b!.km;
    }
    const km = fromKm == null || toKm == null ? 0 : Math.round(Math.abs(toKm - fromKm) * 10) / 10;
    const { up, down } = fromKm == null || toKm == null ? { up: 0, down: 0 } : climb(pack, fromKm, toKm);
    const hours = km ? walkHours(km, up, down) : 0;
    const entry: PlanDay = {
      day,
      kind,
      from: a ? a.name : offName,
      to: b ? b.name : offName,
      km,
      up_m: up,
      down_m: down,
      hours,
      sleep,
    };
    if (!a && b) entry.via = b.id === head.id ? `by road to ${head.name}` : `by road to ${head.name}, then walk`;
    if (a && !b) entry.via = a.id === head.id ? `by road from ${head.name}` : `walk to ${head.name}, then by road`;
    const ele = b?.ele ?? null;
    if (ele != null && ele > PACE_RULES.altitudeFloor && prevSleep != null) maxJump = Math.max(maxJump, ele - prevSleep);
    if (ele != null && ele > PACE_RULES.altitudeFloor && prevSleep != null && ele - prevSleep > PACE_RULES.maxGain) {
      entry.warning = `Sleeps ${m(ele - prevSleep)} higher than the night before, at ${m(ele)}. Above ${m(PACE_RULES.altitudeFloor)} the advice is no more than about ${m(PACE_RULES.maxGain)} a night.`;
    }
    if (i < nights.length) prevSleep = ele ?? head?.ele ?? prevSleep;
    days.push(entry);
  }

  const warnings = days.filter((d) => d.warning).length;
  const longest = days.reduce((b, d) => (d.hours > b.hours ? d : b), days[0]);
  const topSleep = Math.max(0, ...days.map((d) => d.sleep?.ele ?? 0));
  const pace: Pace = warnings > 0 || longest.hours > PACE_RULES.steadyHours ? 'fast' : longest.hours > PACE_RULES.relaxedHours ? 'steady' : 'relaxed';

  const reasons: string[] = [];
  if (longest.hours > PACE_RULES.relaxedHours) reasons.push(`up to ${longest.hours} h of walking a day (day ${longest.day})`);
  for (const d of days) if (d.warning && d.sleep?.ele) reasons.push(`night ${d.day} sleeps at ${m(d.sleep.ele)}, a big jump from the night before`);
  if (!reasons.length) reasons.push(`no day over ${PACE_RULES.relaxedHours} h, and no big jumps in sleeping height`);

  return { days, pace, reasons, warnings, topSleep, longestHours: longest.hours, maxJump };
}

/** What made a new plan harder than the old one. Any of it makes the change a Big change. */
export function harderThan(old: Pick<PlanResult, 'pace' | 'warnings' | 'topSleep' | 'longestHours' | 'maxJump'> | null, next: PlanResult): string[] {
  if (!old) return [];
  const out: string[] = [];
  if (PACE_RANK[next.pace] > PACE_RANK[old.pace]) out.push(`it is now ${next.pace === 'fast' ? 'Fast' : 'Steady'}`);
  if (next.warnings > old.warnings) out.push('a night now climbs higher than the altitude advice');
  else if (next.maxJump > PACE_RULES.maxGain && next.maxJump > (old.maxJump ?? 0) + 50) out.push(`one night now sleeps ${m(next.maxJump)} higher than the night before`);
  if (next.topSleep > old.topSleep) out.push(`the highest night is now at ${m(next.topSleep)}`);
  if (next.longestHours > old.longestHours + 0.5) out.push(`the longest day is now about ${next.longestHours} h`);
  return out;
}

/** The pack's suggested days, fitted to an Event with this many nights. */
export function suggestedNights(pack: PlanPack, nightCount: number): (string | null)[] {
  const stops = new Map(stopsOf(pack).map((s) => [s.name, s.id]));
  const plan = pack.stages.map((s) => stops.get(s.to) ?? null);
  return Array.from({ length: nightCount }, (_, i) => plan[i] ?? null);
}

/** The Experience level a Pace calls for. */
export const PACE_LEVEL: Record<Pace, 'new' | 'some' | 'seasoned'> = { relaxed: 'new', steady: 'some', fast: 'seasoned' };

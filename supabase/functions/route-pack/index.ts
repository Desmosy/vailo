// Route Packs (slice 11, a trial).
//
//   GET /route-pack?event=<id>
//       The whole pack for the Event's Route: map line, places, stages,
//       permits, warnings. Only for people can_see_route_pack() allows (members
//       going, the Guide, Staff), checked with the caller's own token.
//   GET /route-pack?event=<id>&preview=1
//       What anyone may see: the outline of the days, how many teahouses and
//       checkpoints, and the warnings. Safety is never behind a paywall.
//
//   POST /route-pack  { event, nights, variant?, acknowledge?, keep_min_level?, suggestion? }
//       The Host saves the Trek Plan (from a Guide suggestion, if `suggestion`).
//   POST /route-pack  { event, nights, variant?, suggest: true, note? }
//       The Event's Guide suggests a Trek Plan; the Host decides.
//       Either way, the numbers and the Pace are worked out
//       here from the pack (../_shared/trekPlan.ts), never taken from the app.
//       A Fast or warned plan needs `acknowledge`; without it the answer is 409
//       with what needs acknowledging.
//
// A pack is a file in ./packs (trail, heights, days, warnings, permits) plus
// the Route's Stops and Teahouses and its Checked review from the database,
// merged here (ADR 0003).

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.86.0';

import { alongWay, harderThan, planDays, stopsOf, type PlanPack, type VariantData } from '../_shared/trekPlan.ts';

const PACKS = ['abc'];
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', ...extra } });

const files = new Map<string, Record<string, unknown>>();
async function file(route: string) {
  if (!files.has(route)) {
    files.set(route, JSON.parse(await Deno.readTextFile(new URL(`./packs/${route}.json`, import.meta.url))));
  }
  return files.get(route)!;
}

const admin = () =>
  createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

type StopRow = { id: string; name: string; lng: number; lat: number; ele: number | null; km: number; osm: string | null; variant: string | null };
type TeahouseRow = {
  id: string;
  stop_id: string;
  name: string;
  lng: number | null;
  lat: number | null;
  km: number | null;
  phone: string | null;
  osm: string | null;
  note: string | null;
  season: 'open' | 'closed' | 'unknown';
  shower: boolean | null;
  charging: boolean | null;
  wifi: boolean | null;
  beds: number | null;
  confirmed_at: string | null;
};

// Staff edits show up within a minute.
const merged = new Map<string, { at: number; pack: Record<string, unknown> }>();
async function pack(route: string) {
  const hit = merged.get(route);
  if (hit && Date.now() - hit.at < 60_000) return hit.pack;
  const db = admin();
  const [f, stops, teahouses, check] = await Promise.all([
    file(route),
    db.from('route_stops').select('id, name, lng, lat, ele, km, osm, variant').eq('route_key', route),
    db
      .from('teahouses')
      .select('id, stop_id, name, lng, lat, km, phone, osm, note, season, shower, charging, wifi, beds, confirmed_at')
      .eq('route_key', route)
      .not('km', 'is', null),
    db.from('route_pack_checks').select('checked_at, guide_credited, guide:guides(name)').eq('route_key', route).maybeSingle(),
  ]);
  if (stops.error) throw stops.error;
  if (teahouses.error) throw teahouses.error;
  const stopRows = stops.data as StopRow[];
  const stopOf = new Map(stopRows.map((s) => [s.id, s]));
  const stopPlace = (s: StopRow) => ({
    id: s.id,
    kind: 'village',
    name: s.name,
    lng: s.lng,
    lat: s.lat,
    ele: s.ele ?? undefined,
    km: Number(s.km),
    source: s.osm ? 'osm' : 'vailo',
    ...(s.osm ? { osm: s.osm } : {}),
  });
  const teahousePlace = (h: TeahouseRow) => ({
    id: h.id,
    kind: 'teahouse',
    name: h.name,
    lng: h.lng,
    lat: h.lat,
    km: Number(h.km),
    near: stopOf.get(h.stop_id)?.name,
    source: h.osm ? 'osm' : 'vailo',
    ...(h.osm ? { osm: h.osm } : {}),
    ...(h.phone ? { phone: h.phone } : {}),
    ...(h.note ? { note: h.note } : {}),
    stay: { season: h.season, shower: h.shower, charging: h.charging, wifi: h.wifi, beds: h.beds, confirmed: h.confirmed_at },
  });
  // Rows of a Variant go with that Variant; the rest are the main way's.
  const wayOf = (variant: string | null | undefined) => ({
    stops: stopRows.filter((s) => (s.variant ?? null) === (variant ?? null)).map(stopPlace),
    teahouses: (teahouses.data as TeahouseRow[]).filter((h) => (stopOf.get(h.stop_id)?.variant ?? null) === (variant ?? null)).map(teahousePlace),
  });
  const mainRows = wayOf(null);
  const places = [...mainRows.stops, ...mainRows.teahouses, ...(f.places as unknown[])];
  const variants = ((f.variants ?? []) as VariantData[]).map((v) => {
    const rows = wayOf(v.id);
    return { ...v, places: [...rows.stops, ...rows.teahouses, ...v.places] };
  });
  const c = check.data as { checked_at: string; guide_credited: boolean; guide: { name: string } | null } | null;
  const p = {
    ...f,
    places,
    variants,
    checked_on_trail: c?.checked_at ?? null,
    checked_by_guide: c?.guide_credited ? (c.guide?.name ?? null) : null,
  };
  merged.set(route, { at: Date.now(), pack: p });
  return p;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });

  // Act as the caller, so the database decides what they may see.
  const auth = req.headers.get('authorization');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: auth ? { headers: { authorization: auth } } : undefined,
  });

  if (req.method === 'POST') {
    try {
      return await savePlan(req, db);
    } catch (e) {
      console.error(e);
      return json({ error: (e as { message?: string }).message ?? 'Something went wrong' }, 400);
    }
  }
  if (req.method !== 'GET') return json({ error: 'Use GET or POST' }, 405);

  const url = new URL(req.url);
  const eventId = url.searchParams.get('event') ?? '';
  if (!/^[a-z0-9-]{3,40}$/.test(eventId)) return json({ error: 'Unknown trek' }, 404);

  try {
    const { data: event } = await db.from('events').select('id, route_key, route_pack, route_variant').eq('id', eventId).maybeSingle();
    if (!event?.route_pack || !event.route_key || !PACKS.includes(event.route_key)) {
      return json({ error: 'This trek has no Route Pack' }, 404);
    }
    const whole = await pack(event.route_key);
    // The Event's own way in, or (for the Trek Plan editor) another one to look at.
    const asked = url.searchParams.get('variant');
    const p = alongWay(whole as never, asked === 'main' ? null : (asked ?? event.route_variant)) as unknown as Record<string, unknown>;

    if (url.searchParams.get('preview')) {
      const places = p.places as { kind: string }[];
      return json(
        {
          route: p.route,
          name: p.name,
          summary: p.summary,
          updated: p.updated,
          checked_on_trail: p.checked_on_trail,
          days: (p.stages as { day: number; from: string; to: string }[]).map(({ day, from, to }) => ({ day, from, to })),
          teahouses: places.filter((x) => x.kind === 'teahouse').length,
          checkpoints: places.filter((x) => x.kind === 'checkpoint').length,
          warnings: p.warnings,
        },
        200,
        { 'cache-control': 'public, max-age=300' },
      );
    }

    const { data: allowed, error } = await db.rpc('can_see_route_pack', { p_event: eventId });
    if (error) throw error;
    if (!allowed) return json({ error: 'The Route Pack is for people going on this trek' }, 403);
    return json(p, 200, { 'cache-control': 'private, no-store' });
  } catch (e) {
    console.error(e);
    return json({ error: 'Something went wrong' }, 500);
  }
});

type SaveBody = {
  event?: string;
  nights?: (string | null)[];
  acknowledge?: boolean;
  keep_min_level?: boolean;
  variant?: string | null;
  /** The Guide suggests rather than saves. */
  suggest?: boolean;
  note?: string;
  /** The Host is saving a Guide's suggestion. */
  suggestion?: number;
};

async function savePlan(req: Request, db: SupabaseClient) {
  const body = (await req.json().catch(() => ({}))) as SaveBody;
  // The database checks the caller's token and says who they are.
  const { data: me } = await db.rpc('whoami');
  if (!me) return json({ error: 'Sign in first' }, 401);
  if (!body.event || !/^[a-z0-9-]{3,40}$/.test(body.event)) return json({ error: 'Unknown trek' }, 404);

  const { data: e } = await db
    .from('events')
    .select('id, host_id, route_key, route_pack, route_variant, start_date, end_date, plan_days')
    .eq('id', body.event)
    .maybeSingle();
  if (!e) return json({ error: 'Unknown trek' }, 404);
  if (body.suggest) {
    const { data: isGuide } = await db.rpc('is_event_guide', { p_event: e.id });
    if (!isGuide) return json({ error: 'Only the guide on this trek can suggest a plan' }, 403);
  } else if (e.host_id !== me) return json({ error: 'Only the host can change the Trek Plan' }, 403);
  if (!e.route_pack || !e.route_key || !PACKS.includes(e.route_key)) {
    return json({ error: 'A Trek Plan needs a Route Pack on this trek' }, 400);
  }

  const whole = (await pack(e.route_key)) as unknown as { variants?: VariantData[] };
  const variant = body.variant ?? null;
  if (variant && !whole.variants?.some((v) => v.id === variant)) return json({ error: 'Unknown way in' }, 400);
  const along = alongWay(whole as never, variant) as unknown as PlanPack & { way: { name: string } };
  const p = along;
  const stops = new Map(stopsOf(p).map((s) => [s.id, s]));
  // The plan may add or drop nights: that moves the end date, which
  // save_trek_plan() treats as a Big change.
  const nights = body.nights ?? [];
  if (!Array.isArray(nights) || nights.length < 1 || nights.length > 30) {
    return json({ error: 'A Trek Plan has between 1 and 30 nights.' }, 400);
  }
  if (nights.some((n) => n !== null && !stops.has(n))) return json({ error: 'Unknown stop in the plan' }, 400);

  const result = planDays(p, nights);
  const metrics = { pace: result.pace, warnings: result.warnings, topSleep: result.topSleep, longestHours: result.longestHours, maxJump: result.maxJump };

  if (body.suggest) {
    const { data: id, error } = await admin().rpc('suggest_trek_plan', {
      p_event: e.id,
      p_guide: me,
      p_variant: variant,
      p_nights: nights,
      p_plan: { days: result.days, metrics, reasons: result.reasons, way: along.way.name },
      p_pace: result.pace,
      p_note: (body.note ?? '').slice(0, 500),
    });
    if (error) return json({ error: error.message }, 400);
    return json({ kind: 'suggested', id, pace: result.pace, reasons: result.reasons });
  }

  if ((result.pace === 'fast' || result.warnings > 0) && !body.acknowledge) {
    return json(
      { needs_acknowledgement: true, pace: result.pace, reasons: result.reasons, days: result.days.filter((d) => d.warning || d.hours > 7) },
      409,
    );
  }

  const old = (e.plan_days as { metrics?: Parameters<typeof harderThan>[0] } | null)?.metrics ?? null;
  const harder = harderThan(old, result);
  // A different way in changes where the group starts: a Big change too.
  if (e.plan_days && (e.route_variant ?? null) !== variant) harder.unshift(`the way in is now ${along.way.name.replace(/^From /, 'from ')}`);

  const { data, error } = await admin().rpc('save_trek_plan', {
    p_event: e.id,
    p_host: me,
    p_nights: nights.map((id, i) => {
      const s = id ? stops.get(id) : null;
      return { night: i + 1, stop_id: id, stop_name: s ? s.name : (p.off_trail ?? 'Off the trail'), stop_ele: s?.ele ?? null };
    }),
    p_days: { days: result.days, metrics },
    p_pace: result.pace,
    p_reasons: result.reasons,
    p_warnings: result.warnings,
    p_harder: harder,
    p_raise_min_level: !body.keep_min_level,
    p_variant: variant,
  });
  if (error) return json({ error: error.message }, 400);
  if (body.suggestion) await admin().rpc('accept_plan_suggestion', { p_id: body.suggestion, p_host: me });
  return json({ ...(data as object), pace: result.pace, reasons: result.reasons, harder });
}

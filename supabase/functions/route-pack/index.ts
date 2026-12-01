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
// The packs are files in ./packs, one per Route key.

import { createClient } from 'npm:@supabase/supabase-js@2.86.0';

const PACKS = ['abc'];
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'GET, OPTIONS',
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', ...extra } });

const cache = new Map<string, Record<string, unknown>>();
async function pack(route: string) {
  if (!cache.has(route)) {
    cache.set(route, JSON.parse(await Deno.readTextFile(new URL(`./packs/${route}.json`, import.meta.url))));
  }
  return cache.get(route)!;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'GET') return json({ error: 'Use GET' }, 405);

  const url = new URL(req.url);
  const eventId = url.searchParams.get('event') ?? '';
  if (!/^[a-z0-9-]{3,40}$/.test(eventId)) return json({ error: 'Unknown trek' }, 404);

  // Act as the caller, so the database decides what they may see.
  const auth = req.headers.get('authorization');
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: auth ? { headers: { authorization: auth } } : undefined,
  });

  try {
    const { data: event } = await db.from('events').select('id, route_key, route_pack').eq('id', eventId).maybeSingle();
    if (!event?.route_pack || !event.route_key || !PACKS.includes(event.route_key)) {
      return json({ error: 'This trek has no Route Pack' }, 404);
    }
    const p = await pack(event.route_key);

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

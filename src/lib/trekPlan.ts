import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from './supabase';
import type { Experience } from './types';
// The same calculator the route-pack function uses, so the editor's preview
// always matches what gets saved.
import { PACE_LEVEL, type Pace, type PlanDay } from '../../supabase/functions/_shared/trekPlan';

export * from '../../supabase/functions/_shared/trekPlan';

/** What an Event carries about its Trek Plan (see events.plan_days). */
export type SavedPlan = {
  days: PlanDay[];
  metrics: { pace: Pace; warnings: number; topSleep: number; longestHours: number; maxJump: number };
};

export const PACE_LABEL: Record<Pace, { label: string; tone: 'green' | 'neutral' | 'red'; blurb: string }> = {
  relaxed: { label: 'Relaxed pace', tone: 'green', blurb: 'Short days and a gentle climb. Fine for people new to trekking.' },
  steady: { label: 'Steady pace', tone: 'neutral', blurb: 'Full days of walking. Best with some trekking behind you.' },
  fast: { label: 'Fast pace', tone: 'red', blurb: 'Long days or a fast climb to altitude. For experienced trekkers who know how they handle height.' },
};

const RANK: Record<Experience, number> = { new: 0, some: 1, seasoned: 2 };
/** True when someone's Experience level is below what the Pace calls for. */
export const belowPace = (experience: Experience | null | undefined, pace: Pace | null | undefined) =>
  !!pace && !!experience && RANK[experience] < RANK[PACE_LEVEL[pace]];

export type Night = { night: number; stop_id: string | null; stop_name: string; stop_ele: number | null };

export function useEventNights(eventId: string, enabled = true) {
  return useQuery({
    queryKey: ['event-nights', eventId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('event_nights').select('*').eq('event_id', eventId).order('night');
      if (error) throw new Error(error.message);
      return data as Night[];
    },
  });
}

export type SaveResult =
  | { needs_acknowledgement: true; pace: Pace; reasons: string[]; days: PlanDay[] }
  | { needs_acknowledgement?: false; kind: 'big' | 'small' | 'none'; summary?: string; pace: Pace; reasons: string[] };

const FN = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/route-pack`;

/** The Host saves the plan. The server works out the numbers and the Pace. */
export function useSavePlan(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { nights: (string | null)[]; acknowledge?: boolean; keepMinLevel?: boolean }): Promise<SaveResult> => {
      const { data } = await supabase.auth.getSession();
      const res = await fetch(FN, {
        method: 'POST',
        headers: {
          apikey: process.env.EXPO_PUBLIC_SUPABASE_KEY!,
          authorization: `Bearer ${data.session?.access_token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ event: eventId, nights: v.nights, acknowledge: v.acknowledge, keep_min_level: v.keepMinLevel }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 409) return body as SaveResult;
      if (!res.ok) throw new Error(body.error ?? 'Could not save the plan');
      return body as SaveResult;
    },
    onSuccess: (r) => {
      if (r.needs_acknowledgement) return;
      qc.invalidateQueries({ queryKey: ['event', eventId] });
      qc.invalidateQueries({ queryKey: ['event-nights', eventId] });
      qc.invalidateQueries({ queryKey: ['events'] });
    },
  });
}

/** A joiner confirms they have read a Fast or warned plan. */
export async function acknowledgePlan(eventId: string) {
  const { error } = await supabase.rpc('acknowledge_trek_plan', { p_event: eventId });
  if (error) throw new Error(error.message);
}

export function usePlanAcknowledgements(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['plan-acks', eventId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('plan_acknowledgements').select('user_id, acknowledged_at').eq('event_id', eventId);
      if (error) throw new Error(error.message);
      return data as { user_id: string; acknowledged_at: string }[];
    },
  });
}

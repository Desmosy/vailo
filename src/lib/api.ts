import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { today } from './format';
import { MESSAGE_PAGE, byTime, latestMessages, olderMessages, type MessagePage } from './messages';
import { supabase } from './supabase';
import { creditShare } from './share';
import type {
  Event,
  EventEdit,
  Guide,
  GuideOffer,
  InboxRow,
  Message,
  DirectoryGuide,
  GuideFreeDates,
  InviteWithEvent,
  MeetingPoint,
  RequestWithEvent,
  NewEvent,
  Notification,
  Profile,
  ProfilePrivate,
  Review,
  Sanction,
  Strike,
  StatusView,
  TrekRecord,
  CheckIn,
  MedicalInfo,
  Company,
  CompanyRef,
  GalleryPhoto,
} from './types';

const EVENT_SELECT =
  '*, host:profiles!host_id(*), memberships(user_id, agreed_budget_usd, pending_changes, status, created_at, reconfirm, reconfirm_reason, reconfirm_asked_at, reconfirmed_at, attendance, profile:profiles!user_id(*)), join_requests(id, user_id, status, note, created_at, expires_at, profile:profiles(*)), member_invites(user_id, created_at, profile:profiles(*)), guide_assignment:guide_assignments(event_id, pending_changes, guide_id, rate_usd, attendance, reconfirm, reconfirm_asked_at, reconfirmed_at, host_alerted_at, company_id, company:companies(id, slug, name, verified_at), guide:guides(*)), company:companies(id, slug, name, verified_at)';

/**
 * supabase.channel(name) returns the existing channel when the name is already in use, and adding
 * listeners to a subscribed channel throws. A screen can be mounted twice (the same trek page twice
 * in the stack), so each hook instance gets its own topic.
 */
let channelSeq = 0;
const uniqueTopic = (name: string) => `${name}:${++channelSeq}`;

function unwrap<T = unknown>(res: { data: unknown; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------------------------------------------------------------------------
// events
// ---------------------------------------------------------------------------

// All RLS-dependent keys include the viewer, including when a query is disabled.
function useViewer() {
  return useQueryClient().getDefaultOptions().queries?.meta?.viewer ?? null;
}

async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const rows: T[] = [];
  for (;;) {
    const batch = unwrap<T[]>(await page(rows.length, rows.length + 199));
    rows.push(...batch);
    if (batch.length < 200) return rows;
  }
}

/** Treks people can still ask to join: open and starting after today. Joining closes on the start date. */
export function useEvents() {
  return useQuery({
    queryKey: ['events', useViewer()],
    queryFn: async () => {
      const first = today();
      return allPages<Event>((from, to) => supabase.from('events').select(EVENT_SELECT)
        .eq('status', 'open').gt('start_date', first).order('start_date').order('id').range(from, to));
    },
  });
}

export function useEvent(id: string) {
  return useQuery({
    queryKey: ['event', id, useViewer()],
    queryFn: async () =>
      unwrap<Event | null>(await supabase.from('events').select(EVENT_SELECT).eq('id', id).maybeSingle()),
  });
}

/** Events the signed-in person hosts, has joined, has asked to join or is waitlisted on. */
export function useMyEvents(userId: string | null) {
  return useQuery({
    queryKey: ['my-events', userId],
    enabled: !!userId,
    queryFn: async () => {
      const [members, requests] = await Promise.all([
        supabase.from('memberships').select(`event:events(${EVENT_SELECT})`).eq('user_id', userId!).eq('status', 'going'),
        supabase
          .from('join_requests')
          .select(`event:events(${EVENT_SELECT})`)
          .eq('user_id', userId!)
          .in('status', ['pending', 'waitlisted']),
      ]);
      const rows = [...unwrap<{ event: Event | null }[]>(members), ...unwrap<{ event: Event | null }[]>(requests)];
      const byId = new Map<string, Event>();
      for (const r of rows) if (r.event) byId.set(r.event.id, r.event);
      return [...byId.values()].sort((a, b) => a.start_date.localeCompare(b.start_date));
    },
  });
}

export function useHostedEvents(userId: string) {
  return useQuery({
    queryKey: ['hosted', userId, useViewer()],
    queryFn: async () =>
      unwrap<Event[]>(
        await supabase
          .from('events')
          .select(EVENT_SELECT)
          .eq('host_id', userId)
          // Cancelled within 24 hours of posting: not shown on the profile.
          .eq('cancelled_in_grace', false)
          .order('start_date', { ascending: false }),
      ),
  });
}

function useInvalidateEvent(id?: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['events'] });
    qc.invalidateQueries({ queryKey: ['my-events'] });
    qc.invalidateQueries({ queryKey: ['saved-events'] });
    qc.invalidateQueries({ queryKey: ['inbox'] });
    qc.invalidateQueries({ queryKey: ['guide-offers'] });
    qc.invalidateQueries({ queryKey: ['my-guide'] });
    if (id) qc.invalidateQueries({ queryKey: ['event', id] });
  };
}

/** The Meeting point, for the Host, members going and the Guide. Null for everyone else, or when none is set. */
export function useMeetingPoint(eventId: string, inGroup: boolean) {
  return useQuery({
    queryKey: ['meeting-point', eventId, useViewer(), inGroup],
    enabled: inGroup,
    queryFn: async () =>
      unwrap<MeetingPoint | null>(
        await supabase.from('event_meeting_points').select('place, time_note').eq('event_id', eventId).maybeSingle(),
      ),
  });
}

/** The Host sets, changes or clears (empty place) the Meeting point. The group is told; it is not a Big change. */
export async function saveMeetingPoint(eventId: string, meeting: MeetingPoint | null) {
  unwrap(
    await supabase.rpc('set_meeting_point', {
      p_event: eventId,
      p_place: meeting?.place ?? '',
      p_time: meeting?.time_note ?? null,
    }),
  );
}

// Per action, independent of render count. The database also deduplicates a lost response.
export const requestId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);

/** One "Post trek" attempt and its retries. Make it once per form, e.g. useState(newCreateDraft). */
export type CreateDraft = { key: string; posted: Map<string, string> };
export const newCreateDraft = (): CreateDraft => ({ key: requestId(), posted: new Map() });

/**
 * The draft must outlive re-renders: a retry reuses its key, so a trek saved before a lost
 * response is found again instead of posted twice.
 */
export function useCreateEvent(draft: CreateDraft) {
  const invalidate = useInvalidateEvent();
  return useMutation({
    mutationFn: async ({ meeting, ...input }: NewEvent & { host_id: string; meeting: MeetingPoint | null }) => {
      let id = draft.posted.get(input.host_id);
      if (!id) {
        const result = await supabase.from('events').insert({ ...input, client_id: draft.key }).select('id').single();
        // A retry may hit a schedule conflict before the unique constraint.
        if (result.error) {
          const found = await supabase.from('events').select('id').eq('host_id', input.host_id)
            .eq('client_id', draft.key).maybeSingle();
          if (!found.data) throw new Error(result.error.message);
          id = found.data.id as string;
        } else {
          id = result.data.id as string;
        }
        draft.posted.set(input.host_id, id);
      }
      if (meeting) {
        try {
          await saveMeetingPoint(id, meeting);
        } catch (error) {
          invalidate();
          throw new Error('Trek posted. Retry to save only the meeting point. Edit other details on the trek page. ' +
            (error instanceof Error ? error.message : ''));
        }
      }
      return { id };
    },
    onSuccess: invalidate,
  });
}

/** Host changes to the group: its size, and whether a place is held for a guide. */
export function useUpdateGroup(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async (patch: { capacity?: number; guide_slot?: 'open' | 'none' }) =>
      unwrap(await supabase.from('events').update(patch).eq('id', id)),
    onSuccess: invalidate,
  });
}

/** Everyone in the group, and anyone still waiting for an answer, is told. */
export function useCancelEvent(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('cancel_event', { p_event: id })),
    onSuccess: invalidate,
  });
}

export type EditResult = { kind: 'big' | 'small' | 'none'; changes: string[] };

/** The host changes the trek. A big change asks everyone in the group to reconfirm. */
export function useEditEvent(id: string) {
  const qc = useQueryClient();
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async ({ changes, meeting }: { changes: EventEdit | null; meeting?: MeetingPoint | null }) => {
      const result = changes ? unwrap<EditResult>(await supabase.rpc('edit_event', { p_event: id, p_changes: changes })) : null;
      if (meeting !== undefined) await saveMeetingPoint(id, meeting);
      return result;
    },
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['meeting-point', id] });
    },
  });
}

/** A member (or the guide) says they are still coming. */
export function useReconfirm(id: string, version: number, asked: string | null) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('reconfirm_event', { p_event: id, p_version: version, p_asked: asked })),
    onSettled: invalidate,
  });
}

/** The host takes someone out of the group before the start. The reason is only for our team. */
export function useRemoveMember(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async (v: { userId: string; reason: string }) =>
      unwrap(await supabase.rpc('remove_member', { p_event: id, p_user: v.userId, p_reason: v.reason })),
    onSuccess: invalidate,
  });
}

/** Treks a host has cancelled, outside the Cancellation grace. Shown on their profile. */
export function useHostCancellations(userId: string) {
  return useQuery({
    queryKey: ['cancellations', userId],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('events')
        .select('id', { count: 'exact', head: true })
        .eq('host_id', userId)
        .eq('status', 'cancelled')
        // Cancelled within 24 hours of posting: Cancellation grace, not counted.
        .eq('cancelled_in_grace', false);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

/** Ask to join. `invite` is the token from a host's invite link, for women-only treks. */
export function useJoinEvent(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async (v: { note: string; invite?: string | null; named?: boolean }) =>
      v.named ? unwrap<string>(await supabase.rpc('accept_member_invite', { p_event: id, p_invite: v.invite ?? null }))
        : unwrap<string>(await supabase.rpc('join_event', { p_event: id, p_note: v.note, p_invite: v.invite ?? null })),
    onSuccess: () => {
      invalidate();
      creditShare('join_request', { eventId: id });
    },
  });
}

/** The host's invite link token for a women-only trek. Made the first time it is asked for. */
export function useInviteToken(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['invite-token', eventId, useViewer()],
    enabled,
    queryFn: async () => unwrap<string>(await supabase.rpc('event_invite_token', { p_event: eventId })),
  });
}

/** Stops the current invite link working and makes a new one. */
export function useResetInvite(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('revoke_event_invite', { p_event: eventId })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['invite-token', eventId] }),
  });
}

export function useWithdrawRequest(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('withdraw_request', { p_event: id })),
    onSuccess: invalidate,
  });
}

/** 'late' when they had reconfirmed, which counts as a no-show. */
export function useLeaveEvent(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async () => unwrap<'free' | 'late' | 'not_in'>(await supabase.rpc('leave_event', { p_event: id })),
    onSuccess: invalidate,
  });
}

export function useRespond(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async (v: { requestId: number; approve: boolean }) =>
      unwrap(await supabase.rpc('respond_to_request', { p_request: v.requestId, p_approve: v.approve })),
    onSuccess: invalidate,
  });
}

/** The host invites someone with a profile. They join with one tap, no approval. */
export function useInviteMember(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async (userId: string) => unwrap(await supabase.rpc('invite_member', { p_event: id, p_user: userId })),
    onSuccess: invalidate,
  });
}

export function useCancelMemberInvite(id: string) {
  const invalidate = useInvalidateEvent(id);
  return useMutation({
    mutationFn: async (userId: string) => unwrap(await supabase.rpc('cancel_member_invite', { p_event: id, p_user: userId })),
    onSuccess: invalidate,
  });
}

/** Refetch an event when its group or requests change (someone asks, host approves). */
export function useEventLive(id: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const refetch = () => qc.invalidateQueries({ queryKey: ['event', id] });
    const ch = supabase
      .channel(uniqueTopic(`members:${id}`))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memberships', filter: `event_id=eq.${id}` }, refetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'join_requests', filter: `event_id=eq.${id}` }, refetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guide_assignments', filter: `event_id=eq.${id}` }, refetch)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guide_offers', filter: `event_id=eq.${id}` }, () => {
        refetch();
        qc.invalidateQueries({ queryKey: ['guide-offers'] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, qc]);
}

// ---------------------------------------------------------------------------
// guides
// ---------------------------------------------------------------------------

const OFFER_SELECT = '*, guide:guides(*), event:events(id, title, start_date, end_date, host_id, status), company:companies(id, slug, name, verified_at)';

/** The guide record linked to the signed-in person's account, if any. */
export function useMyGuide(userId: string | null) {
  return useQuery({
    queryKey: ['my-guide', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap<Guide | null>(await supabase.from('guides').select('*').eq('profile_id', userId!).maybeSingle()),
  });
}

export function useRegisterGuide() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { licence: string; name: string; phone: string; gender: Guide['gender'] }) =>
      unwrap<string>(
        await supabase.rpc('register_as_guide', { p_licence: v.licence, p_name: v.name, p_phone: v.phone, p_gender: v.gender }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['my-guide'] }),
  });
}

/** Guide offers on one event. Row level security shows them to the host, the guide and staff. */
export function useEventGuideOffers(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['guide-offers', 'event', eventId, useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<GuideOffer[]>(
        await supabase.from('guide_offers').select(OFFER_SELECT).eq('event_id', eventId).eq('status', 'open').order('created_at'),
      ),
  });
}

/** Open invites to and offers from one guide, on treks that haven't started. */
export function useMyGuideOffers(guideId: string | null) {
  return useQuery({
    queryKey: ['guide-offers', 'guide', guideId, useViewer()],
    enabled: !!guideId,
    queryFn: async () => {
      const rows = unwrap<GuideOffer[]>(
        await supabase.from('guide_offers').select(OFFER_SELECT).eq('guide_id', guideId!).eq('status', 'open').order('created_at'),
      );
      return rows.filter((o) => o.event && o.event.status === 'open' && o.event.start_date > today());
    },
  });
}

/** Treks one guide is assigned to that haven't finished. */
export function useGuideAssignments(guideId: string | null) {
  return useQuery({
    queryKey: ['guide-assignments', guideId],
    enabled: !!guideId,
    queryFn: async () => {
      const rows = unwrap<{ event: Event | null }[]>(
        await supabase.from('guide_assignments').select(`event:events(${EVENT_SELECT})`).eq('guide_id', guideId!),
      );
      return rows
        .map((r) => r.event)
        .filter((e): e is Event => !!e && e.status === 'open' && e.end_date >= today())
        .sort((a, b) => a.start_date.localeCompare(b.start_date));
    },
  });
}

/** The public Guide directory: opted in, with an account and a checked licence. */
export function useGuideDirectory(dates?: { start: string; end: string } | null) {
  return useQuery({
    queryKey: ['guides', 'directory', dates?.start ?? null, dates?.end ?? null],
    queryFn: async () =>
      unwrap<DirectoryGuide[]>(
        await supabase.rpc('guide_directory', dates ? { p_start: dates.start, p_end: dates.end } : {}),
      ),
  });
}

/** A Guide's portfolio: routes, highest altitude, years, certificates, usual daily fee. */
export function useSetGuidePortfolio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: Pick<Guide, 'routes' | 'max_altitude_m' | 'years_guiding' | 'certificates' | 'day_rate_usd'>) =>
      unwrap(
        await supabase.rpc('set_guide_portfolio', {
          p_routes: v.routes,
          p_max_altitude: v.max_altitude_m,
          p_years: v.years_guiding,
          p_certificates: v.certificates,
          p_day_rate: v.day_rate_usd,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-guide'] });
      qc.invalidateQueries({ queryKey: ['guides', 'directory'] });
      qc.invalidateQueries({ queryKey: ['guide-matches'] });
    },
  });
}

/** The date ranges a Guide said they are free, from today on. Only the Guide sees them. */
export function useGuideFreeDates(guideId: string | null) {
  return useQuery({
    queryKey: ['guide-free-dates', guideId],
    enabled: !!guideId,
    queryFn: async () =>
      unwrap<GuideFreeDates[]>(
        await supabase.from('guide_free_dates').select('id, guide_id, start_date, end_date').eq('guide_id', guideId!).gte('end_date', today()).order('start_date'),
      ),
  });
}

export function useAddGuideFreeDates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { start: string; end: string }) =>
      unwrap(await supabase.rpc('add_guide_free_dates', { p_start: v.start, p_end: v.end })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['guide-free-dates'] });
      qc.invalidateQueries({ queryKey: ['guide-matches'] });
    },
  });
}

export function useRemoveGuideFreeDates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => unwrap(await supabase.rpc('remove_guide_free_dates', { p_id: id })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['guide-free-dates'] });
      qc.invalidateQueries({ queryKey: ['guide-matches'] });
    },
  });
}

/** Open treks asking for a guide that fit the signed-in Guide, routes they know first. */
export function useGuideMatches(guideId: string | null) {
  return useQuery({
    queryKey: ['guide-matches', guideId],
    enabled: !!guideId,
    queryFn: async () => {
      const rows = unwrap<{ event_id: string; known_route: boolean }[]>(await supabase.rpc('guide_matches'));
      if (!rows.length) return [];
      const events = unwrap<Event[]>(await supabase.from('events').select(EVENT_SELECT).in('id', rows.map((r) => r.event_id)));
      const byId = new Map(events.map((e) => [e.id, e]));
      return rows.flatMap((r) => {
        const event = byId.get(r.event_id);
        return event ? [{ event, knownRoute: r.known_route }] : [];
      });
    },
  });
}

/** A Guide offers to guide a trek from their dashboard. */
export function useOfferFromDashboard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { eventId: string; rate: number | null }) =>
      unwrap(await supabase.rpc('offer_to_guide', { p_event: v.eventId, p_rate: v.rate })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['guide-offers'] });
      qc.invalidateQueries({ queryKey: ['guide-matches'] });
    },
  });
}

/** A Guide changes their own directory listing. */
export function useSetGuideListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: Pick<Guide, 'listed' | 'regions' | 'languages' | 'about'>) =>
      unwrap(
        await supabase.rpc('set_guide_listing', {
          p_listed: v.listed,
          p_regions: v.regions,
          p_languages: v.languages,
          p_about: v.about,
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-guide'] });
      qc.invalidateQueries({ queryKey: ['guides', 'directory'] });
    },
  });
}

/** Guides whose licence has been checked, for a host to pick from. */
export function useVerifiedGuides(enabled: boolean) {
  return useQuery({
    queryKey: ['guides', 'verified'],
    enabled,
    queryFn: async () =>
      unwrap<Guide[]>(await supabase.from('guides').select('*').eq('licence_status', 'verified').is('suspended_at', null).order('name').limit(100)),
  });
}

export function useInviteGuide(eventId: string) {
  const invalidate = useInvalidateEvent(eventId);
  return useMutation({
    mutationFn: async (v: { licence: string; name: string; phone: string; rate: number | null; gender?: Guide['gender'] }) =>
      unwrap<'assigned' | 'invited'>(
        await supabase.rpc('invite_guide', {
          p_event: eventId,
          p_licence: v.licence,
          p_name: v.name,
          p_phone: v.phone,
          p_rate: v.rate,
          p_gender: v.gender ?? null,
        }),
      ),
    onSuccess: invalidate,
  });
}

export function useOfferToGuide(eventId: string) {
  const invalidate = useInvalidateEvent(eventId);
  return useMutation({
    mutationFn: async (rate: number | null) => unwrap(await supabase.rpc('offer_to_guide', { p_event: eventId, p_rate: rate })),
    onSuccess: invalidate,
  });
}

export function useRespondGuideOffer(eventId?: string) {
  const invalidate = useInvalidateEvent(eventId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { offerId: number; accept: boolean }) =>
      unwrap(await supabase.rpc('respond_to_guide_offer', { p_offer: v.offerId, p_accept: v.accept })),
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['guide-assignments'] });
    },
  });
}

export function useWithdrawGuideOffer(eventId?: string) {
  const invalidate = useInvalidateEvent(eventId);
  return useMutation({
    mutationFn: async (offerId: number) => unwrap(await supabase.rpc('withdraw_guide_offer', { p_offer: offerId })),
    onSuccess: invalidate,
  });
}

/** A host with a checked licence guides their own trek. */
export function useGuideMyEvent(eventId: string) {
  const invalidate = useInvalidateEvent(eventId);
  return useMutation({
    mutationFn: async (rate: number | null) => unwrap(await supabase.rpc('guide_my_event', { p_event: eventId, p_rate: rate })),
    onSuccess: invalidate,
  });
}

/** The host sets the guide's fee. Raising it once people have joined is a big change. */
export function useSetGuideRate(eventId: string) {
  const invalidate = useInvalidateEvent(eventId);
  return useMutation({
    mutationFn: async (rate: number | null) => unwrap(await supabase.rpc('set_guide_rate', { p_event: eventId, p_rate: rate })),
    onSuccess: invalidate,
  });
}

/** The host removes the guide, or the guide steps down. */
export function useRemoveGuide(eventId: string) {
  const invalidate = useInvalidateEvent(eventId);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('remove_guide', { p_event: eventId })),
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['guide-assignments'] });
    },
  });
}

// ---------------------------------------------------------------------------
// staff
// ---------------------------------------------------------------------------

export type LicenceToCheck = Guide & {
  contact: { phone: string } | null;
  account: Profile | null;
  added_by: Profile | null;
};

/** Licences waiting for a staff check, oldest first. */
export function usePendingLicences(enabled: boolean) {
  return useQuery({
    queryKey: ['licences', 'pending', useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<LicenceToCheck[]>(
        await supabase
          .from('guides')
          .select('*, contact:guide_contacts(phone), account:profiles!profile_id(*), added_by:profiles!created_by(*)')
          .eq('licence_status', 'pending')
          .order('created_at'),
      ),
  });
}

export function useReviewLicence() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { guideId: string; approve: boolean; note: string }) =>
      unwrap(await supabase.rpc('review_guide_licence', { p_guide: v.guideId, p_approve: v.approve, p_note: v.note })),
    onSuccess: () => qc.invalidateQueries(),
  });
}

// ---------------------------------------------------------------------------
// saved events
// ---------------------------------------------------------------------------

/** Ids of the events the signed-in person has saved. */
export function useSaved(userId: string | null) {
  return useQuery({
    queryKey: ['saved', userId],
    enabled: !!userId,
    queryFn: async () => new Set((await allPages<{ event_id: string }>((from, to) =>
      supabase.from('saves').select('event_id').eq('user_id', userId!).order('event_id').range(from, to))).map((r) => r.event_id)),
  });
}

// Include past and cancelled saves, independently of Explore.
export function useSavedEvents(userId: string | null) {
  return useQuery({
    queryKey: ['saved-events', userId],
    enabled: !!userId,
    queryFn: async () => {
      const rows = await allPages<{ event: Event | null }>((from, to) => supabase.from('saves')
        .select(`event:events(${EVENT_SELECT})`).eq('user_id', userId!).order('event_id').range(from, to));
      return rows.flatMap(({ event }) => event ? [event] : []).sort((a, b) => a.start_date.localeCompare(b.start_date));
    },
  });
}

export function useToggleSave(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { eventId: string; saved: boolean }) =>
      v.saved
        ? unwrap(await supabase.from('saves').delete().eq('user_id', userId!).eq('event_id', v.eventId))
        : unwrap(await supabase.from('saves').insert({ user_id: userId!, event_id: v.eventId })),
    // Flip the heart straight away, then confirm with the server.
    onMutate: async (v) => {
      const key = ['saved', userId];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Set<string>>(key);
      const next = new Set(prev);
      if (v.saved) next.delete(v.eventId);
      else next.add(v.eventId);
      qc.setQueryData(key, next);
      return { wasSaved: !!prev?.has(v.eventId) };
    },
    onError: (_e, v, ctx) => qc.setQueryData<Set<string>>(['saved', userId], (old) => {
      if (!old || !ctx) return old;
      const next = new Set(old);
      if (ctx.wasSaved) next.add(v.eventId);
      else next.delete(v.eventId);
      return next;
    }),
    mutationKey: ['save', userId],
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['save', userId] }) > 1) return;
      qc.invalidateQueries({ queryKey: ['saved', userId] });
      qc.invalidateQueries({ queryKey: ['saved-events', userId] });
    },
  });
}

// ---------------------------------------------------------------------------
// profiles
// ---------------------------------------------------------------------------

export function useProfile(id: string) {
  return useQuery({
    queryKey: ['profile', id],
    queryFn: async () => unwrap<Profile | null>(await supabase.from('profiles').select('*').eq('id', id).maybeSingle()),
  });
}

export function useUpdateProfile(id: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      patch: Partial<Pick<Profile, 'name' | 'country' | 'bio' | 'avatar_url' | 'multiday_treks' | 'max_altitude_m' | 'fitness'>>,
    ) => unwrap(await supabase.from('profiles').update(patch).eq('id', id!)),
    onSuccess: () => qc.invalidateQueries(),
  });
}

/** Gender, Local or Visitor, and the emergency contact. Only the person and staff can read them. */
export function useMyPrivate(userId: string | null) {
  return useQuery({
    queryKey: ['private', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap<ProfilePrivate | null>(await supabase.from('profile_private').select('*').eq('id', userId!).maybeSingle()),
  });
}

export function useUpdatePrivate(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<ProfilePrivate, 'id'>>) =>
      unwrap(await supabase.from('profile_private').upsert({ id: userId!, ...patch })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['private', userId] });
      qc.invalidateQueries({ queryKey: ['status-token'] });
    },
  });
}

/** Records that the person ticked "18 or older, agree to the Terms and Privacy". The server keeps the first time. */
export function useAcceptTerms() {
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('accept_terms')),
  });
}

/** True when the emergency contact has a name and a phone or email. Matches the database check. */
export function hasEmergencyContact(p: Pick<ProfilePrivate, 'emergency_name' | 'emergency_phone' | 'emergency_email'> | null | undefined) {
  if (!p?.emergency_name.trim()) return false;
  const phone = p.emergency_phone.trim().replace(/[ ().-]/g, '');
  const email = p.emergency_email.trim();
  return !!(phone || email)
    && (!p.emergency_phone.trim() || /^\+?[1-9]\d{7,14}$/.test(phone))
    && (!email || /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email));
}

// ---------------------------------------------------------------------------
// messages
// ---------------------------------------------------------------------------

// Chat is live. A message you send shows at once, before the server answers, and a message from
// someone else is put straight into the list when it arrives instead of loading the list again.

type MessageRow = { id: number; user_id: string; body: string; created_at: string; reply_to?: number | null };

/** Add or replace one message in a cached list, keeping it in time order with no repeats. */
function putMessage(qc: QueryClient, key: unknown[], msg: Message, replaceId?: number) {
  qc.setQueryData<Message[]>(key, (old) => {
    const was = (old ?? []).find((m) => m.id === msg.id);
    const rest = (old ?? []).filter((m) => m.id !== msg.id && m.id !== replaceId);
    // The sender's profile came with the first load; reuse it for a row that arrived on its own.
    const profile = msg.profile ?? (old ?? []).find((m) => m.user_id === msg.user_id && m.profile)?.profile;
    return [...rest, { ...msg, profile, reactions: msg.reactions ?? was?.reactions }].sort((x, y) => Number(!!x.pending) - Number(!!y.pending) || byTime(x, y));
  });
}

/** Temporary ids are negative so they can never meet a real one. */
let pendingSeq = 0;
const pendingMessage = (userId: string, body: string, replyTo?: number | null): Message => ({
  id: -++pendingSeq,
  user_id: userId,
  body,
  reply_to: replyTo ?? null,
  created_at: new Date().toISOString(),
  pending: true,
});

export type Outgoing = { body: string; clientId: string; replyTo?: number | null };

type DirectRow = { id: number; sender_id: string; body: string; created_at: string; reply_to?: number | null };
const fromDirect = (r: DirectRow): Message => ({ id: r.id, user_id: r.sender_id, body: r.body, created_at: r.created_at, reply_to: r.reply_to ?? null });

/** A group chat or a trek's public questions, newest first, at or before `at`. */
function eventMessagePage(eventId: string, channel: 'public' | 'group'): MessagePage {
  return async (at, limit) => {
    let q = supabase.from('messages').select('id, user_id, body, created_at, reply_to, profile:profiles(*), reactions:message_reactions(user_id, emoji)')
      .eq('event_id', eventId).eq('channel', channel);
    if (at) q = q.lte('created_at', at);
    return unwrap<Message[]>(await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit));
  };
}

/** One direct conversation, newest first, at or before `at`. */
function directMessagePage(me: string, other: string): MessagePage {
  return async (at, limit) => {
    let q = supabase.from('direct_messages').select('id, sender_id, body, created_at, reply_to, reactions:dm_reactions(user_id, emoji)')
      .or(`and(sender_id.eq.${me},recipient_id.eq.${other}),and(sender_id.eq.${other},recipient_id.eq.${me})`);
    if (at) q = q.lte('created_at', at);
    const rows = unwrap<(DirectRow & { reactions: Message['reactions'] })[]>(
      await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit));
    return rows.map((r): Message => ({ ...fromDirect(r), reactions: r.reactions }));
  };
}

/** "Load earlier messages" for one cached chat. */
function useOlder(key: unknown[], page: MessagePage) {
  const qc = useQueryClient();
  const [more, setMore] = useState<boolean | null>(null);
  const load = useMutation({
    mutationFn: () => olderMessages(page, qc.getQueryData<Message[]>(key)),
    onSuccess: (result) => {
      qc.setQueryData<Message[]>(key, result.messages);
      setMore(result.more);
    },
  });
  const shown = qc.getQueryData<Message[]>(key)?.filter((m) => !m.pending).length ?? 0;
  // Until the first extra page, a full first page suggests there is more.
  return { hasOlder: more ?? shown >= MESSAGE_PAGE, loadOlder: () => load.mutate(), loadingOlder: load.isPending, error: load.error?.message };
}

export function useOlderEventMessages(eventId: string, channel: 'public' | 'group') {
  return useOlder(['messages', eventId, channel, useViewer()], eventMessagePage(eventId, channel));
}

export function useOlderDirectMessages(me: string, other: string) {
  return useOlder(['dm', me, other], directMessagePage(me, other));
}

function outgoing(value: Outgoing | string): Outgoing {
  return typeof value === 'string' ? { body: value, clientId: requestId() } : value;
}

export function useEventMessages(eventId: string, channel: 'public' | 'group', enabled = true) {
  const qc = useQueryClient();
  const viewer = useViewer();
  const key = ['messages', eventId, channel, viewer];

  useEffect(() => {
    if (!enabled) return;
    const ch = supabase
      .channel(uniqueTopic(`msg:${eventId}:${channel}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `event_id=eq.${eventId}` }, (change) => {
        const row = change.new as MessageRow & { channel: string };
        if (row.channel !== channel) return;
        const known = qc.getQueryData<Message[]>(key)?.some((m) => m.user_id === row.user_id && m.profile);
        putMessage(qc, key, { id: row.id, user_id: row.user_id, body: row.body, created_at: row.created_at, reply_to: row.reply_to ?? null });
        // Someone who has not written here before: load once more to get their name and photo.
        if (!known) qc.invalidateQueries({ queryKey: key });
      })
      // DELETE payloads may only contain the primary key, so a channel filter misses them.
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, ({ old }) => {
        qc.setQueryData<Message[]>(key, (rows) => rows?.filter((m) => m.id !== old.id));
        qc.invalidateQueries({ queryKey: key });
        qc.invalidateQueries({ queryKey: ['inbox'] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, channel, enabled, viewer]);

  return useQuery({
    queryKey: key,
    enabled,
    // Only the newest page each time; earlier pages the person loaded are kept.
    refetchInterval: 60_000,
    queryFn: () => latestMessages(eventMessagePage(eventId, channel), qc.getQueryData<Message[]>(key)),
  });
}

export function useSendEventMessage(eventId: string, channel: 'public' | 'group', userId: string | null) {
  const qc = useQueryClient();
  const viewer = useViewer();
  const key = ['messages', eventId, channel, viewer];
  return useMutation({
    mutationFn: async (value: Outgoing | string) => {
      const { body, clientId, replyTo } = outgoing(value);
      const fields = 'id, user_id, body, created_at, reply_to';
      const result = await supabase.from('messages')
        .insert({ event_id: eventId, channel, user_id: userId!, body, client_id: clientId, reply_to: replyTo ?? null }).select(fields).single();
      if (result.error?.code !== '23505') return unwrap<MessageRow>(result);
      return unwrap<MessageRow>(await supabase.from('messages').select(fields)
        .eq('user_id', userId!).eq('event_id', eventId).eq('channel', channel).eq('client_id', clientId).single());
    },
    // The list may still be loading or refreshing. That load is left to finish (it carries the
    // history); if it lands over the waiting message, onSuccess puts the sent one back.
    onMutate: (body) => {
      const temp = pendingMessage(userId!, typeof body === 'string' ? body : body.body, typeof body === 'string' ? null : body.replyTo);
      putMessage(qc, key, temp);
      return { tempId: temp.id };
    },
    onSuccess: (row, _body, ctx) => {
      putMessage(qc, key, row, ctx?.tempId);
      // First message here from this person: load once to get their name and photo.
      if (!qc.getQueryData<Message[]>(key)?.find((m) => m.id === row.id)?.profile) qc.invalidateQueries({ queryKey: key });
      qc.invalidateQueries({ queryKey: ['inbox'] });
    },
    onError: (_e, _body, ctx) => {
      qc.setQueryData<Message[]>(key, (old) => (old ?? []).filter((m) => m.id !== ctx?.tempId));
    },
  });
}

export function useDirectMessages(me: string | null, other: string) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(uniqueTopic(`dm:${me}:${other}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, (change) => {
        const row = change.new as DirectRow & { recipient_id: string };
        // Only rows of this conversation; the database already hides other people's.
        const here = (row.sender_id === me && row.recipient_id === other) || (row.sender_id === other && row.recipient_id === me);
        if (here) putMessage(qc, ['dm', me, other], fromDirect(row));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, other, qc]);

  return useQuery({
    queryKey: ['dm', me, other],
    enabled: !!me,
    // Only the newest page each time; earlier pages the person loaded are kept.
    refetchInterval: 60_000,
    queryFn: () => latestMessages(directMessagePage(me!, other), qc.getQueryData<Message[]>(['dm', me, other])),
  });
}

export function useSendDirectMessage(me: string | null, other: string) {
  const qc = useQueryClient();
  const key = ['dm', me, other];
  return useMutation({
    mutationFn: async (value: Outgoing | string) => {
      const { body, clientId, replyTo } = outgoing(value);
      const fields = 'id, sender_id, body, created_at, reply_to';
      let res = await supabase.from('direct_messages')
        .insert({ sender_id: me!, recipient_id: other, body, client_id: clientId, reply_to: replyTo ?? null }).select(fields).single();
      if (res.error?.code === '23505') {
        res = await supabase.from('direct_messages').select(fields).eq('sender_id', me!)
          .eq('recipient_id', other).eq('client_id', clientId).single();
      }
      // A block either way refuses the message. Say so plainly without saying who blocked whom.
      if (res.error?.message.includes('row-level security')) throw new Error('This message could not be sent.');
      return fromDirect(unwrap<DirectRow>(res));
    },
    onMutate: (body) => {
      const temp = pendingMessage(me!, typeof body === 'string' ? body : body.body, typeof body === 'string' ? null : body.replyTo);
      putMessage(qc, key, temp);
      return { tempId: temp.id };
    },
    onSuccess: (row, _body, ctx) => {
      putMessage(qc, key, row, ctx?.tempId);
      qc.invalidateQueries({ queryKey: ['inbox'] });
    },
    onError: (_e, _body, ctx) => {
      qc.setQueryData<Message[]>(key, (old) => (old ?? []).filter((m) => m.id !== ctx?.tempId));
    },
  });
}

const REQUEST_EVENT = 'id, title, host_id, start_date, end_date, status, region, cover_seed, cover_url, poster_style, poster_color, poster_text_color';

/**
 * What waits on the signed-in person in the inbox's Requests section: Join Requests
 * on the Events they host, and Member Invites sent to them. Upcoming, open Events only.
 */
export function useWaitingRequests(userId: string | null) {
  return useQuery({
    queryKey: ['requests', 'waiting', userId],
    enabled: !!userId,
    refetchInterval: 60000,
    queryFn: async () => {
      const [requests, invites] = await Promise.all([
        supabase
          .from('join_requests')
          .select(`id, user_id, status, note, created_at, profile:profiles(*), event:events!inner(${REQUEST_EVENT})`)
          .eq('event.host_id', userId!)
          .eq('event.status', 'open')
          .gte('event.start_date', today())
          .in('status', ['pending', 'waitlisted'])
          .order('created_at', { ascending: false }),
        supabase
          .from('member_invites')
          .select(`event_id, created_at, event:events!inner(${REQUEST_EVENT}, host:profiles!host_id(*))`)
          .eq('user_id', userId!)
          .eq('event.status', 'open')
          .gte('event.start_date', today())
          .order('created_at', { ascending: false }),
      ]);
      return { requests: unwrap<RequestWithEvent[]>(requests), invites: unwrap<InviteWithEvent[]>(invites) };
    },
  });
}

/**
 * Join Requests between two people, either way round, on Events that haven't
 * ended: shown at the top of their Direct message thread with the note.
 */
export function useRequestsBetween(me: string, other: string) {
  return useQuery({
    queryKey: ['requests', 'between', me, other],
    queryFn: async () => {
      const rows = unwrap<RequestWithEvent[]>(
        await supabase
          .from('join_requests')
          .select(`id, user_id, status, note, created_at, profile:profiles(*), event:events!inner(${REQUEST_EVENT})`)
          .in('user_id', [me, other])
          .in('event.host_id', [me, other])
          .gte('event.end_date', today())
          .in('status', ['pending', 'waitlisted', 'approved', 'declined'])
          .order('created_at', { ascending: false }),
      );
      return rows.filter((r) => (r.user_id === other && r.event.host_id === me) || (r.user_id === me && r.event.host_id === other));
    },
  });
}

/** The Host approves or declines from a Direct message thread or the inbox. */
export function useRespondToRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { requestId: number; eventId: string; approve: boolean }) =>
      unwrap(await supabase.rpc('respond_to_request', { p_request: v.requestId, p_approve: v.approve })),
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ['requests'] });
      qc.invalidateQueries({ queryKey: ['event', v.eventId] });
      qc.invalidateQueries({ queryKey: ['inbox'] });
      qc.invalidateQueries({ queryKey: ['my-events'] });
    },
  });
}

// ---------------------------------------------------------------------------
// chat extras: reactions, unsend, seen, unread, typing
// ---------------------------------------------------------------------------

/** Which conversation: a trek's group chat, or a direct chat with one other person. */
export type ChatRef = { kind: 'event'; id: string } | { kind: 'dm'; id: string };

const chatKey = (chat: ChatRef, viewer: string | null) =>
  chat.kind === 'event' ? ['messages', chat.id, 'group', viewer] : ['dm', viewer, chat.id];

/** Private live topic for one chat. The database only lets the people in the chat join it. */
const chatTopic = (chat: ChatRef, me: string) =>
  chat.kind === 'event' ? `chat:event:${chat.id}` : `chat:dm:${[me, chat.id].sort().join(':')}`;

/** Add, change or (with null) take back your reaction to a message. Shown at once, undone if it fails. */
export function useReact(chat: ChatRef, me: string) {
  const qc = useQueryClient();
  const key = chatKey(chat, me);
  const table = chat.kind === 'event' ? 'message_reactions' : 'dm_reactions';
  return useMutation({
    mutationFn: async (v: { messageId: number; emoji: string | null }) => {
      if (v.emoji === null) return unwrap(await supabase.from(table).delete().eq('message_id', v.messageId).eq('user_id', me));
      return unwrap(await supabase.from(table).upsert({ message_id: v.messageId, user_id: me, emoji: v.emoji }));
    },
    onMutate: (v) => {
      const before = qc.getQueryData<Message[]>(key);
      qc.setQueryData<Message[]>(key, (rows) =>
        rows?.map((m) => {
          if (m.id !== v.messageId) return m;
          const others = (m.reactions ?? []).filter((r) => r.user_id !== me);
          return { ...m, reactions: v.emoji ? [...others, { user_id: me, emoji: v.emoji }] : others };
        }));
      return { before };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.before),
  });
}

/** Take back your own message in a group chat. */
export function useUnsend(eventId: string, me: string) {
  const qc = useQueryClient();
  const key = ['messages', eventId, 'group', me];
  return useMutation({
    mutationFn: async (messageId: number) => unwrap(await supabase.from('messages').delete().eq('id', messageId).eq('user_id', me)),
    onSuccess: (_r, messageId) => {
      qc.setQueryData<Message[]>(key, (rows) => rows?.filter((m) => m.id !== messageId));
      qc.invalidateQueries({ queryKey: ['inbox'] });
    },
  });
}

/** The newest message each other person in the chat has read: user id → message id. */
export function useChatReads(chat: ChatRef, me: string) {
  return useQuery({
    queryKey: ['chat-reads', chat.kind, chat.id, me],
    refetchInterval: 30_000,
    queryFn: async () => {
      let q = supabase.from('chat_reads').select('user_id, last_read_id').eq('kind', chat.kind).neq('user_id', me);
      // In a direct chat the other person's row is filed under my id.
      q = chat.kind === 'event' ? q.eq('chat_id', chat.id) : q.eq('chat_id', me).eq('user_id', chat.id);
      const rows = unwrap<{ user_id: string; last_read_id: number }[]>(await q);
      return Object.fromEntries(rows.map((r) => [r.user_id, r.last_read_id])) as Record<string, number>;
    },
  });
}

/** Tell the database how far the viewer has read. Safe to call often: only a newer message is sent. */
export function useMarkChatRead(chat: ChatRef) {
  const qc = useQueryClient();
  const sent = useRef(0);
  return (lastId: number) => {
    if (lastId <= sent.current) return Promise.resolve(false);
    sent.current = lastId;
    return Promise.resolve(supabase.rpc('mark_chat_read', { p_kind: chat.kind, p_chat: chat.id, p_last: lastId })).then(({ error }) => {
      if (error) sent.current = 0;
      else qc.invalidateQueries({ queryKey: ['unread'] });
      return !error;
    });
  };
}

/** Unread messages per chat, keyed "event:<id>" or "dm:<id>". */
export function useUnread(userId: string | null) {
  const qc = useQueryClient();

  // Counts move the moment a message arrives. The slow refetch is only a safety net.
  useEffect(() => {
    if (!userId) return;
    const refresh = () => qc.invalidateQueries({ queryKey: ['unread'] });
    const ch = supabase
      .channel(uniqueTopic(`unread:${userId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'channel=eq.group' }, refresh)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId, qc]);

  return useQuery({
    queryKey: ['unread', userId],
    enabled: !!userId,
    refetchInterval: 30_000,
    queryFn: async () => {
      const rows = unwrap<{ kind: string; id: string; unread: number }[]>(await supabase.rpc('my_unread'));
      return Object.fromEntries(rows.map((r) => [`${r.kind}:${r.id}`, r.unread])) as Record<string, number>;
    },
  });
}

/** How many messages are waiting across every chat, for the mark on "Messages". */
export function useUnreadMessages(userId: string | null) {
  const unread = useUnread(userId);
  return Object.values(unread.data ?? {}).reduce((sum, n) => sum + n, 0);
}

/**
 * Live signals for one open chat: who is typing, and a nudge to look again when someone reacts
 * or reads. Nothing here is stored; a missed signal is caught by the regular refresh.
 */
export function useChatSignals(chat: ChatRef, me: string, myName: string) {
  const qc = useQueryClient();
  const [typing, setTyping] = useState<Record<string, { name: string; until: number }>>({});
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTyped = useRef(0);
  const topic = chatTopic(chat, me);

  useEffect(() => {
    const messages = chatKey(chat, me);
    const ch = supabase
      .channel(topic, { config: { private: true, broadcast: { self: false } } })
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const from = payload as { id: string; name: string };
        if (from.id === me) return;
        setTyping((now) => ({ ...now, [from.id]: { name: from.name, until: Date.now() + 4000 } }));
      })
      .on('broadcast', { event: 'changed' }, ({ payload }) => {
        const what = (payload as { what: string }).what;
        if (what === 'reads') qc.invalidateQueries({ queryKey: ['chat-reads', chat.kind, chat.id] });
        else qc.invalidateQueries({ queryKey: messages });
      })
      .subscribe();
    channel.current = ch;
    // Names drop off a few seconds after the last keystroke.
    const sweep = setInterval(() => {
      setTyping((now) => {
        const live = Object.entries(now).filter(([, v]) => v.until > Date.now());
        return live.length === Object.keys(now).length ? now : Object.fromEntries(live);
      });
    }, 1000);
    return () => {
      clearInterval(sweep);
      channel.current = null;
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic, me]);

  return {
    typing: Object.entries(typing).map(([id, v]) => ({ id, name: v.name })),
    /** Call on each keystroke; at most one signal every two seconds goes out. */
    sendTyping: () => {
      if (Date.now() - lastTyped.current < 2000) return;
      lastTyped.current = Date.now();
      void channel.current?.send({ type: 'broadcast', event: 'typing', payload: { id: me, name: myName } });
    },
    notify: (what: 'reactions' | 'reads') => {
      void channel.current?.send({ type: 'broadcast', event: 'changed', payload: { what } });
    },
  };
}

export function useInbox(userId: string | null) {
  const qc = useQueryClient();

  // The list of conversations moves as messages arrive. The slow refetch is only a safety net.
  useEffect(() => {
    if (!userId) return;
    const refresh = () => qc.invalidateQueries({ queryKey: ['inbox'] });
    const ch = supabase
      .channel(uniqueTopic(`inbox:${userId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, refresh)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'channel=eq.group' }, refresh)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId, qc]);

  return useQuery({
    queryKey: ['inbox', userId],
    enabled: !!userId,
    refetchInterval: 30000,
    queryFn: async () => unwrap<InboxRow[]>(await supabase.rpc('my_inbox')),
  });
}

// ---------------------------------------------------------------------------
// after the trek: attendance, reviews, strikes, appeals
// ---------------------------------------------------------------------------

/** 'host' or 'guide' when the signed-in person may mark attendance on this trek today. */
export function useAttendanceMarker(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['attendance-marker', eventId, useViewer()],
    enabled,
    queryFn: async () => unwrap<'host' | 'guide' | null>(await supabase.rpc('attendance_marker', { p_event: eventId })),
  });
}

export function useMarkAttendance(eventId: string) {
  const invalidate = useInvalidateEvent(eventId);
  return useMutation({
    mutationFn: async (v: { userId: string | null; attendance: 'completed' | 'no_show' }) =>
      v.userId
        ? unwrap(await supabase.rpc('mark_attendance', { p_event: eventId, p_user: v.userId, p_attendance: v.attendance }))
        : unwrap(await supabase.rpc('mark_guide_attendance', { p_event: eventId, p_attendance: v.attendance })),
    onSuccess: invalidate,
  });
}

/** Reviews the signed-in person wrote for one trek. */
export function useMyReviews(eventId: string, userId: string | null) {
  return useQuery({
    queryKey: ['reviews', 'mine', eventId, userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap<Review[]>(await supabase.from('reviews').select('*').eq('event_id', eventId).eq('reviewer_id', userId!)),
  });
}

export type EventCompany = { company_id: string; company_name: string; company_slug: string; roles: ('posted' | 'guide' | 'porters')[] };
export type CompanyReview = {
  id: number;
  first_name: string;
  avatar_url: string | null;
  would_again: boolean;
  tags: string[];
  body: string;
  trek_title: string;
  trek_end: string;
  created_at: string;
};

/** Companies that worked on a trek: posted it, sent its guide, or sent porters. */
export function useEventCompanies(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['company-reviews', 'event-companies', eventId],
    enabled,
    queryFn: async () => unwrap<EventCompany[]>(await supabase.rpc('event_companies', { p_event: eventId })),
  });
}

/** The Company Reviews I wrote for a trek. */
export function useMyCompanyReviews(eventId: string, userId: string | null) {
  return useQuery({
    queryKey: ['company-reviews', 'mine', eventId, userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap<{ company_id: string; would_again: boolean }[]>(
        await supabase.from('company_reviews').select('company_id, would_again').eq('event_id', eventId).eq('reviewer_id', userId!),
      ),
  });
}

export function useWriteCompanyReview(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { companyId: string; wouldAgain: boolean; tags: string[]; body: string }) =>
      unwrap(await supabase.rpc('write_company_review', {
        p_company: v.companyId, p_event: eventId, p_would_again: v.wouldAgain, p_tags: v.tags, p_body: v.body,
      })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['company-reviews'] }),
  });
}

/** A company's reviews for its public page. */
export function useCompanyReviews(companyId: string | null) {
  return useQuery({
    queryKey: ['company-reviews', 'public', companyId, useViewer()],
    enabled: !!companyId,
    queryFn: async () => unwrap<CompanyReview[]>(await supabase.rpc('company_reviews_public', { p_company: companyId! })),
  });
}

export function useWriteReview(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { subjectUser: string | null; subjectGuide: string | null; wouldAgain: boolean; tags: string[]; body: string }) =>
      unwrap(
        await supabase.rpc('write_review', {
          p_event: eventId,
          p_subject_user: v.subjectUser,
          p_subject_guide: v.subjectGuide,
          p_would_again: v.wouldAgain,
          p_tags: v.tags,
          p_body: v.body,
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['reviews'] }),
  });
}

/** Reviews about a person (or a guide record). Row level security only returns ones no longer blind. */
export function useReviewsAbout(subject: { userId?: string; guideId?: string }) {
  return useQuery({
    queryKey: ['reviews', 'about', subject.userId ?? subject.guideId],
    queryFn: async () => {
      let q = supabase
        .from('reviews')
        .select('*, reviewer:profiles!reviewer_id(*), event:events(id, title, end_date)')
        .order('created_at', { ascending: false })
        .limit(30);
      q = subject.userId ? q.eq('subject_user', subject.userId) : q.eq('subject_guide', subject.guideId!);
      return unwrap<Review[]>(await q);
    },
  });
}

/** Treks done, no-shows and reviews for a profile, or for a guide record. */
export function useTrekRecord(subject: { userId?: string; guideId?: string }) {
  return useQuery({
    queryKey: ['record', subject.userId ?? subject.guideId],
    queryFn: async () =>
      unwrap<TrekRecord>(
        subject.userId
          ? await supabase.rpc('profile_record', { p_user: subject.userId })
          : await supabase.rpc('guide_record', { p_guide: subject.guideId }),
      ),
  });
}

/** The signed-in person's Strikes and the decisions they led to, with any appeal. */
export function useMyStanding(userId: string | null) {
  return useQuery({
    queryKey: ['standing', userId],
    enabled: !!userId,
    queryFn: async () => {
      // Row level security lets Staff read everyone's rows, so filter to this person (and their guide record).
      const guide = unwrap<{ id: string } | null>(await supabase.from('guides').select('id').eq('profile_id', userId!).maybeSingle());
      const mine = guide ? `user_id.eq.${userId},guide_id.eq.${guide.id}` : `user_id.eq.${userId}`;
      const [strikes, sanctions] = await Promise.all([
        supabase.from('strikes').select('*, event:events(id, title)').or(mine).order('created_at', { ascending: false }),
        supabase.from('sanctions').select('*, appeal:appeals(*)').or(mine).order('created_at', { ascending: false }),
      ]);
      // An appeal is one row per sanction; the join gives back an array.
      const rows = unwrap<(Omit<Sanction, 'appeal'> & { appeal: Sanction['appeal'] | Sanction['appeal'][] })[]>(sanctions);
      return {
        strikes: unwrap<Strike[]>(strikes),
        sanctions: rows.map((r) => ({ ...r, appeal: Array.isArray(r.appeal) ? (r.appeal[0] ?? null) : r.appeal })) as Sanction[],
      };
    },
  });
}

export function useFileAppeal(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { sanctionId: number; body: string }) =>
      unwrap(await supabase.rpc('file_appeal', { p_sanction: v.sanctionId, p_body: v.body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['standing', userId] }),
  });
}

// ---------------------------------------------------------------------------
// safety: check-ins, status links, medical info
// ---------------------------------------------------------------------------

/** Check-ins on one trek, newest first. Only the group can read them. */
export function useCheckIns(eventId: string, enabled: boolean) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    const ch = supabase
      .channel(uniqueTopic(`checkins:${eventId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'check_ins', filter: `event_id=eq.${eventId}` }, () =>
        qc.invalidateQueries({ queryKey: ['check-ins', eventId] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [eventId, enabled, qc]);

  return useQuery({
    queryKey: ['check-ins', eventId, useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<CheckIn[]>(await supabase.rpc('latest_check_ins', { p_event: eventId })),
  });
}

/** Check yourself in, or (host or guide) the whole group. */
export function useCheckIn(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { note: string; group: boolean }) =>
      unwrap(await supabase.rpc(v.group ? 'check_in_group' : 'check_in', { p_event: eventId, p_note: v.note })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['check-ins', eventId] }),
  });
}

/** The signed-in person's status link token for one trek. */
export function useMyStatusToken(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['status-token', eventId, useViewer()],
    enabled,
    staleTime: Infinity,
    queryFn: async () => unwrap<string>(await supabase.rpc('my_status_token', { p_event: eventId })),
  });
}

/** The public status page behind a link. Works signed out. */
export function useStatus(token: string) {
  return useQuery({
    queryKey: ['status', token],
    refetchInterval: 60000,
    queryFn: async () => unwrap<StatusView | null>(await supabase.rpc('status_by_token', { p_token: token })),
  });
}

export function useMyMedical(userId: string | null) {
  return useQuery({
    queryKey: ['medical', userId],
    enabled: !!userId,
    queryFn: async () => unwrap<MedicalInfo | null>(await supabase.from('medical_info').select('*').eq('user_id', userId!).maybeSingle()),
  });
}

export function useSaveMedical(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { notes: string; hide_from_host: boolean }) =>
      unwrap(await supabase.from('medical_info').upsert({ user_id: userId!, ...v, updated_at: new Date().toISOString() })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['medical', userId] }),
  });
}

/** Who has read the signed-in person's medical info, newest first. */
export function useMedicalReads(userId: string | null) {
  return useQuery({
    queryKey: ['medical-reads', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap<{ id: number; read_as: 'host' | 'guide' | 'staff'; created_at: string; event: { id: string; title: string } | null }[]>(
        await supabase.from('medical_access_log').select('id, read_as, created_at, event:events(id, title)').order('created_at', { ascending: false }).limit(20),
      ),
  });
}

/** The group's medical info for the host or guide. Fetched only on request, because each read is logged. */
export function useGroupMedical(eventId: string) {
  return useMutation({
    mutationFn: async () =>
      unwrap<{ user_id: string; name: string; notes: string; updated_at: string }[]>(await supabase.rpc('group_medical_info', { p_event: eventId })),
  });
}

// ---------------------------------------------------------------------------
// notifications (in-app only for now)
// ---------------------------------------------------------------------------

/** Keep notifications live. Mounted once, in the root layout, so there is one channel. */
export function useNotificationsLive(userId: string | null) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(uniqueTopic(`notes:${userId}`))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => {
        qc.invalidateQueries({ queryKey: ['notifications', userId] });
        // Whatever the notice is about has probably changed too.
        qc.invalidateQueries({ queryKey: ['inbox'] });
        qc.invalidateQueries({ queryKey: ['event'] });
        qc.invalidateQueries({ queryKey: ['my-events'] });
        qc.invalidateQueries({ queryKey: ['requests'] });
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [userId, qc]);
}

export const NOTIFICATION_PAGE = 50;

/** Newest first, a page at a time. The unread badge counts on the server, so it covers every page. */
export function useNotifications(userId: string | null) {
  return useInfiniteQuery({
    queryKey: ['notifications', userId],
    enabled: !!userId,
    refetchInterval: 60000,
    initialPageParam: null as { created_at: string; id: number } | null,
    queryFn: async ({ pageParam }) => {
      let q = supabase.from('notifications').select('*').eq('user_id', userId!);
      if (pageParam) {
        const at = `"${pageParam.created_at}"`;
        q = q.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${pageParam.id})`);
      }
      return unwrap<Notification[]>(await q.order('created_at', { ascending: false }).order('id', { ascending: false })
        .limit(NOTIFICATION_PAGE));
    },
    getNextPageParam: (last) => {
      if (last.length < NOTIFICATION_PAGE) return null;
      const end = last[last.length - 1];
      return { created_at: end.created_at, id: end.id };
    },
  });
}

export function useUnreadCount(userId: string | null) {
  return useQuery({
    queryKey: ['notifications', userId, 'unread'],
    enabled: !!userId,
    refetchInterval: 60000,
    queryFn: async () => {
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', userId!).is('read_at', null);
      if (error) throw error;
      return count ?? 0;
    },
  }).data ?? 0;
}

export function useMarkNotificationsRead(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('mark_notifications_read', { p_ids: null })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications', userId] }),
  });
}

export type ReportTarget = 'event' | 'user' | 'message' | 'post' | 'comment';

export async function fileReport(reporterId: string, type: ReportTarget, targetId: string, reason: string) {
  unwrap(await supabase.from('reports').insert({ reporter_id: reporterId, target_type: type, target_id: targetId, reason }));
}

// ---------------------------------------------------------------------------
// images
// ---------------------------------------------------------------------------

/** Upload a picked image and return its public URL. Works on web and native. */
export async function uploadImage(bucket: 'covers' | 'avatars', userId: string, uri: string, mime = 'image/jpeg') {
  const bytes = await (await fetch(uri)).arrayBuffer();
  const ext = mime.includes('png') ? 'png' : mime.includes('webp') ? 'webp' : 'jpg';
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, { contentType: mime });
  if (error) {
    if (/maximum allowed size|too large|413/i.test(error.message)) throw new Error('That photo is too big. Try a smaller one or a screenshot of it.');
    if (/mime type/i.test(error.message)) throw new Error('That kind of file is not supported. Use a JPEG or PNG photo.');
    throw new Error(error.message);
  }
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

// ---------------------------------------------------------------------------
// feed (members only)
// ---------------------------------------------------------------------------

export type PostComment = {
  id: number;
  user_id: string;
  body: string;
  created_at: string;
  /** Set when staff removed it. Only its author (and staff) still get it back. */
  removed_at: string | null;
  profile: Profile;
};

export type Post = {
  id: number;
  user_id: string;
  image_url: string;
  /** A link the app can show: a signed link for uploads, or the "art:" key unchanged. */
  image: string;
  caption: string;
  event_id: string | null;
  created_at: string;
  /** Set when staff removed it. Only its author (and staff) still get it back. */
  removed_at: string | null;
  author: Profile;
  event: { id: string; title: string } | null;
  likes: { user_id: string }[];
  comments: PostComment[];
};

const POST_SELECT =
  '*, author:profiles!user_id(*), event:events(id, title), likes:post_likes(user_id), comments:post_comments(id, user_id, body, created_at, removed_at, profile:profiles!user_id(*))';

export const FEED_PAGE = 10;

type Cursor = { created_at: string; id: number };

/** Everyone, or only the people you Follow. */
export type FeedScope = 'everyone' | 'following';

async function followeeIds(userId: string) {
  return unwrap<{ followee_id: string }[]>(await supabase.from('follows').select('followee_id').eq('follower_id', userId)).map(
    (r) => r.followee_id,
  );
}

/** The ids of the people the signed-in person Follows. */
export function useFollowing(userId: string | null) {
  return useQuery({
    queryKey: ['follows', 'of', userId],
    enabled: !!userId,
    queryFn: async () => new Set(await followeeIds(userId!)),
  });
}

/** Follower and following counts. Signed-in people only. */
export function useFollowCounts(profileId: string, signedIn: boolean) {
  return useQuery({
    queryKey: ['follows', 'counts', profileId],
    enabled: signedIn,
    queryFn: async () =>
      unwrap<{ followers: number; following: number }[]>(await supabase.rpc('follow_counts', { p_user: profileId }))[0] ?? {
        followers: 0,
        following: 0,
      },
  });
}

/** Follow or unfollow. `following` is the state before the press. */
export function useToggleFollow(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { other: string; following: boolean }) =>
      v.following
        ? unwrap(await supabase.from('follows').delete().eq('follower_id', userId!).eq('followee_id', v.other))
        : unwrap(await supabase.from('follows').insert({ follower_id: userId!, followee_id: v.other })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['follows'] });
      qc.invalidateQueries({ queryKey: ['feed', userId, 'following'] });
    },
  });
}

/** Uploaded photos live in a private bucket, so ask for short-lived links. */
async function withImages(rows: Post[]): Promise<Post[]> {
  const paths = rows.map((r) => r.image_url).filter((u) => !u.startsWith('art:'));
  const signed = new Map<string, string>();
  if (paths.length) {
    const { data } = await supabase.storage.from('posts').createSignedUrls(paths, 120);
    for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
  }
  return rows.map((r) => ({
    ...r,
    image: r.image_url.startsWith('art:') ? r.image_url : (signed.get(r.image_url) ?? ''),
    comments: [...r.comments].sort((a, b) => a.created_at.localeCompare(b.created_at)),
  }));
}

/**
 * The feed, newest first, one page at a time. Pages are cut on (created_at, id)
 * so a post that arrives while someone scrolls never shifts or repeats a page.
 * Row level security already drops removed posts and anyone blocked either way.
 */
export function useFeed(userId: string | null, scope: FeedScope = 'everyone') {
  return useInfiniteQuery({
    queryKey: ['feed', userId, scope],
    enabled: !!userId,
    initialPageParam: null as Cursor | null,
    queryFn: async ({ pageParam }) => {
      let q = supabase
        .from('posts')
        .select(POST_SELECT)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(FEED_PAGE);
      if (scope === 'following') {
        const ids = await followeeIds(userId!);
        if (!ids.length) return [];
        q = q.in('user_id', ids);
      }
      if (pageParam) {
        const at = `"${pageParam.created_at}"`;
        q = q.or(`created_at.lt.${at},and(created_at.eq.${at},id.lt.${pageParam.id})`);
      }
      return withImages(unwrap<Post[]>(await q));
    },
    getNextPageParam: (last): Cursor | null => {
      if (last.length < FEED_PAGE) return null;
      const end = last[last.length - 1];
      return { created_at: end.created_at, id: end.id };
    },
  });
}

/** Posts tagged to one event. Signed-out visitors only get the count. */
export function useEventPhotos(eventId: string, signedIn: boolean) {
  const count = useQuery({
    queryKey: ['event-photos', eventId, 'count', useViewer()],
    queryFn: async () => unwrap<number>(await supabase.rpc('tagged_post_count', { p_event: eventId })),
  });
  const posts = useQuery({
    queryKey: ['event-photos', eventId, 'posts', useViewer()],
    enabled: signedIn,
    queryFn: async () =>
      withImages(
        unwrap<Post[]>(
          await supabase.from('posts').select(POST_SELECT).eq('event_id', eventId).is('removed_at', null).order('created_at', { ascending: false }).limit(24),
        ),
      ),
  });
  return { count, posts };
}

/** One person's posts, newest first, for their profile. Members only, like the feed. */
export function useUserPosts(userId: string, signedIn: boolean) {
  return useQuery({
    queryKey: ['feed', 'by', userId, useViewer()],
    enabled: signedIn && !!userId,
    queryFn: async () =>
      withImages(
        unwrap<Post[]>(
          await supabase.from('posts').select(POST_SELECT).eq('user_id', userId).is('removed_at', null).order('created_at', { ascending: false }).limit(60),
        ),
      ),
  });
}

/** Events the signed-in person can tag a post with: ones they were in, as a member or the guide. */
export function useTaggableEvents(userId: string | null) {
  return useQuery({
    queryKey: ['taggable-events', userId, useViewer()],
    enabled: !!userId,
    queryFn: async () => unwrap<{ id: string; title: string; start_date: string }[]>(await supabase.rpc('my_taggable_events')),
  });
}

export function useCreatePost(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { uri: string; mime: string; caption: string; eventId: string | null }) => {
      const bytes = await (await fetch(v.uri)).arrayBuffer();
      const ext = v.mime.includes('png') ? 'png' : v.mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${userId}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from('posts').upload(path, bytes, { contentType: v.mime });
      if (up.error) throw new Error(up.error.message);
      const res = await supabase.from('posts').insert({ user_id: userId!, image_url: path, caption: v.caption, event_id: v.eventId });
      if (res.error) {
        // Don't leave an orphan photo behind when the post itself is refused.
        await supabase.storage.from('posts').remove([path]);
        throw new Error(res.error.message);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: ['event-photos'] });
    },
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (post: Post) => {
      unwrap(await supabase.from('posts').delete().eq('id', post.id));
      if (!post.image_url.startsWith('art:')) await supabase.storage.from('posts').remove([post.image_url]);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: ['event-photos'] });
    },
  });
}

/** Take a post out of your own feed. Nobody is told. */
export function useHidePost(userId: string | null) {
  const qc = useQueryClient();
  const key = ['feed', userId];
  return useMutation({
    mutationFn: async (postId: number) => unwrap(await supabase.from('hidden_posts').insert({ user_id: userId!, post_id: postId })),
    onSuccess: (_d, postId) => {
      qc.setQueriesData<InfiniteData<Post[]>>({ queryKey: key }, (data) => data && { ...data, pages: data.pages.map((page) => page.filter((p) => p.id !== postId)) });
      qc.invalidateQueries({ queryKey: ['event-photos'] });
    },
  });
}

/** A feature request or other note for the team. */
export function useSendFeedback() {
  return useMutation({
    mutationFn: async (v: { kind: 'idea' | 'problem' | 'other'; body: string }) => unwrap(await supabase.from('feedback').insert(v)),
  });
}

export type FeedbackNote = { id: number; kind: 'idea' | 'problem' | 'other'; body: string; created_at: string; profile: Pick<Profile, 'id' | 'name'> | null };

/** Staff: the latest notes people sent. */
export function useFeedback(enabled: boolean) {
  return useQuery({
    queryKey: ['feedback', useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<FeedbackNote[]>(
        await supabase.from('feedback').select('id, kind, body, created_at, profile:profiles(id, name)').order('created_at', { ascending: false }).limit(100),
      ),
  });
}

export function useToggleLike(userId: string | null) {
  const qc = useQueryClient();
  const key = ['feed', userId];
  function setLiked(id: number, liked: boolean) {
    qc.setQueriesData<InfiniteData<Post[]>>({ queryKey: key }, (data) => data && ({
      ...data,
      pages: data.pages.map((page) => page.map((p) => {
        if (p.id !== id) return p;
        const likes = p.likes.filter((l) => l.user_id !== userId);
        if (liked) likes.push({ user_id: userId! });
        return { ...p, likes };
      })),
    }));
  }
  return useMutation({
    mutationFn: async (v: { postId: number; liked: boolean }) =>
      v.liked
        ? unwrap(await supabase.from('post_likes').delete().eq('post_id', v.postId).eq('user_id', userId!))
        : unwrap(await supabase.from('post_likes').insert({ post_id: v.postId, user_id: userId! })),
    // Flip the heart straight away, then confirm with the server.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      setLiked(v.postId, !v.liked);
    },
    onError: (_e, v) => setLiked(v.postId, v.liked),
    mutationKey: ['like', userId],
    onSettled: () => {
      if (qc.isMutating({ mutationKey: ['like', userId] }) === 1) qc.invalidateQueries({ queryKey: key });
    },
  });
}

export function useAddComment(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { postId: number; body: string }) =>
      unwrap(await supabase.from('post_comments').insert({ post_id: v.postId, user_id: userId!, body: v.body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feed'] }),
  });
}

// ---------------------------------------------------------------------------
// blocking
// ---------------------------------------------------------------------------

/** Ids of the people the signed-in person has blocked. Nobody can see who blocked them. */
export function useBlocked(userId: string | null) {
  return useQuery({
    queryKey: ['blocks', userId],
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap<{ blocked_id: string }[]>(await supabase.from('blocks').select('blocked_id').eq('blocker_id', userId!));
      return new Set(rows.map((r) => r.blocked_id));
    },
  });
}

export function useToggleBlock(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { other: string; blocked: boolean }) =>
      v.blocked
        ? unwrap(await supabase.from('blocks').delete().eq('blocker_id', userId!).eq('blocked_id', v.other))
        : unwrap(await supabase.from('blocks').insert({ blocker_id: userId!, blocked_id: v.other })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['blocks'] });
      for (const key of ['inbox', 'dm', 'messages']) {
        qc.resetQueries({ queryKey: [key] });
      }
      // A block removes any Follow between the two people.
      qc.invalidateQueries({ queryKey: ['follows'] });
      qc.invalidateQueries({ queryKey: ['feed'] });
      qc.invalidateQueries({ queryKey: ['event-photos'] });
    },
  });
}

// ---------------------------------------------------------------------------
// staff: reported posts and comments
// ---------------------------------------------------------------------------

export type ContentReport = {
  report_id: number;
  target_type: 'post' | 'comment';
  target_id: number;
  reason: string;
  reported_at: string;
  reporter_name: string;
  author_id: string;
  author_name: string;
  /** The caption of a post, or the text of a comment. */
  body: string;
  image_url: string | null;
  /** A link the app can show for a reported post's photo. */
  image: string | null;
  post_id: number;
  content_created_at: string;
  removed_at: string | null;
};

/** Open reports on posts and comments, oldest first. Staff only; the database refuses anyone else. */
export function useContentReports(enabled: boolean) {
  return useQuery({
    queryKey: ['content-reports', useViewer()],
    enabled,
    queryFn: async () => {
      const rows = unwrap<Omit<ContentReport, 'image'>[]>(await supabase.rpc('staff_content_reports'));
      const paths = rows.map((r) => r.image_url).filter((u): u is string => !!u && !u.startsWith('art:'));
      const signed = new Map<string, string>();
      if (paths.length) {
        const { data } = await supabase.storage.from('posts').createSignedUrls(paths, 120);
        for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
      }
      return rows.map((r) => ({
        ...r,
        image: !r.image_url ? null : r.image_url.startsWith('art:') ? r.image_url : (signed.get(r.image_url) ?? null),
      }));
    },
  });
}

export function useRemoveContent() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { type: 'post' | 'comment'; id: number; reason: string }) =>
      unwrap(await supabase.rpc('staff_remove_content', { p_type: v.type, p_id: v.id, p_reason: v.reason })),
    onSuccess: () => qc.invalidateQueries(),
  });
}

export function useDismissReport() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { reportId: number; note: string }) =>
      unwrap(await supabase.rpc('staff_dismiss_report', { p_report: v.reportId, p_note: v.note })),
    // Used by both report queues: posts and comments, and treks, people and messages (under 'staff').
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['content-reports'] });
      qc.invalidateQueries({ queryKey: ['staff'] });
    },
  });
}

// ---------------------------------------------------------------------------
// staff: treks, people, messages, penalties, appeals, medical, ID cards, log
// ---------------------------------------------------------------------------

export type OtherReport = {
  report_id: number;
  target_type: 'event' | 'user' | 'message' | 'post' | 'comment';
  target_id: string;
  reason: string;
  reported_at: string;
  reporter_name: string;
  /** The host, the person, or the message's author. */
  subject_id: string | null;
  subject_name: string | null;
  event_id: string | null;
  event_title: string | null;
  /** The trek's plan, the person's bio, or the message. */
  body: string | null;
};

export function useOtherReports(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'other-reports', useViewer()],
    enabled,
    queryFn: async () => unwrap<OtherReport[]>(await supabase.rpc('staff_other_reports')),
  });
}

/** Every staff action takes a note for the log; the database refuses one without. */
function useStaffMutation<V>(fn: (v: V) => PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: V) => unwrap(await fn(v)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}

export const useCloseReport = () =>
  useStaffMutation((v: { reportId: number; note: string }) => supabase.rpc('staff_close_report', { p_report: v.reportId, p_note: v.note }));
export const useRemoveMessage = () =>
  useStaffMutation((v: { messageId: number; reason: string }) => supabase.rpc('staff_remove_message', { p_message: v.messageId, p_reason: v.reason }));
export const useStaffBan = () =>
  useStaffMutation((v: { userId: string; cause: 'safety' | 'fraud'; note: string }) =>
    supabase.rpc('staff_ban', { p_user: v.userId, p_cause: v.cause, p_note: v.note }),
  );
export const useLiftSanction = () =>
  useStaffMutation((v: { sanctionId: number; note: string }) => supabase.rpc('staff_lift_sanction', { p_sanction: v.sanctionId, p_note: v.note }));
export const useVoidStrike = () =>
  useStaffMutation((v: { strikeId: number; note: string }) => supabase.rpc('staff_void_strike', { p_strike: v.strikeId, p_note: v.note }));
export const useDecideAppeal = () =>
  useStaffMutation((v: { appealId: number; overturn: boolean; note: string }) =>
    supabase.rpc('staff_decide_appeal', { p_appeal: v.appealId, p_overturn: v.overturn, p_note: v.note }),
  );

export type StaffSanction = Sanction & {
  person: { id: string; name: string } | null;
  guide: { id: string; name: string } | null;
  strike: (Strike & { event: { id: string; title: string } | null }) | null;
};

/** Penalties in force (and the Strikes behind them), newest first. */
export function useActiveSanctions(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'sanctions', useViewer()],
    enabled,
    queryFn: async () => {
      const rows = unwrap<(StaffSanction & { appeal: unknown })[]>(
        await supabase
          .from('sanctions')
          .select('*, person:profiles!user_id(id, name), guide:guides(id, name), strike:strikes(*, event:events(id, title)), appeal:appeals(*)')
          .is('lifted_at', null)
          .order('created_at', { ascending: false })
          .limit(100),
      );
      const now = new Date().toISOString();
      return rows
        .map((r) => ({ ...r, appeal: Array.isArray(r.appeal) ? (r.appeal[0] ?? null) : r.appeal }) as StaffSanction)
        .filter((r) => r.kind !== 'block' || (r.ends_at ?? '') > now);
    },
  });
}

export type StaffAppeal = {
  id: number;
  body: string;
  status: 'open';
  created_at: string;
  person: { id: string; name: string } | null;
  sanction: StaffSanction;
};

export function useOpenAppeals(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'appeals', useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<StaffAppeal[]>(
        await supabase
          .from('appeals')
          .select('*, person:profiles!user_id(id, name), sanction:sanctions(*, strike:strikes(*, event:events(id, title)))')
          .eq('status', 'open')
          .order('created_at'),
      ),
  });
}

/** Find someone by name: for a host's invite, a ban or a Medical Info release. */
export function usePeopleSearch(q: string, enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'people', q, useViewer()],
    enabled: enabled && q.trim().length >= 2,
    queryFn: async () =>
      unwrap<Profile[]>(await supabase.from('profiles').select('*').ilike('name', `%${q.trim().replace(/[%_]/g, '')}%`).order('name').limit(10)),
  });
}

export function useReleaseMedical() {
  return useMutation({
    mutationFn: async (v: { userId: string; requestedBy: string; note: string }) =>
      unwrap<string>(await supabase.rpc('staff_release_medical', { p_user: v.userId, p_requested_by: v.requestedBy, p_note: v.note })),
  });
}

export type IdReview = {
  id: number;
  user_id: string;
  image_path: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  reviewed_at: string | null;
  id_partial: string | null;
  note: string;
  person?: Profile | null;
  /** A short-lived link to the photo, for Staff. */
  image?: string | null;
};

/** Cards waiting for a check, and decided ones whose photo still has to be deleted. */
export function useIdQueue(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'id-cards', useViewer()],
    enabled,
    queryFn: async () => {
      const rows = unwrap<IdReview[]>(
        await supabase
          .from('id_reviews')
          .select('*, person:profiles!user_id(*)')
          .or('status.eq.pending,image_path.not.is.null')
          .order('created_at'),
      );
      const paths = rows.map((r) => r.image_path).filter((p): p is string => !!p);
      const signed = new Map<string, string>();
      if (paths.length) {
        const { data } = await supabase.storage.from('id-cards').createSignedUrls(paths, 600);
        for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
      }
      return rows.map((r) => ({ ...r, image: r.image_path ? (signed.get(r.image_path) ?? null) : null }));
    },
  });
}

/** Decide, then delete the photo straight away. Retrying with approve=null only deletes. */
export function useReviewId() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { review: IdReview; approve: boolean | null; partial: string; note: string }) => {
      let path = v.review.image_path;
      if (v.approve != null) {
        path = unwrap<string | null>(
          await supabase.rpc('staff_review_id', { p_review: v.review.id, p_approve: v.approve, p_partial: v.partial, p_note: v.note }),
        );
      }
      if (path) {
        const { error } = await supabase.storage.from('id-cards').remove([path]);
        if (error) throw new Error(`Decision saved, but the photo was not deleted: ${error.message}. Press "Delete photo" to try again.`);
      }
      unwrap(await supabase.rpc('staff_id_image_deleted', { p_review: v.review.id }));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}

export type StaffAction = {
  id: number;
  action: string;
  target_type: string;
  target_id: string;
  note: string;
  created_at: string;
  staff: { id: string; name: string } | null;
};

export function useStaffLog(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'log', useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<StaffAction[]>(
        await supabase.from('staff_actions').select('*, staff:profiles!staff_id(id, name)').order('created_at', { ascending: false }).limit(100),
      ),
  });
}

export type ShareTotal = {
  sharer_id: string | null;
  sharer_name: string | null;
  channel: 'ig_story' | 'fb_story' | 'fb_group' | 'link' | 'other';
  links: number;
  visits: number;
  signups: number;
  join_requests: number;
  last_at: string;
};

/** Staff only: what shared links brought in, by sharer and channel. */
export function useShareTotals(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'share-totals', useViewer()],
    enabled,
    queryFn: async () => unwrap<ShareTotal[]>(await supabase.rpc('share_totals')),
  });
}

// ---------------------------------------------------------------------------
// staff: overview, people, treks
// ---------------------------------------------------------------------------

/** Records Last seen. The database writes at most once every 15 minutes, so calling it often is fine. */
export async function touchLastSeen() {
  await supabase.rpc('touch_last_seen');
}

type Funnel = { signed_up: number; profiled: number; acted: number; member: number; finished: number };

/** Everything the Overview shows. Counts leave out Test accounts and Staff unless `includeTest`. Days are Nepal days. */
export type StaffOverview = {
  today: string;
  growth: {
    people: number;
    people_week: number;
    signups_today: number;
    active_7: number;
    active_30: number;
    locals: number;
    visitors: number;
    unknown_origin: number;
    verified: number;
    guides: number;
    guides_waiting: number;
  };
  treks: {
    posted: number;
    posted_week: number;
    upcoming: number;
    now: number;
    finished: number;
    cancelled: number;
    with_guide: number;
    without_guide: number;
    /** 0 to 1, or null with no Events that have a Group size. */
    avg_fill: number | null;
  };
  joining: {
    sent: number;
    sent_week: number;
    approved: number;
    declined: number;
    waiting: number;
    waitlisted: number;
    expired: number;
    withdrawn: number;
    invites: number;
    invites_week: number;
  };
  social: Record<
    | 'posts' | 'posts_week' | 'comments' | 'comments_week' | 'likes' | 'likes_week' | 'follows' | 'follows_week'
    | 'direct_messages' | 'direct_messages_week' | 'group_messages' | 'group_messages_week',
    number
  >;
  trust: {
    open_reports: number;
    reports_week: number;
    strikes: number;
    strikes_week: number;
    bans: number;
    reviews: number;
    /** Share of Reviews that would trek again, 0 to 1. */
    would_again: number | null;
  };
  reach: { visits: number; visits_week: number; signups: number; join_requests: number };
  daily: { day: string; signups: number; treks: number; requests: number }[];
  funnel: { all: Funnel; week: Funnel };
};

export function useStaffOverview(includeTest: boolean, enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'overview', includeTest, useViewer()],
    enabled,
    queryFn: async () => unwrap<StaffOverview>(await supabase.rpc('staff_overview', { p_include_test: includeTest })),
  });
}

export const STAFF_PAGE = 50;

export type StaffPerson = {
  id: string;
  name: string;
  email: string | null;
  country: string | null;
  avatar_url: string | null;
  is_local: boolean | null;
  verified: boolean;
  is_guide: boolean;
  is_staff: boolean;
  is_test: boolean;
  created_at: string;
  last_seen: string | null;
  hosted: number;
  joined: number;
  strikes: number;
  total: number;
};

export type PeopleFilters = {
  search: string;
  origin: 'local' | 'visitor' | null;
  verified: boolean | null;
  guide: boolean | null;
  active: boolean | null;
  strikes: boolean | null;
  includeTest: boolean;
};

export function useStaffPeople(f: PeopleFilters, page: number) {
  return useQuery({
    queryKey: ['staff', 'people-list', f, page, useViewer()],
    placeholderData: (previous) => previous,
    queryFn: async () =>
      unwrap<StaffPerson[]>(
        await supabase.rpc('staff_people', {
          p_search: f.search.trim(),
          p_origin: f.origin,
          p_verified: f.verified,
          p_guide: f.guide,
          p_active: f.active,
          p_strikes: f.strikes,
          p_include_test: f.includeTest,
          p_limit: STAFF_PAGE,
          p_offset: page * STAFF_PAGE,
        }),
      ),
  });
}

/** One log entry per settled search. */
export async function logPeopleSearch(search: string) {
  await supabase.rpc('staff_log_people_search', { p_search: search.trim() });
}

export const useMarkTest = () =>
  useStaffMutation((v: { userId: string; test: boolean; note: string }) =>
    supabase.rpc('staff_mark_test', { p_user: v.userId, p_test: v.test, p_note: v.note }),
  );

export type TrekPhase = 'upcoming' | 'now' | 'finished' | 'cancelled';

export type StaffTrek = {
  id: string;
  title: string;
  region: string;
  start_date: string;
  end_date: string;
  phase: TrekPhase;
  capacity: number | null;
  members: number;
  has_guide: boolean;
  waiting: number;
  host_id: string;
  host_name: string;
  created_at: string;
  total: number;
};

export function useStaffTreks(phase: TrekPhase | null, includeTest: boolean, page: number) {
  return useQuery({
    queryKey: ['staff', 'trek-list', phase, includeTest, page, useViewer()],
    placeholderData: (previous) => previous,
    queryFn: async () =>
      unwrap<StaffTrek[]>(
        await supabase.rpc('staff_treks', {
          p_phase: phase,
          p_include_test: includeTest,
          p_limit: STAFF_PAGE,
          p_offset: page * STAFF_PAGE,
        }),
      ),
  });
}

// ---------------------------------------------------------------------------
// citizenship card (Locals)
// ---------------------------------------------------------------------------

export function useMyIdReview(userId: string | null) {
  return useQuery({
    queryKey: ['id-review', userId],
    enabled: !!userId,
    queryFn: async () =>
      unwrap<IdReview | null>(
        await supabase.from('id_reviews').select('*').eq('user_id', userId!).order('created_at', { ascending: false }).limit(1).maybeSingle(),
      ),
  });
}

/** Upload the photo to the restricted bucket, then ask for a check. */
export function useSubmitIdCard(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { uri: string; mime: string }) => {
      const bytes = await (await fetch(v.uri)).arrayBuffer();
      const ext = v.mime.includes('png') ? 'png' : v.mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${userId}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from('id-cards').upload(path, bytes, { contentType: v.mime });
      if (up.error) throw new Error(up.error.message);
      try {
        unwrap(await supabase.rpc('submit_id_card', { p_path: path }));
      } catch (error) {
        // Storage policies protect an accepted submission if its response was lost.
        const cleanup = await supabase.storage.from('id-cards').remove([path]);
        if (cleanup.error) throw new Error('Submission failed. Photo cleanup could not be confirmed. Please contact support.');
        throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['id-review', userId] }),
  });
}

// ---------------------------------------------------------------------------
// handover: Staff draft a trek, the organiser claims it with a Claim link
// ---------------------------------------------------------------------------

export type EventDraft = {
  id: string;
  for_whom: string;
  fields: NewEvent;
  meeting: MeetingPoint | null;
  token: string;
  status: 'waiting' | 'claimed' | 'cancelled';
  sent_at: string;
  expires_at: string;
  created_at: string;
  claimed_at: string | null;
  event_id: string | null;
};

/** Where an organiser opens their trek to claim it. */
export const claimLink = (token: string, site: string) => `${site}/claim/${token}`;

/** What Staff see a draft as: a cancelled or run-out link is no longer waiting. */
export function draftState(d: Pick<EventDraft, 'status' | 'expires_at'>): 'waiting' | 'expired' | 'claimed' | 'cancelled' {
  if (d.status !== 'waiting') return d.status;
  return new Date(d.expires_at).getTime() <= Date.now() ? 'expired' : 'waiting';
}

export function useStaffDrafts(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'drafts'],
    enabled,
    queryFn: async () =>
      unwrap<EventDraft[]>(await supabase.from('event_drafts').select('*').order('created_at', { ascending: false })),
  });
}

export function useStaffDraft(id: string | null) {
  return useQuery({
    queryKey: ['staff', 'draft', id],
    enabled: !!id,
    queryFn: async () => unwrap<EventDraft | null>(await supabase.from('event_drafts').select('*').eq('id', id!).maybeSingle()),
  });
}

function useStaffDraftAction<V, R>(fn: (v: V) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }) });
}

export const useSaveDraft = () =>
  useStaffDraftAction(async (v: { id: string | null; forWhom: string; fields: NewEvent; meeting: MeetingPoint | null }) =>
    unwrap<string>(await supabase.rpc('staff_save_draft', { p_id: v.id, p_for: v.forWhom, p_fields: v.fields, p_meeting: v.meeting })));
export const useResendDraft = () =>
  useStaffDraftAction(async (id: string) => unwrap<string>(await supabase.rpc('staff_resend_draft', { p_id: id })));
export const useCancelDraft = () =>
  useStaffDraftAction(async (id: string) => unwrap(await supabase.rpc('staff_cancel_draft', { p_id: id })));
export const useDeleteDraft = () =>
  useStaffDraftAction(async (id: string) => unwrap(await supabase.rpc('staff_delete_draft', { p_id: id })));

export type DraftForClaim =
  | { state: 'ready'; fields: NewEvent; meeting: MeetingPoint | null; expires_at: string }
  | { state: 'claimed' | 'cancelled' | 'expired' | 'missing' };

export function useDraftForClaim(token: string) {
  return useQuery({
    queryKey: ['claim', token],
    queryFn: async () => unwrap<DraftForClaim>(await supabase.rpc('draft_for_claim', { p_token: token })),
  });
}

/** Post the claimed trek as the signed-in person, then record the claim. Retries reuse the draft's key. */
export function useClaimDraft(token: string, draft: CreateDraft) {
  const create = useCreateEvent(draft);
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: NewEvent & { host_id: string; meeting: MeetingPoint | null }) => {
      const { id } = await create.mutateAsync(input);
      unwrap(await supabase.rpc('claim_draft', { p_token: token, p_event: id }));
      return { id };
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['claim', token] }),
  });
}

// ---------------------------------------------------------------------------
// companies: managers, their Guides, company offers, Porter Requests
// ---------------------------------------------------------------------------

const COMPANY_COLUMNS = 'id, slug, name, about, phone, website, logo_url, picture_url, gallery, social_url, verified_at, removed_at, created_at';

export type CompanyGuide = { company_id: string; guide_id: string; confirmed_at: string | null; created_at: string; guide: Guide };
export type CompanyManager = { company_id: string; user_id: string; created_at: string; profile: Profile };

export type PorterRequest = {
  id: number;
  event_id: string;
  porters: number;
  note: string;
  status: 'open' | 'filled' | 'cancelled';
  accepted_offer: number | null;
  staff_note: string | null;
  created_at: string;
  event?: Pick<Event, 'id' | 'title' | 'start_date' | 'end_date' | 'region' | 'start_point' | 'host_id' | 'status'>;
};

export type PorterOffer = {
  id: number;
  request_id: number;
  company_id: string;
  porters: number;
  contact_name: string;
  contact_phone: string;
  rate_usd: number | null;
  note: string;
  status: 'open' | 'accepted' | 'declined' | 'withdrawn' | 'lapsed';
  created_at: string;
  company: CompanyRef;
  /** Only on a company's own offers: the trek it answered. */
  request?: { event: { id: string; title: string; start_date: string; end_date: string } | null } | null;
};

function useInvalidateCompanies() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['companies'] });
    qc.invalidateQueries({ queryKey: ['company'] });
    qc.invalidateQueries({ queryKey: ['porters'] });
    qc.invalidateQueries({ queryKey: ['guide-offers'] });
    qc.invalidateQueries({ queryKey: ['event'] });
    qc.invalidateQueries({ queryKey: ['events'] });
  };
}

/** Every company Synoh hasn't removed, checked ones first. */
export function useCompanies() {
  return useQuery({
    queryKey: ['companies', 'all', useViewer()],
    queryFn: async () =>
      unwrap<Company[]>(
        await supabase.from('companies').select(COMPANY_COLUMNS).is('removed_at', null)
          .order('verified_at', { ascending: false, nullsFirst: false }).order('name'),
      ),
  });
}

export function useCompany(slug: string) {
  return useQuery({
    queryKey: ['company', 'slug', slug, useViewer()],
    queryFn: async () => unwrap<Company | null>(await supabase.from('companies').select(COMPANY_COLUMNS).eq('slug', slug).maybeSingle()),
  });
}

export function useCompanyById(id: string | null) {
  return useQuery({
    queryKey: ['company', 'id', id, useViewer()],
    enabled: !!id,
    queryFn: async () => unwrap<Company | null>(await supabase.from('companies').select(COMPANY_COLUMNS).eq('id', id!).maybeSingle()),
  });
}

/** The companies the signed-in person runs. */
export function useMyCompanies(userId: string | null) {
  return useQuery({
    queryKey: ['companies', 'mine', userId],
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap<{ company: Company | null }[]>(
        await supabase.from('company_managers').select(`company:companies(${COMPANY_COLUMNS})`).eq('user_id', userId!),
      );
      return rows.map((r) => r.company).filter((c): c is Company => !!c);
    },
  });
}

/** The companies that can post a trek with the signed-in person as Host: ones they run, or confirmed to guide for. */
export function useCompaniesICanHostFor(userId: string | null, guideId: string | null) {
  const mine = useMyCompanies(userId);
  const asGuide = useQuery({
    queryKey: ['companies', 'as-guide', guideId],
    enabled: !!guideId,
    queryFn: async () => {
      const rows = unwrap<{ company: Company | null }[]>(
        await supabase.from('company_guides').select(`company:companies(${COMPANY_COLUMNS})`).eq('guide_id', guideId!)
          .not('confirmed_at', 'is', null),
      );
      return rows.map((r) => r.company).filter((c): c is Company => !!c);
    },
  });
  const byId = new Map<string, Company>();
  for (const c of [...(mine.data ?? []), ...(asGuide.data ?? [])]) if (!c.removed_at) byId.set(c.id, c);
  return [...byId.values()];
}

export function useCompanyPrivate(companyId: string | null) {
  return useQuery({
    queryKey: ['company', 'private', companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const rows = unwrap<{ registration: string }[]>(
        await supabase.rpc('company_private', { p_company: companyId }),
      );
      return rows[0] ?? null;
    },
  });
}

export type ManagerInvite = { id: number; company_id: string; email: string; created_at: string; expires_at: string; accepted_at: string | null; cancelled_at: string | null };

/** Invites still waiting to be accepted. */
export function useManagerInvites(companyId: string | null) {
  return useQuery({
    queryKey: ['company', 'invites', companyId],
    enabled: !!companyId,
    queryFn: async () =>
      unwrap<ManagerInvite[]>(
        await supabase.from('company_invites').select('id, company_id, email, created_at, expires_at, accepted_at, cancelled_at')
          .eq('company_id', companyId!).is('accepted_at', null).is('cancelled_at', null).gt('expires_at', new Date().toISOString())
          .order('created_at', { ascending: false }),
      ),
  });
}

/** What an invite link shows before it's accepted. */
export function useManagerInvite(token: string | undefined) {
  return useQuery({
    queryKey: ['company', 'invite', token],
    enabled: !!token,
    queryFn: async () => {
      const rows = unwrap<{ state: 'ready' | 'used' | 'cancelled' | 'expired' | 'missing'; company_name: string | null; company_slug: string | null; email_hint: string | null }[]>(
        await supabase.rpc('manager_invite', { p_token: token! }),
      );
      return rows[0] ?? null;
    },
  });
}

export function useCompanyManagers(companyId: string | null) {
  return useQuery({
    queryKey: ['company', 'managers', companyId],
    enabled: !!companyId,
    queryFn: async () =>
      unwrap<CompanyManager[]>(
        await supabase.from('company_managers').select('*, profile:profiles(*)').eq('company_id', companyId!).order('created_at'),
      ),
  });
}

/** A company's Guides. The public sees confirmed ones, and ones without an account to confirm with. */
export function useCompanyGuides(companyId: string | null) {
  return useQuery({
    queryKey: ['company', 'guides', companyId, useViewer()],
    enabled: !!companyId,
    queryFn: async () =>
      unwrap<CompanyGuide[]>(
        await supabase.from('company_guides').select('*, guide:guides(*)').eq('company_id', companyId!).order('created_at'),
      ),
  });
}

/** Companies that added the signed-in Guide, confirmed or not. */
export function useMyGuideCompanies(guideId: string | null) {
  return useQuery({
    queryKey: ['companies', 'of-guide', guideId],
    enabled: !!guideId,
    queryFn: async () =>
      unwrap<(CompanyGuide & { company: Company | null })[]>(
        await supabase.from('company_guides').select(`*, guide:guides(*), company:companies(${COMPANY_COLUMNS})`).eq('guide_id', guideId!),
      ),
  });
}

/** Treks a company posted, and treks its Guides are on through the company, that haven't finished. */
export function useCompanyTreks(companyId: string | null) {
  return useQuery({
    queryKey: ['company', 'treks', companyId, useViewer()],
    enabled: !!companyId,
    queryFn: async () => {
      const first = today();
      const [posted, guided] = await Promise.all([
        supabase.from('events').select(EVENT_SELECT).eq('company_id', companyId!).gte('end_date', first).order('start_date'),
        supabase.from('guide_assignments').select(`event:events(${EVENT_SELECT})`).eq('company_id', companyId!),
      ]);
      const guidedEvents = unwrap<{ event: Event | null }[]>(guided)
        .map((r) => r.event)
        .filter((e): e is Event => !!e && e.end_date >= first)
        .sort((a, b) => a.start_date.localeCompare(b.start_date));
      return { posted: unwrap<Event[]>(posted), guided: guidedEvents };
    },
  });
}

/** The company's open offers of its Guides. */
export function useCompanyGuideOffers(companyId: string | null) {
  return useQuery({
    queryKey: ['guide-offers', 'company', companyId],
    enabled: !!companyId,
    queryFn: async () => {
      const rows = unwrap<GuideOffer[]>(
        await supabase.from('guide_offers').select(OFFER_SELECT).eq('company_id', companyId!).eq('status', 'open').order('created_at'),
      );
      return rows.filter((o) => o.event && o.event.status === 'open' && o.event.start_date > today());
    },
  });
}

/** Open treks whose Guide slot is still open: where a company can offer a Guide. */
export function useTreksNeedingGuides(enabled: boolean) {
  return useQuery({
    queryKey: ['events', 'need-guide', useViewer()],
    enabled,
    queryFn: async () =>
      unwrap<Event[]>(
        await supabase.from('events').select(EVENT_SELECT).eq('status', 'open').eq('guide_slot', 'open')
          .gt('start_date', today()).order('start_date').limit(100),
      ),
  });
}

/** Open Porter Requests, for company managers. */
export function useOpenPorterRequests(enabled: boolean) {
  return useQuery({
    queryKey: ['porters', 'open', useViewer()],
    enabled,
    queryFn: async () => {
      const rows = unwrap<PorterRequest[]>(
        await supabase.from('porter_requests')
          .select('*, event:events(id, title, start_date, end_date, region, start_point, host_id, status)')
          .eq('status', 'open').order('created_at'),
      );
      return rows.filter((r) => r.event && r.event.status === 'open' && r.event.start_date > today());
    },
  });
}

/** A company's Porter Offers. */
export function useCompanyPorterOffers(companyId: string | null) {
  return useQuery({
    queryKey: ['porters', 'company-offers', companyId],
    enabled: !!companyId,
    queryFn: async () =>
      unwrap<PorterOffer[]>(
        await supabase.from('porter_offers')
          .select('*, company:companies(id, slug, name, verified_at), request:porter_requests(event:events(id, title, start_date, end_date))')
          .eq('company_id', companyId!)
          .order('created_at', { ascending: false }),
      ),
  });
}

/** The Host's Porter Request on a trek, with its offers. */
export function useEventPorters(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['porters', 'event', eventId, useViewer()],
    enabled,
    queryFn: async () => {
      const requests = unwrap<PorterRequest[]>(
        await supabase.from('porter_requests').select('*').eq('event_id', eventId).neq('status', 'cancelled')
          .order('created_at', { ascending: false }).limit(1),
      );
      const request = requests[0] ?? null;
      if (!request) return { request: null, offers: [] as PorterOffer[] };
      const offers = unwrap<PorterOffer[]>(
        await supabase.from('porter_offers').select('*, company:companies(id, slug, name, verified_at)').eq('request_id', request.id)
          .in('status', ['open', 'accepted']).order('created_at'),
      );
      return { request, offers };
    },
  });
}

/** Staff: every company, removed ones included. */
export function useStaffCompanies(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'companies'],
    enabled,
    queryFn: async () =>
      unwrap<Company[]>(await supabase.from('companies').select(COMPANY_COLUMNS).order('created_at', { ascending: false })),
  });
}

/** Staff: Porter Requests still open. Those over 48 hours old are Staff's to arrange. */
export function useStaffPorterRequests(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'porters'],
    enabled,
    queryFn: async () =>
      unwrap<(PorterRequest & { offers: { count: number }[] })[]>(
        await supabase.from('porter_requests')
          .select('*, event:events(id, title, start_date, end_date, region, start_point, host_id, status), offers:porter_offers(count)')
          .eq('status', 'open').order('created_at'),
      ),
  });
}

function useCompanyAction<V, R>(fn: (v: V) => Promise<R>) {
  const invalidate = useInvalidateCompanies();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ['staff'] });
      qc.invalidateQueries({ queryKey: ['my-guide'] });
    },
  });
}

export type CompanyDetails = { name: string; about: string; phone: string; website: string; registration: string };

export const useCreateCompany = () =>
  useCompanyAction(async (v: CompanyDetails) => {
    const rows = unwrap<{ id: string; slug: string }[]>(
      await supabase.rpc('create_company', { p_name: v.name, p_about: v.about, p_phone: v.phone, p_website: v.website, p_registration: v.registration }),
    );
    return rows[0];
  });
export const useUpdateCompany = () =>
  useCompanyAction(async (v: CompanyDetails & { id: string }) =>
    unwrap(await supabase.rpc('update_company', {
      p_company: v.id, p_name: v.name, p_about: v.about, p_phone: v.phone, p_website: v.website, p_registration: v.registration,
    })));
export const useSetCompanyPicture = () =>
  useCompanyAction(async (v: { id: string; url: string | null }) =>
    unwrap(await supabase.rpc('set_company_picture', { p_company: v.id, p_url: v.url })));
export const useSetCompanyMedia = () =>
  useCompanyAction(async (v: { id: string; logo: string | null; gallery: GalleryPhoto[]; social: string }) =>
    unwrap(await supabase.rpc('set_company_media', { p_company: v.id, p_logo: v.logo, p_gallery: v.gallery, p_social: v.social })));
export const useInviteManager = () =>
  useCompanyAction(async (v: { companyId: string; email: string }) =>
    unwrap(await supabase.rpc('invite_manager', { p_company: v.companyId, p_email: v.email })));
export const useCancelManagerInvite = () =>
  useCompanyAction(async (id: number) => unwrap(await supabase.rpc('cancel_manager_invite', { p_invite: id })));
export const useAcceptManagerInvite = () =>
  useCompanyAction(async (token: string) => unwrap<string>(await supabase.rpc('accept_manager_invite', { p_token: token })));
export const useRemoveManager = () =>
  useCompanyAction(async (v: { companyId: string; userId: string }) =>
    unwrap(await supabase.rpc('remove_manager', { p_company: v.companyId, p_user: v.userId })));
export const useCompanyAddGuide = () =>
  useCompanyAction(async (v: { companyId: string; licence: string; name: string; phone: string; gender: string }) =>
    unwrap<string>(await supabase.rpc('company_add_guide', {
      p_company: v.companyId, p_licence: v.licence, p_name: v.name, p_phone: v.phone, p_gender: v.gender,
    })));
export const useConfirmCompany = () =>
  useCompanyAction(async (companyId: string) => unwrap(await supabase.rpc('confirm_company', { p_company: companyId })));
export const useEndCompanyGuide = () =>
  useCompanyAction(async (v: { companyId: string; guideId: string }) =>
    unwrap(await supabase.rpc('end_company_guide', { p_company: v.companyId, p_guide: v.guideId })));
export const useCompanyOfferGuide = () =>
  useCompanyAction(async (v: { companyId: string; eventId: string; guideId: string; rate: number | null }) =>
    unwrap<number>(await supabase.rpc('company_offer_guide', {
      p_company: v.companyId, p_event: v.eventId, p_guide: v.guideId, p_rate: v.rate,
    })));
export const useRequestPorters = () =>
  useCompanyAction(async (v: { eventId: string; porters: number; note: string }) =>
    unwrap<number>(await supabase.rpc('request_porters', { p_event: v.eventId, p_porters: v.porters, p_note: v.note })));
export const useCancelPorterRequest = () =>
  useCompanyAction(async (id: number) => unwrap(await supabase.rpc('cancel_porter_request', { p_request: id })));
export const useCompanyOfferPorters = () =>
  useCompanyAction(async (v: { companyId: string; requestId: number; porters: number; contactName: string; contactPhone: string; rate: number | null; note: string }) =>
    unwrap<number>(await supabase.rpc('company_offer_porters', {
      p_company: v.companyId, p_request: v.requestId, p_porters: v.porters, p_contact_name: v.contactName,
      p_contact_phone: v.contactPhone, p_rate: v.rate, p_note: v.note,
    })));
export const useWithdrawPorterOffer = () =>
  useCompanyAction(async (id: number) => unwrap(await supabase.rpc('withdraw_porter_offer', { p_offer: id })));
export const useRespondPorterOffer = () =>
  useCompanyAction(async (v: { id: number; accept: boolean }) =>
    unwrap(await supabase.rpc('respond_porter_offer', { p_offer: v.id, p_accept: v.accept })));
export const useStaffFillPorters = () =>
  useCompanyAction(async (v: { id: number; note: string }) =>
    unwrap(await supabase.rpc('staff_fill_porter_request', { p_request: v.id, p_note: v.note })));
export const useStaffVerifyCompany = () =>
  useCompanyAction(async (v: { id: string; verified: boolean; note: string }) =>
    unwrap(await supabase.rpc('staff_verify_company', { p_company: v.id, p_verified: v.verified, p_note: v.note })));
export const useStaffRemoveCompany = () =>
  useCompanyAction(async (v: { id: string; removed: boolean; note: string }) =>
    unwrap(await supabase.rpc('staff_remove_company', { p_company: v.id, p_removed: v.removed, p_note: v.note })));

/** Where someone the managers trust opens the link to become a manager too. */

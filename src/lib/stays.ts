import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from './supabase';

// Stay Requests (slice 11b): the Host asks for beds at one Teahouse on one
// Night; Staff phone it and mark it confirmed or declined. Each person pays
// the Teahouse themselves.

export type StayStatus = 'asked' | 'confirmed' | 'declined' | 'cancelled';

export type StayRequest = {
  id: number;
  event_id: string;
  night: number;
  teahouse_id: string;
  teahouse_name: string;
  teahouse_phone: string | null;
  beds: number;
  note: string;
  status: StayStatus;
  reason: string | null;
  needs_call: boolean;
  created_at: string;
  decided_at: string | null;
};

/** How many days before the start the Host can still ask through Vailo. */
export const STAY_CUTOFF_DAYS = 5;

const fail = (e: { message: string } | null) => {
  if (e) throw new Error(e.message);
};

/** A trek's Stay Requests, newest first. The group, the Guide and Staff can read them. */
export function useStayRequests(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['stays', eventId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('stay_requests').select('*').eq('event_id', eventId).order('created_at', { ascending: false });
      fail(error);
      return data as StayRequest[];
    },
  });
}

/** The current request for each Night (asked or confirmed), or the last closed one. */
export function stayByNight(list: StayRequest[] | undefined) {
  const out = new Map<number, StayRequest>();
  for (const r of list ?? []) {
    const had = out.get(r.night);
    const open = (x: StayRequest) => x.status === 'asked' || x.status === 'confirmed';
    if (!had || (open(r) && !open(had))) out.set(r.night, r);
  }
  return out;
}

export function useAskForBeds(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { night: number; teahouseId: string; beds: number; note: string }) => {
      const { error } = await supabase.rpc('ask_for_beds', { p_event: eventId, p_night: v.night, p_teahouse: v.teahouseId, p_beds: v.beds, p_note: v.note });
      fail(error);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stays', eventId] }),
  });
}

export function useCancelStay(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => fail((await supabase.rpc('cancel_stay_request', { p_id: id })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['stays', eventId] }),
  });
}

// --- Staff ---------------------------------------------------------------

export type StaffStay = StayRequest & {
  event: { id: string; title: string; start_date: string; host: { name: string } | null } | null;
};

/** Requests to phone about: new ones, and confirmed ones that were cancelled. */
export function useStayQueue(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'stays'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('stay_requests')
        .select('*, event:events(id, title, start_date, host:profiles!host_id(name))')
        .or('status.eq.asked,needs_call.eq.true')
        .order('created_at');
      fail(error);
      return data as StaffStay[];
    },
  });
}

export function useDecideStay() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; confirmed: boolean; reason?: string }) =>
      fail((await supabase.rpc('decide_stay_request', { p_id: v.id, p_confirmed: v.confirmed, p_reason: v.reason ?? '' })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}

export function useStayRung() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => fail((await supabase.rpc('stay_cancel_rung', { p_id: id })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}

// --- Porter Requests (slice 11c) -----------------------------------------
// The Host asks for a number of Porters for the Event's dates; Staff find
// them and confirm each one's name and phone. The group pays them directly.

export type Porter = { id: number; name: string; phone: string };

export type PorterRequest = {
  id: number;
  event_id: string;
  porters: number;
  note: string;
  status: StayStatus;
  reason: string | null;
  needs_call: boolean;
  created_at: string;
  decided_at: string | null;
  people: Porter[];
};

/** A trek's Porter Requests, newest first, with the Porters once confirmed. */
export function usePorterRequests(eventId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['porters', eventId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('porter_requests')
        .select('*, people:porters(id, name, phone)')
        .eq('event_id', eventId)
        .order('created_at', { ascending: false });
      fail(error);
      return data as PorterRequest[];
    },
  });
}

export function useAskForPorters(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { porters: number; note: string }) =>
      fail((await supabase.rpc('ask_for_porters', { p_event: eventId, p_porters: v.porters, p_note: v.note })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['porters', eventId] }),
  });
}

export function useCancelPorters(eventId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => fail((await supabase.rpc('cancel_porter_request', { p_id: id })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['porters', eventId] }),
  });
}

export type StaffPorterRequest = PorterRequest & {
  event: { id: string; title: string; start_date: string; end_date: string; start_point: string; host: { name: string } | null } | null;
};

export function usePorterQueue(enabled: boolean) {
  return useQuery({
    queryKey: ['staff', 'porters'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('porter_requests')
        .select('*, people:porters(id, name, phone), event:events(id, title, start_date, end_date, start_point, host:profiles!host_id(name))')
        .or('status.eq.asked,needs_call.eq.true')
        .order('created_at');
      fail(error);
      return data as StaffPorterRequest[];
    },
  });
}

export function useDecidePorters() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: number; porters: { name: string; phone: string }[] | null; reason?: string }) =>
      fail((await supabase.rpc('decide_porter_request', { p_id: v.id, p_porters: v.porters, p_reason: v.reason ?? '' })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}

export function usePortersRung() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => fail((await supabase.rpc('porters_cancel_rung', { p_id: id })).error),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['staff'] }),
  });
}

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { today } from './format';
import { supabase } from './supabase';
import type { InboxRow, Message, NewTrek, Profile, Trek } from './types';

const TREK_SELECT =
  '*, host:profiles!host_id(*), memberships(user_id, status, note, created_at, profile:profiles(*))';

function unwrap<T = unknown>(res: { data: unknown; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data as T;
}

// ---------------------------------------------------------------------------
// treks
// ---------------------------------------------------------------------------

export function useTreks() {
  return useQuery({
    queryKey: ['treks'],
    queryFn: async () =>
      unwrap<Trek[]>(
        await supabase
          .from('treks')
          .select(TREK_SELECT)
          .eq('status', 'open')
          .gte('end_date', today())
          .order('start_date')
          .limit(200),
      ),
  });
}

export function useTrek(id: string) {
  return useQuery({
    queryKey: ['trek', id],
    queryFn: async () =>
      unwrap<Trek | null>(await supabase.from('treks').select(TREK_SELECT).eq('id', id).maybeSingle()),
  });
}

/** Treks the signed-in person hosts, has joined or has asked to join. */
export function useMyTreks(userId: string | null) {
  return useQuery({
    queryKey: ['my-treks', userId],
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap<{ status: string; trek: Trek }[]>(
        await supabase
          .from('memberships')
          .select(`status, trek:treks(${TREK_SELECT})`)
          .eq('user_id', userId!)
          .in('status', ['going', 'pending']),
      );
      return rows
        .filter((r) => r.trek)
        .map((r) => r.trek)
        .sort((a, b) => a.start_date.localeCompare(b.start_date));
    },
  });
}

export function useHostedTreks(userId: string) {
  return useQuery({
    queryKey: ['hosted', userId],
    queryFn: async () =>
      unwrap<Trek[]>(
        await supabase.from('treks').select(TREK_SELECT).eq('host_id', userId).order('start_date', { ascending: false }),
      ),
  });
}

function useInvalidateTrek(id?: string) {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['treks'] });
    qc.invalidateQueries({ queryKey: ['my-treks'] });
    qc.invalidateQueries({ queryKey: ['inbox'] });
    if (id) qc.invalidateQueries({ queryKey: ['trek', id] });
  };
}

export function useCreateTrek() {
  const invalidate = useInvalidateTrek();
  return useMutation({
    mutationFn: async (input: NewTrek & { host_id: string }) =>
      unwrap<{ id: string }>(await supabase.from('treks').insert(input).select('id').single()),
    onSuccess: invalidate,
  });
}

export function useCancelTrek(id: string) {
  const invalidate = useInvalidateTrek(id);
  return useMutation({
    mutationFn: async () => unwrap(await supabase.from('treks').update({ status: 'cancelled' }).eq('id', id)),
    onSuccess: invalidate,
  });
}

export function useJoinTrek(id: string) {
  const invalidate = useInvalidateTrek(id);
  return useMutation({
    mutationFn: async (note: string) =>
      unwrap<string>(await supabase.rpc('join_trek', { p_trek: id, p_note: note })),
    onSuccess: invalidate,
  });
}

export function useLeaveTrek(id: string) {
  const invalidate = useInvalidateTrek(id);
  return useMutation({
    mutationFn: async () => unwrap(await supabase.rpc('leave_trek', { p_trek: id })),
    onSuccess: invalidate,
  });
}

export function useRespond(id: string) {
  const invalidate = useInvalidateTrek(id);
  return useMutation({
    mutationFn: async (v: { userId: string; approve: boolean }) =>
      unwrap(await supabase.rpc('respond_to_request', { p_trek: id, p_user: v.userId, p_approve: v.approve })),
    onSuccess: invalidate,
  });
}

/** Refetch a trek when its member list changes (someone joins, host approves). */
export function useTrekLive(id: string) {
  const qc = useQueryClient();
  useEffect(() => {
    const ch = supabase
      .channel(`members:${id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'memberships', filter: `trek_id=eq.${id}` }, () =>
        qc.invalidateQueries({ queryKey: ['trek', id] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [id, qc]);
}

// ---------------------------------------------------------------------------
// saved treks
// ---------------------------------------------------------------------------

/** Ids of the treks the signed-in person has saved. */
export function useSaved(userId: string | null) {
  return useQuery({
    queryKey: ['saved', userId],
    enabled: !!userId,
    queryFn: async () => new Set(unwrap<{ trek_id: string }[]>(await supabase.from('saves').select('trek_id').eq('user_id', userId!)).map((r) => r.trek_id)),
  });
}

export function useToggleSave(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { trekId: string; saved: boolean }) =>
      v.saved
        ? unwrap(await supabase.from('saves').delete().eq('user_id', userId!).eq('trek_id', v.trekId))
        : unwrap(await supabase.from('saves').insert({ user_id: userId!, trek_id: v.trekId })),
    // Flip the heart straight away, then confirm with the server.
    onMutate: async (v) => {
      const key = ['saved', userId];
      const prev = qc.getQueryData<Set<string>>(key);
      const next = new Set(prev);
      if (v.saved) next.delete(v.trekId);
      else next.add(v.trekId);
      qc.setQueryData(key, next);
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(['saved', userId], ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: ['saved', userId] }),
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
    mutationFn: async (patch: Partial<Pick<Profile, 'name' | 'country' | 'bio' | 'experience' | 'avatar_url'>>) =>
      unwrap(await supabase.from('profiles').update(patch).eq('id', id!)),
    onSuccess: () => qc.invalidateQueries(),
  });
}

// ---------------------------------------------------------------------------
// messages
// ---------------------------------------------------------------------------

export function useTrekMessages(trekId: string, channel: 'public' | 'group', enabled = true) {
  const qc = useQueryClient();
  const key = ['messages', trekId, channel];

  useEffect(() => {
    if (!enabled) return;
    const ch = supabase
      .channel(`msg:${trekId}:${channel}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `trek_id=eq.${trekId}` }, () =>
        qc.invalidateQueries({ queryKey: ['messages', trekId] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trekId, channel, enabled]);

  return useQuery({
    queryKey: key,
    enabled,
    queryFn: async () =>
      unwrap<Message[]>(
        await supabase
          .from('messages')
          .select('id, user_id, body, created_at, profile:profiles(*)')
          .eq('trek_id', trekId)
          .eq('channel', channel)
          .order('created_at')
          .limit(500),
      ),
  });
}

export function useSendTrekMessage(trekId: string, channel: 'public' | 'group', userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) =>
      unwrap(await supabase.from('messages').insert({ trek_id: trekId, channel, user_id: userId!, body })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['messages', trekId] });
      qc.invalidateQueries({ queryKey: ['inbox'] });
    },
  });
}

export function useDirectMessages(me: string | null, other: string) {
  const qc = useQueryClient();

  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(`dm:${me}:${other}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages' }, () =>
        qc.invalidateQueries({ queryKey: ['dm', other] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, other, qc]);

  return useQuery({
    queryKey: ['dm', other],
    enabled: !!me,
    queryFn: async () => {
      const rows = unwrap<{ id: number; sender_id: string; body: string; created_at: string }[]>(
        await supabase
          .from('direct_messages')
          .select('id, sender_id, body, created_at')
          .or(`and(sender_id.eq.${me},recipient_id.eq.${other}),and(sender_id.eq.${other},recipient_id.eq.${me})`)
          .order('created_at')
          .limit(500),
      );
      return rows.map((r): Message => ({ id: r.id, user_id: r.sender_id, body: r.body, created_at: r.created_at }));
    },
  });
}

export function useSendDirectMessage(me: string | null, other: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) =>
      unwrap(await supabase.from('direct_messages').insert({ sender_id: me!, recipient_id: other, body })),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['dm', other] });
      qc.invalidateQueries({ queryKey: ['inbox'] });
    },
  });
}

export function useInbox(userId: string | null) {
  return useQuery({
    queryKey: ['inbox', userId],
    enabled: !!userId,
    refetchInterval: 30000,
    queryFn: async () => unwrap<InboxRow[]>(await supabase.rpc('my_inbox')),
  });
}

export async function fileReport(reporterId: string, type: 'trek' | 'user' | 'message', targetId: string, reason: string) {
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
  if (error) throw new Error(error.message);
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

// ---------------------------------------------------------------------------
// feed (members only)
// ---------------------------------------------------------------------------

export type Post = {
  id: number;
  user_id: string;
  image_url: string;
  /** A link the app can show: a signed link for uploads, or the "art:" key unchanged. */
  image: string;
  caption: string;
  trek_id: string | null;
  created_at: string;
  author: Profile;
  trek: { id: string; title: string } | null;
  likes: { user_id: string }[];
  comments: { id: number; user_id: string; body: string; created_at: string; profile: Profile }[];
};

export function useFeed(userId: string | null) {
  return useQuery({
    queryKey: ['feed', userId],
    enabled: !!userId,
    queryFn: async () => {
      const rows = unwrap<Post[]>(
        await supabase
          .from('posts')
          .select(
            '*, author:profiles!user_id(*), trek:treks(id, title), likes:post_likes(user_id), comments:post_comments(id, user_id, body, created_at, profile:profiles(*))',
          )
          .order('created_at', { ascending: false })
          .limit(60),
      );
      // Uploaded photos live in a private bucket, so ask for links that expire in an hour.
      const paths = rows.map((r) => r.image_url).filter((u) => !u.startsWith('art:'));
      const signed = new Map<string, string>();
      if (paths.length) {
        const { data } = await supabase.storage.from('posts').createSignedUrls(paths, 3600);
        for (const d of data ?? []) if (d.path && d.signedUrl) signed.set(d.path, d.signedUrl);
      }
      return rows.map((r) => ({
        ...r,
        image: r.image_url.startsWith('art:') ? r.image_url : (signed.get(r.image_url) ?? ''),
        comments: [...r.comments].sort((a, b) => a.created_at.localeCompare(b.created_at)),
      }));
    },
  });
}

export function useCreatePost(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { uri: string; mime: string; caption: string; trekId: string | null }) => {
      const bytes = await (await fetch(v.uri)).arrayBuffer();
      const ext = v.mime.includes('png') ? 'png' : v.mime.includes('webp') ? 'webp' : 'jpg';
      const path = `${userId}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from('posts').upload(path, bytes, { contentType: v.mime });
      if (up.error) throw new Error(up.error.message);
      unwrap(await supabase.from('posts').insert({ user_id: userId!, image_url: path, caption: v.caption, trek_id: v.trekId }));
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feed'] }),
  });
}

export function useDeletePost() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (post: Post) => {
      unwrap(await supabase.from('posts').delete().eq('id', post.id));
      if (!post.image_url.startsWith('art:')) await supabase.storage.from('posts').remove([post.image_url]);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['feed'] }),
  });
}

export function useToggleLike(userId: string | null) {
  const qc = useQueryClient();
  const key = ['feed', userId];
  return useMutation({
    mutationFn: async (v: { postId: number; liked: boolean }) =>
      v.liked
        ? unwrap(await supabase.from('post_likes').delete().eq('post_id', v.postId).eq('user_id', userId!))
        : unwrap(await supabase.from('post_likes').insert({ post_id: v.postId, user_id: userId! })),
    // Flip the heart straight away, then confirm with the server.
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<Post[]>(key);
      qc.setQueryData<Post[]>(key, (posts) =>
        posts?.map((p) =>
          p.id !== v.postId ? p : { ...p, likes: v.liked ? p.likes.filter((l) => l.user_id !== userId) : [...p.likes, { user_id: userId! }] },
        ),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => qc.setQueryData(key, ctx?.prev),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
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

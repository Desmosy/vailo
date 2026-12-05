import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { creditShare } from './share';
import { supabase } from './supabase';
import type { Profile } from './types';

type AuthState = {
  /** False until we have read the stored session once. */
  ready: boolean;
  userId: string | null;
  email: string | null;
  /** The name Google gave us, to start the profile form with. */
  suggestedName: string;
  profile: Profile | null;
  /** Signed in but has not told us their name yet. */
  needsProfile: boolean;
  /** Phone and ID checked. Needed to ask to join, host, post and send direct messages. */
  verified: boolean;
  signOut: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const qc = useQueryClient();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      // Row level security returns different rows per user, so drop the cache.
      qc.invalidateQueries();
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);

  const userId = session?.user.id ?? null;

  const profile = useQuery({
    queryKey: ['profile', userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', userId!).single();
      if (error) throw error;
      return data as Profile;
    },
  });

  // Signed up after following a shared link: credit the person who shared it.
  const createdAt = profile.data?.created_at;
  useEffect(() => {
    if (userId && createdAt) creditShare('signup', { accountCreatedAt: createdAt });
  }, [userId, createdAt]);

  const value: AuthState = {
    ready: ready && (!userId || !profile.isLoading),
    userId,
    email: session?.user.email ?? null,
    suggestedName: String(session?.user.user_metadata?.full_name ?? session?.user.user_metadata?.name ?? ''),
    profile: profile.data ?? null,
    needsProfile: !!userId && !!profile.data && profile.data.name.trim() === '',
    // Staff checked their ID by hand. A badge only: nothing needs it at launch.
    verified: !!profile.data?.id_verified_at,
    signOut: async () => {
      await supabase.auth.signOut();
      qc.clear();
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}

/**
 * Returns a function that runs `action` if the person is signed in with a
 * finished profile, and otherwise sends them to sign in first.
 */
export function useRequireAuth() {
  const { userId, needsProfile } = useAuth();
  return (action: () => void) => {
    if (!userId) router.push('/sign-in');
    else if (needsProfile) router.push('/welcome');
    else action();
  };
}

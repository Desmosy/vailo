import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!url || !key) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_KEY. Copy .env.example to .env.local and fill it in.',
  );
}

/**
 * The static web build renders every page in Node, where there is no window or
 * localStorage (ADR 0003). There the client is signed out and touches no storage;
 * in the browser it picks up the session as soon as the page loads.
 */
const building = Platform.OS === 'web' && typeof window === 'undefined';

export const supabase = createClient(url, key, {
  auth: building
    ? { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    : {
        // Same storage API on web, iOS and Android.
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        // Web: coming back from Google, the address carries a one-time code that is swapped for a session.
        detectSessionInUrl: Platform.OS === 'web',
        flowType: 'pkce',
      },
});

// On native, only refresh the session token while the app is in the foreground.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/**
 * Set when the person arrived through a "forgot your password" email link, and
 * only then: the reset page lets nobody else change a password. The event can
 * fire while the client starts, before any page mounts, so it is caught here.
 */
let recovering = false;
const recoveryListeners = new Set<() => void>();
supabase.auth.onAuthStateChange((event) => {
  if (event === 'PASSWORD_RECOVERY') recovering = true;
  else if (event === 'SIGNED_OUT') recovering = false;
  else return;
  recoveryListeners.forEach((fn) => fn());
});

export const passwordRecovery = {
  active: () => recovering,
  end: () => {
    recovering = false;
    recoveryListeners.forEach((fn) => fn());
  },
  subscribe: (fn: () => void) => {
    recoveryListeners.add(fn);
    return () => {
      recoveryListeners.delete(fn);
    };
  },
};

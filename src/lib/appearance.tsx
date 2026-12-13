import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Platform, useColorScheme } from 'react-native';

import { palettes, SchemeContext, type Scheme } from '@/theme';

/** What the person picked in Profile. System follows the phone or computer. */
export type Appearance = 'system' | 'light' | 'dark';

// Saved on this device only, so it works signed out. src/app/+html.tsx reads the
// same key before the app loads, so the page starts in the right colour.
const KEY = 'vailo.appearance';

const AppearanceContext = createContext<{ appearance: Appearance; setAppearance: (a: Appearance) => void }>({
  appearance: 'system',
  setAppearance: () => {},
});

export function useAppearance() {
  return useContext(AppearanceContext);
}

const subscribe = () => () => {};

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, setState] = useState<Appearance>(() => {
    // Web can read the saved choice at once, so there is no light-then-dark flash.
    if (Platform.OS === 'web') {
      try {
        const saved = localStorage.getItem(KEY);
        if (saved === 'light' || saved === 'dark') return saved;
      } catch {}
    }
    return 'system';
  });

  useEffect(() => {
    if (Platform.OS === 'web') return;
    AsyncStorage.getItem(KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark') setState(saved);
    });
  }, []);

  const setAppearance = useCallback((a: Appearance) => {
    setState(a);
    if (a === 'system') AsyncStorage.removeItem(KEY);
    else AsyncStorage.setItem(KEY, a);
  }, []);

  // The static web pages are built light. Match them on the first client render, then switch,
  // so hydration does not fail (React error 418). +html.tsx keeps a dark page hidden meanwhile.
  const hydrated = useSyncExternalStore(subscribe, () => true, () => false);
  const chosen: Scheme = appearance === 'system' ? (system === 'dark' ? 'dark' : 'light') : appearance;
  const scheme: Scheme = hydrated ? chosen : 'light';

  // Web: the page behind the app, form controls and the browser bar follow along.
  useEffect(() => {
    if (Platform.OS !== 'web' || !hydrated) return;
    document.documentElement.dataset.theme = scheme;
    document.documentElement.classList.add('themed');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palettes[scheme].bg);
  }, [scheme, hydrated]);

  const value = useMemo(() => ({ appearance, setAppearance }), [appearance, setAppearance]);
  return (
    <AppearanceContext.Provider value={value}>
      <SchemeContext.Provider value={scheme}>{children}</SchemeContext.Provider>
    </AppearanceContext.Provider>
  );
}

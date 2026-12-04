import { DelaGothicOne_400Regular } from '@expo-google-fonts/dela-gothic-one';
import {
  InstrumentSans_400Regular,
  InstrumentSans_500Medium,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
} from '@expo-google-fonts/instrument-sans';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import '@/global.css';
import { Rail } from '@/components/Rail';
import { useNotificationsLive } from '@/lib/api';
import { AppearanceProvider } from '@/lib/appearance';
import { AuthProvider, useAuth } from '@/lib/auth';
import { useScheme, useTheme, useWide } from '@/theme';

SplashScreen.preventAutoHideAsync();

/** One live channel for the signed-in person's notifications. */
function NotificationsLive() {
  const { userId } = useAuth();
  useNotificationsLive(userId);
  return null;
}

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <Root />
    </AppearanceProvider>
  );
}

function Root() {
  const t = useTheme();
  const scheme = useScheme();
  const nav = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const wide = useWide();
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { staleTime: 20_000, retry: 1 } } }),
  );
  const [loaded, fontError] = useFonts({
    DelaGothicOne_400Regular,
    InstrumentSans_400Regular,
    InstrumentSans_500Medium,
    InstrumentSans_600SemiBold,
    InstrumentSans_700Bold,
  });

  useEffect(() => {
    if (loaded || fontError) SplashScreen.hideAsync();
  }, [loaded, fontError]);

  // Web: the filters that give heading letters their rough, inky edge (see `ink` in theme.ts).
  useEffect(() => {
    if (Platform.OS !== 'web' || document.getElementById('ink-filters')) return;
    document.body.insertAdjacentHTML(
      'beforeend',
      `<svg id="ink-filters" width="0" height="0" style="position:absolute" aria-hidden="true">
        <filter id="ink" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.5" numOctaves="2" seed="4" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.1" xChannelSelector="R" yChannelSelector="G" result="d"/>
          <feGaussianBlur in="d" stdDeviation="0.35" result="b"/>
          <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 7 -2.6"/>
        </filter>
        <filter id="ink-small" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.6" numOctaves="2" seed="7" result="n"/>
          <feDisplacementMap in="SourceGraphic" in2="n" scale="0.6" xChannelSelector="R" yChannelSelector="G" result="d"/>
          <feGaussianBlur in="d" stdDeviation="0.25" result="b"/>
          <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 7 -2.6"/>
        </filter>
      </svg>`,
    );
  }, []);

  if (!loaded && !fontError) return <View style={{ flex: 1, backgroundColor: t.bg }} />;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <AuthProvider>
          <NotificationsLive />
          <ThemeProvider value={{ ...nav, colors: { ...nav.colors, background: t.bg, card: t.bg, text: t.text, border: t.border } }}>
            <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
            <View style={{ flex: 1, flexDirection: 'row', backgroundColor: t.bg }}>
              {wide ? <Rail /> : null}
              <View style={{ flex: 1 }}>
                <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
                  <Stack.Screen name="(tabs)" />
                  <Stack.Screen name="sign-in" options={{ presentation: 'modal' }} />
                </Stack>
              </View>
            </View>
          </ThemeProvider>
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Platform, View } from 'react-native';

import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Card, ErrorNote, Input, Loading, T } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { passwordRecovery, supabase } from '@/lib/supabase';
import { space } from '@/theme';

/**
 * Where the "forgot your password" email lands. The link signs the person in
 * (on the web the Supabase client swaps the code in the address by itself;
 * in the app we do it here), then they choose a new password. Being signed in
 * is not enough: the form only shows to someone who came through that link.
 */
export default function ResetPassword() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const { userId, ready } = useAuth();
  const recovering = useSyncExternalStore(passwordRecovery.subscribe, passwordRecovery.active, () => false);
  const [exchanging, setExchanging] = useState(Platform.OS !== 'web' && !!code);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web' || !code) return;
    supabase.auth.exchangeCodeForSession(code).finally(() => setExchanging(false));
  }, [code]);

  async function save() {
    if (password.length < 8) return setError('Use a password of at least 8 characters.');
    if (password !== again) return setError('The two passwords are different.');
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      return setError(/different from the old/i.test(error.message) ? 'Choose a password you have not used here before.' : error.message);
    }
    passwordRecovery.end();
    setDone(true);
  }

  if (!ready || exchanging) return <Loading />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="New password" />
      <Page maxWidth={440} footer={false}>
        <Card>
          <View style={{ padding: space[6], gap: space[4] }}>
            {done ? (
              <>
                <T v="h2">Password changed</T>
                <T v="body" tone="text2">
                  You are signed in. Next time, use your new password.
                </T>
                <Button label="Go to Synoh" size="lg" onPress={() => router.replace('/')} full />
              </>
            ) : !userId || !recovering ? (
              <>
                <T v="h2">This link did not work</T>
                <T v="body" tone="text2">
                  It may have expired, been used already, or been opened on a different device from the one you asked on. Ask for a new
                  one from the sign-in page.
                </T>
                <Button label="Back to sign in" size="lg" onPress={() => router.replace('/sign-in')} full />
              </>
            ) : (
              <>
                <T v="h2">Choose a new password</T>
                <Input
                  autoFocus
                  accessibilityLabel="New password"
                  placeholder="New password, 8 characters or more"
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  value={password}
                  onChangeText={setPassword}
                />
                <Input
                  accessibilityLabel="New password again"
                  placeholder="The same password again"
                  secureTextEntry
                  autoCapitalize="none"
                  autoComplete="new-password"
                  value={again}
                  onChangeText={setAgain}
                  onSubmitEditing={save}
                  returnKeyType="done"
                />
                <ErrorNote message={error} />
                <Button label="Save password" size="lg" onPress={save} loading={busy} full />
              </>
            )}
          </View>
        </Card>
      </Page>
    </View>
  );
}

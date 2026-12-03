import { Link, router } from 'expo-router';
import { Image } from 'expo-image';
import { Check, X } from '@/components/Icon';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ExperienceFields, GenderField, LocalField, parseAltitude, type ExperienceAnswers } from '@/components/AboutYou';
import { CountryPicker } from '@/components/CountryPicker';
import { Button, ErrorNote, Field, Input, T } from '@/components/ui';
import { useAcceptTerms, useUpdatePrivate, useUpdateProfile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import type { Gender } from '@/lib/types';
import { HERO } from '@/components/Cover';
import { radius, sans, shadow, space, useTheme } from '@/theme';
import { Enter } from '@/components/Motion';

function close() {
  if (router.canGoBack()) router.back();
  else router.replace('/');
}

export default function SignIn() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { userId, needsProfile, ready } = useAuth();

  // Three steps in one screen: email, code, then a short profile for new people.
  const step = !userId ? 'email' : needsProfile ? 'profile' : 'done';

  if (ready && step === 'done') {
    // Already signed in with a finished profile. Nothing to do here.
    setTimeout(close, 0);
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: t.bg }}>
      <Image source={HERO} style={StyleSheet.absoluteFill} contentFit="cover" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          alignItems: 'center',
          justifyContent: 'center',
          padding: space[4],
          paddingTop: insets.top + space[4],
        }}>
        {/* A modal arrives from the centre: it belongs to no control on the page. */}
        <Enter pop="center" style={[styles.card, { backgroundColor: t.card }, shadow]}>
          <View style={styles.head}>
            <T v="h1">vailo</T>
            {step !== 'profile' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} hitSlop={12}>
                <X size={20} color={t.text3} />
              </Pressable>
            ) : null}
          </View>
          {step === 'profile' ? <ProfileStep /> : <EmailStep />}
        </Enter>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function EmailStep() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const address = email.trim().toLowerCase();
  const validEmail = /^\S+@\S+\.\S+$/.test(address);

  async function send() {
    if (!validEmail) return setError('Enter a valid email address.');
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.signInWithOtp({ email: address, options: { shouldCreateUser: true } });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  }

  async function verify(value: string) {
    setBusy(true);
    setError(null);
    const { error } = await supabase.auth.verifyOtp({ email: address, token: value, type: 'email' });
    setBusy(false);
    if (error) {
      setError('That code did not work. Check it and try again.');
      setCode('');
    }
    // On success the auth listener moves this screen to the next step.
  }

  if (!sent) {
    return (
      <View style={{ gap: space[4] }}>
        <View style={{ gap: 4 }}>
          <T v="h2" accessibilityRole="header">
            Sign in or join
          </T>
          <T v="small" tone="text2">
            We email you a 6-digit code. No password to remember.
          </T>
        </View>
        <Field label="Email">
          <Input
            autoFocus
            accessibilityLabel="Email"
            placeholder="you@email.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            autoCorrect={false}
            value={email}
            onChangeText={setEmail}
            onSubmitEditing={send}
            returnKeyType="go"
          />
        </Field>
        <ErrorNote message={error} />
        <Button label="Continue with Email" onPress={send} loading={busy} full />
        <T v="micro" tone="text3" style={{ textAlign: 'center' }}>
          By continuing you agree to the{' '}
          <Link href="/terms" style={{ textDecorationLine: 'underline' }}>
            terms of use
          </Link>{' '}
          and the{' '}
          <Link href="/privacy" style={{ textDecorationLine: 'underline' }}>
            privacy page
          </Link>
          .
        </T>
      </View>
    );
  }

  return (
    <View style={{ gap: space[4] }}>
      <View style={{ gap: 4 }}>
        <T v="h2" accessibilityRole="header">
          Enter your code
        </T>
        <T v="small" tone="text2">
          We sent a 6-digit code to {address}.
        </T>
      </View>
      <Input
        autoFocus
        accessibilityLabel="6-digit code"
        placeholder="000000"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        value={code}
        onChangeText={(v) => {
          const digits = v.replace(/\D/g, '');
          setCode(digits);
          if (digits.length === 6) verify(digits);
        }}
        style={{ fontSize: 26, letterSpacing: 8, height: 58, textAlign: 'center', fontFamily: sans.semibold }}
      />
      <ErrorNote message={error} />
      <Button label="Verify" onPress={() => verify(code)} loading={busy} disabled={code.length !== 6} full />
      <Button
        label="Use a different email"
        variant="ghost"
        size="sm"
        style={{ alignSelf: 'center' }}
        onPress={() => {
          setSent(false);
          setCode('');
          setError(null);
        }}
      />
    </View>
  );
}

function ProfileStep() {
  const { userId } = useAuth();
  const update = useUpdateProfile(userId);
  const updatePrivate = useUpdatePrivate(userId);
  const acceptTerms = useAcceptTerms();
  const [agreed, setAgreed] = useState(false);
  const [name, setName] = useState('');
  const [country, setCountry] = useState<string | null>(null);
  const [experience, setExperience] = useState<ExperienceAnswers>({ treks: 0, altitude: '', fitness: null });
  const [gender, setGender] = useState<Gender | null>(null);
  const [local, setLocal] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || updatePrivate.isPending || acceptTerms.isPending;

  async function save() {
    if (name.trim().length < 2) return setError('Add the name you go by.');
    if (!country) return setError('Pick your country from the list.');
    const altitude = parseAltitude(experience.altitude);
    if (altitude === 'bad') return setError('Highest altitude should be in metres, up to 8,849.');
    if (!experience.fitness) return setError('Pick how fit you are.');
    if (!gender) return setError('Pick a gender, or "Prefer not to say".');
    if (local == null) return setError('Tell us whether you are a Nepali citizen.');
    if (!agreed) return setError('Tick the box to confirm you are 18 or older and agree to the terms.');
    setError(null);
    try {
      // Terms and private details first: saving the name finishes sign-up and closes this step.
      await acceptTerms.mutateAsync();
      await updatePrivate.mutateAsync({ gender, is_local: local });
      await update.mutateAsync({
        name: name.trim(),
        country,
        multiday_treks: experience.treks,
        max_altitude_m: altitude,
        fitness: experience.fitness,
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <View style={{ gap: space[4] }}>
      <View style={{ gap: 4 }}>
        <T v="h2" accessibilityRole="header">
          Tell the group who you are
        </T>
        <T v="small" tone="text2">
          Hosts see your name, country and trekking level when you ask to join their trek.
        </T>
      </View>
      <Field label="Name">
        <Input
          autoFocus
          accessibilityLabel="Name"
          placeholder="First and last name"
          autoComplete="name"
          value={name}
          onChangeText={setName}
          maxLength={60}
        />
      </Field>
      <Field label="Where are you from?">
        <CountryPicker value={country} onChange={setCountry} />
      </Field>
      <ExperienceFields value={experience} onChange={setExperience} />
      <GenderField value={gender} onChange={setGender} />
      <LocalField value={local} onChange={setLocal} />
      <AgreeTick checked={agreed} onChange={setAgreed} />
      <ErrorNote message={error} />
      <Button label="Finish" onPress={save} loading={busy} full />
    </View>
  );
}

function AgreeTick({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel="I'm 18 or older and agree to the terms of use and the privacy page"
      onPress={() => onChange(!checked)}
      style={{ flexDirection: 'row', gap: space[3], alignItems: 'flex-start' }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 6,
          borderWidth: 1.5,
          borderColor: checked ? t.text : t.borderStrong,
          backgroundColor: checked ? t.text : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 1,
        }}>
        {checked ? <Check size={14} color={t.bg} /> : null}
      </View>
      <T v="small" tone="text2" style={{ flex: 1 }}>
        I'm 18 or older and agree to the{' '}
        <Link href="/terms" style={{ textDecorationLine: 'underline' }}>
          terms of use
        </Link>{' '}
        and the{' '}
        <Link href="/privacy" style={{ textDecorationLine: 'underline' }}>
          privacy page
        </Link>
        .
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 420, borderRadius: radius.sheet, padding: space[8], gap: space[5] },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});

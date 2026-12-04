import { router } from 'expo-router';
import { Camera } from '@/components/Icon';
import { useState } from 'react';
import { Linking, Switch, View } from 'react-native';

import {
  EmergencyContactFields,
  ExperienceFields,
  GenderField,
  LocalField,
  contactProblem,
  emptyContact,
  parseAltitude,
  type ExperienceAnswers,
} from '@/components/AboutYou';
import { CountryPicker } from '@/components/CountryPicker';
import { ProfileHeader } from '@/components/ProfileHeader';
import { MedicalCard } from '@/components/MedicalCard';
import { ReviewsAbout, Standing } from '@/components/Record';
import { SignedOut } from '@/components/SignedOut';
import { EventGrid } from '@/components/EventGrid';
import { MyGuideCard, StaffCard } from '@/components/GuideProfile';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, Button, Card, ErrorNote, Field, Input, Loading, SectionTitle, Segmented, T } from '@/components/ui';
import { hasEmergencyContact, uploadImage, useHostedEvents, useMyPrivate, useUpdatePrivate, useUpdateProfile } from '@/lib/api';
import { useAppearance, type Appearance } from '@/lib/appearance';
import { useAuth } from '@/lib/auth';
import { contactUrl } from '@/lib/contact';
import { pickSquareImage } from '@/lib/pick';
import type { Gender, Profile, ProfilePrivate } from '@/lib/types';
import { space, useTheme, web } from '@/theme';
import { Tap } from '@/components/Motion';

export default function MyProfile() {
  const { userId, profile, email, ready, signOut } = useAuth();
  const [editing, setEditing] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <TopBar tabTitle="Profile" />
      <Page maxWidth={760}>
        {!ready ? (
          <Loading />
        ) : !userId || !profile ? (
          <SignedOut title="Your profile" body="Sign in so hosts and other trekkers can see who you are." />
        ) : editing ? (
          <EditProfile profile={profile} onDone={() => setEditing(false)} />
        ) : (
          <View style={{ gap: space[8] }}>
            <ProfileHeader
              person={profile}
              avatar={<AvatarEditor profile={profile} />}
              actions={
                <>
                  <Button label="Edit profile" size="sm" variant="secondary" onPress={() => setEditing(true)} />
                  <Button label="Sign out" size="sm" variant="ghost" onPress={signOut} />
                  <Button label="Report a problem" size="sm" variant="ghost" onPress={() => Linking.openURL(contactUrl('Problem with Vailo'))} />
                </>
              }
            />
            {!profile.bio ? (
              <Card style={{ padding: space[5], gap: space[3] }}>
                <T v="h3">Add a short bio</T>
                <T v="small" tone="text2">
                  Hosts are more likely to approve people they know a little about. Your pace, past treks, what you are looking for.
                </T>
                <Button label="Write bio" size="sm" variant="secondary" onPress={() => setEditing(true)} />
              </Card>
            ) : null}
            <Standing userId={userId} />
            <AccountChecks userId={userId} onEdit={() => setEditing(true)} />
            <MedicalCard userId={userId} />
            <MyGuideCard profile={profile} />
            {profile.is_staff ? <StaffCard /> : null}
            <ReviewsAbout userId={userId} />
            <Hosted userId={userId} />
            <T v="small" tone="text3">
              Signed in as {email}
            </T>
          </View>
        )}
        {ready && !editing ? <AppearanceRow /> : null}
      </Page>
    </View>
  );
}

/** Light, dark or the phone's own setting. Saved on this device, so it works signed out too. */
function AppearanceRow() {
  const { appearance, setAppearance } = useAppearance();
  return (
    <View style={{ marginTop: space[8], flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: space[3] }}>
      <T v="strong">Appearance</T>
      {/* Segments share the width equally, so the control needs a width of its own. */}
      <View style={{ width: 260, maxWidth: '100%' }}>
        <Segmented<Appearance>
          options={[
            { value: 'system', label: 'System' },
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
          ]}
          value={appearance}
          onChange={setAppearance}
        />
      </View>
    </View>
  );
}

function AvatarEditor({ profile }: { profile: Profile }) {
  const t = useTheme();
  const update = useUpdateProfile(profile.id);
  const [busy, setBusy] = useState(false);

  async function change() {
    const img = await pickSquareImage();
    if (!img) return;
    setBusy(true);
    try {
      const url = await uploadImage('avatars', profile.id, img.uri, img.mime);
      await update.mutateAsync({ avatar_url: url });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Tap accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={change} disabled={busy}>
      <View style={{ opacity: busy ? 0.5 : 1 }}>
        <Avatar person={profile} size={88} />
      </View>
      <View
        style={{
          position: 'absolute',
          right: -2,
          bottom: -2,
          width: 28,
          height: 28,
          borderRadius: 14,
          backgroundColor: t.card,
          borderWidth: 1,
          borderColor: t.borderStrong,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <Camera size={14} color={t.text} />
      </View>
    </Tap>
  );
}

/** What someone needs before they can ask to join, and the optional Verified badge. */
function AccountChecks({ userId, onEdit }: { userId: string; onEdit: () => void }) {
  const { verified } = useAuth();
  const mine = useMyPrivate(userId);
  if (mine.isLoading) return null;
  const needsContact = !hasEmergencyContact(mine.data);
  if (verified && !needsContact) return null;
  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <T v="h3">{needsContact ? 'Before you join a trek' : 'Get a Verified badge'}</T>
      {needsContact ? (
        <T v="small" tone="text2">
          Add an emergency contact: someone at home we can reach if something goes wrong. Only you and our team can see it.
        </T>
      ) : null}
      {!verified ? (
        <T v="small" tone="text2">
          Optional: our team checks your ID so hosts see a Verified badge.
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        {needsContact ? <Button label="Add emergency contact" size="sm" variant="secondary" onPress={onEdit} /> : null}
        {!verified ? <Button label="Get verified" size="sm" variant="secondary" onPress={() => router.push('/verify')} /> : null}
      </View>
    </Card>
  );
}

function EditProfile({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const mine = useMyPrivate(profile.id);
  if (mine.isLoading) return <Loading />;
  return <EditProfileForm profile={profile} mine={mine.data ?? null} onDone={onDone} />;
}

function EditProfileForm({ profile, mine, onDone }: { profile: Profile; mine: ProfilePrivate | null; onDone: () => void }) {
  const t = useTheme();
  const update = useUpdateProfile(profile.id);
  const updatePrivate = useUpdatePrivate(profile.id);
  const [name, setName] = useState(profile.name);
  const [country, setCountry] = useState(profile.country);
  const [experience, setExperience] = useState<ExperienceAnswers>({
    treks: profile.multiday_treks,
    altitude: profile.max_altitude_m == null ? '' : String(profile.max_altitude_m),
    fitness: profile.fitness,
  });
  const [bio, setBio] = useState(profile.bio);
  const [gender, setGender] = useState<Gender | null>(mine?.gender ?? null);
  const [local, setLocal] = useState<boolean | null>(mine?.is_local ?? null);
  const [contact, setContact] = useState(emptyContact(mine));
  const [emails, setEmails] = useState(mine?.email_updates ?? true);
  const [error, setError] = useState<string | null>(null);
  const busy = update.isPending || updatePrivate.isPending;

  async function save() {
    if (name.trim().length < 2) return setError('Add the name you go by.');
    if (!country) return setError('Pick your country from the list.');
    const altitude = parseAltitude(experience.altitude);
    if (altitude === 'bad') return setError('Highest altitude should be in metres, up to 8,849.');
    const problem = contactProblem(contact);
    if (problem) return setError(problem);
    setError(null);
    try {
      await updatePrivate.mutateAsync({ gender, is_local: local, email_updates: emails, ...contact });
      await update.mutateAsync({
        name: name.trim(),
        country,
        bio: bio.trim(),
        multiday_treks: experience.treks,
        max_altitude_m: altitude,
        fitness: experience.fitness,
      });
      onDone();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <View style={{ gap: space[4] }}>
      <T v="h1" accessibilityRole="header">
        Edit profile
      </T>
      <Field label="Name">
        <Input accessibilityLabel="Name" value={name} onChangeText={setName} maxLength={60} autoComplete="name" />
      </Field>
      <Field label="Where are you from?">
        <CountryPicker value={country} onChange={setCountry} />
      </Field>
      <Field label="Bio" hint={`${bio.length} of 400`}>
        <Input
          multiline
          accessibilityLabel="Bio"
          placeholder="Your pace, past treks, what kind of group you like."
          value={bio}
          onChangeText={setBio}
          maxLength={400}
        />
      </Field>
      <SectionTitle>Trekking experience</SectionTitle>
      <ExperienceFields value={experience} onChange={setExperience} />
      <SectionTitle sub="Only you and our team can see these.">Private details</SectionTitle>
      <GenderField value={gender} onChange={setGender} />
      <LocalField value={local} onChange={setLocal} />
      <SectionTitle sub="Someone at home we can reach if something goes wrong. Needed before you ask to join a trek.">
        Emergency contact
      </SectionTitle>
      <EmergencyContactFields value={contact} onChange={setContact} />
      <SectionTitle>Emails</SectionTitle>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <T v="strong">Email me about my treks</T>
          <T v="small" tone="text2">
            Join requests, approvals, changes and reminders.
          </T>
        </View>
        <Switch
          accessibilityLabel="Email me about my treks"
          value={emails}
          onValueChange={setEmails}
          trackColor={{ true: t.text, false: t.borderStrong }}
          thumbColor={t.thumb}
          {...web({ activeThumbColor: t.thumbOn })}
        />
      </View>
      <ErrorNote message={error} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Save" onPress={save} loading={busy} />
        <Button label="Cancel" variant="secondary" onPress={onDone} />
      </View>
    </View>
  );
}

export function Hosted({ userId }: { userId: string }) {
  const hosted = useHostedEvents(userId);
  const open = (hosted.data ?? []).filter((t) => t.status === 'open').reverse();
  if (open.length === 0) return null;
  return (
    <View>
      <SectionTitle>Treks hosted</SectionTitle>
      <EventGrid events={open} max={2} />
    </View>
  );
}

import { Camera } from '@/components/Icon';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { CountryPicker } from '@/components/CountryPicker';
import { ProfileHeader } from '@/components/ProfileHeader';
import { SignedOut } from '@/components/SignedOut';
import { EventGrid } from '@/components/EventGrid';
import { MyGuideCard, StaffCard } from '@/components/GuideProfile';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Avatar, Button, Card, ErrorNote, Field, Input, Loading, SectionTitle, Segmented, T } from '@/components/ui';
import { uploadImage, useHostedEvents, useUpdateProfile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { EXPERIENCE } from '@/lib/catalog';
import { pickSquareImage } from '@/lib/pick';
import type { Experience, Profile } from '@/lib/types';
import { space, useTheme } from '@/theme';

export default function MyProfile() {
  const { userId, profile, email, ready, signOut } = useAuth();
  const [editing, setEditing] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <TopBar />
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
            <MyGuideCard profile={profile} />
            {profile.is_staff ? <StaffCard /> : null}
            <Hosted userId={userId} />
            <T v="small" tone="text3">
              Signed in as {email}
            </T>
          </View>
        )}
      </Page>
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
    <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={change} disabled={busy}>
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
    </Pressable>
  );
}

function EditProfile({ profile, onDone }: { profile: Profile; onDone: () => void }) {
  const update = useUpdateProfile(profile.id);
  const [name, setName] = useState(profile.name);
  const [country, setCountry] = useState(profile.country);
  const [experience, setExperience] = useState<Experience>(profile.experience);
  const [bio, setBio] = useState(profile.bio);
  const [error, setError] = useState<string | null>(null);

  function save() {
    if (name.trim().length < 2) return setError('Add the name you go by.');
    if (!country) return setError('Pick your country from the list.');
    setError(null);
    update.mutate(
      { name: name.trim(), country, experience, bio: bio.trim() },
      { onSuccess: onDone, onError: (e) => setError(e.message) },
    );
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
      <Field label="Trekking experience">
        <Segmented
          value={experience}
          onChange={setExperience}
          options={(Object.keys(EXPERIENCE) as Experience[]).map((k) => ({ value: k, label: EXPERIENCE[k] }))}
        />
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
      <ErrorNote message={error} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Save" onPress={save} loading={update.isPending} />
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

import { Link, router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { EventGrid } from '@/components/EventGrid';
import { LicenceBadge, OfferCard } from '@/components/GuideSection';
import { PhoneField, phoneOk } from '@/components/PhoneField';
import { Button, Card, Chip, ErrorNote, Field, Input, SectionTitle, Segmented, T } from '@/components/ui';
import { useGuideAssignments, useMyGuide, useMyGuideOffers, useRegisterGuide, useSetGuideListing } from '@/lib/api';
import { REGIONS } from '@/lib/catalog';
import { rangeLabel } from '@/lib/format';
import type { Guide, Profile, Region } from '@/lib/types';
import { space } from '@/theme';

type Gender = NonNullable<Guide['gender']> | 'unsaid';

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'woman', label: 'Woman' },
  { value: 'man', label: 'Man' },
  { value: 'other', label: 'Other' },
  { value: 'unsaid', label: 'Rather not say' },
];

/** "I'm a guide" on your own profile: add a licence, then see invites, offers and treks you guide. */
export function MyGuideCard({ profile, startOpen = false }: { profile: Profile; startOpen?: boolean }) {
  const guide = useMyGuide(profile.id);
  if (guide.isLoading) return null;
  return guide.data ? <GuideHome guide={guide.data} /> : <RegisterGuide profile={profile} startOpen={startOpen} />;
}

function RegisterGuide({ profile, startOpen }: { profile: Profile; startOpen: boolean }) {
  const register = useRegisterGuide();
  const [open, setOpen] = useState(startOpen);
  const [licence, setLicence] = useState('');
  const [name, setName] = useState(profile.name);
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<Gender>('unsaid');

  if (!open) {
    return (
      <Card style={{ padding: space[5], gap: space[3] }}>
        <T v="h3">Are you a licensed guide?</T>
        <T v="small" tone="text2">
          Add your licence and we will check it. Then you can offer to guide treks, and hosts can invite you.
        </T>
        <Button label="I'm a guide" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => setOpen(true)} />
      </Card>
    );
  }

  return (
    <Card style={{ padding: space[5], gap: space[4] }}>
      <T v="h3">Your guide licence</T>
      <T v="small" tone="text2">
        Add your licence and we will check it. Then you can offer to guide treks, and Hosts can invite you.
      </T>
      <Field label="Licence number">
        <Input accessibilityLabel="Licence number" value={licence} onChangeText={setLicence} autoCapitalize="characters" maxLength={40} />
      </Field>
      <Field label="Name on the licence">
        <Input accessibilityLabel="Name on the licence" value={name} onChangeText={setName} maxLength={80} />
      </Field>
      <Field label="Phone" hint="Needed. Only our team, your companies and Hosts of treks you guide see it.">
        <PhoneField accessibilityLabel="Phone" value={phone} onChange={setPhone} defaultCountry={profile.country ?? 'NP'} />
      </Field>
      {phone.trim() && !phoneOk(phone) ? (
        <T v="small" tone="red">That phone number does not look right. Check the country code and the number.</T>
      ) : null}
      <Field label="Gender" hint="Shown on treks you guide. Some groups ask for a female guide.">
        <Segmented value={gender} onChange={setGender} options={GENDERS} />
      </Field>
      <ErrorNote message={register.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Send for checking"
          size="sm"
          disabled={licence.trim().length < 3 || name.trim().length < 2 || !phoneOk(phone)}
          loading={register.isPending}
          onPress={() =>
            register.mutate({ licence, name: name.trim(), phone: phone.trim(), gender: gender === 'unsaid' ? null : gender })
          }
        />
        {startOpen ? null : <Button label="Cancel" size="sm" variant="ghost" onPress={() => setOpen(false)} />}
      </View>
    </Card>
  );
}

function GuideHome({ guide }: { guide: Guide }) {
  const offers = useMyGuideOffers(guide.id);
  const guiding = useGuideAssignments(guide.id);
  const invites = (offers.data ?? []).filter((o) => o.direction === 'invite');
  const sent = (offers.data ?? []).filter((o) => o.direction === 'offer');

  return (
    <View style={{ gap: space[6] }}>
      <Card style={{ padding: space[5], gap: space[2] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
          <T v="h3">You are a guide</T>
          <LicenceBadge guide={guide} />
        </View>
        <T v="small" tone="text2">
          {guide.licence_status === 'verified'
            ? `Licence ${guide.licence_number}. Hosts can invite you, and you can offer to guide treks that are looking for a guide.`
            : guide.licence_status === 'pending'
              ? `Licence ${guide.licence_number}. We are checking it. You can already offer to guide; hosts will see it is being checked.`
              : `We could not confirm licence ${guide.licence_number}. Contact us if you think this is a mistake.`}
        </T>
        <Button
          label="Find treks looking for a guide"
          size="sm"
          variant="secondary"
          style={{ alignSelf: 'flex-start', marginTop: space[2] }}
          onPress={() => router.push('/')}
        />
      </Card>
      {guide.licence_status === 'verified' && !guide.suspended_at ? <DirectoryListing guide={guide} /> : null}
      {invites.length > 0 ? (
        <View style={{ gap: space[3] }}>
          <SectionTitle>Invites to guide</SectionTitle>
          {invites.map((o) => (
            <OfferCard key={o.id} offer={o} answer hideGuide title={<EventLine offer={o} />} />
          ))}
        </View>
      ) : null}
      {sent.length > 0 ? (
        <View style={{ gap: space[3] }}>
          <SectionTitle>Offers you made</SectionTitle>
          {sent.map((o) => (
            <OfferCard key={o.id} offer={o} withdraw hideGuide title={<EventLine offer={o} />} />
          ))}
        </View>
      ) : null}
      {(guiding.data ?? []).length > 0 ? (
        <View>
          <SectionTitle>Treks you are guiding</SectionTitle>
          <EventGrid events={guiding.data!} />
        </View>
      ) : null}
    </View>
  );
}

function EventLine({ offer }: { offer: { event?: { id: string; title: string; start_date: string; end_date: string } } }) {
  if (!offer.event) return null;
  return (
    <Link href={`/t/${offer.event.id}`}>
      <View>
        <T v="strong" style={{ textDecorationLine: 'underline' }}>
          {offer.event.title}
        </T>
        <T v="small" tone="text2">
          {rangeLabel(offer.event.start_date, offer.event.end_date)}
        </T>
      </View>
    </Link>
  );
}

/** Entry point to the staff tools. Only rendered for staff. */
export function StaffCard() {
  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <T v="h3">Staff</T>
      <T v="small" tone="text2">
        Reports, guide licences, citizenship cards, appeals, strikes and bans, medical info releases and the log.
      </T>
      <Button label="Open the staff area" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/staff')} />
    </Card>
  );
}

/** The Guide's own entry in the public Guide directory: off until they turn it on. */
function DirectoryListing({ guide }: { guide: Guide }) {
  const save = useSetGuideListing();
  const [editing, setEditing] = useState(false);
  const [regions, setRegions] = useState<Region[]>(guide.regions);
  const [languages, setLanguages] = useState(guide.languages.join(', '));
  const [about, setAbout] = useState(guide.about);

  const values = (listed: boolean) => ({
    listed,
    regions,
    languages: languages.split(',').map((l) => l.trim()).filter(Boolean),
    about,
  });

  if (!editing) {
    return (
      <Card style={{ padding: space[5], gap: space[2] }}>
        <T v="h3">{guide.listed ? 'You are in the Guide directory' : 'Be found in the Guide directory'}</T>
        <T v="small" tone="text2">
          {guide.listed
            ? 'Anyone can see your name, photo, regions, languages, completed treks and reviews. Hosts can invite you to their treks from there.'
            : 'A public list of licensed guides. Hosts looking for a guide can invite you from it. It is off until you turn it on.'}
        </T>
        <View style={{ flexDirection: 'row', gap: space[2], marginTop: space[2], flexWrap: 'wrap' }}>
          <Button label={guide.listed ? 'Edit my listing' : 'Set up my listing'} size="sm" variant="secondary" onPress={() => setEditing(true)} />
          {guide.listed ? (
            <>
              <Button label="See the directory" size="sm" variant="ghost" onPress={() => router.push('/guides')} />
              <Button label="Take me off" size="sm" variant="ghost" loading={save.isPending} onPress={() => save.mutate(values(false))} />
            </>
          ) : null}
        </View>
        <ErrorNote message={save.error?.message} />
      </Card>
    );
  }

  return (
    <Card style={{ padding: space[5], gap: space[4] }}>
      <T v="h3">Your directory listing</T>
      <Field label="Regions you guide in">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {REGIONS.map((r) => {
            const on = regions.includes(r.id);
            return (
              <Chip
                key={r.id}
                label={r.short}
                selected={on}
                onPress={() => setRegions((cur) => (on ? cur.filter((x) => x !== r.id) : [...cur, r.id]))}
              />
            );
          })}
        </View>
      </Field>
      <Field label="Languages you speak">
        <Input autoComplete="off" placeholder="Nepali, English" value={languages} onChangeText={setLanguages} maxLength={200} />
      </Field>
      <Field label="About you">
        <Input
          autoComplete="off"
          multiline
          placeholder="How long you have guided, what you like to walk, what groups say about you."
          value={about}
          onChangeText={setAbout}
          maxLength={500}
          style={{ minHeight: 100 }}
        />
      </Field>
      <ErrorNote message={save.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label={guide.listed ? 'Save' : 'List me'} loading={save.isPending} onPress={() => save.mutate(values(true), { onSuccess: () => setEditing(false) })} />
        <Button label="Cancel" variant="ghost" onPress={() => setEditing(false)} />
      </View>
    </Card>
  );
}

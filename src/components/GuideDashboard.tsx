import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Calendar } from '@/components/Calendar';
import { Badge, Button, Card, Chip, ErrorNote, Field, Input, Loading, NumberInput, SectionTitle, T } from '@/components/ui';
import {
  useAddGuideFreeDates,
  useGuideDirectory,
  useGuideFreeDates,
  useGuideMatches,
  useMyGuideOffers,
  useOfferFromDashboard,
  useRemoveGuideFreeDates,
  useSetGuideListing,
  useSetGuidePortfolio,
} from '@/lib/api';
import { REGIONS, ROUTES, region as regionOf } from '@/lib/catalog';
import { MAX_DAY_FEE, MAX_TREK_FEE, feeProblem, rangeLabel, tripDays } from '@/lib/format';
import type { Event, Guide, Region } from '@/lib/types';
import { space } from '@/theme';

/** Open treks asking for a guide that fit the Guide, with a one-tap offer. */
export function TreksForMe({ guide }: { guide: Guide }) {
  const matches = useGuideMatches(guide.id);
  const free = useGuideFreeDates(guide.id);
  const offers = useMyGuideOffers(guide.id);
  const offered = new Set((offers.data ?? []).map((o) => o.event_id));
  const noDates = !free.isLoading && !(free.data ?? []).length;

  return (
    <View style={{ gap: space[3] }}>
      <SectionTitle sub="Open treks asking for a guide, in your regions and up to your highest altitude. Routes you know come first.">
        Treks for me
      </SectionTitle>
      {noDates ? (
        <T v="small" tone="text2">
          Add your free dates below to see the best matches. Until then you see every trek that fits, nearest first.
        </T>
      ) : null}
      {matches.isLoading ? (
        <Loading />
      ) : matches.error ? (
        <ErrorNote message={`Could not load treks. ${matches.error.message}`} />
      ) : !(matches.data ?? []).length ? (
        <T tone="text2">No open treks fit you right now. We will let you know when one does.</T>
      ) : (
        (matches.data ?? []).map((m) => (
          <MatchCard key={m.event.id} event={m.event} knownRoute={m.knownRoute} guide={guide} offered={offered.has(m.event.id)} />
        ))
      )}
    </View>
  );
}

function MatchCard({ event: e, knownRoute, guide, offered }: { event: Event; knownRoute: boolean; guide: Guide; offered: boolean }) {
  const offer = useOfferFromDashboard();
  const days = tripDays(e.start_date, e.end_date);
  const [rate, setRate] = useState('');
  const [open, setOpen] = useState(false);
  const rateIssue = open ? feeProblem(rate, MAX_TREK_FEE) : null;
  // A suggestion from the usual daily fee, filled in when the form opens; the guide can change it.
  const start = () => {
    setRate(guide.day_rate_usd ? String(guide.day_rate_usd * days) : '');
    setOpen(true);
  };

  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' }}>
        <Link href={`/t/${e.id}`}>
          <T v="h3" style={{ textDecorationLine: 'underline' }}>{e.title}</T>
        </Link>
        {knownRoute ? <Badge label="A route you know" tone="green" /> : null}
        {e.female_guide_only ? <Badge label="Asks for a woman guide" tone="blue" /> : null}
      </View>
      <T tone="text2">
        {rangeLabel(e.start_date, e.end_date)} · {days} day{days === 1 ? '' : 's'} · {regionOf(e.region).name}
        {e.max_altitude_m ? ` · up to ${e.max_altitude_m.toLocaleString()} m` : ''}
      </T>
      {offered ? (
        <T v="small" tone="green">You offered to guide this trek. The Host decides.</T>
      ) : !open ? (
        <Button label="Offer to guide" size="sm" style={{ alignSelf: 'flex-start' }} onPress={start} />
      ) : (
        <View style={{ gap: space[3] }}>
          <View style={{ maxWidth: 260 }}>
            <Field
              label="Your fee for the whole trek, US$"
              hint={guide.day_rate_usd ? `Your usual $${guide.day_rate_usd} a day × ${days} days. Change it if you like.` : 'Optional. The group pays you directly.'}>
              <NumberInput accessibilityLabel="Fee for the whole trek" value={rate} onChangeText={setRate} maxLength={5} />
            </Field>
          </View>
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button
              label="Send offer"
              size="sm"
              loading={offer.isPending}
              disabled={!!rateIssue}
              onPress={() => offer.mutate({ eventId: e.id, rate: rate ? parseInt(rate, 10) : null })}
            />
            <Button label="Not now" size="sm" variant="ghost" onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
      <ErrorNote message={rateIssue ?? offer.error?.message} />
    </Card>
  );
}

/** The date ranges the Guide is free. Only they see them; Hosts only learn "free on my dates". */
export function FreeDates({ guide }: { guide: Guide }) {
  const free = useGuideFreeDates(guide.id);
  const add = useAddGuideFreeDates();
  const remove = useRemoveGuideFreeDates();
  const [adding, setAdding] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);

  return (
    <View style={{ gap: space[3] }}>
      <SectionTitle sub="Only you see these. Hosts only see whether you're free on their trek's dates. Treks you're guiding block their days.">
        When I'm free
      </SectionTitle>
      {(free.data ?? []).map((f) => (
        <View key={f.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
          <T style={{ flex: 1 }}>{rangeLabel(f.start_date, f.end_date)}</T>
          <Button label="Remove" size="sm" variant="ghost" loading={remove.isPending} onPress={() => remove.mutate(f.id)} />
        </View>
      ))}
      {!free.isLoading && !(free.data ?? []).length && !adding ? <T tone="text2">No free dates yet.</T> : null}
      {adding ? (
        <Card style={{ padding: space[4], gap: space[3] }}>
          <T v="small" tone="text2">Tap your first free day, then your last.</T>
          <Calendar start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e); }} />
          {start && end ? <T v="strong">{rangeLabel(start, end)}</T> : null}
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button
              label="Add these dates"
              size="sm"
              disabled={!start || !end}
              loading={add.isPending}
              onPress={() => start && end && add.mutate({ start, end }, { onSuccess: () => { setAdding(false); setStart(null); setEnd(null); } })}
            />
            <Button label="Cancel" size="sm" variant="ghost" onPress={() => setAdding(false)} />
          </View>
        </Card>
      ) : (
        <Button label="Add free dates" size="sm" variant="secondary" style={{ alignSelf: 'flex-start' }} onPress={() => setAdding(true)} />
      )}
      <ErrorNote message={add.error?.message ?? remove.error?.message} />
    </View>
  );
}

/** What Hosts see about the Guide, and the directory listing on or off. */
export function Portfolio({ guide }: { guide: Guide }) {
  const savePortfolio = useSetGuidePortfolio();
  const saveListing = useSetGuideListing();
  const [editing, setEditing] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [regions, setRegions] = useState<Region[]>(guide.regions);
  const [routes, setRoutes] = useState<string[]>(guide.routes);
  const [languages, setLanguages] = useState(guide.languages.join(', '));
  const [about, setAbout] = useState(guide.about);
  const [altitude, setAltitude] = useState(guide.max_altitude_m ? String(guide.max_altitude_m) : '');
  const [years, setYears] = useState(guide.years_guiding != null ? String(guide.years_guiding) : '');
  const [certificates, setCertificates] = useState(guide.certificates.join(', '));
  const [rate, setRate] = useState(guide.day_rate_usd ? String(guide.day_rate_usd) : '');
  const canList = guide.licence_status === 'verified' && !guide.suspended_at;
  const pending = savePortfolio.isPending || saveListing.isPending;
  const num = (v: string) => (v.trim() ? parseInt(v, 10) : null);

  /** The listing and the portfolio save one after the other, so check the numbers first: otherwise only half is saved. */
  function numbersProblem(): string | null {
    const m = num(altitude);
    const y = num(years);
    const fee = num(rate);
    if (m != null && (m < 1000 || m > 8849)) return 'Give your highest altitude in metres, between 1000 and 8849.';
    if (y != null && y > 60) return 'Years guiding should be between 0 and 60.';
    if (fee === 0) return 'Give your daily fee in US dollars, or leave it empty.';
    return feeProblem(rate, MAX_DAY_FEE);
  }

  async function save(listed: boolean) {
    const problem = numbersProblem();
    setIssue(problem);
    if (problem) return;
    await saveListing.mutateAsync({
      listed,
      regions,
      languages: languages.split(',').map((l) => l.trim()).filter(Boolean),
      about,
    });
    await savePortfolio.mutateAsync({
      routes,
      max_altitude_m: num(altitude),
      years_guiding: num(years),
      certificates: certificates.split(',').map((c) => c.trim()).filter(Boolean),
      day_rate_usd: num(rate),
    });
    setEditing(false);
  }

  if (!editing) {
    const known = ROUTES.filter((r) => guide.routes.includes(r.key)).map((r) => r.name);
    return (
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="What Hosts see about you in the Guide directory. It also decides which treks fit you.">Your portfolio</SectionTitle>
        <Card style={{ padding: space[5], gap: space[2] }}>
          <Line label="Regions" value={guide.regions.length ? guide.regions.map((r) => regionOf(r).short).join(', ') : 'Not set: every region'} />
          <Line label="Routes you know" value={known.length ? known.join(', ') : 'Not set'} />
          <Line label="Highest altitude guided" value={guide.max_altitude_m ? `${guide.max_altitude_m.toLocaleString()} m` : 'Not set'} />
          <Line label="Years guiding" value={guide.years_guiding != null ? String(guide.years_guiding) : 'Not set'} />
          <Line label="Languages" value={guide.languages.length ? guide.languages.join(', ') : 'Not set'} />
          <Line label="Certificates (self-declared)" value={guide.certificates.length ? guide.certificates.join(', ') : 'None listed'} />
          <Line label="Usual fee" value={guide.day_rate_usd ? `$${guide.day_rate_usd} a day` : 'Not shown'} />
          {guide.about ? <T style={{ marginTop: space[2] }}>{guide.about}</T> : null}
          <T v="small" tone="text2" style={{ marginTop: space[2] }}>
            {guide.listed
              ? 'You are in the Guide directory. Hosts can find you and invite you to their treks.'
              : canList
                ? 'You are not in the Guide directory. Turn it on so Hosts can find you.'
                : 'You can be listed in the Guide directory once our team has checked your licence.'}
          </T>
          <View style={{ flexDirection: 'row', gap: space[2], marginTop: space[2], flexWrap: 'wrap' }}>
            <Button label="Edit portfolio" size="sm" variant="secondary" onPress={() => setEditing(true)} />
            {canList ? (
              <Button
                label={guide.listed ? 'Take me off the directory' : 'List me in the directory'}
                size="sm"
                variant="ghost"
                loading={saveListing.isPending}
                onPress={() => saveListing.mutate({ listed: !guide.listed, regions: guide.regions, languages: guide.languages, about: guide.about })}
              />
            ) : null}
          </View>
          <ErrorNote message={saveListing.error?.message} />
        </Card>
      </View>
    );
  }

  return (
    <Card style={{ padding: space[5], gap: space[4] }}>
      <T v="h3">Your portfolio</T>
      <Field label="Regions you guide in" hint="Leave all off to see treks in every region.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {REGIONS.map((r) => {
            const on = regions.includes(r.id);
            return <Chip key={r.id} label={r.short} selected={on} onPress={() => setRegions((cur) => (on ? cur.filter((x) => x !== r.id) : [...cur, r.id]))} />;
          })}
        </View>
      </Field>
      <Field label="Routes you know well" hint="Treks on these routes come first in Treks for me.">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
          {ROUTES.map((r) => {
            const on = routes.includes(r.key);
            return <Chip key={r.key} label={r.name} selected={on} onPress={() => setRoutes((cur) => (on ? cur.filter((x) => x !== r.key) : [...cur, r.key]))} />;
          })}
        </View>
      </Field>
      <View style={{ flexDirection: 'row', gap: space[3], flexWrap: 'wrap' }}>
        <View style={{ width: 200 }}>
          <Field label="Highest altitude guided, m" hint="Treks higher than this don't show.">
            <NumberInput accessibilityLabel="Highest altitude guided in metres" value={altitude} onChangeText={setAltitude} maxLength={4} placeholder="5364" />
          </Field>
        </View>
        <View style={{ width: 140 }}>
          <Field label="Years guiding">
            <NumberInput accessibilityLabel="Years guiding" value={years} onChangeText={setYears} maxLength={2} />
          </Field>
        </View>
        <View style={{ width: 180 }}>
          <Field label="Usual fee, US$ a day" hint="Optional. Shown to Hosts.">
            <NumberInput accessibilityLabel="Usual fee per day" value={rate} onChangeText={setRate} maxLength={4} />
          </Field>
        </View>
      </View>
      <Field label="Languages you speak">
        <Input accessibilityLabel="Languages" autoComplete="off" placeholder="Nepali, English" value={languages} onChangeText={setLanguages} maxLength={200} />
      </Field>
      <Field label="Certificates" hint='Separate with commas. Shown as "self-declared": we check only your licence.'>
        <Input accessibilityLabel="Certificates" autoComplete="off" placeholder="Wilderness first aid, high-altitude rescue" value={certificates} onChangeText={setCertificates} maxLength={400} />
      </Field>
      <Field label="About you">
        <Input
          accessibilityLabel="About you"
          autoComplete="off"
          multiline
          placeholder="How long you have guided, what you like to walk, what groups say about you."
          value={about}
          onChangeText={setAbout}
          maxLength={500}
          style={{ minHeight: 100 }}
        />
      </Field>
      <ErrorNote message={issue ?? saveListing.error?.message ?? savePortfolio.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Save" loading={pending} onPress={() => save(guide.listed).catch(() => {})} />
        <Button label="Cancel" variant="ghost" onPress={() => setEditing(false)} />
      </View>
    </Card>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
      <T v="small" tone="text2" style={{ minWidth: 190 }}>{label}</T>
      <T v="small" style={{ flex: 1, minWidth: 160 }}>{value}</T>
    </View>
  );
}

/** On a listed Guide's public profile: their licence and portfolio. Nothing for anyone else. */
export function PublicGuideCard({ profileId }: { profileId: string }) {
  const directory = useGuideDirectory();
  const g = (directory.data ?? []).find((d) => d.profile_id === profileId);
  if (!g) return null;
  const known = ROUTES.filter((r) => g.routes.includes(r.key)).map((r) => r.name);
  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' }}>
        <T v="h3">Licensed guide</T>
        <Badge label="Licence checked" tone="green" />
      </View>
      <Line label="Regions" value={g.regions.length ? g.regions.map((r) => regionOf(r).short).join(', ') : 'All of Nepal'} />
      {known.length ? <Line label="Routes they know" value={known.join(', ')} /> : null}
      {g.max_altitude_m ? <Line label="Highest altitude guided" value={`${g.max_altitude_m.toLocaleString()} m`} /> : null}
      {g.years_guiding != null ? <Line label="Years guiding" value={String(g.years_guiding)} /> : null}
      {g.languages.length ? <Line label="Languages" value={g.languages.join(', ')} /> : null}
      {g.certificates.length ? <Line label="Certificates (self-declared)" value={g.certificates.join(', ')} /> : null}
      {g.day_rate_usd ? <Line label="Usual fee" value={`$${g.day_rate_usd} a day`} /> : null}
      <Line label="Treks completed" value={String(g.completed)} />
    </Card>
  );
}

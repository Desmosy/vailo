import { router } from 'expo-router';
import { CalendarDays, ImagePlus, Minus, Plus } from '@/components/Icon';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { Calendar } from '@/components/Calendar';
import { Image } from 'expo-image';

import { VerifyNote } from '@/components/AboutYou';
import { LIBRARY } from '@/components/Cover';
import { Poster } from '@/components/Poster';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { Button, Card, Chip, Divider, ErrorNote, Input, Loading, Segmented, Stepper, T } from '@/components/ui';
import { uploadImage, useCreateEvent, useMyPrivate } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { DIFFICULTY, GUIDE_CHOICE, MIN_LEVEL, REGIONS, ROUTES, region as regionOf } from '@/lib/catalog';
import { addDays, durationLabel, rangeLabel } from '@/lib/format';
import { pickSquareImage } from '@/lib/pick';
import type { Difficulty, Experience, Region } from '@/lib/types';
import { font, space, useTheme, useWide, web } from '@/theme';

type GuideChoice = keyof typeof GUIDE_CHOICE;

const GUIDE_SHORT: Record<GuideChoice, string> = {
  open: 'Keep a place',
  none: 'No guide',
};

export default function Create() {
  const t = useTheme();
  const wide = useWide();
  const { userId, needsProfile, ready, verified } = useAuth();
  const create = useCreateEvent();
  const mine = useMyPrivate(userId);
  const isWoman = mine.data?.gender === 'woman';

  const [title, setTitle] = useState('');
  const [region, setRegion] = useState<Region>('annapurna');
  const [startPoint, setStartPoint] = useState('');
  const [start, setStart] = useState<string | null>(null);
  const [end, setEnd] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [flexible, setFlexible] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>('moderate');
  const [altitude, setAltitude] = useState('');
  const [budget, setBudget] = useState('');
  const [capacity, setCapacity] = useState(6);
  const [guide, setGuide] = useState<GuideChoice>('open');
  const [minLevel, setMinLevel] = useState<Experience>('new');
  const [womenOnly, setWomenOnly] = useState(false);
  const [femaleGuide, setFemaleGuide] = useState(false);
  const [description, setDescription] = useState('');
  const [seed] = useState(() => Math.floor(Math.random() * 100000));
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [routeKey, setRouteKey] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [titleHeight, setTitleHeight] = useState(0);

  useEffect(() => {
    if (ready && (!userId || needsProfile)) router.replace('/sign-in');
  }, [ready, userId, needsProfile]);

  if (!userId) return <Loading />;

  function applyRoute(r: (typeof ROUTES)[number]) {
    setTitle((cur) => cur || r.name);
    setRouteKey(r.key);
    setRegion(r.region);
    setStartPoint(r.start_point);
    setDifficulty(r.difficulty);
    setAltitude(String(r.max_altitude_m));
    if (start) setEnd(addDays(start, r.days - 1));
  }

  async function addPhoto() {
    setError(null);
    const img = await pickSquareImage();
    if (!img) return;
    setUploading(true);
    try {
      setCoverUrl(await uploadImage('covers', userId!, img.uri, img.mime));
    } catch (e) {
      setError(`Could not upload the photo. ${(e as Error).message}`);
    } finally {
      setUploading(false);
    }
  }

  function submit() {
    const alt = altitude ? Number(altitude) : null;
    const cost = budget ? Number(budget) : null;
    if (title.trim().length < 3) return setError('Give your trek a name.');
    if (!start || !end) {
      setCalendarOpen(true);
      return setError('Pick the dates.');
    }
    if (startPoint.trim().length < 2) return setError('Add where the trek starts.');
    if (guide !== 'none' && capacity < 3) return setError('With a guide, the group needs at least 3 places: you, the guide and one more.');
    if (alt != null && (!Number.isFinite(alt) || alt < 0 || alt > 8849)) return setError('Highest point should be in metres, up to 8,849.');
    if (cost != null && (!Number.isFinite(cost) || cost < 0 || cost > 20000)) return setError('Cost should be a number in US dollars.');
    setError(null);

    create.mutate(
      {
        host_id: userId!,
        title: title.trim(),
        region,
        start_point: startPoint.trim(),
        start_date: start,
        end_date: end,
        flexible_dates: flexible,
        difficulty,
        max_altitude_m: alt,
        capacity,
        // "Keep a place" holds one place in the group for the guide.
        guide_slot: guide,
        min_level: minLevel,
        women_only: isWoman && womenOnly,
        // Only meaningful while a place is held for a guide.
        female_guide_only: isWoman && womenOnly && guide !== 'none' && femaleGuide,
        budget_usd: cost,
        description: description.trim(),
        cover_url: shownUrl,
        cover_seed: seed,
        route_key: routeKey,
      },
      {
        onSuccess: (row) => router.replace(`/t/${row.id}`),
        onError: (e) => setError(e.message),
      },
    );
  }

  const shownUrl = coverUrl ?? (pick ? `art:${pick}` : null);
  // The region's own pictures first, then everything else.
  const library = [...LIBRARY.filter((p) => p.region === region), ...LIBRARY.filter((p) => p.region !== region)];

  const cover = (
    <View style={{ gap: space[4] }}>
      <Poster
        event={{ title, region, start_date: start, end_date: end, cover_seed: seed, cover_url: shownUrl, women_only: isWoman && womenOnly }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
        <T v="label">Pick the picture</T>
        <Button
          label={coverUrl ? 'Remove my photo' : 'Upload a photo'}
          size="sm"
          variant="secondary"
          icon={<ImagePlus size={15} color={t.text} />}
          onPress={coverUrl ? () => setCoverUrl(null) : addPhoto}
          loading={uploading}
        />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {library.slice(0, wide ? 12 : 8).map((p) => {
          const on = !coverUrl && pick === p.key;
          return (
            <Pressable
              key={p.key}
              accessibilityRole="button"
              accessibilityLabel={`Cover ${p.key}`}
              accessibilityState={{ selected: on }}
              onPress={() => {
                setCoverUrl(null);
                setPick(p.key);
              }}
              style={{ width: '23%', flexGrow: 1, borderRadius: 8, borderWidth: 2.5, borderColor: on ? t.text : 'transparent', padding: 2 }}>
              <Image source={p.source} style={{ width: '100%', aspectRatio: 1, borderRadius: 5 }} contentFit="cover" />
            </Pressable>
          );
        })}
      </View>
    </View>
  );

  const form = (
    <View style={{ gap: space[5] }}>
      <TextInput
        accessibilityLabel="Trek name"
        placeholder="Trek name"
        placeholderTextColor={t.text3}
        value={title}
        onChangeText={setTitle}
        maxLength={90}
        multiline
        rows={1}
        submitBehavior="blurAndSubmit"
        onContentSizeChange={(e) => setTitleHeight(e.nativeEvent.contentSize.height)}
        style={[
          wide ? font.display : font.h1,
          { color: t.text, padding: 0, height: Math.max(titleHeight, wide ? 58 : 43) },
          web({ outlineStyle: 'none', resize: 'none', overflow: 'hidden' }),
        ]}
      />

      <View style={{ gap: space[2] }}>
        <T v="eyebrow" tone="text3">
          Start from a well-known route
        </T>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -space[4], flexGrow: 0 }}
          contentContainerStyle={{ gap: space[2], paddingHorizontal: space[4] }}>
          {ROUTES.map((r) => (
            <Chip key={r.name} label={r.name} dot={regionOf(r.region).tint} onPress={() => applyRoute(r)} />
          ))}
        </ScrollView>
      </View>

      <Card>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pick dates"
          onPress={() => setCalendarOpen((v) => !v)}
          style={styles.line}>
          <CalendarDays size={20} color={t.text2} />
          <View style={{ flex: 1 }}>
            <T v={start ? 'strong' : 'body'} tone={start ? 'text' : 'text3'}>
              {start && end ? rangeLabel(start, end) : 'Set the dates'}
            </T>
            {start && end ? (
              <T v="small" tone="text2">
                {durationLabel(start, end)}
                {start === end ? '. Tap a later day to make it a multi-day trek.' : ''}
              </T>
            ) : null}
          </View>
          <T v="label" tone="text2">
            {calendarOpen ? 'Done' : start ? 'Change' : 'Pick'}
          </T>
        </Pressable>
        {calendarOpen ? (
          <View style={{ paddingHorizontal: space[4], paddingBottom: space[4], maxWidth: 360, alignSelf: 'center', width: '100%' }}>
            <Calendar
              start={start}
              end={end}
              onChange={(a, b) => {
                setStart(a);
                setEnd(b);
              }}
            />
          </View>
        ) : null}
        <Divider />
        <ToggleLine
          label="Dates can move a little"
          hint="Tell people you are open to shifting by a few days"
          value={flexible}
          onChange={setFlexible}
        />
      </Card>

      <Section title="Where">
        <View style={styles.wrap}>
          {REGIONS.map((r) => (
            <Chip key={r.id} label={r.short} dot={region === r.id ? undefined : r.tint} selected={region === r.id} onPress={() => setRegion(r.id)} />
          ))}
        </View>
        <Input
          accessibilityLabel="Starting point"
          placeholder="Starting point, for example Lukla or Thamel"
          value={startPoint}
          onChangeText={setStartPoint}
          maxLength={80}
        />
      </Section>

      <Section title="The walk">
        <Segmented
          value={difficulty}
          onChange={setDifficulty}
          options={(Object.keys(DIFFICULTY) as Difficulty[]).map((d) => ({ value: d, label: DIFFICULTY[d].label }))}
        />
        <T v="small" tone="text2">
          {DIFFICULTY[difficulty].hint}
        </T>
        <View style={{ flexDirection: 'row', gap: space[3] }}>
          <View style={{ flex: 1, gap: 6 }}>
            <T v="label">Highest point (m)</T>
            <Input
              accessibilityLabel="Highest point in metres"
              placeholder="4130"
              keyboardType="number-pad"
              value={altitude}
              onChangeText={(v) => setAltitude(v.replace(/\D/g, ''))}
              maxLength={4}
            />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <T v="label">Rough cost each (USD)</T>
            <Input
              accessibilityLabel="Rough cost per person in US dollars"
              placeholder="Optional"
              keyboardType="number-pad"
              value={budget}
              onChangeText={(v) => setBudget(v.replace(/\D/g, ''))}
              maxLength={5}
            />
          </View>
        </View>
      </Section>

      <Section title="The group">
        <View style={[styles.between, { minHeight: 40 }]}>
          <View>
            <T v="strong">Group size</T>
            <T v="small" tone="text2">
              {guide === 'none' ? 'Including you' : 'Including you and a guide'}
            </T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Stepper label="Fewer people" disabled={capacity <= (guide === 'none' ? 2 : 3)} onPress={() => setCapacity((c) => c - 1)}>
              <Minus size={16} color={t.text} />
            </Stepper>
            <T v="h2" style={{ minWidth: 30, textAlign: 'center' }}>
              {capacity}
            </T>
            <Stepper label="More people" disabled={capacity >= 30} onPress={() => setCapacity((c) => c + 1)}>
              <Plus size={16} color={t.text} />
            </Stepper>
          </View>
        </View>
        <View style={{ marginHorizontal: -space[4] }}>
          <Divider />
        </View>
        <T v="label">Guide</T>
        <Segmented
          value={guide}
          onChange={setGuide}
          options={(Object.keys(GUIDE_CHOICE) as GuideChoice[]).map((g) => ({ value: g, label: GUIDE_SHORT[g] }))}
        />
        <T v="small" tone="text2">
          {GUIDE_CHOICE[guide].detail}
        </T>
      </Section>

      <Section title="Who can join">
        <T v="label">Experience</T>
        <Segmented
          value={minLevel}
          onChange={setMinLevel}
          options={(Object.keys(MIN_LEVEL) as Experience[]).map((k) => ({ value: k, label: MIN_LEVEL[k].label }))}
        />
        <T v="small" tone="text2">
          {MIN_LEVEL[minLevel].detail}
        </T>
        {isWoman ? (
          <View style={{ marginHorizontal: -space[4] }}>
            <Divider />
            <ToggleLine
              label="Women only"
              hint="Only women can ask to join. You can send an invite link to a non-binary friend."
              value={womenOnly}
              onChange={setWomenOnly}
            />
            {womenOnly && guide !== 'none' ? (
              <ToggleLine
                label="Female guide only"
                hint="Only women guides can offer or be invited."
                value={femaleGuide}
                onChange={setFemaleGuide}
              />
            ) : null}
          </View>
        ) : mine.data && !mine.data.gender ? (
          <T v="small" tone="text3">
            Women can host women-only treks. Add your gender to your profile to see the option.
          </T>
        ) : null}
      </Section>

      <Input
        multiline
        accessibilityLabel="Description"
        placeholder="The plan day by day, your pace, what the cost covers, who you would like to walk with."
        value={description}
        onChangeText={setDescription}
        maxLength={4000}
        style={{ minHeight: 140 }}
      />

      <ErrorNote message={error} />
      {verified ? null : <VerifyNote what="host a trek" />}
      <Button label="Post trek" size="lg" onPress={submit} loading={create.isPending} disabled={uploading || !verified} full />
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Host a trek" />
      <Page maxWidth={1120} footer={false}>
        {wide ? (
          <View style={{ flexDirection: 'row', gap: 64, justifyContent: 'center' }}>
            <View style={{ flex: 1 }}>{form}</View>
            <View style={[{ width: 400, alignSelf: 'flex-start' }, web({ position: 'sticky', top: 24 })]}>{cover}</View>
          </View>
        ) : (
          <View style={{ gap: space[5] }}>
            {cover}
            {form}
          </View>
        )}
      </Page>
    </View>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <View style={{ padding: space[5], gap: space[3] }}>
        <T v="h2">{title}</T>
        {children}
      </View>
    </Card>
  );
}

function ToggleLine({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.line, styles.between]}>
      <View style={{ flex: 1 }}>
        <T v="strong">{label}</T>
        <T v="small" tone="text2">
          {hint}
        </T>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: t.text, false: t.borderStrong }}
        thumbColor="#FFFCF5"
        {...web({ activeThumbColor: '#FFFCF5' })}
      />
    </View>
  );
}


const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[4] },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[3] },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
});

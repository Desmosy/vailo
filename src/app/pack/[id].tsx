import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Page } from '@/components/Page';
import { RouteMap } from '@/components/RouteMap';
import { Warnings } from '@/components/RoutePackSection';
import { TopBar } from '@/components/TopBar';
import { Badge, Button, Card, Chip, Empty, Loading, Segmented, T } from '@/components/ui';
import { useEvent } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { rangeLabel } from '@/lib/format';
import { KIND, recordRoutePackUse, useRoutePack, type Place, type PlaceKind, type RoutePack } from '@/lib/routePack';
import { canSaveOffline, offlineState, saveOffline } from '@/lib/routePackOffline';
import { radius, space, useTheme, useWide } from '@/theme';

type Tab = 'days' | 'places' | 'warnings' | 'info';

/** A Route Pack: the map and everything written about the Route, for the people going. */
export default function RoutePackScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, ready } = useAuth();
  const event = useEvent(id);
  const result = useRoutePack(id, ready && !!userId);
  const status = (result.error as { status?: number } | null)?.status;

  useEffect(() => {
    if (result.data && !result.data.offline) recordRoutePackUse(id, 'opened');
  }, [result.data, id]);

  let body;
  if (!ready || result.isLoading) body = <Loading />;
  else if (!userId)
    body = (
      <Empty
        title="Sign in to see the Route Pack"
        body="The Route Pack is for the people going on this trek."
        action={<Button label="Sign in" onPress={() => router.push('/sign-in')} />}
      />
    );
  else if (!result.data)
    body = (
      <Empty
        title={status === 403 ? 'This is for the group' : status === 404 ? 'No Route Pack here' : 'Could not load the Route Pack'}
        body={
          status === 403
            ? 'The Route Pack opens once you are going on this trek.'
            : status === 404
              ? 'This trek does not have a Route Pack.'
              : 'Check your connection and try again. Once it has loaded, it also works with no signal.'
        }
        action={<Button label="Back to the trek" onPress={() => router.replace(`/t/${id}`)} />}
      />
    );
  else body = <PackView pack={result.data.pack} offline={result.data.offline} eventTitle={event.data?.title} dates={event.data ? rangeLabel(event.data.start_date, event.data.end_date) : null} />;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Route Pack" />
      <Page maxWidth={1120} footer={false}>
        {body}
      </Page>
    </View>
  );
}

function PackView({ pack, offline, eventTitle, dates }: { pack: RoutePack; offline: boolean; eventTitle?: string; dates: string | null }) {
  const t = useTheme();
  const wide = useWide();
  const [tab, setTab] = useState<Tab>('days');
  const [selected, setSelected] = useState<string | null>(null);
  const select = (pid: string) => setSelected((s) => (s === pid ? null : pid));
  const villageId = (name: string) => pack.places.find((p) => p.kind === 'village' && p.name === name)?.id ?? null;

  const map = <RouteMap pack={pack} selected={selected} onSelect={(pid) => setSelected(pid)} height={wide ? 520 : 320} />;
  const picked = selected ? pack.places.find((p) => p.id === selected) : null;

  const lists = (
    <View style={{ gap: space[4] }}>
      <Segmented<Tab>
        options={[
          { value: 'days', label: 'Days' },
          { value: 'places', label: 'Places' },
          { value: 'warnings', label: 'Take care' },
          { value: 'info', label: 'Permits' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'days' ? <Days pack={pack} onPick={(name) => { const v = villageId(name); if (v) setSelected(v); }} /> : null}
      {tab === 'places' ? <Places pack={pack} selected={selected} onPick={select} /> : null}
      {tab === 'warnings' ? <Warnings warnings={pack.warnings} onPick={(pid) => setSelected(pid)} /> : null}
      {tab === 'info' ? <Info pack={pack} /> : null}
    </View>
  );

  return (
    <View style={{ gap: space[5] }}>
      <View style={{ gap: space[1] }}>
        <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
          <Badge label="Route Pack" tone="accent" />
          <T v="eyebrow" tone="text3">
            Trial
          </T>
        </View>
        <T v={wide ? 'display' : 'h1'} accessibilityRole="header">
          {pack.name}
        </T>
        {eventTitle ? (
          <T tone="text2">
            For {eventTitle}
            {dates ? `, ${dates}` : ''}
          </T>
        ) : null}
      </View>

      {pack.checked_on_trail ? null : (
        <View style={{ backgroundColor: t.amberBg, borderRadius: radius.md, padding: space[4], gap: 2 }}>
          <T v="strong" tone="amber">
            Draft: not yet checked on the trail
          </T>
          <T v="small" tone="text2">
            Written from OpenStreetMap and public sources. Lodges open and close and phone numbers change, so check with your guide and ring ahead.
          </T>
        </View>
      )}
      {offline ? (
        <T v="small" tone="text2">
          No connection: showing the copy saved on this device.
        </T>
      ) : null}

      {wide ? (
        <View style={{ flexDirection: 'row', gap: space[6], alignItems: 'flex-start' }}>
          <View style={{ flex: 1.2, gap: space[3] }}>
            {map}
            <Legend />
            {picked ? <PickedPlace place={picked} /> : null}
            <SaveOffline pack={pack} />
          </View>
          <View style={{ flex: 1 }}>{lists}</View>
        </View>
      ) : (
        <>
          <View style={{ gap: space[3] }}>
            {map}
            <Legend />
            {picked ? <PickedPlace place={picked} /> : null}
            <SaveOffline pack={pack} />
          </View>
          {lists}
        </>
      )}
    </View>
  );
}

function Legend() {
  const t = useTheme();
  const kinds: PlaceKind[] = ['village', 'teahouse', 'checkpoint', 'hazard', 'water', 'health', 'viewpoint'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space[4], rowGap: space[1] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <View style={{ width: 16, height: 4, borderRadius: 2, backgroundColor: t.accent }} />
        <T v="small" tone="text2">
          Trail
        </T>
      </View>
      {kinds.map((k) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: KIND[k].color }} />
          <T v="small" tone="text2">
            {KIND[k].plural}
          </T>
        </View>
      ))}
    </View>
  );
}

function PickedPlace({ place }: { place: Place }) {
  return (
    <Card style={{ padding: space[4], gap: 2 }}>
      <PlaceText place={place} />
    </Card>
  );
}

function PlaceText({ place }: { place: Place }) {
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: KIND[place.kind].color }} />
        <T v="strong" style={{ flexShrink: 1 }}>
          {place.name}
        </T>
      </View>
      <T v="small" tone="text2">
        {KIND[place.kind].label}
        {place.near && place.kind !== 'village' ? ` · ${place.near}` : ''}
        {place.ele ? ` · ${place.ele.toLocaleString('en-US')} m` : ''}
        {` · ${place.km} km along the trail`}
      </T>
      {place.note ? (
        <T v="small" tone="text2">
          {place.note}
        </T>
      ) : null}
      {place.phone ? <Phones phone={place.phone} /> : null}
    </>
  );
}

/** Numbers in OpenStreetMap are written many ways; dial them from abroad too. */
function dialable(n: string) {
  const d = n.replace(/[^+\d]/g, '');
  if (d.startsWith('+')) return d;
  if (d.startsWith('977')) return `+${d}`;
  if (d.startsWith('0')) return `+977${d.slice(1)}`;
  return `+977${d}`;
}

function Phones({ phone }: { phone: string }) {
  const numbers = phone.split(',').map((n) => n.trim()).filter(Boolean).slice(0, 3);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[3] }}>
      {numbers.map((n) => (
        <Pressable key={n} accessibilityRole="link" accessibilityLabel={`Call ${n}`} onPress={() => Linking.openURL(`tel:${dialable(n)}`)}>
          <T v="small" tone="blue" style={{ textDecorationLine: 'underline' }}>
            {n}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

function Days({ pack, onPick }: { pack: RoutePack; onPick: (village: string) => void }) {
  const t = useTheme();
  return (
    <View style={{ gap: space[3] }}>
      <T tone="text2">{pack.summary}</T>
      {pack.stages.map((s) => (
        <Pressable key={s.day} accessibilityRole="button" onPress={() => onPick(s.to)}>
          <Card style={{ padding: space[4], gap: space[1] }}>
            <T v="eyebrow" tone="text3">
              Day {s.day}
            </T>
            <T v="h3">
              {s.from} → {s.to}
            </T>
            <T v="small" tone="text2">
              {s.km} km · up {s.up_m.toLocaleString('en-US')} m · down {s.down_m.toLocaleString('en-US')} m · about {s.hours[0]}–{s.hours[1]} h · sleep at {s.sleep_m.toLocaleString('en-US')} m
            </T>
            <T v="small">{s.note}</T>
            {s.warning ? (
              <View style={{ backgroundColor: t.redBg, borderRadius: radius.sm, padding: space[3], marginTop: space[1] }}>
                <T v="small" tone="red">
                  {s.warning}
                </T>
              </View>
            ) : null}
          </Card>
        </Pressable>
      ))}
      <T v="small" tone="text3">
        Climbs and times are worked out from satellite height data and the trail on the map, so treat them as a guide.
      </T>
    </View>
  );
}

function Places({ pack, selected, onPick }: { pack: RoutePack; selected: string | null; onPick: (id: string) => void }) {
  const t = useTheme();
  const [kind, setKind] = useState<PlaceKind | 'all'>('all');
  const kinds = useMemo(() => [...new Set(pack.places.map((p) => p.kind))], [pack]);
  const shown = useMemo(
    () => pack.places.filter((p) => (kind === 'all' ? p.kind !== 'village' : p.kind === kind)).sort((a, b) => a.km - b.km),
    [pack, kind],
  );
  return (
    <View style={{ gap: space[3] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[2] }}>
        <Chip label="All" selected={kind === 'all'} onPress={() => setKind('all')} />
        {kinds
          .filter((k) => k !== 'village')
          .map((k) => (
            <Chip key={k} label={KIND[k].plural} dot={KIND[k].color} selected={kind === k} onPress={() => setKind(k)} />
          ))}
      </View>
      <View style={{ gap: space[1] }}>
        {shown.map((p) => (
          <Pressable
            key={p.id}
            accessibilityRole="button"
            onPress={() => onPick(p.id)}
            style={{ padding: space[3], borderRadius: radius.md, backgroundColor: selected === p.id ? t.soft : 'transparent', gap: 2 }}>
            <PlaceText place={p} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

function Info({ pack }: { pack: RoutePack }) {
  return (
    <View style={{ gap: space[5] }}>
      <View style={{ gap: space[2] }}>
        <T v="h3">Getting there</T>
        <T tone="text2">{pack.getting_there}</T>
      </View>
      <View style={{ gap: space[2] }}>
        <T v="h3">Permits</T>
        {pack.permits.map((p) => (
          <View key={p.name} style={{ gap: 2 }}>
            <T v="strong">{p.name}</T>
            <T v="small" tone="text2">
              {p.where}
            </T>
          </View>
        ))}
        <T v="small" tone="text3">
          Permit rules change. Check with your guide before you go.
        </T>
      </View>
      <View style={{ gap: space[2] }}>
        <T v="h3">Where this comes from</T>
        {pack.sources.map((s) => (
          <T key={s} v="small" tone="text2">
            {s}
          </T>
        ))}
        <T v="small" tone="text3">
          Last updated {pack.updated}.
        </T>
      </View>
    </View>
  );
}

function SaveOffline({ pack }: { pack: RoutePack }) {
  const [state, setState] = useState<'none' | 'partial' | 'saved' | 'saving'>('none');
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { id } = useLocalSearchParams<{ id: string }>();

  useEffect(() => {
    if (!canSaveOffline) return;
    offlineState(pack.route).then(setState, () => {});
  }, [pack.route]);

  if (!canSaveOffline) {
    return (
      <T v="small" tone="text2">
        To use the map with no signal on the trail, open this Route Pack in the Vailo phone app and save it there.
      </T>
    );
  }
  const save = async () => {
    setError(null);
    setState('saving');
    try {
      await saveOffline(pack, setPercent);
      setState('saved');
      recordRoutePackUse(id, 'saved_offline');
    } catch (e) {
      setError((e as Error).message);
      setState('partial');
    }
  };
  return (
    <View style={{ gap: space[1] }}>
      <Button
        label={state === 'saved' ? 'Map saved for offline' : state === 'saving' ? `Saving the map… ${percent}%` : 'Save the map for offline'}
        variant={state === 'saved' ? 'secondary' : 'primary'}
        onPress={save}
        loading={state === 'saving'}
        disabled={state === 'saved'}
        full
      />
      <T v="small" tone="text2">
        {state === 'saved'
          ? 'The map, trail and places work with no signal, and your phone shows where you are.'
          : 'Do this before you leave Pokhara, on wifi. It takes a few megabytes.'}
      </T>
      {error ? (
        <T v="small" tone="red">
          {error}
        </T>
      ) : null}
    </View>
  );
}

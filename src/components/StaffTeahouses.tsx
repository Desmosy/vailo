import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Badge, Button, Card, Chip, ErrorNote, Input, Loading, Segmented, T } from '@/components/ui';
import { routeOf } from '@/lib/catalog';
import { longDate, today, addDays } from '@/lib/format';
import {
  checkState,
  PACK_ROUTES,
  stayLine,
  useAddTeahouse,
  useMarkChecked,
  useSaveTeahouse,
  useStaffRoute,
  useVerifiedGuides,
  type StaffStop,
  type StaffTeahouse,
  type TeahousePatch,
} from '@/lib/routePack';
import { radius, space, useTheme } from '@/theme';

/** Confirmed by phone this recently counts towards Checked. */
const FRESH_DAYS = 90;
const fresh = (h: StaffTeahouse) => h.season === 'closed' || (!!h.confirmed_at && h.confirmed_at >= addDays(today(), -FRESH_DAYS));

type Filter = 'all' | 'stale' | 'nowhere';

/**
 * Staff keep each Route's Teahouses up to date after phoning them, and mark
 * the Route Pack Checked once a licensed Guide has reviewed it.
 */
export function StaffTeahouses() {
  const [route, setRoute] = useState(PACK_ROUTES[0]);
  const [filter, setFilter] = useState<Filter>('all');
  const data = useStaffRoute(route, true);

  return (
    <>
      <View style={{ gap: space[1] }}>
        <T v="h2">Teahouses</T>
        <T v="small" tone="text2">
          What each Teahouse told us on the phone: open this season, hot shower, charging, wifi, beds. No prices. Groups see it in the Route Pack within a
          minute.
        </T>
      </View>
      {PACK_ROUTES.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          {PACK_ROUTES.map((r) => (
            <Chip key={r} label={routeOf(r)?.name ?? r} selected={r === route} onPress={() => setRoute(r)} />
          ))}
        </View>
      ) : null}
      {data.isLoading ? <Loading /> : null}
      <ErrorNote message={data.error?.message} />
      {data.data ? (
        <>
          <CheckedCard route={route} teahouses={data.data.teahouses} check={data.data.check} />
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            <Chip label={`All (${data.data.teahouses.length})`} selected={filter === 'all'} onPress={() => setFilter('all')} />
            <Chip
              label={`To ring (${data.data.teahouses.filter((h) => !fresh(h)).length})`}
              selected={filter === 'stale'}
              onPress={() => setFilter('stale')}
            />
            <Chip
              label={`Not on the map (${data.data.teahouses.filter((h) => h.km == null).length})`}
              selected={filter === 'nowhere'}
              onPress={() => setFilter('nowhere')}
            />
          </View>
          {data.data.stops.map((s) => (
            <StopGroup
              key={s.id}
              route={route}
              stop={s}
              teahouses={data.data!.teahouses.filter(
                (h) => h.stop_id === s.id && (filter === 'all' || (filter === 'stale' ? !fresh(h) : h.km == null)),
              )}
              showAdd={filter === 'all'}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

function CheckedCard({ route, teahouses, check }: { route: string; teahouses: StaffTeahouse[]; check: { checked_at: string; guide_id: string; guide_credited: boolean } | null }) {
  const t = useTheme();
  const guides = useVerifiedGuides(true);
  const mark = useMarkChecked(route);
  const [guide, setGuide] = useState<string | null>(check?.guide_id ?? null);
  const [credited, setCredited] = useState(check?.guide_credited ?? false);
  const open = teahouses.filter((h) => h.season !== 'closed');
  const done = open.filter(fresh).length;
  const state = checkState({ checked_on_trail: check?.checked_at ?? null });
  const guideName = (guides.data ?? []).find((g) => g.id === check?.guide_id)?.name;

  return (
    <Card style={{ padding: space[4], gap: space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <T v="strong" style={{ flex: 1 }}>
          Checked
        </T>
        <Badge label={state === 'draft' ? 'Draft' : state === 'stale' ? 'May be out of date' : 'Checked'} tone={state === 'checked' ? 'green' : state === 'stale' ? 'amber' : 'neutral'} />
      </View>
      <T v="small" tone="text2">
        {check
          ? `Checked ${longDate(check.checked_at)}, reviewed by ${guideName ?? 'a guide'}${check.guide_credited ? ' (named on the pack)' : ' (not named on the pack)'}. After a season it shows as possibly out of date.`
          : 'A licensed guide who works this route reviews the pack, and we ring every teahouse. Then it stops being a draft.'}
      </T>
      <View style={{ backgroundColor: done === open.length ? t.greenBg : t.pill, borderRadius: radius.sm, padding: space[3] }}>
        <T v="small" tone={done === open.length ? 'green' : 'text'}>
          {done} of {open.length} teahouses confirmed by phone in the last {FRESH_DAYS} days
          {teahouses.length > open.length ? ` (${teahouses.length - open.length} closed this season)` : ''}.
        </T>
      </View>
      <T v="label">Reviewing guide</T>
      {guides.data?.length ? (
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          {guides.data.map((g) => (
            <Chip key={g.id} label={g.name} selected={guide === g.id} onPress={() => setGuide(g.id)} />
          ))}
        </View>
      ) : (
        <T v="small" tone="text2">
          No guides with a verified licence yet.
        </T>
      )}
      <Tick checked={credited} onChange={setCredited} label="The guide agreed to be named on the pack" />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button
          label={check ? 'Check it again today' : 'Mark as Checked'}
          size="sm"
          disabled={!guide}
          loading={mark.isPending && !!mark.variables}
          onPress={() => guide && mark.mutate({ guideId: guide, credited })}
        />
        {check ? <Button label="Back to draft" size="sm" variant="secondary" loading={mark.isPending && !mark.variables} onPress={() => mark.mutate(null)} /> : null}
      </View>
      <ErrorNote message={mark.error?.message} />
    </Card>
  );
}

function StopGroup({ route, stop, teahouses, showAdd }: { route: string; stop: StaffStop; teahouses: StaffTeahouse[]; showAdd: boolean }) {
  if (!teahouses.length && !showAdd) return null;
  return (
    <View style={{ gap: space[2] }}>
      <T v="eyebrow" tone="text3">
        {stop.variant ? `Way in through ${stop.variant} · ` : ''}
        {stop.name}
        {stop.ele ? ` · ${stop.ele.toLocaleString('en-US')} m` : ''} · {teahouses.length} teahouse{teahouses.length === 1 ? '' : 's'}
      </T>
      {teahouses.map((h) => (
        <TeahouseRow key={h.id} route={route} house={h} />
      ))}
      {showAdd ? <AddTeahouse route={route} stop={stop} /> : null}
    </View>
  );
}

function TeahouseRow({ route, house: h }: { route: string; house: StaffTeahouse }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const line = stayLine({ season: h.season, shower: h.shower, charging: h.charging, wifi: h.wifi, beds: h.beds, confirmed: h.confirmed_at });
  return (
    <Card style={{ padding: space[3], gap: space[2] }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
          <T v="strong" style={{ flex: 1 }}>
            {h.name}
          </T>
          {h.km == null ? <Badge label="Not on the map" tone="amber" /> : null}
          {!fresh(h) ? <Badge label="To ring" tone="neutral" /> : null}
        </View>
        <T v="small" tone={h.season === 'closed' ? 'red' : 'text2'}>
          {line || 'Nothing confirmed yet'}
        </T>
        <T v="micro" tone="text3">
          {h.confirmed_at ? `Confirmed by phone ${longDate(h.confirmed_at)}` : 'Never confirmed by phone'}
          {h.phone ? ` · ${h.phone}` : ' · no phone number'}
        </T>
      </Pressable>
      {open ? <TeahouseEditor route={route} house={h} onDone={() => setOpen(false)} bg={t.bg} /> : null}
    </Card>
  );
}

type YesNo = 'yes' | 'no' | 'unknown';
const toYN = (v: boolean | null): YesNo => (v === true ? 'yes' : v === false ? 'no' : 'unknown');
const fromYN = (v: YesNo) => (v === 'yes' ? true : v === 'no' ? false : null);
const YN = [
  { value: 'yes' as const, label: 'Yes' },
  { value: 'no' as const, label: 'No' },
  { value: 'unknown' as const, label: 'Not known' },
];

function TeahouseEditor({ route, house: h, onDone, bg }: { route: string; house: StaffTeahouse; onDone: () => void; bg: string }) {
  const save = useSaveTeahouse(route);
  const [season, setSeason] = useState(h.season);
  const [shower, setShower] = useState(toYN(h.shower));
  const [charging, setCharging] = useState(toYN(h.charging));
  const [wifi, setWifi] = useState(toYN(h.wifi));
  const [beds, setBeds] = useState(h.beds == null ? '' : String(h.beds));
  const [phone, setPhone] = useState(h.phone ?? '');
  const [note, setNote] = useState(h.note ?? '');
  const bedsN = beds.trim() === '' ? null : Number(beds);
  const bedsBad = bedsN != null && (!Number.isInteger(bedsN) || bedsN < 0 || bedsN > 500);

  const submit = (confirmed: boolean) => {
    const patch: TeahousePatch = {
      season,
      shower: fromYN(shower),
      charging: fromYN(charging),
      wifi: fromYN(wifi),
      beds: bedsN,
      phone: phone.trim() || null,
      note: note.trim() || null,
    };
    if (confirmed) patch.confirmed_at = today();
    save.mutate({ id: h.id, patch }, { onSuccess: onDone });
  };

  return (
    <View style={{ gap: space[3], backgroundColor: bg, borderRadius: radius.md, padding: space[3] }}>
      <Field label="This season">
        <Segmented
          options={[
            { value: 'open', label: 'Open' },
            { value: 'closed', label: 'Closed' },
            { value: 'unknown', label: 'Not known' },
          ]}
          value={season}
          onChange={setSeason}
        />
      </Field>
      <Field label="Hot shower">
        <Segmented options={YN} value={shower} onChange={setShower} />
      </Field>
      <Field label="Charging">
        <Segmented options={YN} value={charging} onChange={setCharging} />
      </Field>
      <Field label="Wifi">
        <Segmented options={YN} value={wifi} onChange={setWifi} />
      </Field>
      <Field label="Beds">
        <Input accessibilityLabel="Beds" value={beds} onChangeText={setBeds} keyboardType="number-pad" placeholder="Not known" maxLength={3} />
      </Field>
      <Field label="Phone">
        <Input accessibilityLabel="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Not known" maxLength={80} />
      </Field>
      <Field label="Note for groups">
        <Input accessibilityLabel="Note for groups" value={note} onChangeText={setNote} placeholder="Optional, for example: book ahead in October" maxLength={300} />
      </Field>
      <ErrorNote message={bedsBad ? 'Beds should be a whole number up to 500.' : save.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button label="Save, confirmed by phone today" size="sm" disabled={bedsBad} loading={save.isPending && !!save.variables?.patch.confirmed_at} onPress={() => submit(true)} />
        <Button label="Save" size="sm" variant="secondary" disabled={bedsBad} loading={save.isPending && !save.variables?.patch.confirmed_at} onPress={() => submit(false)} />
      </View>
    </View>
  );
}

function AddTeahouse({ route, stop }: { route: string; stop: StaffStop }) {
  const add = useAddTeahouse(route);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  if (!open) return <Button label={`Add a teahouse at ${stop.name}`} size="sm" variant="secondary" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }} />;
  return (
    <Card style={{ padding: space[3], gap: space[2] }}>
      <T v="small" tone="text2">
        It goes in as &quot;not on the map&quot; until someone puts it on OpenStreetMap and we import it.
      </T>
      <Input accessibilityLabel="Teahouse name" value={name} onChangeText={setName} placeholder="Name" maxLength={100} />
      <Input accessibilityLabel="Phone" value={phone} onChangeText={setPhone} placeholder="Phone, optional" keyboardType="phone-pad" maxLength={80} />
      <ErrorNote message={add.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Add"
          size="sm"
          disabled={name.trim().length < 2}
          loading={add.isPending}
          onPress={() =>
            add.mutate(
              { stopId: stop.id, name, phone },
              {
                onSuccess: () => {
                  setName('');
                  setPhone('');
                  setOpen(false);
                },
              },
            )
          }
        />
        <Button label="Cancel" size="sm" variant="secondary" onPress={() => setOpen(false)} />
      </View>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space[1] }}>
      <T v="label">{label}</T>
      {children}
    </View>
  );
}

function Tick({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  const t = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} onPress={() => onChange(!checked)} style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 5,
          borderWidth: 1.5,
          borderColor: t.text,
          backgroundColor: checked ? t.text : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {checked ? <T style={{ color: t.bg, fontSize: 13, lineHeight: 14 }}>✓</T> : null}
      </View>
      <T v="small" style={{ flex: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}

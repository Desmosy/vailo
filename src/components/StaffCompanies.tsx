import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { QueueTitle } from '@/components/StaffQueues';
import { Badge, Button, Card, ErrorNote, Input, Loading, T, VerifiedTick } from '@/components/ui';
import {
  useCompanyPrivate,
  useStaffCompanies,
  useStaffFillPorters,
  useStaffPorterRequests,
  useStaffRemoveCompany,
  useStaffVerifyCompany,
  type PorterRequest,
} from '@/lib/api';
import { rangeLabel, timeAgo } from '@/lib/format';
import type { Company } from '@/lib/types';
import { space } from '@/theme';

/** Staff: check each company's registration and give it a tick, or remove a bad one. */
export function StaffCompanies() {
  const companies = useStaffCompanies(true);
  return (
    <View style={{ gap: space[4] }}>
      <QueueTitle
        title="Companies"
        sub="Check the registration each company gave (Nepal Tourism Board licence or TAAN membership). A checked company gets a tick. An unchecked company can still post treks and make offers."
      />
      {companies.isLoading ? <Loading /> : null}
      <ErrorNote message={companies.error?.message} />
      {(companies.data ?? []).map((c) => <CompanyRow key={c.id} c={c} />)}
      {!companies.isLoading && !companies.data?.length ? <T tone="text2">No companies yet.</T> : null}
    </View>
  );
}

function CompanyRow({ c }: { c: Company }) {
  const priv = useCompanyPrivate(c.id);
  const verify = useStaffVerifyCompany();
  const remove = useStaffRemoveCompany();
  const [note, setNote] = useState('');
  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
        <Link href={`/c/${c.slug}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{c.name}</T></Link>
        {c.verified_at ? <VerifiedTick what="this company's registration" /> : <Badge label="Registration not checked yet" tone="amber" />}
        {c.removed_at ? <Badge label="Removed" tone="red" /> : null}
      </View>
      <T tone="text2">Registration: {priv.data?.registration || 'none given'} · phone {c.phone || 'none'} · added {timeAgo(c.created_at)}</T>
      <Input accessibilityLabel="Note for the log" placeholder="Note for the log. Needed to remove a company." value={note} onChangeText={setNote} maxLength={1000} />
      <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
        <Button size="sm" variant={c.verified_at ? 'secondary' : 'primary'} label={c.verified_at ? 'Take the tick away' : 'Registration checked: give a tick'}
          loading={verify.isPending} onPress={() => verify.mutate({ id: c.id, verified: !c.verified_at, note })} />
        <Button size="sm" variant="danger" label={c.removed_at ? 'Bring back' : 'Remove company'}
          disabled={!c.removed_at && note.trim().length < 3}
          loading={remove.isPending} onPress={() => remove.mutate({ id: c.id, removed: !c.removed_at, note }, { onSuccess: () => setNote('') })} />
      </View>
      <ErrorNote message={verify.error?.message ?? remove.error?.message} />
    </Card>
  );
}

const STAFF_AFTER_MS = 48 * 60 * 60 * 1000;

/** Staff: Porter Requests no company answered in 48 hours are ours to arrange by phone. */
export function StaffPorters() {
  const requests = useStaffPorterRequests(true);
  // Read once per load: the list refreshes when Staff pull to refresh.
  const [now] = useState(() => Date.now());
  const rows = requests.data ?? [];
  const due = rows.filter((r) => now - new Date(r.created_at).getTime() >= STAFF_AFTER_MS);
  const waiting = rows.filter((r) => !due.includes(r));
  return (
    <View style={{ gap: space[4] }}>
      <QueueTitle
        title="Porter requests"
        sub="Companies answer these first. Any request still open after 48 hours is ours: find porters by phone, then mark it arranged with what you told the Host."
      />
      {requests.isLoading ? <Loading /> : null}
      <ErrorNote message={requests.error?.message} />
      <T v="h3">For us now ({due.length})</T>
      {due.map((r) => <PorterRow key={r.id} r={r} />)}
      {!due.length ? <T tone="text2">Nothing waiting on us.</T> : null}
      <T v="h3">Companies still have time ({waiting.length})</T>
      {waiting.map((r) => <PorterRow key={r.id} r={r} />)}
    </View>
  );
}

function PorterRow({ r }: { r: PorterRequest & { offers: { count: number }[] } }) {
  const fill = useStaffFillPorters();
  const [note, setNote] = useState('');
  const offers = r.offers?.[0]?.count ?? 0;
  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      {r.event ? <Link href={`/t/${r.event.id}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{r.event.title}</T></Link> : null}
      <T tone="text2">
        {r.event ? `${rangeLabel(r.event.start_date, r.event.end_date)} · ` : ''}
        {r.porters} porter{r.porters === 1 ? '' : 's'} · asked {timeAgo(r.created_at)} · {offers} offer{offers === 1 ? '' : 's'} from companies
      </T>
      {r.note ? <T>{r.note}</T> : null}
      <Input accessibilityLabel="What to tell the Host" placeholder="What to tell the Host: who is coming and how to reach them"
        value={note} onChangeText={setNote} maxLength={500} />
      <Button size="sm" label="Mark arranged" style={{ alignSelf: 'flex-start' }} disabled={note.trim().length < 3}
        loading={fill.isPending} onPress={() => fill.mutate({ id: r.id, note })} />
      <ErrorNote message={fill.error?.message} />
    </Card>
  );
}

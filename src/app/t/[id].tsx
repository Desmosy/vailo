import * as Clipboard from 'expo-clipboard';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { CalendarDays, Check, ChevronLeft, Link2, MapPin, MessageCircle, Users } from '@/components/Icon';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, Share, StyleSheet, View } from 'react-native';

import { Image } from 'expo-image';

import { LIBRARY, coverSource } from '@/components/Cover';
import { Poster } from '@/components/Poster';
import { Shelf } from '@/components/Shelf';
import { TrekCard } from '@/components/TrekCard';
import { AltitudeProfile, BeforeYouGo, SaveButton, Stats } from '@/components/TrekDetails';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Avatar, Badge, Button, Card, Divider, Empty, ErrorNote, Input, Loading, SectionTitle, T } from '@/components/ui';
import {
  fileReport,
  useCancelTrek,
  useJoinTrek,
  useLeaveTrek,
  useRespond,
  useSendTrekMessage,
  useTrek,
  useTreks,
  useTrekLive,
  useTrekMessages,
} from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { DIFFICULTY, EXPERIENCE, GUIDE, region as regionOf, routeOf } from '@/lib/catalog';
import { clearFilters, setFilters } from '@/lib/filters';
import { countryName, flag } from '@/lib/countries';
import { durationLabel, metres, rangeLabel, timeAgo } from '@/lib/format';
import { spotsLabel, trekState } from '@/lib/trek';
import type { Membership, Trek } from '@/lib/types';
import { radius, shadow, space, useTheme, useWide, web } from '@/theme';

export default function TrekPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const wide = useWide();
  const { userId } = useAuth();
  const trek = useTrek(id);
  const others = useTreks();
  useTrekLive(id);

  if (trek.isLoading) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back />
        <Loading />
      </View>
    );
  }

  if (!trek.data) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back />
        <Page maxWidth={560}>
          <Empty
            title="Trek not found"
            body="This link may be old, or the host removed the trek."
            action={<Button label="See all treks" onPress={() => router.replace('/')} />}
          />
        </Page>
      </View>
    );
  }

  const t = trek.data;
  const s = trekState(t, userId);
  const r = regionOf(t.region);
  const route = routeOf(t.route_key);
  const nearby = (others.data ?? []).filter((o) => o.region === t.region && o.id !== t.id);
  // Three more pictures of the region, leaving out the one already on the poster.
  const onPoster = coverSource(t.region, t.cover_seed, t.cover_url);
  const photos = LIBRARY.filter((p) => p.region === t.region && p.source !== onPoster).slice(0, 3);

  const story = (
    <>
      <Stats trek={t} going={s.going.length} />
      <HostCard trek={t} />
      {t.description ? (
        <View>
          <SectionTitle>The plan</SectionTitle>
          <T v="lead">{t.description}</T>
        </View>
      ) : null}
      {route && route.stops.length > 1 ? (
        <View>
          <SectionTitle sub={`From ${metres(route.stops[0][1])} up to ${metres(route.max_altitude_m)}`}>Altitude along the way</SectionTitle>
          <AltitudeProfile route={route} trek={t} />
        </View>
      ) : null}
      <Facts trek={t} />
      <View>
        <SectionTitle>Before you go</SectionTitle>
        <BeforeYouGo trek={t} route={route} />
      </View>
      <Going members={s.going} spotsLeft={s.spotsLeft} />
      <Questions trek={t} />
      <TrekActions trek={t} isHost={s.isHost} />
    </>
  );

  return (
    <View style={{ flex: 1 }}>
      <TopBar back />
      <Page maxWidth={1120}>
        {wide ? (
          <View style={{ gap: space[5] }}>
            <Header trek={t} />
            <View style={{ flexDirection: 'row', gap: space[2], height: 340 }}>
              <Poster trek={t} style={{ height: 340, width: 272 }} />
              {photos[0] ? (
                <View style={{ flex: 1.3 }}>
                  <Image source={photos[0].source} style={{ flex: 1, borderRadius: 3 }} contentFit="cover" />
                </View>
              ) : null}
              <View style={{ flex: 1, gap: space[2] }}>
                {photos.slice(1).map((p) => (
                  <Image key={p.key} source={p.source} style={{ flex: 1, borderRadius: 3 }} contentFit="cover" />
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 48 }}>
              <View style={{ flex: 1, gap: space[8] }}>{story}</View>
              <View style={[{ width: 360, alignSelf: 'flex-start' }, web({ position: 'sticky', top: 76 })]}>
                <Ticket trek={t} />
              </View>
            </View>
          </View>
        ) : (
          <View style={{ gap: space[6] }}>
            <View style={{ width: '70%', alignSelf: 'center' }}>
              <Poster trek={t} />
            </View>
            <Header trek={t} />
            <Ticket trek={t} />
            {story}
          </View>
        )}
        {nearby.length > 0 ? (
          <View style={{ marginTop: space[16] }}>
            <Shelf title={`More in ${r.short}`}>
              {nearby.map((o) => (
                <TrekCard key={o.id} trek={o} width={196} />
              ))}
            </Shelf>
          </View>
        ) : null}
      </Page>
    </View>
  );
}

// ---------------------------------------------------------------------------

function Header({ trek }: { trek: Trek }) {
  const t = useTheme();
  const wide = useWide();
  const r = regionOf(trek.region);

  return (
    <View style={{ gap: space[4] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Pressable accessibilityRole="link" onPress={() => { clearFilters(); router.navigate('/'); }}>
          <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
            Explore
          </T>
        </Pressable>
        <T v="small" tone="text3">
          /
        </T>
        <Pressable accessibilityRole="link" onPress={() => { clearFilters(); setFilters({ region: trek.region }); router.navigate('/'); }}>
          <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
            {r.name}
          </T>
        </Pressable>
      </View>
      <T v={wide ? 'display' : 'h1'} accessibilityRole="header">
        {trek.title}
      </T>
      {trek.status === 'cancelled' ? <Badge label="Cancelled by the host" tone="red" /> : null}
    </View>
  );
}

function ShareButton({ trek }: { trek: Trek }) {
  const t = useTheme();
  const [copied, setCopied] = useState(false);

  async function share() {
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } else {
      await Share.share({ message: `${trek.title} on Vailo: https://vailo.app/t/${trek.id}` });
    }
  }

  return (
    <Button
      label={copied ? 'Copied' : 'Share'}
      variant="secondary"
      size="sm"
      icon={copied ? <Check size={16} color={t.green} /> : <Link2 size={16} color={t.text} />}
      onPress={share}
      style={{ flex: 1, alignSelf: 'auto' }}
    />
  );
}

// ---------------------------------------------------------------------------
// Ticket: the paper card that holds when, where, how many, and the one action.
// ---------------------------------------------------------------------------

function Ticket({ trek }: { trek: Trek }) {
  const t = useTheme();
  const { userId, profile } = useAuth();
  const requireAuth = useRequireAuth();
  const s = trekState(trek, userId);
  const join = useJoinTrek(trek.id);
  const leave = useLeaveTrek(trek.id);
  const [note, setNote] = useState('');
  const spots = spotsLabel(s.spotsLeft);
  const error = join.error?.message ?? leave.error?.message;

  const chatButton = (
    <Button
      label="Open group chat"
      size="lg"
      icon={<MessageCircle size={18} color={t.onPrimary} />}
      onPress={() => router.push(`/chat/trek/${trek.id}`)}
      full
    />
  );

  let action: ReactNode;
  if (s.isCancelled) {
    action = <Note title="This trek was cancelled" body="The host is no longer running it." />;
  } else if (s.isPast) {
    action = <Note title="This trek has finished" body="Have a look at what else is coming up." />;
  } else if (s.isHost) {
    action = (
      <>
        <Requests trek={trek} pending={s.pending} />
        {chatButton}
      </>
    );
  } else if (s.isGoing) {
    action = (
      <>
        <Note tone="green" title={`You are in, ${profile?.name.split(' ')[0] ?? ''}`} body="Sort out the details with the others in the group chat." />
        {chatButton}
        <Button label="Leave the group" variant="ghost" size="sm" style={{ alignSelf: 'center' }} onPress={() => leave.mutate()} loading={leave.isPending} />
      </>
    );
  } else if (s.isPending) {
    action = (
      <>
        <Note tone="amber" title="Request sent" body={`${trek.host.name.split(' ')[0]} will look at it. The group chat opens once you are in.`} />
        <Button label="Withdraw request" variant="secondary" onPress={() => leave.mutate()} loading={leave.isPending} full />
      </>
    );
  } else if (s.isDeclined) {
    action = <Note title="The host declined your request" body="Other groups are heading out. Have a look around." />;
  } else if (s.isFull) {
    action = <Note title="This group is full" body="Ask a question below, or message the host in case a spot opens up." />;
  } else if (trek.approval_required) {
    action = (
      <>
        <Input
          multiline
          accessibilityLabel="Note to the host"
          placeholder={`Say hi to ${trek.host.name.split(' ')[0]}. Your pace, past treks, why this one.`}
          value={note}
          onChangeText={setNote}
          maxLength={500}
          style={{ minHeight: 84, backgroundColor: t.bg }}
        />
        <Button label="Request to join" size="lg" onPress={() => requireAuth(() => join.mutate(note.trim()))} loading={join.isPending} full />
        <T v="small" tone="text3" style={{ textAlign: 'center' }}>
          The host approves each person.
        </T>
      </>
    );
  } else {
    action = (
      <>
        <Button label="Join the group" size="lg" onPress={() => requireAuth(() => join.mutate(''))} loading={join.isPending} full />
        <T v="small" tone="text3" style={{ textAlign: 'center' }}>
          Open to anyone. You get the group chat straight away.
        </T>
      </>
    );
  }

  return (
    <Card style={shadow}>
      <View style={{ padding: space[5], gap: space[4] }}>
        <Line icon={<CalendarDays size={20} color={t.text} />} title={rangeLabel(trek.start_date, trek.end_date)}>
          {durationLabel(trek.start_date, trek.end_date)}
          {trek.flexible_dates ? ', dates can move a little' : ''}
        </Line>
        <Line icon={<MapPin size={20} color={t.text} />} title={`Starts at ${trek.start_point}`}>
          {regionOf(trek.region).name}, Nepal
        </Line>
        <Line icon={<Users size={20} color={t.text} />} title={`${s.going.length} going`}>
          {spots ? (s.isFull ? 'The group is full' : `${spots} of ${trek.capacity}`) : 'No limit on group size'}
        </Line>
        <Divider />
        {action}
        <ErrorNote message={error} />
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          <SaveButton trekId={trek.id} />
          <ShareButton trek={trek} />
          {s.isHost ? null : (
            <Button
              label="Message"
              variant="secondary"
              size="sm"
              style={{ flex: 1, alignSelf: 'auto' }}
              onPress={() => requireAuth(() => router.push(`/chat/dm/${trek.host_id}`))}
            />
          )}
        </View>
      </View>
    </Card>
  );
}

function Line({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <View style={styles.line}>
      <View style={{ width: 24, paddingTop: 2 }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <T v="strong">{title}</T>
        <T v="small" tone="text2">
          {children}
        </T>
      </View>
    </View>
  );
}

function Note({ title, body, tone }: { title: string; body: string; tone?: 'green' | 'amber' }) {
  const t = useTheme();
  return (
    <View style={{ backgroundColor: tone ? t[`${tone}Bg`] : t.pill, borderRadius: radius.md, padding: space[4], gap: 2 }}>
      <T v="strong" tone={tone ?? 'text'}>
        {title}
      </T>
      <T v="small" tone="text2">
        {body}
      </T>
    </View>
  );
}

function Requests({ trek, pending }: { trek: Trek; pending: Membership[] }) {
  const t = useTheme();
  const respond = useRespond(trek.id);

  if (pending.length === 0) {
    return <Note title="You are hosting this trek" body="No requests waiting. Share the link to find people." />;
  }

  return (
    <View style={{ gap: space[3] }}>
      <T v="label">{pending.length === 1 ? '1 person wants to join' : `${pending.length} people want to join`}</T>
      {pending.map((m) => (
        <View key={m.user_id} style={{ backgroundColor: t.bg, borderRadius: radius.md, padding: space[4], gap: space[3] }}>
          <Link href={`/u/${m.user_id}`}>
            <View style={styles.row}>
              <Avatar person={m.profile} size={40} />
              <View>
                <T v="strong">
                  {m.profile.name} {flag(m.profile.country)}
                </T>
                <T v="small" tone="text2">
                  {EXPERIENCE[m.profile.experience]}
                </T>
              </View>
            </View>
          </Link>
          {m.note ? (
            <T v="h3" style={{ fontSize: 19, lineHeight: 25 }}>
              “{m.note}”
            </T>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button label="Approve" size="sm" onPress={() => respond.mutate({ userId: m.user_id, approve: true })} disabled={respond.isPending} />
            <Button
              label="Decline"
              size="sm"
              variant="secondary"
              onPress={() => respond.mutate({ userId: m.user_id, approve: false })}
              disabled={respond.isPending}
            />
          </View>
        </View>
      ))}
      <ErrorNote message={respond.error?.message} />
    </View>
  );
}

// ---------------------------------------------------------------------------

function HostCard({ trek }: { trek: Trek }) {
  const host = trek.host;
  return (
    <Link href={`/u/${host.id}`}>
      <View style={[styles.row, { alignItems: 'flex-start', gap: space[4] }]}>
        <Avatar person={host} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <T v="eyebrow" tone="text3">
            Hosted by
          </T>
          <T v="h2">{host.name}</T>
          <T v="small" tone="text2">
            {[`${flag(host.country)} ${countryName(host.country)}`.trim(), EXPERIENCE[host.experience]].filter(Boolean).join(' · ')}
          </T>
          {host.bio ? (
            <T tone="text2" style={{ marginTop: space[2] }}>
              {host.bio}
            </T>
          ) : null}
        </View>
      </View>
    </Link>
  );
}

/** The four or five things people ask first, each as its own small card. */
function Facts({ trek }: { trek: Trek }) {
  const facts: { label: string; value: string; hint?: string }[] = [
    { label: 'How hard', value: DIFFICULTY[trek.difficulty].label, hint: DIFFICULTY[trek.difficulty].hint },
  ];
  facts.push({ label: 'Guide', value: GUIDE[trek.guide].label, hint: GUIDE[trek.guide].detail });
  if (trek.max_altitude_m && trek.max_altitude_m >= 3000) {
    facts.push({ label: 'Altitude', value: 'Above 3,000 m', hint: 'Plan rest days and go down if you feel unwell.' });
  }
  facts.push({ label: 'Joining', value: trek.approval_required ? 'By request' : 'Open to anyone', hint: trek.approval_required ? 'The host approves each person.' : 'You are in as soon as you join.' });

  return (
    <View style={styles.facts}>
      {facts.map((f) => (
        <Card key={f.label} style={styles.fact}>
          <T v="eyebrow" tone="text3">
            {f.label}
          </T>
          <T v="h2">{f.value}</T>
          {f.hint ? (
            <T v="small" tone="text2">
              {f.hint}
            </T>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

function Going({ members, spotsLeft }: { members: Membership[]; spotsLeft: number | null }) {
  const spots = spotsLabel(spotsLeft);
  return (
    <View>
      <SectionTitle sub={`${members.length} going${spots ? `, ${spots.toLowerCase()}` : ''}`}>Who is going</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[4] }}>
        {members.map((m) => (
          <Link key={m.user_id} href={`/u/${m.user_id}`}>
            <View style={{ width: 84, alignItems: 'center', gap: 6 }}>
              <Avatar person={m.profile} size={52} />
              <T v="label" numberOfLines={1}>
                {m.profile.name.split(' ')[0]} {flag(m.profile.country)}
              </T>
              <T v="micro" tone="text2" numberOfLines={1} style={{ marginTop: -4 }}>
                {EXPERIENCE[m.profile.experience]}
              </T>
            </View>
          </Link>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Public questions. Anyone signed in can ask, everyone can read.
// ---------------------------------------------------------------------------

function Questions({ trek }: { trek: Trek }) {
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const messages = useTrekMessages(trek.id, 'public');
  const send = useSendTrekMessage(trek.id, 'public', userId);
  const [text, setText] = useState('');

  function submit() {
    const body = text.trim();
    if (!body) return;
    requireAuth(() => send.mutate(body, { onSuccess: () => setText('') }));
  }

  return (
    <View>
      <SectionTitle sub="Anyone can ask. Answers are visible to everyone.">Questions</SectionTitle>
      <View style={{ gap: space[5] }}>
        {(messages.data ?? []).map((m) =>
          m.profile ? (
            <View key={m.id} style={[styles.row, { alignItems: 'flex-start' }]}>
              <Avatar person={m.profile} size={40} />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <T v="strong">{m.profile.name}</T>
                  {m.user_id === trek.host_id ? <Badge label="Host" tone="accent" /> : null}
                  <T v="small" tone="text3">
                    {timeAgo(m.created_at)}
                  </T>
                </View>
                <T style={{ marginTop: 2 }}>{m.body}</T>
              </View>
            </View>
          ) : null,
        )}
        {messages.data?.length === 0 ? <T tone="text2">Nobody has asked anything yet.</T> : null}
        <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center' }}>
          <Input
            accessibilityLabel="Ask a question"
            placeholder="Ask the host a question"
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            maxLength={2000}
            style={{ flex: 1, borderRadius: 24, paddingHorizontal: 20 }}
          />
          <Button label="Ask" variant="secondary" onPress={submit} loading={send.isPending} disabled={!text.trim()} />
        </View>
        <ErrorNote message={send.error?.message} />
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------

function TrekActions({ trek, isHost }: { trek: Trek; isHost: boolean }) {
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const cancel = useCancelTrek(trek.id);
  const [mode, setMode] = useState<'idle' | 'report' | 'confirmCancel' | 'reported'>('idle');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (isHost) {
    if (trek.status === 'cancelled') return null;
    return mode === 'confirmCancel' ? (
      <View style={{ gap: space[2] }}>
        <T tone="text2">Cancel this trek? Everyone in the group will see it as cancelled.</T>
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button label="Yes, cancel it" size="sm" variant="danger" onPress={() => cancel.mutate()} loading={cancel.isPending} />
          <Button label="Keep it" size="sm" variant="secondary" onPress={() => setMode('idle')} />
        </View>
      </View>
    ) : (
      <TextLink label="Cancel this trek" onPress={() => setMode('confirmCancel')} />
    );
  }

  if (mode === 'reported') return <T tone="text2">Thanks. We will take a look.</T>;

  if (mode === 'report') {
    return (
      <View style={{ gap: space[2] }}>
        <Input
          autoFocus
          multiline
          accessibilityLabel="What is wrong with this trek?"
          placeholder="What is wrong with this trek?"
          value={reason}
          onChangeText={setReason}
          maxLength={1000}
          style={{ minHeight: 80 }}
        />
        <ErrorNote message={error} />
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button
            label="Send report"
            size="sm"
            variant="secondary"
            disabled={reason.trim().length < 3}
            onPress={async () => {
              try {
                await fileReport(userId!, 'trek', trek.id, reason.trim());
                setMode('reported');
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          />
          <Button label="Never mind" size="sm" variant="ghost" onPress={() => setMode('idle')} />
        </View>
      </View>
    );
  }

  return <TextLink label="Report this trek" onPress={() => requireAuth(() => setMode('report'))} />;
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={{ alignSelf: 'flex-start' }}>
      <T v="small" tone="text3" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: space[3] },
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: space[3] },
  fact: { flexGrow: 1, flexBasis: 180, padding: space[4], gap: 4 },
});

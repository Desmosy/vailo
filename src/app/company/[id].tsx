import * as Clipboard from 'expo-clipboard';
import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CompanyForm } from '@/components/CompanyForm';
import { LicenceBadge } from '@/components/GuideSection';
import { Page } from '@/components/Page';
import { Tabs } from '@/components/StaffQueues';
import { TopBar } from '@/components/TopBar';
import { Avatar, Badge, Button, Card, Chip, Empty, ErrorNote, Field, Input, Loading, SectionTitle, T, VerifiedTick } from '@/components/ui';
import {
  managerLink,
  useCompanyAddGuide,
  useCompanyById,
  useCompanyGuideOffers,
  useCompanyGuides,
  useCompanyManagers,
  useCompanyOfferGuide,
  useCompanyOfferPorters,
  useCompanyPorterOffers,
  useCompanyPrivate,
  useCompanyTreks,
  useEndCompanyGuide,
  useOpenPorterRequests,
  useRemoveManager,
  useResetManagerLink,
  useTreksNeedingGuides,
  useUpdateCompany,
  useWithdrawGuideOffer,
  useWithdrawPorterOffer,
  type CompanyGuide,
  type PorterRequest,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { region as regionOf } from '@/lib/catalog';
import { eventState } from '@/lib/event';
import { rangeLabel, siteUrl, timeAgo } from '@/lib/format';
import type { Company, Event } from '@/lib/types';
import { space, useWide } from '@/theme';

type Tab = 'treks' | 'guides' | 'work' | 'porters' | 'settings';

/** A company's dashboard, for its managers: treks, Guides, offers and Porters. */
export default function CompanyDashboard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { ready, userId } = useAuth();
  const company = useCompanyById(id);
  const managers = useCompanyManagers(id);
  const [tab, setTab] = useState<Tab>('treks');
  const c = company.data ?? null;
  const isManager = !!userId && (managers.data ?? []).some((m) => m.user_id === userId);

  if (!ready || company.isLoading || managers.isLoading) return <Loading />;
  if (!c || !isManager) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Company" />
        <Page>
          <Empty title="Only the company's managers can see this" body="Ask a manager to send you the company's manager link." />
        </Page>
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={c.name} />
      <Page maxWidth={1100} footer={false}>
        <View style={{ gap: space[5] }}>
          <View style={{ gap: space[2] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
              <T v="h1" accessibilityRole="header">{c.name}</T>
              {c.verified_at ? <VerifiedTick size={20} what="this company's registration" /> : null}
            </View>
            {c.removed_at ? <Badge label="Removed by Synoh. Write to us to bring it back." tone="red" /> : null}
            <Link href={`/c/${c.slug}`}><T tone="text2" style={{ textDecorationLine: 'underline' }}>See the public page</T></Link>
          </View>
          <Tabs
            tabs={[
              { key: 'treks', label: 'Treks' },
              { key: 'guides', label: 'Guides' },
              { key: 'work', label: 'Offer a guide' },
              { key: 'porters', label: 'Porter requests' },
              { key: 'settings', label: 'Company details' },
            ]}
            value={tab}
            onChange={setTab}
          />
          {tab === 'treks' ? <TreksTab company={c} /> : null}
          {tab === 'guides' ? <GuidesTab company={c} /> : null}
          {tab === 'work' ? <OfferGuideTab company={c} /> : null}
          {tab === 'porters' ? <PortersTab company={c} /> : null}
          {tab === 'settings' ? <SettingsTab company={c} /> : null}
        </View>
      </Page>
    </View>
  );
}

// ---------------------------------------------------------------------------
// treks: the company's own, and where its Guides are going
// ---------------------------------------------------------------------------

function TrekRow({ e, extra }: { e: Event; extra?: string }) {
  const { userId } = useAuth();
  const s = eventState(e, userId);
  return (
    <Link href={`/t/${e.id}`} asChild>
      <Card style={{ padding: space[5], gap: space[1] }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[3], flexWrap: 'wrap' }}>
          <T v="h3">{e.title}</T>
          {e.status === 'cancelled' ? <Badge label="Cancelled" tone="red" /> : null}
        </View>
        <T tone="text2">{rangeLabel(e.start_date, e.end_date)} · {regionOf(e.region).name}</T>
        <T v="small" tone="text2">
          {s.going.length} going{e.capacity ? ` of ${e.capacity} places` : ''}
          {s.isHost ? ` · ${s.pending.length} asking to join` : ''}
          {s.isHost && s.waitlist.length ? ` · ${s.waitlist.length} on the waitlist` : ''}
          {extra ? ` · ${extra}` : ''}
        </T>
      </Card>
    </Link>
  );
}

function TreksTab({ company }: { company: Company }) {
  const treks = useCompanyTreks(company.id);
  const posted = treks.data?.posted ?? [];
  const guided = treks.data?.guided ?? [];
  return (
    <View style={{ gap: space[6] }}>
      <View style={{ gap: space[3] }}>
        <SectionTitle
          sub="Treks your company posted. The Host is the manager or guide who posted it."
          right={<Button label="Post a trek" onPress={() => router.push(`/create?company=${company.id}`)} />}>
          Your treks
        </SectionTitle>
        {treks.isLoading ? <Loading /> : posted.length ? posted.map((e) => <TrekRow key={e.id} e={e} extra={`Host ${e.host?.name ?? ''}`} />) : (
          <T tone="text2">No upcoming treks. Post one and it shows on your company page.</T>
        )}
      </View>
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Treks where a Host accepted your company's offer of a guide.">Your guides' treks</SectionTitle>
        {guided.length ? guided.map((e) => <TrekRow key={e.id} e={e} extra={e.guide_assignment?.guide.name} />) : (
          <T tone="text2">None yet. Offer your guides to treks that need one.</T>
        )}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// the company's Guides
// ---------------------------------------------------------------------------

function guideState(g: CompanyGuide): { label: string; tone: 'green' | 'amber' | 'neutral' } {
  if (g.confirmed_at) return { label: 'Confirmed', tone: 'green' };
  if (g.guide.profile_id) return { label: 'Waiting for the guide to confirm', tone: 'amber' };
  return { label: 'No Synoh account yet', tone: 'neutral' };
}

function GuidesTab({ company }: { company: Company }) {
  const guides = useCompanyGuides(company.id);
  const add = useCompanyAddGuide();
  const end = useEndCompanyGuide();
  const [licence, setLicence] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<'woman' | 'man' | 'other' | ''>('');
  const wide = useWide();

  return (
    <View style={{ gap: space[6] }}>
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="A guide can work with several companies and freelance too. Either of you can end it.">Your guides</SectionTitle>
        {guides.isLoading ? <Loading /> : (guides.data ?? []).map((g) => {
          const st = guideState(g);
          return (
            <Card key={g.guide_id} style={{ padding: space[5], gap: space[2] }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2], flexWrap: 'wrap' }}>
                <T v="h3">{g.guide.name}</T>
                <Badge label={st.label} tone={st.tone} />
              </View>
              <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'center', flexWrap: 'wrap' }}>
                <T v="small" tone="text2">Licence {g.guide.licence_number}</T>
                <LicenceBadge guide={g.guide} />
              </View>
              <Button variant="ghost" size="sm" label="Remove from company" style={{ alignSelf: 'flex-start' }}
                loading={end.isPending} onPress={() => end.mutate({ companyId: company.id, guideId: g.guide_id })} />
            </Card>
          );
        })}
        {!guides.isLoading && !guides.data?.length ? <T tone="text2">No guides yet. Add them by licence number below.</T> : null}
        <ErrorNote message={end.error?.message} />
      </View>

      <Card style={{ padding: space[5], gap: space[3] }}>
        <T v="h3">Add a guide</T>
        <T tone="text2">
          Add them by their licence number. If they have a Synoh account, they're asked to confirm. If they don't, you can offer them
          straight away and they confirm when they sign up. Our team checks every licence.
        </T>
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: space[3] }}>
          <View style={{ flex: 1 }}>
            <Field label="Licence number"><Input accessibilityLabel="Licence number" value={licence} onChangeText={setLicence} autoCapitalize="characters" maxLength={40} /></Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Name on the licence" hint="Only needed if they're new to Synoh."><Input accessibilityLabel="Name on the licence" value={name} onChangeText={setName} maxLength={80} /></Field>
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Phone"><Input accessibilityLabel="Guide phone" value={phone} onChangeText={setPhone} maxLength={30} keyboardType="phone-pad" /></Field>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          {(['woman', 'man', 'other'] as const).map((g) => (
            <Chip key={g} label={g === 'other' ? 'Another gender' : g === 'woman' ? 'Woman' : 'Man'} selected={gender === g} onPress={() => setGender(gender === g ? '' : g)} />
          ))}
        </View>
        <ErrorNote message={add.error?.message} />
        <Button
          label="Add guide"
          style={{ alignSelf: 'flex-start' }}
          loading={add.isPending}
          disabled={licence.trim().length < 3}
          onPress={() => add.mutate({ companyId: company.id, licence, name, phone, gender }, {
            onSuccess: () => { setLicence(''); setName(''); setPhone(''); setGender(''); },
          })}
        />
      </Card>
    </View>
  );
}

// ---------------------------------------------------------------------------
// offering a Guide to treks that need one
// ---------------------------------------------------------------------------

function OfferGuideTab({ company }: { company: Company }) {
  const treks = useTreksNeedingGuides(true);
  const guides = useCompanyGuides(company.id);
  const offers = useCompanyGuideOffers(company.id);
  const withdraw = useWithdrawGuideOffer();
  const ready = (guides.data ?? []).filter((g) => g.confirmed_at || !g.guide.profile_id).filter((g) => g.guide.licence_status !== 'rejected');
  const offered = new Set((offers.data ?? []).map((o) => o.event_id));
  const open = (treks.data ?? []).filter((e) => !offered.has(e.id) && e.company_id !== company.id);

  return (
    <View style={{ gap: space[6] }}>
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Waiting for the Host to accept or decline.">Your open offers</SectionTitle>
        {(offers.data ?? []).map((o) => (
          <Card key={o.id} style={{ padding: space[5], gap: space[1] }}>
            <T v="h3">{o.event?.title}</T>
            <T tone="text2">{o.guide.name}{o.rate_usd != null ? ` · $${o.rate_usd} for the trek` : ''} · offered {timeAgo(o.created_at)}</T>
            <Button variant="ghost" size="sm" label="Withdraw" style={{ alignSelf: 'flex-start' }} loading={withdraw.isPending} onPress={() => withdraw.mutate(o.id)} />
          </Card>
        ))}
        {!offers.data?.length ? <T tone="text2">None right now.</T> : null}
        <ErrorNote message={withdraw.error?.message} />
      </View>
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Treks with a place held for a guide and nobody in it yet.">Treks that need a guide</SectionTitle>
        {!ready.length ? <T tone="text2">Add a guide first, and wait for them to confirm if they have an account.</T> : null}
        {treks.isLoading ? <Loading /> : open.map((e) => <OfferGuideCard key={e.id} e={e} company={company} guides={ready} />)}
        {!treks.isLoading && !open.length ? <T tone="text2">No treks need a guide right now.</T> : null}
      </View>
    </View>
  );
}

function OfferGuideCard({ e, company, guides }: { e: Event; company: Company; guides: CompanyGuide[] }) {
  const offer = useCompanyOfferGuide();
  const [guideId, setGuideId] = useState<string | null>(null);
  const [rate, setRate] = useState('');
  const fits = guides.filter((g) => !e.female_guide_only || g.guide.gender === 'woman');
  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      <Link href={`/t/${e.id}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{e.title}</T></Link>
      <T tone="text2">{rangeLabel(e.start_date, e.end_date)} · {regionOf(e.region).name} · starts at {e.start_point}</T>
      {e.female_guide_only ? <T v="small" tone="text2">This trek asks for a woman guide.</T> : null}
      {fits.length ? (
        <>
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            {fits.map((g) => <Chip key={g.guide_id} label={g.guide.name} selected={guideId === g.guide_id} onPress={() => setGuideId(g.guide_id)} />)}
          </View>
          <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <View style={{ width: 200 }}>
              <Field label="Fee for the whole trek, US$" hint="The group pays the guide directly.">
                <Input accessibilityLabel="Guide fee" value={rate} onChangeText={setRate} keyboardType="number-pad" maxLength={5} />
              </Field>
            </View>
            <Button
              label="Offer this guide"
              disabled={!guideId}
              loading={offer.isPending}
              onPress={() => guideId && offer.mutate({ companyId: company.id, eventId: e.id, guideId, rate: rate ? parseInt(rate, 10) : null })}
            />
          </View>
        </>
      ) : null}
      <ErrorNote message={offer.error?.message} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Porter Requests
// ---------------------------------------------------------------------------

const PORTER_STATUS = { open: 'Waiting for the Host', accepted: 'Picked', declined: 'Declined', withdrawn: 'Withdrawn', lapsed: 'Another offer was picked' } as const;

function PortersTab({ company }: { company: Company }) {
  const requests = useOpenPorterRequests(true);
  const mine = useCompanyPorterOffers(company.id);
  const withdraw = useWithdrawPorterOffer();
  const offeredOn = new Set((mine.data ?? []).filter((o) => o.status === 'open').map((o) => o.request_id));

  return (
    <View style={{ gap: space[6] }}>
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Hosts asking for porters. Say how many you can send and who to call. The group pays the porters directly.">
          Open requests
        </SectionTitle>
        {requests.isLoading ? <Loading /> : (requests.data ?? []).map((r) => (
          <PorterRequestCard key={r.id} r={r} company={company} offered={offeredOn.has(r.id)} />
        ))}
        {!requests.isLoading && !requests.data?.length ? <T tone="text2">No open requests right now.</T> : null}
      </View>
      <View style={{ gap: space[3] }}>
        <SectionTitle>Your porter offers</SectionTitle>
        {(mine.data ?? []).map((o) => (
          <Card key={o.id} style={{ padding: space[5], gap: space[1] }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2], flexWrap: 'wrap' }}>
              <T v="h3">{o.porters} porter{o.porters === 1 ? '' : 's'} · {o.contact_name}</T>
              <Badge label={PORTER_STATUS[o.status]} tone={o.status === 'accepted' ? 'green' : o.status === 'open' ? 'blue' : 'neutral'} />
            </View>
            <T v="small" tone="text2">Offered {timeAgo(o.created_at)}</T>
            {o.status === 'open' ? (
              <Button variant="ghost" size="sm" label="Withdraw" style={{ alignSelf: 'flex-start' }} loading={withdraw.isPending} onPress={() => withdraw.mutate(o.id)} />
            ) : null}
          </Card>
        ))}
        {!mine.data?.length ? <T tone="text2">None yet.</T> : null}
        <ErrorNote message={withdraw.error?.message} />
      </View>
    </View>
  );
}

function PorterRequestCard({ r, company, offered }: { r: PorterRequest; company: Company; offered: boolean }) {
  const offer = useCompanyOfferPorters();
  const [porters, setPorters] = useState(String(r.porters));
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState(company.phone);
  const [rate, setRate] = useState('');
  const [note, setNote] = useState('');
  const e = r.event!;
  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      <Link href={`/t/${e.id}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{e.title}</T></Link>
      <T tone="text2">{rangeLabel(e.start_date, e.end_date)} · {regionOf(e.region).name} · starts at {e.start_point}</T>
      <T>Needs {r.porters} porter{r.porters === 1 ? '' : 's'}{r.note ? `: ${r.note}` : ''}</T>
      {offered ? <Badge label="You offered porters" tone="blue" /> : (
        <>
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            <View style={{ width: 110 }}><Field label="Porters"><Input accessibilityLabel="Porters" value={porters} onChangeText={setPorters} keyboardType="number-pad" maxLength={2} /></Field></View>
            <View style={{ flex: 1, minWidth: 160 }}><Field label="Who to call"><Input accessibilityLabel="Contact name" value={contactName} onChangeText={setContactName} maxLength={80} /></Field></View>
            <View style={{ flex: 1, minWidth: 160 }}><Field label="Their phone"><Input accessibilityLabel="Contact phone" value={contactPhone} onChangeText={setContactPhone} maxLength={30} keyboardType="phone-pad" /></Field></View>
            <View style={{ width: 170 }}><Field label="Per porter a day, US$"><Input accessibilityLabel="Rate per porter per day" value={rate} onChangeText={setRate} keyboardType="number-pad" maxLength={4} /></Field></View>
          </View>
          <Field label="Note for the Host"><Input accessibilityLabel="Note for the Host" value={note} onChangeText={setNote} maxLength={500} /></Field>
          <Button
            label="Offer porters"
            style={{ alignSelf: 'flex-start' }}
            loading={offer.isPending}
            disabled={!parseInt(porters, 10) || contactName.trim().length < 2 || contactPhone.trim().length < 5}
            onPress={() => offer.mutate({
              companyId: company.id, requestId: r.id, porters: parseInt(porters, 10), contactName, contactPhone,
              rate: rate ? parseInt(rate, 10) : null, note,
            })}
          />
        </>
      )}
      <ErrorNote message={offer.error?.message} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// details, managers and the manager link
// ---------------------------------------------------------------------------

function SettingsTab({ company }: { company: Company }) {
  const { userId } = useAuth();
  const priv = useCompanyPrivate(company.id);
  const managers = useCompanyManagers(company.id);
  const update = useUpdateCompany();
  const reset = useResetManagerLink();
  const remove = useRemoveManager();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  async function copy(token: string) {
    await Clipboard.setStringAsync(managerLink(token, siteUrl()));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <View style={{ gap: space[6] }}>
      {priv.isLoading ? <Loading /> : (
        <CompanyForm
          key={priv.data?.registration ?? ''}
          initial={{ ...company, website: company.website ?? '', registration: priv.data?.registration ?? '' }}
          submitLabel={saved ? 'Saved' : 'Save details'}
          pending={update.isPending}
          serverError={update.error?.message}
          onSubmit={(v) => update.mutate({ ...v, id: company.id }, { onSuccess: () => { setSaved(true); setTimeout(() => setSaved(false), 2000); } })}
        />
      )}
      <T v="small" tone="text3">Changing the name or registration takes the tick away until our team checks it again.</T>

      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Anyone with the manager link can become a manager. Send it only to people you trust, and make a new one if it gets out.">
          Managers
        </SectionTitle>
        {(managers.data ?? []).map((m) => (
          <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <Avatar person={m.profile} size={36} />
            <T style={{ flex: 1 }}>{m.profile.name}{m.user_id === userId ? ' (you)' : ''}</T>
            {(managers.data?.length ?? 0) > 1 ? (
              <Button variant="ghost" size="sm" label={m.user_id === userId ? 'Leave' : 'Remove'} loading={remove.isPending}
                onPress={() => remove.mutate({ companyId: company.id, userId: m.user_id }, {
                  onSuccess: () => { if (m.user_id === userId) router.replace('/companies'); },
                })} />
            ) : null}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          {priv.data ? <Button variant="secondary" size="sm" label={copied ? 'Link copied' : 'Copy manager link'} onPress={() => copy(priv.data!.manager_token)} /> : null}
          <Button variant="ghost" size="sm" label="Make a new link" loading={reset.isPending} onPress={() => reset.mutate(company.id, { onSuccess: (token) => void copy(token) })} />
        </View>
        <ErrorNote message={remove.error?.message ?? reset.error?.message} />
      </View>
    </View>
  );
}

import { Link, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CompanyForm } from '@/components/CompanyForm';
import { CompanyLogo, CompanyMediaEditor } from '@/components/CompanyMedia';
import { CountPicker } from '@/components/CountPicker';
import { FieldWithButton } from '@/components/FieldWithButton';
import { PhoneField, phoneOk } from '@/components/PhoneField';
import { LicenceBadge } from '@/components/GuideSection';
import { Page } from '@/components/Page';
import { Tabs } from '@/components/StaffQueues';
import { TopBar } from '@/components/TopBar';
import { Avatar, Badge, Button, Card, Chip, Empty, ErrorNote, Field, Input, Loading, NumberInput, SectionTitle, T, VerifiedTick } from '@/components/ui';
import {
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
  useCancelManagerInvite,
  useInviteManager,
  useManagerInvites,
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
import { MAX_DAY_FEE, MAX_TREK_FEE, feeProblem, rangeLabel, timeAgo } from '@/lib/format';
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
  const porterRequests = useOpenPorterRequests(!!userId);
  const porterOffers = useCompanyPorterOffers(id ?? null);
  const offeredOn = new Set((porterOffers.data ?? []).filter((o) => o.status === 'open').map((o) => o.request_id));
  const newRequests = (porterRequests.data ?? []).filter((r) => !offeredOn.has(r.id)).length;
  const c = company.data ?? null;
  const isManager = !!userId && (managers.data ?? []).some((m) => m.user_id === userId);

  if (!ready || company.isLoading || managers.isLoading) return <Loading />;
  if (!c || !isManager) {
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Company" />
        <Page>
          <Empty title="Only the company's managers can see this" body="Ask one of them to invite you by email." />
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
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3], flexWrap: 'wrap' }}>
              <CompanyLogo company={c} size={48} />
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
              { key: 'porters', label: 'Porter requests', badge: newRequests },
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

const tidyName = (v: string) => v.trim().replace(/\s+/g, ' ');
const sameName = (a: string, b: string) => tidyName(a).toLowerCase() === tidyName(b).toLowerCase();

function GuidesTab({ company }: { company: Company }) {
  const guides = useCompanyGuides(company.id);
  const add = useCompanyAddGuide();
  const end = useEndCompanyGuide();
  const [licence, setLicence] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [gender, setGender] = useState<'woman' | 'man' | 'other' | ''>('');
  const wide = useWide();
  const lic = licence.trim().toUpperCase();
  const already = (guides.data ?? []).find((g) => g.guide.licence_number === lic);
  // Two guides can share a name, but it is more often one person with a mistyped licence, so ask first.
  const twin = already ? undefined : (guides.data ?? []).find((g) => sameName(g.guide.name, name));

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
            <Field label="Their phone" hint="Only needed if they're new to Synoh. Otherwise we use their own."><PhoneField accessibilityLabel="Guide phone" value={phone} onChange={setPhone} defaultCountry="NP" /></Field>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
          {(['woman', 'man', 'other'] as const).map((g) => (
            <Chip key={g} label={g === 'other' ? 'Another gender' : g === 'woman' ? 'Woman' : 'Man'} selected={gender === g} onPress={() => setGender(gender === g ? '' : g)} />
          ))}
        </View>
        {twin ? (
          <T v="small" tone="red">
            You already have a guide called {twin.guide.name}, licence {twin.guide.licence_number}. If this is the same person, don't add them
            again. If it's someone else with the same name, check the licence number and go ahead.
          </T>
        ) : null}
        <ErrorNote message={already ? `${already.guide.name} is already one of your guides.` : add.error?.message} />
        <Button
          label={twin ? 'Add a different guide with this name' : 'Add guide'}
          style={{ alignSelf: 'flex-start' }}
          loading={add.isPending}
          disabled={lic.length < 3 || guides.isLoading || !!already}
          onPress={() => add.mutate({ companyId: company.id, licence, name: tidyName(name), phone, gender }, {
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
  const fits = guides.filter((g) => !e.female_guide_only || g.guide.gender === 'woman');
  const [picked, setGuideId] = useState<string | null>(null);
  const guideId = picked ?? (fits.length === 1 ? fits[0].guide_id : null);
  const chosen = fits.find((g) => g.guide_id === guideId);
  const [rate, setRate] = useState('');
  const rateIssue = feeProblem(rate, MAX_TREK_FEE);
  // Guides who share a name are told apart by their licence.
  const chipLabel = (g: CompanyGuide) =>
    fits.some((o) => o.guide_id !== g.guide_id && sameName(o.guide.name, g.guide.name)) ? `${g.guide.name} (${g.guide.licence_number})` : g.guide.name;
  return (
    <Card style={{ padding: space[5], gap: space[2] }}>
      <Link href={`/t/${e.id}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{e.title}</T></Link>
      <T tone="text2">{rangeLabel(e.start_date, e.end_date)} · {regionOf(e.region).name} · starts at {e.start_point}</T>
      {e.female_guide_only ? <T v="small" tone="text2">This trek asks for a woman guide.</T> : null}
      {guides.length && !fits.length ? <T v="small" tone="text2">None of your guides fit this trek.</T> : null}
      {fits.length ? (
        <>
          <View style={{ flexDirection: 'row', gap: space[2], flexWrap: 'wrap' }}>
            {fits.map((g) => <Chip key={g.guide_id} label={chipLabel(g)} selected={guideId === g.guide_id} onPress={() => setGuideId(g.guide_id)} />)}
          </View>
          <View style={{ maxWidth: 260 }}>
            <Field label="Fee for the whole trek, US$" hint="Optional. The group pays the guide directly.">
              <NumberInput accessibilityLabel="Guide fee" value={rate} onChangeText={setRate} maxLength={5} />
            </Field>
          </View>
          <ErrorNote message={rateIssue} />
          <Button
            label={chosen ? `Offer ${chipLabel(chosen)}` : 'Pick a guide'}
            style={{ alignSelf: 'flex-start' }}
            disabled={!guideId || !!rateIssue}
            loading={offer.isPending}
            onPress={() => guideId && offer.mutate({ companyId: company.id, eventId: e.id, guideId, rate: rate ? parseInt(rate, 10) : null })}
          />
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
  const offers = mine.data ?? [];
  const offeredOn = new Set(offers.filter((o) => o.status === 'open').map((o) => o.request_id));
  const open = (requests.data ?? []).filter((r) => !offeredOn.has(r.id));
  // The contact from the company's last offer, so a manager types it once.
  const last = offers[0];
  const contact = { name: last?.contact_name ?? '', phone: last?.contact_phone ?? company.phone };

  return (
    <View style={{ gap: space[6] }}>
      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Hosts who need porters. Send an offer; the Host calls your contact and pays the porters directly.">
          Hosts asking for porters
        </SectionTitle>
        {requests.isLoading ? <Loading /> : open.map((r) => <PorterRequestCard key={r.id} r={r} company={company} contact={contact} />)}
        {!requests.isLoading && !open.length ? <T tone="text2">No new requests right now.</T> : null}
      </View>
      <View style={{ gap: space[3] }}>
        <SectionTitle>Your porter offers</SectionTitle>
        {offers.map((o) => {
          const e = o.request?.event;
          return (
            <Card key={o.id} style={{ padding: space[5], gap: space[1] }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space[2], flexWrap: 'wrap' }}>
                {e ? (
                  <Link href={`/t/${e.id}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{e.title}</T></Link>
                ) : (
                  <T v="h3">A trek</T>
                )}
                <Badge label={PORTER_STATUS[o.status]} tone={o.status === 'accepted' ? 'green' : o.status === 'open' ? 'blue' : 'neutral'} />
              </View>
              <T tone="text2">
                {e ? `${rangeLabel(e.start_date, e.end_date)} · ` : ''}
                {o.porters} porter{o.porters === 1 ? '' : 's'}{o.rate_usd != null ? ` at $${o.rate_usd} a day` : ''} · offered {timeAgo(o.created_at)}
              </T>
              {o.status === 'accepted' ? <T v="small" tone="text2">The Host will call {o.contact_name} on {o.contact_phone}.</T> : null}
              {o.status === 'open' ? (
                <Button variant="ghost" size="sm" label="Withdraw" style={{ alignSelf: 'flex-start' }} loading={withdraw.isPending} onPress={() => withdraw.mutate(o.id)} />
              ) : null}
            </Card>
          );
        })}
        {!offers.length ? <T tone="text2">None yet.</T> : null}
        <ErrorNote message={withdraw.error?.message} />
      </View>
    </View>
  );
}

function PorterRequestCard({ r, company, contact }: { r: PorterRequest; company: Company; contact: { name: string; phone: string } }) {
  const offer = useCompanyOfferPorters();
  const [open, setOpen] = useState(false);
  const [porters, setPorters] = useState(r.porters);
  const [rate, setRate] = useState('');
  const [editContact, setEditContact] = useState(!contact.name || !phoneOk(contact.phone));
  const [contactName, setContactName] = useState(contact.name);
  const [contactPhone, setContactPhone] = useState(contact.phone);
  const [note, setNote] = useState('');
  const e = r.event!;
  const rateIssue = feeProblem(rate, MAX_DAY_FEE);
  const contactOk = contactName.trim().length >= 2 && phoneOk(contactPhone);
  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <View style={{ gap: space[1] }}>
        <Link href={`/t/${e.id}`}><T v="h3" style={{ textDecorationLine: 'underline' }}>{e.title}</T></Link>
        <T tone="text2">{rangeLabel(e.start_date, e.end_date)} · {regionOf(e.region).name} · starts at {e.start_point}</T>
        <T>Needs {r.porters} porter{r.porters === 1 ? '' : 's'}{r.note ? ` · ${r.note}` : ''}</T>
      </View>
      {!open ? (
        <Button label="Offer porters" size="sm" style={{ alignSelf: 'flex-start' }} onPress={() => setOpen(true)} />
      ) : (
        <View style={{ gap: space[4] }}>
          <View style={{ flexDirection: 'row', gap: space[5], flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <Field label="How many you can send">
              <CountPicker value={porters} onChange={setPorters} noun="porter" />
            </Field>
            <View style={{ width: 180 }}>
              <Field label="US$ a porter a day" hint="Optional">
                <NumberInput accessibilityLabel="Rate per porter per day" value={rate} onChangeText={setRate} maxLength={4} />
              </Field>
            </View>
          </View>
          {editContact ? (
            <View style={{ flexDirection: 'row', gap: space[3], flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Field label="Who the Host calls"><Input accessibilityLabel="Contact name" value={contactName} onChangeText={setContactName} maxLength={80} /></Field>
              </View>
              <View style={{ flex: 1, minWidth: 180 }}>
                <Field label="Their phone"><PhoneField accessibilityLabel="Contact phone" value={contactPhone} onChange={setContactPhone} defaultCountry="NP" /></Field>
              </View>
            </View>
          ) : null}
          {editContact && contactPhone.trim() && !phoneOk(contactPhone) ? (
            <T v="small" tone="red">That phone number does not look right. Check the country code and the number.</T>
          ) : null}
          {editContact ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], flexWrap: 'wrap' }}>
              <T tone="text2">The Host calls {contactName} on {contactPhone}</T>
              <Button variant="ghost" size="sm" label="Change" onPress={() => setEditContact(true)} />
            </View>
          )}
          <Field label="Note for the Host" hint="Optional">
            <Input accessibilityLabel="Note for the Host" value={note} onChangeText={setNote} maxLength={500} />
          </Field>
          <View style={{ flexDirection: 'row', gap: space[2] }}>
            <Button
              label={`Offer ${porters} porter${porters === 1 ? '' : 's'}`}
              size="sm"
              loading={offer.isPending}
              disabled={!contactOk || !!rateIssue}
              onPress={() => offer.mutate({
                companyId: company.id, requestId: r.id, porters, contactName, contactPhone,
                rate: rate ? parseInt(rate, 10) : null, note,
              })}
            />
            <Button label="Not now" variant="ghost" size="sm" onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
      <ErrorNote message={rateIssue ?? offer.error?.message} />
    </Card>
  );
}

// ---------------------------------------------------------------------------
// details, managers and their invites
// ---------------------------------------------------------------------------

function SettingsTab({ company }: { company: Company }) {
  const { userId } = useAuth();
  const priv = useCompanyPrivate(company.id);
  const managers = useCompanyManagers(company.id);
  const update = useUpdateCompany();
  const remove = useRemoveManager();
  const invites = useManagerInvites(company.id);
  const invite = useInviteManager();
  const cancel = useCancelManagerInvite();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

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

      <CompanyMediaEditor company={company} />

      <View style={{ gap: space[3] }}>
        <SectionTitle sub="Managers post the company's treks, add its guides and send offers. Invite someone by email: only the Synoh account with that email can accept.">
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
        {(invites.data ?? []).map((i) => (
          <View key={i.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <T style={{ flex: 1 }} tone="text2">{i.email} · invited {timeAgo(i.created_at)}, not accepted yet</T>
            <Button variant="ghost" size="sm" label="Cancel" loading={cancel.isPending} onPress={() => cancel.mutate(i.id)} />
          </View>
        ))}
        <FieldWithButton
          label="Invite a manager"
          hint="We email them a link. It works once, for 7 days."
          input={
            <Input
              accessibilityLabel="Email of the new manager"
              value={email}
              onChangeText={(v) => { setEmail(v); setSentTo(null); }}
              autoCapitalize="none"
              keyboardType="email-address"
              maxLength={254}
              placeholder="name@example.com"
            />
          }
          button={
            <Button
              label="Send invite"
              disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email.trim())}
              loading={invite.isPending}
              onPress={() => invite.mutate({ companyId: company.id, email: email.trim() }, { onSuccess: () => { setSentTo(email.trim()); setEmail(''); } })}
            />
          }
        />
        {sentTo ? <T v="small" tone="green">Invite sent to {sentTo}.</T> : null}
        <ErrorNote message={remove.error?.message ?? invite.error?.message ?? cancel.error?.message} />
      </View>
    </View>
  );
}

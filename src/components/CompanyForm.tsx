import { useState } from 'react';
import { View } from 'react-native';

import { PhoneField, phoneProblem } from '@/components/PhoneField';
import { Button, ErrorNote, Field, Input, T } from '@/components/ui';
import type { CompanyDetails } from '@/lib/api';
import { space } from '@/theme';

/** A company's details, for making one or changing it. */
export function CompanyForm({ initial, submitLabel, pending, serverError, onSubmit }: {
  initial?: Partial<CompanyDetails>;
  submitLabel: string;
  pending: boolean;
  serverError?: string | null;
  onSubmit: (v: CompanyDetails) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [about, setAbout] = useState(initial?.about ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [website, setWebsite] = useState(initial?.website ?? '');
  const [registration, setRegistration] = useState(initial?.registration ?? '');
  const [error, setError] = useState<string | null>(null);

  function submit() {
    if (name.trim().length < 2) return setError('Add the company name.');
    const phoneIssue = phoneProblem(phone);
    if (phoneIssue) return setError(phoneIssue === 'Add a phone number.' ? 'Add a phone number Hosts can call.' : phoneIssue);
    if (registration.trim().length < 2) return setError('Add your registration number.');
    const site = website.trim();
    if (site && !/^https?:\/\//.test(site)) return setError('Start the website with https://');
    setError(null);
    onSubmit({ name: name.trim(), about: about.trim(), phone: phone.trim(), website: site, registration: registration.trim() });
  }

  return (
    <View style={{ gap: space[4] }}>
      <T v="small" tone="text2">Fields marked * are needed.</T>
      <Field label="Company name *">
        <Input accessibilityLabel="Company name" value={name} onChangeText={setName} maxLength={80} placeholder="Himalayan Footsteps Treks" />
      </Field>
      <Field label="About the company" hint="Shown on your company page. Where you trek, how long you've been running, languages your guides speak.">
        <Input accessibilityLabel="About the company" value={about} onChangeText={setAbout} maxLength={2000} multiline style={{ minHeight: 110 }} />
      </Field>
      <Field label="Phone *" hint="Shown on your company page, so Hosts can call you.">
        <PhoneField accessibilityLabel="Phone" value={phone} onChange={setPhone} defaultCountry="NP" />
      </Field>
      <Field label="Website">
        <Input accessibilityLabel="Website" value={website} onChangeText={setWebsite} maxLength={200} autoCapitalize="none" placeholder="https://" />
      </Field>
      <Field
        label="Registration *"
        hint="Your Nepal Tourism Board licence or TAAN membership number. Only your managers and the Synoh team see it. We check it and add a tick to your name.">
        <Input accessibilityLabel="Registration" value={registration} onChangeText={setRegistration} maxLength={100} placeholder="NTB 1234/075" />
      </Field>
      <ErrorNote message={error ?? serverError} />
      <Button label={submitLabel} loading={pending} onPress={submit} style={{ alignSelf: 'flex-start' }} />
    </View>
  );
}

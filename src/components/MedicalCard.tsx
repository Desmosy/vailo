import { useState } from 'react';
import { Switch, View } from 'react-native';

import { Button, Card, ErrorNote, Input, T } from '@/components/ui';
import { useMedicalReads, useMyMedical, useSaveMedical } from '@/lib/api';
import { shortDate } from '@/lib/format';
import type { MedicalInfo } from '@/lib/types';
import { space, useTheme, web } from '@/theme';

/** The signed-in person's Medical Info: private, shared only around trek dates. */
export function MedicalCard({ userId }: { userId: string }) {
  const medical = useMyMedical(userId);
  if (medical.isLoading) return null;
  // Keyed on the saved row, so the form starts from what is stored.
  return <MedicalForm key={medical.data?.updated_at ?? 'new'} userId={userId} stored={medical.data ?? null} />;
}

function MedicalForm({ userId, stored }: { userId: string; stored: MedicalInfo | null }) {
  const t = useTheme();
  const save = useSaveMedical(userId);
  const reads = useMedicalReads(userId);
  const [notes, setNotes] = useState(stored?.notes ?? '');
  const [hide, setHide] = useState(stored?.hide_from_host ?? false);
  const [saved, setSaved] = useState(false);

  const dirty = notes !== (stored?.notes ?? '') || hide !== (stored?.hide_from_host ?? false);

  return (
    <Card style={{ padding: space[5], gap: space[3] }}>
      <T v="h3">Medical info</T>
      <T v="small" tone="text2">
        Private. Your host and guide can read it from 3 days before a trek until it ends. Outside that, only our team can release it, if your emergency
        contact or a rescue service asks, and we tell you when we do.
      </T>
      <Input
        multiline
        accessibilityLabel="Medical info"
        placeholder="Conditions, allergies, medicines, blood type. Anything a guide should know in an emergency."
        value={notes}
        onChangeText={(v) => {
          setNotes(v);
          setSaved(false);
        }}
        maxLength={2000}
        style={{ minHeight: 96 }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <T v="strong">Hide from the host</T>
          <T v="small" tone="text2">
            The guide still sees it, so they can help in an emergency.
          </T>
        </View>
        <Switch
          accessibilityLabel="Hide from the host"
          value={hide}
          onValueChange={(v) => {
            setHide(v);
            setSaved(false);
          }}
          trackColor={{ true: t.text, false: t.borderStrong }}
          thumbColor="#FFFCF5"
          {...web({ activeThumbColor: '#FFFCF5' })}
        />
      </View>
      <ErrorNote message={save.error?.message} />
      <Button
        label={saved && !dirty ? 'Saved' : 'Save medical info'}
        size="sm"
        variant="secondary"
        style={{ alignSelf: 'flex-start' }}
        disabled={!dirty}
        loading={save.isPending}
        onPress={() => save.mutate({ notes: notes.trim(), hide_from_host: hide }, { onSuccess: () => setSaved(true) })}
      />
      {(reads.data ?? []).length > 0 ? (
        <View style={{ gap: 2 }}>
          <T v="label">Who has read it</T>
          {reads.data!.map((r) => (
            <T key={r.id} v="small" tone="text2">
              {r.read_as === 'staff' ? 'Our team' : `The ${r.read_as}`}
              {r.event ? ` of ${r.event.title}` : ''}, {shortDate(r.created_at.slice(0, 10))}
            </T>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

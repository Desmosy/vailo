import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Button, Empty, Loading, T } from '@/components/ui';
import { useEditEvent, useEvent } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { describeEdit, eventState } from '@/lib/event';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/** The host changes a trek that hasn't started. Big changes ask everyone to reconfirm. */
export default function EditEvent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, ready } = useAuth();
  const event = useEvent(id);
  const edit = useEditEvent(id);

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in');
  }, [ready, userId]);

  if (!userId || event.isLoading) return <Loading />;
  const e = event.data;
  const s = e ? eventState(e, userId) : null;

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Edit trek" />
      <Page maxWidth={1120} footer={false}>
        {!e || !s ? (
          <Empty title="Trek not found" body="This link may be old." />
        ) : !s.isHost ? (
          <Empty title="Only the host can edit this trek" body="Ask the host in the questions on the trek page." />
        ) : s.isCancelled || s.hasStarted ? (
          <Empty title="This trek can't be changed" body={s.isCancelled ? 'It was cancelled.' : 'It has already started.'} />
        ) : (
          <EventForm
            userId={userId}
            initial={e}
            submitLabel="Save changes"
            pending={edit.isPending}
            serverError={edit.error?.message}
            beforeSubmit={(values) => (
              <>
                <PlanLengthNote event={e} start={values.start_date} end={values.end_date} />
                <ChangeNote big={describeEdit(e, values).big} others={s.going.length - 1} />
              </>
            )}
            onSubmit={(values) => {
              const { changes, changed } = describeEdit(e, values);
              if (!changed) return router.back();
              // Go back to the trek page underneath rather than stacking a second copy of it.
              edit.mutate(changes, { onSuccess: () => (router.canGoBack() ? router.back() : router.replace(`/t/${id}`)) });
            }}
          />
        )}
      </Page>
    </View>
  );
}

function ChangeNote({ big, others }: { big: string[]; others: number }) {
  const t = useTheme();
  if (others <= 0) return null;
  const people = others === 1 ? 'the 1 person' : `all ${others} people`;
  return (
    <View style={{ backgroundColor: big.length ? t.amberBg : t.pill, borderRadius: radius.md, padding: space[4], gap: 2 }}>
      <T v="strong" tone={big.length ? 'amber' : 'text'}>
        {big.length ? 'This is a big change' : 'Members will be told'}
      </T>
      <T v="small" tone="text2">
        {big.length
          ? `Changing ${big.join(', ')} asks ${people} in the group to reconfirm. Anyone who drops out because of it has no penalty.`
          : `We let ${people} in the group know what changed. Raising the minimum level only applies to new requests.`}
      </T>
    </View>
  );
}

const nightsBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** A Trek Plan has a place for every night, so the trek's length changes in the plan, not here. */
function PlanLengthNote({ event, start, end }: { event: Event; start: string; end: string }) {
  const t = useTheme();
  if (!event.plan_days || !start || !end) return null;
  const was = nightsBetween(event.start_date, event.end_date);
  if (nightsBetween(start, end) === was) return null;
  return (
    <View style={{ backgroundColor: t.redBg, borderRadius: radius.md, padding: space[4], gap: space[2] }}>
      <T v="strong" tone="red">
        Change the length in the Trek Plan
      </T>
      <T v="small" tone="text2">
        This trek has a Trek Plan for {was} nights. Moving the start date keeps the plan, but to make the trek longer or shorter, add or drop nights in the
        Trek Plan so every night has a place to sleep.
      </T>
      <Button label="Open the Trek Plan" size="sm" variant="secondary" onPress={() => router.push(`/plan/${event.id}`)} />
    </View>
  );
}

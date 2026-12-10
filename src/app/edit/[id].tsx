import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Empty, Loading, T } from '@/components/ui';
import { useEditEvent, useEvent, useMeetingPoint } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { describeEdit, eventState } from '@/lib/event';
import { radius, space, useTheme } from '@/theme';

/** The host changes a trek that hasn't started. Big changes ask everyone to reconfirm. */
export default function EditEvent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, ready } = useAuth();
  const event = useEvent(id);
  const edit = useEditEvent(id);
  const meeting = useMeetingPoint(id, !!userId && event.data?.host_id === userId);

  useEffect(() => {
    if (ready && !userId) router.replace('/sign-in');
  }, [ready, userId]);

  if (!userId || event.isLoading || meeting.isLoading) return <Loading />;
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
            initialMeeting={meeting.data}
            submitLabel="Save changes"
            pending={edit.isPending}
            serverError={edit.error?.message}
            beforeSubmit={(values) => <ChangeNote big={describeEdit(e, values).big} others={s.going.length - 1} />}
            onSubmit={(values, next) => {
              const { changes, changed } = describeEdit(e, values);
              const was = meeting.data ?? null;
              const meetingChanged = (was?.place ?? '') !== (next?.place ?? '') || (was?.time_note ?? null) !== (next?.time_note ?? null);
              if (!changed && !meetingChanged) return router.back();
              // Go back to the trek page underneath rather than stacking a second copy of it.
              edit.mutate(
                { changes: changed ? changes : null, meeting: meetingChanged ? next : undefined },
                { onSuccess: () => (router.canGoBack() ? router.back() : router.replace(`/t/${id}`)) },
              );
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

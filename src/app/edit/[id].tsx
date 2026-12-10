import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { EventForm } from '@/components/EventForm';
import { Page } from '@/components/Page';
import { TopBar } from '@/components/TopBar';
import { Sheet } from '@/components/Sheet';
import { Button, Empty, Loading, T } from '@/components/ui';
import { useEditEvent, useEvent, useMeetingPoint } from '@/lib/api';
import type { EventEdit, MeetingPoint } from '@/lib/types';
import { useAuth } from '@/lib/auth';
import { describeEdit, eventState } from '@/lib/event';
import { radius, space, useTheme } from '@/theme';

/** The host changes a trek that hasn't started. Big changes ask everyone to reconfirm. */
export default function EditEvent() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId, ready } = useAuth();
  const event = useEvent(id);
  const edit = useEditEvent(id);
  // A big change waiting for the host to confirm it, with what it will tell the group.
  const [confirm, setConfirm] = useState<{ big: string[]; others: number; save: { changes: EventEdit | null; meeting?: MeetingPoint | null } } | null>(null);
  const done = () => (router.canGoBack() ? router.back() : router.replace(`/t/${id}`));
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
              const save = { changes: changed ? changes : null, meeting: meetingChanged ? next : undefined };
              const { big } = describeEdit(e, values);
              const others = s.going.length - 1;
              // A big change asks everyone to reconfirm: say so once more before saving.
              if (big.length && others > 0) return setConfirm({ big, others, save });
              // Go back to the trek page underneath rather than stacking a second copy of it.
              edit.mutate(save, { onSuccess: done });
            }}
          />
        )}
      </Page>
      <Sheet
        visible={!!confirm}
        onClose={() => setConfirm(null)}
        title="This is a big change"
        body={
          confirm
            ? `Changing ${confirm.big.join(', ')} asks ${confirm.others === 1 ? 'the 1 person' : `all ${confirm.others} people`} in the group to reconfirm. We tell them now. Anyone who drops out because of it has no penalty.`
            : undefined
        }>
        <View style={{ gap: space[2] }}>
          <Button
            label="Save and tell the group"
            size="lg"
            full
            loading={edit.isPending}
            onPress={() =>
              confirm &&
              edit.mutate(confirm.save, {
                onSuccess: () => {
                  setConfirm(null);
                  done();
                },
                onError: () => setConfirm(null),
              })
            }
          />
          <Button label="Keep editing" size="lg" variant="ghost" full onPress={() => setConfirm(null)} />
        </View>
      </Sheet>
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

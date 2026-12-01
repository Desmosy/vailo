import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, ErrorNote, Input, T } from '@/components/ui';
import { addDays, today } from '@/lib/format';
import { stayLine, type Place } from '@/lib/routePack';
import { STAY_CUTOFF_DAYS, useAskForBeds, useCancelStay, type StayRequest } from '@/lib/stays';
import type { Event } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/** Whether the Host can still ask for beds through Vailo. */
export const canAskForBeds = (event: Event) => today() <= addDays(event.start_date, -STAY_CUTOFF_DAYS);

/**
 * Under one Night of "Where we sleep": the Stay Request for it, if any, and
 * for the Host a way to ask for beds at one of the Stop's Teahouses.
 */
export function NightStay({
  event,
  night,
  stopName,
  request,
  isHost,
  teahouses,
  groupSize,
}: {
  event: Event;
  night: number;
  stopName: string;
  request: StayRequest | undefined;
  isHost: boolean;
  /** The Stop's Teahouses from the Route Pack (Host only). */
  teahouses: Place[];
  groupSize: number;
}) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const cancel = useCancelStay(event.id);
  const live = request && (request.status === 'asked' || request.status === 'confirmed');
  const askable = isHost && !live && canAskForBeds(event) && teahouses.some((h) => h.stay?.season !== 'closed');

  return (
    <View style={{ gap: space[1], marginTop: 2 }}>
      {request ? <StayLine request={request} /> : null}
      {isHost && live ? (
        <Pressable accessibilityRole="button" onPress={() => cancel.mutate(request!.id)} style={{ alignSelf: 'flex-start' }}>
          <T v="micro" tone="text3" style={{ textDecorationLine: 'underline' }}>
            {cancel.isPending ? 'Cancelling…' : 'Cancel this request'}
          </T>
        </Pressable>
      ) : null}
      <ErrorNote message={cancel.error?.message} />
      {askable && !open ? (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={{ alignSelf: 'flex-start' }}>
          <T v="micro" tone="text2" style={{ textDecorationLine: 'underline' }}>
            Ask for beds in {stopName}
          </T>
        </Pressable>
      ) : null}
      {askable && open ? (
        <AskForm event={event} night={night} teahouses={teahouses} groupSize={groupSize} onDone={() => setOpen(false)} bg={t.pill} />
      ) : null}
    </View>
  );
}

function StayLine({ request: r }: { request: StayRequest }) {
  const t = useTheme();
  const tone = r.status === 'confirmed' ? 'green' : r.status === 'asked' ? 'text2' : r.status === 'declined' ? 'red' : 'text3';
  const bg = r.status === 'confirmed' ? t.greenBg : r.status === 'declined' ? t.redBg : t.pill;
  const text =
    r.status === 'confirmed'
      ? `Beds confirmed at ${r.teahouse_name} for ${r.beds}. Each person pays the teahouse.`
      : r.status === 'asked'
        ? `Asked ${r.teahouse_name} for ${r.beds} beds. We are ringing them.`
        : r.status === 'declined'
          ? `${r.teahouse_name} can't take the group${r.reason ? `: ${r.reason}` : '.'}`
          : `The request to ${r.teahouse_name} was cancelled. ${r.reason ?? ''}`;
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.sm, paddingVertical: 6, paddingHorizontal: space[2], alignSelf: 'flex-start' }}>
      <T v="small" tone={tone}>
        {text}
      </T>
    </View>
  );
}

function AskForm({
  event,
  night,
  teahouses,
  groupSize,
  onDone,
  bg,
}: {
  event: Event;
  night: number;
  teahouses: Place[];
  groupSize: number;
  onDone: () => void;
  bg: string;
}) {
  const t = useTheme();
  const ask = useAskForBeds(event.id);
  const open = teahouses.filter((h) => h.stay?.season !== 'closed');
  const [pick, setPick] = useState<string | null>(null);
  const [beds, setBeds] = useState(String(Math.max(1, groupSize)));
  const [note, setNote] = useState('');
  const n = Number(beds);
  const bad = !Number.isInteger(n) || n < 1 || n > 30;

  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.md, padding: space[3], gap: space[2] }}>
      <T v="small" tone="text2">
        Pick a teahouse. We ring it and tell you what it says. Each person pays the teahouse when you get there; nothing is paid through Vailo.
      </T>
      <View style={{ gap: space[1] }}>
        {open.map((h) => {
          const on = pick === h.id;
          const line = stayLine(h.stay);
          return (
            <Pressable
              key={h.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setPick(h.id)}
              style={{
                borderWidth: on ? 1.5 : 1,
                borderColor: on ? t.text : t.border,
                backgroundColor: t.bg,
                borderRadius: radius.md,
                paddingVertical: space[2],
                paddingHorizontal: space[3],
              }}>
              <T v="label">{h.name}</T>
              {line ? (
                <T v="micro" tone="text2">
                  {line}
                </T>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
        <T v="label">Beds</T>
        <Input accessibilityLabel="Beds" value={beds} onChangeText={setBeds} keyboardType="number-pad" maxLength={2} style={{ width: 72 }} />
      </View>
      <Input accessibilityLabel="Note for the teahouse" placeholder="Note, optional (for example: two rooms)" value={note} onChangeText={setNote} maxLength={300} />
      <ErrorNote message={bad ? 'Ask for between 1 and 30 beds.' : ask.error?.message} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button
          label="Ask for beds"
          size="sm"
          disabled={!pick || bad}
          loading={ask.isPending}
          onPress={() => pick && ask.mutate({ night, teahouseId: pick, beds: n, note: note.trim() }, { onSuccess: onDone })}
        />
        <Button label="Cancel" size="sm" variant="secondary" onPress={onDone} />
      </View>
    </View>
  );
}

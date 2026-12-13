import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Badge, Button, ErrorNote, T } from '@/components/ui';
import { useRespondToRequest } from '@/lib/api';
import { compactRange } from '@/lib/format';
import type { RequestWithEvent } from '@/lib/types';
import { radius, space, useTheme } from '@/theme';

/**
 * A Join Request at the top of a Direct message thread: the Event, the note the
 * person sent with it, and, for the Host while it waits, Approve and Decline.
 * After a decision the card stays and says what was decided.
 */
export function RequestCard({ request, me }: { request: RequestWithEvent; me: string }) {
  const t = useTheme();
  const respond = useRespondToRequest();
  const amHost = request.event.host_id === me;
  const waiting = request.status === 'pending' || request.status === 'waitlisted';
  const first = request.profile.name.split(' ')[0];
  const who = amHost ? first : 'You';

  return (
    <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: radius.md, padding: space[3], gap: space[2], backgroundColor: t.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
        <Link href={`/t/${request.event.id}`} asChild>
          <Pressable accessibilityRole="link" style={{ flex: 1 }}>
            <T v="label" numberOfLines={1}>
              {who} asked to join {request.event.title}
            </T>
            <T v="small" tone="text2">
              {compactRange(request.event.start_date, request.event.end_date)}
              {request.status === 'waitlisted' ? ' · on the waitlist' : ''}
            </T>
          </Pressable>
        </Link>
        {waiting ? (
          amHost ? null : <Badge label="Waiting" tone="amber" />
        ) : (
          <Badge label={request.status === 'approved' ? 'Approved' : 'Declined'} tone={request.status === 'approved' ? 'green' : 'neutral'} />
        )}
      </View>
      {request.note ? (
        <View style={{ backgroundColor: t.pill, borderRadius: radius.md, paddingVertical: space[2], paddingHorizontal: space[3] }}>
          <T>{request.note}</T>
        </View>
      ) : null}
      {amHost && waiting ? (
        <View style={{ flexDirection: 'row', gap: space[2] }}>
          <Button
            label="Approve"
            size="sm"
            loading={respond.isPending && respond.variables?.approve === true}
            disabled={respond.isPending}
            onPress={() => respond.mutate({ requestId: request.id, eventId: request.event.id, approve: true })}
          />
          <Button
            label="Decline"
            size="sm"
            variant="secondary"
            loading={respond.isPending && respond.variables?.approve === false}
            disabled={respond.isPending}
            onPress={() => respond.mutate({ requestId: request.id, eventId: request.event.id, approve: false })}
          />
        </View>
      ) : null}
      <ErrorNote message={respond.error?.message} />
    </View>
  );
}

import { today } from './format';
import type { Trek } from './types';

/** Everything the UI needs to know about one person's relation to a trek. */
export function trekState(trek: Trek, userId: string | null) {
  const going = trek.memberships
    .filter((m) => m.status === 'going')
    .sort((a, b) => (a.user_id === trek.host_id ? -1 : b.user_id === trek.host_id ? 1 : a.created_at.localeCompare(b.created_at)));
  const pending = trek.memberships.filter((m) => m.status === 'pending');
  const mine = userId ? trek.memberships.find((m) => m.user_id === userId) : undefined;
  const spotsLeft = trek.capacity == null ? null : Math.max(0, trek.capacity - going.length);

  return {
    going,
    pending,
    spotsLeft,
    isHost: !!userId && trek.host_id === userId,
    isGoing: mine?.status === 'going',
    isPending: mine?.status === 'pending',
    isDeclined: mine?.status === 'declined',
    isFull: spotsLeft === 0,
    isPast: trek.end_date < today(),
    isCancelled: trek.status === 'cancelled',
  };
}

export function spotsLabel(spotsLeft: number | null) {
  if (spotsLeft == null) return null;
  if (spotsLeft === 0) return 'Full';
  return spotsLeft === 1 ? '1 spot left' : `${spotsLeft} spots left`;
}

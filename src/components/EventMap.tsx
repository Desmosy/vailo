import type { StyleProp, ViewStyle } from 'react-native';

import type { Event } from '@/lib/types';

export type EventMapProps = {
  /** Every trek to put on the map. */
  events: Event[];
  /** The treks that match the current search. The rest are drawn as quieter pins. Leave out when nothing is being searched. */
  matchIds?: Set<string> | null;
  /** The event whose card is under the pointer; its pin is highlighted. */
  activeId?: string | null;
  style?: StyleProp<ViewStyle>;
};

/** The map is built for the browser (see EventMap.web.tsx). The phone apps do not have one yet. */
export const hasMap: boolean = false;

export function EventMap(_: EventMapProps) {
  return null;
}

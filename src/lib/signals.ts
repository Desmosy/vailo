import { useSyncExternalStore } from 'react';

// Small signals shared across screens without re-drawing the screens between them.

// The trek card under the pointer. Only the map listens, so moving across a wall of
// cards does not re-draw the whole Explore page.
let hoverId: string | null = null;
const hoverListeners = new Set<() => void>();

export function setHoverId(id: string | null) {
  if (id === hoverId) return;
  hoverId = id;
  hoverListeners.forEach((l) => l());
}

export function useHoverId() {
  return useSyncExternalStore(
    (l) => {
      hoverListeners.add(l);
      return () => hoverListeners.delete(l);
    },
    () => hoverId,
    () => hoverId,
  );
}

// Pressing the section you are already on: its page goes back to the top and reloads.
export type Section = 'index' | 'feed' | 'trips' | 'inbox' | 'profile';
const sectionListeners = new Set<(name: Section) => void>();

export const pressSection = (name: Section) => sectionListeners.forEach((l) => l(name));

export function onSectionPress(fn: (name: Section) => void) {
  sectionListeners.add(fn);
  return () => {
    sectionListeners.delete(fn);
  };
}

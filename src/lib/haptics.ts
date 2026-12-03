import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

// Phones only, and only at the moment something commits. Never the only feedback:
// many people have haptics off, so every call here sits next to a visible change.
const on = Platform.OS === 'ios' || Platform.OS === 'android';
const quiet = (p: Promise<void>) => void p.catch(() => {});

export const haptic = {
  /** A value ticked over: a segment, a chip, a stepper. */
  select: () => on && quiet(Haptics.selectionAsync()),
  /** Something landed: a like, a save, a message sent. */
  tap: () => on && quiet(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** A request went through. */
  success: () => on && quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** A request was refused. */
  error: () => on && quiet(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error)),
};

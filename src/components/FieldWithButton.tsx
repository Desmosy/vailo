import type { ReactNode } from 'react';
import { View } from 'react-native';

import { T } from '@/components/ui';
import { space, useWide } from '@/theme';

/**
 * A labelled box with its button beside it, lined up with the box, and the
 * hint under both. On a phone the button goes full width under the box.
 */
export function FieldWithButton({
  label,
  hint,
  input,
  button,
}: {
  label: string;
  hint?: string;
  input: ReactNode;
  button: ReactNode;
}) {
  const wide = useWide();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <View style={{ flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch', gap: space[2] }}>
        <View style={{ flex: wide ? 1 : undefined, minWidth: 0 }}>{input}</View>
        {button}
      </View>
      {hint ? (
        <T v="micro" tone="text3">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

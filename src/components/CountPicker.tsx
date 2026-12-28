import { View } from 'react-native';

import { Minus, Plus } from '@/components/Icon';
import { Stepper, T } from '@/components/ui';
import { space, useTheme } from '@/theme';

/** A small number picked with − and +, such as how many porters. */
export function CountPicker({ value, onChange, min = 1, max = 30, noun }: {
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  /** Singular, e.g. "porter". Used for the buttons' labels and the line beside the number. */
  noun: string;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
      <Stepper label={`Fewer ${noun}s`} disabled={value <= min} onPress={() => onChange(value - 1)}>
        <Minus size={16} color={t.text} />
      </Stepper>
      <T v="h2" style={{ minWidth: 30, textAlign: 'center' }}>{value}</T>
      <Stepper label={`More ${noun}s`} disabled={value >= max} onPress={() => onChange(value + 1)}>
        <Plus size={16} color={t.text} />
      </Stepper>
      <T tone="text2">{value === 1 ? noun : `${noun}s`}</T>
    </View>
  );
}

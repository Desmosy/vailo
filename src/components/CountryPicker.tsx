import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { COUNTRIES, countryName, flag } from '@/lib/countries';
import { pstyle, radius, useTheme } from '@/theme';

import { Input, T } from './ui';

/** Type-to-search country field. Shows the top matches under the input. */
export function CountryPicker({ value, onChange }: { value: string | null; onChange: (code: string | null) => void }) {
  const t = useTheme();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const starts = COUNTRIES.filter(([, name]) => name.toLowerCase().startsWith(q));
    const contains = COUNTRIES.filter(([, name]) => !name.toLowerCase().startsWith(q) && name.toLowerCase().includes(q));
    return [...starts, ...contains].slice(0, 5);
  }, [query]);

  return (
    <View style={{ gap: 6 }}>
      <Input
        accessibilityLabel="Country"
        placeholder="Start typing your country"
        autoCorrect={false}
        value={open ? query : value ? `${flag(value)}  ${countryName(value)}` : ''}
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
        onChangeText={(text) => {
          setQuery(text);
          if (value) onChange(null);
        }}
      />
      {open && matches.length > 0 ? (
        <View style={{ borderWidth: 1, borderColor: t.border, borderRadius: radius.md, overflow: 'hidden' }}>
          {matches.map(([code, name], i) => (
            <Pressable
              key={code}
              accessibilityRole="button"
              onPress={() => {
                onChange(code);
                setOpen(false);
              }}
              style={pstyle(({ hovered }) => ({
                paddingHorizontal: 12,
                paddingVertical: 10,
                backgroundColor: hovered ? t.pill : 'transparent',
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: t.border,
              }))}>
              <T v="small">
                {flag(code)}  {name}
              </T>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

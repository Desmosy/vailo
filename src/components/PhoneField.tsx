import { useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';

import { ChevronDown } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Input, T } from '@/components/ui';
import { COUNTRIES, DIAL, flag } from '@/lib/countries';
import { pstyle, radius, space, useTheme } from '@/theme';

// Several countries share +1 and +7; a bare number with one of those codes
// is shown with the most likely one.
const SHARED: Record<string, string> = { '1': 'US', '7': 'RU', '39': 'IT' };

/** Splits "+977 98123…" into the country it most likely belongs to and the rest. */
export function splitPhone(value: string, fallback: string): { country: string; number: string } {
  const v = value.trim();
  if (!v.startsWith('+')) return { country: fallback, number: v };
  const spaced = /^\+(\d{1,4})\s+(.*)$/.exec(v);
  // "+977 98…" as this field saves it; otherwise a typed "+97798…", where the
  // shortest code that matches a country wins.
  const tries = spaced ? [[spaced[1], spaced[2]]] : [1, 2, 3, 4].map((n) => [v.slice(1, 1 + n), v.slice(1 + n)]);
  for (const [code, rest] of tries) {
    const country = DIAL[fallback] === code ? fallback : (SHARED[code] ?? Object.keys(DIAL).find((c) => DIAL[c] === code));
    if (country) return { country, number: rest.trim() };
  }
  return { country: fallback, number: v };
}

export function joinPhone(country: string, number: string) {
  const value = number.trim().replace(/[(). -]/g, '');
  if (!value) return '';
  if (!value.startsWith('+')) return `+${DIAL[country]} ${value}`;
  const parsed = splitPhone(value, country);
  if (parsed.number.startsWith('+') || !parsed.number) return value;
  return `+${DIAL[parsed.country]} ${parsed.number}`;
}

/**
 * A phone number with its country code picked from a list, so nobody has to
 * remember or type the code. The value is one string, such as "+977 9812345678".
 */
export function PhoneField({
  value,
  onChange,
  defaultCountry,
  accessibilityLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  defaultCountry: string;
  accessibilityLabel: string;
}) {
  const t = useTheme();
  // Remember the picked country even while the number is still empty.
  const [picked, setPicked] = useState<string | null>(null);
  const parsed = splitPhone(value, picked ?? defaultCountry);
  const country = value.trim() ? parsed.country : (picked ?? parsed.country);
  const number = parsed.number;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, '');
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(([code, name]) => name.toLowerCase().includes(q) || DIAL[code].startsWith(q));
  }, [query]);

  return (
    <View style={{ flexDirection: 'row', gap: space[2] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Country code, now +${DIAL[country]}. Change it`}
        onPress={() => {
          setQuery('');
          setOpen(true);
        }}
        style={pstyle(({ hovered }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 12,
          borderRadius: radius.md,
          backgroundColor: hovered ? t.pill : t.soft,
          minHeight: 42,
        }))}>
        <T>{flag(country)}</T>
        <T v="strong">+{DIAL[country]}</T>
        <ChevronDown size={14} color={t.text2} />
      </Pressable>
      <Input
        style={{ flex: 1, minWidth: 0, width: 0 }}
        accessibilityLabel={accessibilityLabel}
        placeholder="Phone number"
        keyboardType="phone-pad"
        autoComplete="tel"
        value={number}
        onChangeText={(n) => onChange(joinPhone(country, n))}
        maxLength={22}
      />
      <Sheet visible={open} onClose={() => setOpen(false)} title="Country code">
        <Input autoFocus accessibilityLabel="Search countries" placeholder="Search by country or code" autoCorrect={false} value={query} onChangeText={setQuery} />
        <FlatList
          data={list}
          keyExtractor={([code]) => code}
          keyboardShouldPersistTaps="handled"
          style={{ maxHeight: 420 }}
          initialNumToRender={20}
          renderItem={({ item: [code, name] }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: code === country }}
              onPress={() => {
                setPicked(code);
                onChange(joinPhone(code, number));
                setOpen(false);
              }}
              style={pstyle(({ hovered }) => ({
                flexDirection: 'row',
                alignItems: 'center',
                gap: space[3],
                paddingVertical: 12,
                paddingHorizontal: 8,
                borderRadius: radius.sm,
                backgroundColor: code === country ? t.pill : hovered ? t.pill : 'transparent',
              }))}>
              <T>{flag(code)}</T>
              <T style={{ flex: 1 }} numberOfLines={1}>
                {name}
              </T>
              <T tone="text2">+{DIAL[code]}</T>
            </Pressable>
          )}
          ListEmptyComponent={
            <T v="small" tone="text2" style={{ padding: 8 }}>
              No country matches.
            </T>
          }
        />
      </Sheet>
    </View>
  );
}

/**
 * Whether a number looks real. The same rule as phone_ok in the database:
 * Nepal (+977, or no code) takes a 10-digit mobile starting 96, 97 or 98, or an
 * 8-digit landline with its area code; any other country 6 to 12 digits.
 */
export function phoneOk(value: string): boolean {
  const v = value.trim();
  if (!v) return false;
  const clean = (s: string) => s.replace(/[\s().-]/g, '');
  if (/^\+977(\s|$)/.test(v) || !v.startsWith('+')) {
    return /^(9[678]\d{8}|0?[1-8]\d{7})$/.test(clean(v.replace(/^\+977/, '')));
  }
  const m = /^\+\d{1,4}\s(.*)$/.exec(v);
  return !!m && /^\d{6,12}$/.test(clean(m[1]));
}

/** What to tell someone about the number they typed, or null when it is fine. */
export function phoneProblem(value: string, required = true): string | null {
  if (!value.trim()) return required ? 'Add a phone number.' : null;
  return phoneOk(value) ? null : 'That phone number does not look right. Check the country code and the number.';
}

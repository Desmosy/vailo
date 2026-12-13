import { Image } from 'expo-image';
import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { hash, initials } from '@/lib/format';
import type { Profile } from '@/lib/types';
import { haptic } from '@/lib/haptics';
import { dur, ease, font, radius, sans, space, useScheme, useTheme, web } from '@/theme';

import { Icon } from './Icon';
import { Enter, Tap, Trail } from './Motion';

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

type Tone = 'text' | 'text2' | 'text3' | 'accent' | 'green' | 'amber' | 'red' | 'blue' | 'onPrimary';

export function T({
  v = 'body',
  tone = 'text',
  style,
  ...props
}: TextProps & { v?: keyof typeof font; tone?: Tone }) {
  const t = useTheme();
  return <Text {...props} style={[font[v], { color: t[tone] }, style]} />;
}

// ---------------------------------------------------------------------------
// Button
// ---------------------------------------------------------------------------

type ButtonProps = {
  label: string;
  onPress?: () => void;
  /** danger: red text on a pale red. destructive: white on solid red, for leaving or signing out. */
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'destructive';
  size?: 'lg' | 'md' | 'sm';
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Pill button. Ink for the main action, outlined paper for the rest. */
export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading,
  disabled,
  full,
  style,
}: ButtonProps) {
  const t = useTheme();
  const off = disabled || loading;
  const fg =
    variant === 'primary' || variant === 'destructive' ? t.onPrimary : variant === 'danger' ? t.red : variant === 'ghost' ? t.text2 : t.text;

  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ hovered }) => [
        styles.button,
        styles[`button_${size}`],
        {
          backgroundColor:
            variant === 'primary'
              ? hovered
                ? t.primaryHover
                : t.primary
              : variant === 'ghost'
                ? hovered
                  ? t.pill
                  : 'transparent'
                : variant === 'destructive'
                  ? hovered
                    ? t.redSolidHover
                    : t.redSolid
                : variant === 'danger'
                  ? t.redBg
                  : hovered
                    ? t.pill
                    : t.card,
          borderColor: variant === 'secondary' ? t.text : 'transparent',
          opacity: off ? 0.4 : 1,
        },
        full && { alignSelf: 'stretch' },
        style,
      ]}>
      {loading ? <ActivityIndicator size="small" color={fg} /> : icon}
      <Text
        style={{ color: fg, fontFamily: sans.semibold, fontSize: size === 'lg' ? 16 : size === 'md' ? 14 : 13 }}
        numberOfLines={1}>
        {label}
      </Text>
    </Tap>
  );
}

// ---------------------------------------------------------------------------
// Card, Badge, Divider, SectionTitle
// ---------------------------------------------------------------------------

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.border }, style]}>{children}</View>
  );
}

export function Badge({
  label,
  tone,
}: {
  label: string;
  tone: 'green' | 'amber' | 'red' | 'blue' | 'accent' | 'neutral' | 'paper';
}) {
  const t = useTheme();
  const bg = tone === 'neutral' ? t.pill : tone === 'paper' ? t.card : t[`${tone}Bg`];
  const fg = tone === 'neutral' || tone === 'paper' ? t.text : t[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[font.micro, { color: fg, fontFamily: sans.semibold }]}>{label}</Text>
    </View>
  );
}

/** The tick beside a name: our team checked this person's ID. */
export function VerifiedTick({ size = 16 }: { size?: number }) {
  const t = useTheme();
  return (
    <View accessibilityRole="image" accessibilityLabel="Verified" {...web({ title: 'Verified: our team checked their ID' })}>
      <Icon name="shield-check" size={size * 1.25} color={t.green} />
    </View>
  );
}

export function Divider({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return <View style={[{ height: 1, backgroundColor: t.border }, style]} />;
}

export function SectionTitle({ children, sub, right }: { children: string; sub?: string; right?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <View style={{ flex: 1 }}>
        <T v="h2" accessibilityRole="header">
          {children}
        </T>
        {sub ? <T tone="text2">{sub}</T> : null}
      </View>
      {right}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Avatar
// ---------------------------------------------------------------------------

// Pastel chalk colours with a darker ink of the same hue for the initials.
const AVATARS: [bg: string, fg: string][] = [
  ['#FFD9C7', '#8A3A1C'],
  ['#C9DDF0', '#254E7E'],
  ['#D5E3B8', '#3F5A1E'],
  ['#E6D0E6', '#6A3A72'],
  ['#F3DF9F', '#6E5200'],
  ['#C6E3DA', '#1F5A4C'],
  ['#F2C6CF', '#8A2E45'],
  ['#D8D5EE', '#3F3A85'],
];
// The same hues at night: a deep chalk with light initials, so a face never glows.
const AVATARS_DARK: [bg: string, fg: string][] = [
  ['#4A2A1E', '#FFC9B1'],
  ['#1F3349', '#BBD3EE'],
  ['#2C3A1E', '#CFE0AE'],
  ['#3A2840', '#E6C8E6'],
  ['#3D3214', '#F3DF9F'],
  ['#1C3A33', '#B7E0D3'],
  ['#432430', '#F2C0CB'],
  ['#2D2A4A', '#D2CEF0'],
];

export function Avatar({
  person,
  size = 32,
  ring,
}: {
  person: Pick<Profile, 'id' | 'name' | 'avatar_url'>;
  size?: number;
  ring?: string;
}) {
  const scheme = useScheme();
  const base: ViewStyle = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: ring ? 2 : 0,
    borderColor: ring,
    overflow: 'hidden',
  };
  if (person.avatar_url) {
    return <Image source={person.avatar_url} style={base as never} contentFit="cover" accessibilityLabel={person.name} />;
  }
  const [bg, fg] = (scheme === 'dark' ? AVATARS_DARK : AVATARS)[hash(person.id) % AVATARS.length];
  return (
    <View accessibilityLabel={person.name} style={[base, { backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: fg, fontSize: size * 0.36, fontFamily: sans.semibold }}>{initials(person.name || '?')}</Text>
    </View>
  );
}

export function AvatarStack({
  people,
  size = 24,
  max = 4,
  ring,
}: {
  people: Pick<Profile, 'id' | 'name' | 'avatar_url'>[];
  size?: number;
  max?: number;
  ring: string;
}) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {people.slice(0, max).map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -size * 0.28 }}>
          <Avatar person={p} size={size} ring={ring} />
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------

export function Input({ style, ...props }: TextInputProps & { ref?: Ref<ComponentRef<typeof TextInput>> }) {
  const t = useTheme();
  return (
    <TextInput
      placeholderTextColor={t.text3}
      {...props}
      style={[
        styles.input,
        { backgroundColor: t.soft, borderColor: t.soft, color: t.text },
        props.multiline && { minHeight: 104, paddingTop: 12, paddingBottom: 12, textAlignVertical: 'top' },
        web({ outlineStyle: 'none', transitionProperty: 'border-color, background-color', transitionDuration: `${dur.hover}ms`, transitionTimingFunction: 'ease' }),
        style,
      ]}
    />
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      {children}
      {hint ? (
        <T v="micro" tone="text3">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  dot,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  dot?: string;
}) {
  const t = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={({ hovered }) => [
        styles.chip,
        {
          backgroundColor: selected ? t.primary : hovered ? t.pill : t.card,
          borderColor: selected ? t.primaryEdge : t.borderStrong,
        },
      ]}>
      {dot ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: dot }} /> : null}
      <Text style={[font.label, { fontFamily: sans.medium, color: selected ? t.onPrimary : t.text }]}>{label}</Text>
    </Tap>
  );
}

/**
 * An on/off switch. The knob sits inside the track and slides across; on
 * turns the track vermilion. Replaces React Native's Switch, whose web knob
 * is bigger than its track and hangs over the edges.
 */
export function Toggle({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  /** Read by screen readers; the visible label sits beside the toggle. */
  label: string;
}) {
  const t = useTheme();
  const reduced = useReducedMotion();
  const motion = {
    transitionDuration: `${reduced ? 0 : dur.move}ms`,
    transitionTimingFunction: ease.out,
  };
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      // react-native-web does not turn the checked state into aria-checked.
      aria-checked={value}
      hitSlop={8}
      onPress={() => {
        haptic.select();
        onChange(!value);
      }}
      style={[
        styles.toggle,
        { backgroundColor: value ? t.accent : t.borderStrong },
        { transitionProperty: ['background-color'], ...motion } as object,
      ]}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.toggleKnob,
          { backgroundColor: t.knob, transform: [{ translateX: value ? 18 : 0 }] },
          web({ boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }),
          { transitionProperty: ['transform'], ...motion } as object,
        ]}
      />
    </Pressable>
  );
}

export function Segmented<V extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  const t = useTheme();
  const reduced = useReducedMotion();
  // Each segment's place in the row, measured once per layout. The white pill slides between them.
  const [slots, setSlots] = useState<Record<string, { x: number; width: number }>>({});
  const at = slots[value];
  return (
    <View style={[styles.segmented, { backgroundColor: t.pill }]}>
      {at ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segmentPill,
            { backgroundColor: t.raised, width: at.width, transform: [{ translateX: at.x }] },
            web({ boxShadow: '0 1px 3px rgba(60,45,20,0.16)' }),
            // The pill is absolutely placed and empty, so animating its width moves nothing else.
            {
              transitionProperty: ['transform', 'width'],
              transitionDuration: `${reduced ? 0 : dur.move}ms`,
              transitionTimingFunction: ease.inOut,
            } as object,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              setSlots((prev) => (prev[o.value]?.x === x && prev[o.value]?.width === width ? prev : { ...prev, [o.value]: { x, width } }));
            }}
            onPress={() => {
              if (!on) haptic.select();
              onChange(o.value);
            }}
            style={styles.segment}>
            <Text style={[font.label, { fontFamily: on ? sans.semibold : sans.medium, color: on ? t.text : t.text2 }]} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// ---------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------

export function Empty({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  const t = useTheme();
  return (
    <Enter style={[styles.empty, { backgroundColor: t.soft, borderColor: t.soft }]}>
      <T v="h2" style={{ textAlign: 'center' }}>
        {title}
      </T>
      <T tone="text2" style={{ textAlign: 'center', maxWidth: 380 }}>
        {body}
      </T>
      {action ? <View style={{ marginTop: space[3] }}>{action}</View> : null}
    </Enter>
  );
}

export function Loading() {
  return (
    // Held back a beat: most loads finish first, and a spinner that flashes reads as slower.
    <Enter delay={250} style={{ padding: space[10], alignItems: 'center' }}>
      <Trail />
    </Enter>
  );
}

export function ErrorNote({ message }: { message?: string | null }) {
  if (!message) return null;
  return (
    <T v="small" tone="red" accessibilityRole="alert">
      {message}
    </T>
  );
}

// ---------------------------------------------------------------------------
// Stepper: a small round + or - button for counts
// ---------------------------------------------------------------------------

export function Stepper({ label, disabled, onPress, children }: { label: string; disabled: boolean; onPress: () => void; children: ReactNode }) {
  const t = useTheme();
  return (
    <Tap
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={() => {
        haptic.select();
        onPress();
      }}
      hitSlop={6}
      scale={0.92}
      style={({ hovered }) => [styles.stepper, { backgroundColor: hovered && !disabled ? t.pillHover : t.pill, opacity: disabled ? 0.35 : 1 }]}>
      {children}
    </Tap>
  );
}

const styles = StyleSheet.create({
  stepper: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  button_lg: { height: 48, paddingHorizontal: 24 },
  button_md: { height: 40, paddingHorizontal: 18 },
  button_sm: { height: 32, paddingHorizontal: 14, alignSelf: 'flex-start' },
  card: { borderRadius: radius.lg, borderWidth: 1, overflow: 'hidden' },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  sectionTitle: { flexDirection: 'row', alignItems: 'flex-end', gap: space[3], marginBottom: space[3] },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    fontSize: 15,
    fontFamily: sans.regular,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: 1.5,
  },
  toggle: { width: 44, height: 26, borderRadius: 13, padding: 2, flexShrink: 0 },
  toggleKnob: { width: 22, height: 22, borderRadius: 11 },
  segmented: { flexDirection: 'row', borderRadius: radius.pill, padding: 4, gap: 2 },
  segmentPill: { position: 'absolute', left: 0, top: 4, height: 32, borderRadius: 18 },
  segment: { flex: 1, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 18, paddingHorizontal: 6 },
  empty: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: space[12],
    paddingHorizontal: space[6],
    borderRadius: radius.lg,
    borderWidth: 1,
  },
});

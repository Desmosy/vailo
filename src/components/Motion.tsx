import { useState, type ComponentRef, type ReactNode, type Ref } from 'react';
import { Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type View, type ViewStyle } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';

import { Icon } from '@/components/Icon';
import { dur, ease, radius, useTheme } from '@/theme';

// Motion for the whole app lives here, so every press, entrance and placeholder
// moves the same way. The rules it follows:
//   - Only transform and opacity move. Colours may fade.
//   - Things you press answer on press-in, in 120ms. Nothing in the interface runs past 300ms.
//   - Entrances happen once, when content you were waiting for arrives. Not on every filter change.
//   - With "reduce motion" on, things still fade but nothing travels or scales.

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type TapState = { pressed: boolean; hovered: boolean };
type TapProps = Omit<PressableProps, 'style' | 'ref'> & {
  style?: StyleProp<ViewStyle> | ((state: TapState) => StyleProp<ViewStyle>);
  /** How far it shrinks while held. 0.97 for buttons, closer to 1 for big things like cards. */
  scale?: number;
  ref?: Ref<ComponentRef<typeof View>>;
};

const PRESS = {
  transitionProperty: ['transform', 'backgroundColor', 'borderColor', 'opacity'],
  transitionDuration: `${dur.press}ms`,
  transitionTimingFunction: ease.out,
} as object;

/**
 * Pressable that gives a little under the finger. Use it in place of Pressable for
 * anything that looks like a button, pill, tile or card.
 */
export function Tap({ style, scale = 0.97, disabled, ref, onPressIn, onPressOut, onHoverIn, onHoverOut, ...props }: TapProps) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const resolved = typeof style === 'function' ? style({ pressed, hovered }) : style;

  return (
    <AnimatedPressable
      pressRetentionOffset={16}
      {...props}
      ref={ref as never}
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        onPressOut?.(e);
      }}
      onHoverIn={(e) => {
        setHovered(true);
        onHoverIn?.(e);
      }}
      onHoverOut={(e) => {
        setHovered(false);
        onHoverOut?.(e);
      }}
      style={[resolved, PRESS, { transform: [{ scale: pressed && !disabled && !reduced ? scale : 1 }] }]}
    />
  );
}

const RISE = { from: { opacity: 0, transform: [{ translateY: 8 }] }, to: { opacity: 1, transform: [{ translateY: 0 }] } };
const FADE = { from: { opacity: 0 }, to: { opacity: 1 } };
const POP = { from: { opacity: 0, transform: [{ scale: 0.96 }] }, to: { opacity: 1, transform: [{ scale: 1 }] } };

/** Delay for the nth item of a group arriving together. The gaps shrink, and it stops after eight. */
export const stagger = (i: number) => [0, 45, 85, 120, 150, 175, 195, 210, 220][Math.min(i, 8)];

/**
 * Content arriving: fades in while rising a few pixels. Mount it when the content
 * mounts; it plays once. `pop` scales from just under full size instead, for things
 * that open from a control (menus), and takes the corner they open from.
 */
export function Enter({
  children,
  delay = 0,
  pop,
  fade,
  style,
  ...props
}: {
  children: ReactNode;
  delay?: number;
  pop?: 'top left' | 'top right' | 'center';
  /** Fade only, with no travel: for backdrops. */
  fade?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityRole?: 'menu';
}) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      {...props}
      style={[
        style,
        pop ? { transformOrigin: pop } : null,
        {
          animationName: reduced || fade ? FADE : pop ? POP : RISE,
          animationDuration: `${pop ? dur.pop : dur.enter}ms`,
          animationDelay: `${delay}ms`,
          animationTimingFunction: ease.out,
          animationFillMode: 'backwards',
        } as object,
      ]}>
      {children}
    </Animated.View>
  );
}

const PULSE = { from: { opacity: 1 }, to: { opacity: 0.45 } };

/** A grey block that stands in for content while it loads, so the page does not jump when it arrives. */
export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const t = useTheme();
  return (
    <Animated.View
      style={[
        { backgroundColor: t.pill, borderRadius: radius.sm },
        style,
        {
          animationName: PULSE,
          animationDuration: '900ms',
          animationTimingFunction: 'ease-in-out',
          animationIterationCount: 'infinite',
          animationDirection: 'alternate',
        } as object,
      ]}
    />
  );
}

const STEP = {
  '0%': { opacity: 0.25, transform: [{ translateY: 0 }] },
  '22%': { opacity: 1, transform: [{ translateY: -4 }] },
  '50%': { opacity: 0.25, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0.25, transform: [{ translateY: 0 }] },
};
const STEP_STILL = { '0%': { opacity: 0.25 }, '22%': { opacity: 1 }, '50%': { opacity: 0.25 }, '100%': { opacity: 0.25 } };
const TRAIL = ['tree-pine', 'tree-pine', 'tree-pine', 'flag'] as const;

/**
 * The loading mark: a short trail of hand-drawn trees ending at a flag. Each one
 * lights up in turn, like walking past them to the top, then it starts over.
 */
export function Trail({ size = 26 }: { size?: number }) {
  const t = useTheme();
  const reduced = useReducedMotion();
  return (
    <Animated.View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ flexDirection: 'row', alignItems: 'flex-end', gap: size * 0.3 }}>
      {TRAIL.map((name, i) => (
        <Animated.View
          key={i}
          style={
            {
              opacity: 0.25,
              animationName: reduced ? STEP_STILL : STEP,
              animationDuration: '1300ms',
              animationDelay: `${i * 170}ms`,
              animationTimingFunction: 'ease-in-out',
              animationIterationCount: 'infinite',
            } as object
          }>
          <Icon name={name} size={name === 'flag' ? size * 1.15 : size} color={t.text2} />
        </Animated.View>
      ))}
    </Animated.View>
  );
}

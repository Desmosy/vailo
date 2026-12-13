import { Check, ChevronDown } from '@/components/Icon';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { SCALE, radius, shadow, useLayoutWidth, useTheme } from '@/theme';

import { Enter, Tap } from './Motion';
import { T } from './ui';

/**
 * Dropdown. The trigger is whatever `children` renders; the list opens under
 * it in a modal layer so nothing on the page can clip it, and closes on pick,
 * on a click outside, or with Escape.
 */
export function Menu<V extends string>({
  options,
  value,
  onChange,
  label,
  children,
  width = 260,
}: {
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
  label: string;
  children: (open: boolean) => ReactNode;
  width?: number;
}) {
  const t = useTheme();
  const win = { width: useLayoutWidth() };
  const anchor = useRef<ComponentRef<typeof View>>(null);
  const [pos, setPos] = useState<{ x: number; y: number; from: 'top left' | 'top right' } | null>(null);

  const open = () =>
    anchor.current?.measureInWindow((x: number, y: number, w: number, h: number) => {
      // Measurements come back in screen pixels; the menu is laid out in zoomed units.
      const k = Platform.OS === 'web' && window.innerWidth >= 900 ? SCALE : 1;
      const [left, top, wide, tall] = [x / k, y / k, w / k, h / k];
      // Open under the trigger's left edge; if that would run off the right, line up the right edges.
      const fits = left + width <= win.width - 12;
      setPos({ x: Math.max(12, fits ? left : left + wide - width), y: top + tall + 6, from: fits ? 'top left' : 'top right' });
    });

  return (
    <>
      <Tap ref={anchor} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ expanded: !!pos }} onPress={open}>
        {children(!!pos)}
      </Tap>
      <Modal visible={!!pos} transparent animationType="none" onRequestClose={() => setPos(null)}>
        <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setPos(null)} />
        {pos ? (
          // Grows out of the corner nearest its trigger, so it reads as coming from that control.
          <Enter pop={pos.from} accessibilityRole="menu" style={[styles.menu, { left: pos.x, top: pos.y, width, backgroundColor: t.bg, borderColor: t.text }, shadow]}>
            {options.map((o) => {
              const on = o.value === value;
              return (
                <Pressable
                  key={o.value}
                  accessibilityRole="menuitem"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    onChange(o.value);
                    setPos(null);
                  }}
                  style={({ hovered }: { hovered?: boolean; pressed: boolean }) => [styles.item, hovered && { backgroundColor: t.soft }]}>
                  <T v={on ? 'strong' : 'body'} tone={on ? 'accent' : 'text'}>
                    {o.label}
                  </T>
                  {on ? <Check size={18} color={t.accent} strokeWidth={2.6} /> : null}
                </Pressable>
              );
            })}
          </Enter>
        ) : null}
      </Modal>
    </>
  );
}

/** The outlined pill used as a filter trigger. */
export function FilterPill({ icon, label, active, open }: { icon: ReactNode; label: string; active: boolean; open: boolean }) {
  const t = useTheme();
  return (
    <View style={[styles.pill, { borderColor: active || open ? t.text : t.borderStrong, backgroundColor: active ? t.soft : t.bg }]}>
      {icon}
      <T v="label">{label}</T>
      <ChevronDown size={15} color={t.text} />
    </View>
  );
}

const styles = StyleSheet.create({
  menu: { position: 'absolute', borderRadius: radius.md, borderWidth: 1.5, padding: 6, gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1.5 },
});

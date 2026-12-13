import type { ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { X } from '@/components/Icon';
import { T } from '@/components/ui';
import { pstyle, radius, shadow, space, useTheme, useWide } from '@/theme';

/**
 * A panel over the page: rises from the bottom on a phone, sits in the middle
 * on a wide screen. Tapping outside or the cross closes it.
 */
export function Sheet({
  visible,
  onClose,
  title,
  body,
  children,
  maxWidth = 520,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  body?: string;
  children: ReactNode;
  maxWidth?: number;
}) {
  const t = useTheme();
  const wide = useWide();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(25,22,19,0.45)' }]} onPress={onClose} />
      <View pointerEvents="box-none" style={{ flex: 1, justifyContent: wide ? 'center' : 'flex-end', alignItems: 'center', padding: wide ? space[6] : 0 }}>
        <View
          accessibilityViewIsModal
          style={[
            {
              backgroundColor: t.bg,
              width: '100%',
              maxWidth: wide ? maxWidth : undefined,
              maxHeight: '88%',
              borderRadius: radius.lg,
              borderBottomLeftRadius: wide ? radius.lg : 0,
              borderBottomRightRadius: wide ? radius.lg : 0,
              padding: space[5],
              paddingBottom: space[5] + (wide ? 0 : insets.bottom),
              gap: space[4],
            },
            shadow,
          ]}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[3] }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T v="lead">{title}</T>
              {body ? (
                <T v="small" tone="text2">
                  {body}
                </T>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              hitSlop={10}
              style={pstyle(({ hovered }) => [{ padding: 6, borderRadius: radius.pill }, hovered && { backgroundColor: t.pill }])}>
              <X size={20} color={t.text} />
            </Pressable>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

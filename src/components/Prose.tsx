import type { ReactNode } from 'react';
import { View } from 'react-native';

import { space, useWide } from '@/theme';

import { Page } from './Page';
import { TopBar } from './TopBar';
import { T } from './ui';

/** Layout for the plain reading pages linked from the footer. */
export function Prose({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  const wide = useWide();
  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={title} />
      <Page maxWidth={820}>
        <View style={{ gap: space[8], paddingTop: wide ? space[8] : space[2] }}>
          <View style={{ gap: space[3] }}>
            <T v="h1" accessibilityRole="header">
              {title}
            </T>
            <T v="lead" tone="text2">
              {intro}
            </T>
          </View>
          {children}
        </View>
      </Page>
    </View>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space[2] }}>
      <T v="h2">{title}</T>
      <T v="lead">{children}</T>
    </View>
  );
}

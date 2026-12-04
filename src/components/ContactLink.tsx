import type { ReactNode } from 'react';
import { Linking } from 'react-native';

import { CONTACT_EMAIL, contactUrl } from '@/lib/contact';

import { T } from './ui';

/** Opens an email to us. Shows the address unless given other words. */
export function ContactLink({ subject, children, tone }: { subject?: string; children?: ReactNode; tone?: 'text' | 'text2' }) {
  return (
    <T
      tone={tone}
      accessibilityRole="link"
      onPress={() => Linking.openURL(contactUrl(subject))}
      style={{ textDecorationLine: 'underline' }}>
      {children ?? CONTACT_EMAIL}
    </T>
  );
}

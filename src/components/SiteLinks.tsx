import { Link, type Href } from 'expo-router';
import { View } from 'react-native';

import { space, useTheme, useWide } from '@/theme';

import { ContactLink } from './ContactLink';
import { T } from './ui';

const LINKS: { label: string; href: Href }[] = [
  { label: 'How it works', href: '/about' },
  { label: 'Treks in Nepal', href: '/treks' },
  { label: 'Find a guide', href: '/guides' },
  { label: 'Trekking companies', href: '/companies' },
  { label: 'Trek articles', href: '/blog' },
  { label: 'Staying safe', href: '/safety' },
  { label: 'Suggest a feature', href: '/feedback' },
  { label: 'Photo credits', href: '/credits' },
  { label: 'Terms of use', href: '/terms' },
  { label: 'Privacy', href: '/privacy' },
];

/**
 * The footer's links, for phones, where the footer is not shown. The Profile
 * tab carries them so the info pages and the photo credits (which the licences
 * require) stay one tap away.
 */
export function SiteLinks() {
  const t = useTheme();
  const wide = useWide();
  if (wide) return null;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.border, marginTop: space[10], paddingTop: space[6], gap: space[4] }}>
      <T v="eyebrow" tone="text3">
        About Synoh
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space[5], rowGap: space[3] }}>
        {LINKS.map((l) => (
          <Link key={l.label} href={l.href}>
            <T tone="text2">{l.label}</T>
          </Link>
        ))}
        <ContactLink subject="Problem with Synoh" tone="text2">
          Report a problem
        </ContactLink>
      </View>
      <T v="small" tone="text3">
        Photographs are by their authors, shared under open licences. Icons: Doodle Icons by Nicole Tang, MIT licence. Verified mark: “verify” by moon studio from Noun Project (CC BY 3.0). Send mark: “Send” by Gregor Cresnar from Noun Project (CC BY 3.0).
      </T>
    </View>
  );
}

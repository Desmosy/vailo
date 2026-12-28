import { Link, router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';

import { ContactLink } from './ContactLink';

import { REGIONS } from '@/lib/catalog';
import { clearFilters, setFilters } from '@/lib/filters';
import { space, useTheme, useWide } from '@/theme';

import { T } from './ui';

function Column({ title, links }: { title: string; links: { label: string; href: Href }[] }) {
  return (
    <View style={{ gap: 10, minWidth: 150 }}>
      <T v="eyebrow" tone="text3">
        {title}
      </T>
      {links.map((l) => (
        <Link key={l.label} href={l.href}>
          <T tone="text2">{l.label}</T>
        </Link>
      ))}
    </View>
  );
}

export function Footer() {
  const t = useTheme();
  const wide = useWide();
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: t.border, marginTop: space[16], paddingVertical: space[10], gap: space[8] }}>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: space[10], justifyContent: 'space-between' }}>
        <View style={{ maxWidth: 320, gap: space[2] }}>
          <T v="h1">synoh</T>
          <T tone="text2">Find people to hike and trek with. Starting in Nepal, from a morning on the valley rim to three weeks around Manaslu.</T>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space[10] }}>
          <View style={{ gap: 10, minWidth: 150 }}>
            <T v="eyebrow" tone="text3">
              Regions
            </T>
            {REGIONS.slice(0, 6).map((r) => (
              <Pressable
                key={r.id}
                accessibilityRole="link"
                onPress={() => {
                  clearFilters();
                  setFilters({ region: r.id });
                  router.navigate('/');
                }}>
                <T tone="text2">{r.name}</T>
              </Pressable>
            ))}
          </View>
          <Column
            title="Synoh"
            links={[
              { label: 'How it works', href: '/about' },
              { label: 'Host a trek', href: '/create' },
              { label: 'Treks in Nepal', href: '/treks' },
              { label: 'Find a guide', href: '/guides' },
              { label: 'Trekking companies', href: '/companies' },
              { label: 'Trek articles', href: '/blog' },
              { label: 'Staying safe', href: '/safety' },
              { label: 'Photo credits', href: '/credits' },
              { label: 'Terms of use', href: '/terms' },
              { label: 'Privacy', href: '/privacy' },
            ]}
          />
          <View style={{ gap: 10, minWidth: 150 }}>
            <T v="eyebrow" tone="text3">
              Contact
            </T>
            <ContactLink subject="Problem with Synoh" tone="text2">
              Report a problem
            </ContactLink>
            <Link href="/feedback">
              <T tone="text2">Suggest a feature</T>
            </Link>
            <ContactLink tone="text2" />
          </View>
        </View>
      </View>
      <T v="small" tone="text3">
        Photographs are by their authors, shared under open licences. Icons: Doodle Icons by Nicole Tang, MIT licence. Verified mark: “verify” by moon studio from Noun Project (CC BY 3.0). Send mark: “Send” by Gregor Cresnar from Noun Project (CC BY 3.0).
      </T>
    </View>
  );
}

import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Prose } from '@/components/Prose';
import { T } from '@/components/ui';
import { GUIDES } from '@/lib/guides';
import { space, useTheme } from '@/theme';

/** All the guides, for reading ahead. */
export default function Guides() {
  const t = useTheme();
  return (
    <Prose title="Guides" intro="The details behind the short notes in Vailo: pace, altitude, changes, the Route Pack, teahouses and porters.">
      <View>
        {[...GUIDES, { slug: '../safety', title: 'Staying safe', summary: 'Meeting people you don’t know, and walking somewhere remote with them.' }].map((g) => (
          <Link key={g.slug} href={g.slug === '../safety' ? '/safety' : `/guides/${g.slug}`} asChild>
            <Pressable accessibilityRole="link" style={{ paddingVertical: space[4], borderBottomWidth: 1, borderBottomColor: t.border, gap: 2 }}>
              <T v="h3">{g.title}</T>
              <T tone="text2">{g.summary}</T>
            </Pressable>
          </Link>
        ))}
      </View>
    </Prose>
  );
}

import { router, useLocalSearchParams } from 'expo-router';
import { View } from 'react-native';

import { Block, Prose } from '@/components/Prose';
import { TopBar } from '@/components/TopBar';
import { Button, Empty } from '@/components/ui';
import { guide } from '@/lib/guides';

/** One guide: the longer explanation behind a short message in the app. */
export default function GuidePage() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const g = guide(slug);
  if (!g)
    return (
      <View style={{ flex: 1 }}>
        <TopBar back title="Guides" />
        <Empty title="Guide not found" body="This link may be old." action={<Button label="All guides" onPress={() => router.replace('/guides')} />} />
      </View>
    );
  return (
    <Prose title={g.title} intro={g.intro}>
      {g.blocks.map((b) => (
        <Block key={b.title} title={b.title}>
          {b.body}
        </Block>
      ))}
    </Prose>
  );
}

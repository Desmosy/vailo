import type { Metadata } from 'expo-router/server';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Block, Prose } from '@/components/Prose';
import { Button } from '@/components/ui';
import { useRequireAuth } from '@/lib/auth';
import { space } from '@/theme';

export function generateMetadata(): Metadata {
  return {
    title: 'About Synoh',
    description: 'What Synoh is, who it is for, and how joining a trek works.',
    alternates: { canonical: 'https://synoh.app/about' },
  };
}

export default function About() {
  const requireAuth = useRequireAuth();
  return (
    <Prose title="How it works" intro="Synoh is for people who want to go hiking or trekking and would rather not do it alone. It starts in Nepal and will grow from there.">
      <Block title="If you want to join a group">
        Look through the treks that are coming up. Each one shows the dates, where it starts, how hard it is, the highest point, whether there is a guide, a rough cost, and who is already going. Ask a question on the page if something is unclear. When you find one that fits, ask to join and say a little about yourself.
      </Block>
      <Block title="If you already have a plan">
        Post it. Pick a well-known route or write your own, set the dates and the group size, and choose whether you want to approve each person. You will see requests as they come in, with a note from each person and their profile.
      </Block>
      <Block title="Once you are in">
        Every trek has a group chat that only the people going can read. Use it to agree on where to meet, how to get to the starting point, and what to share. You can also message any host directly.
      </Block>
      <Block title="What Synoh is not">
        Synoh is not a trekking agency and does not sell trips, guides or permits. It introduces people to each other. The plan, the cost and the decisions on the trail are between you and your group.
      </Block>
      <View style={{ flexDirection: 'row', gap: space[3], flexWrap: 'wrap' }}>
        <Button label="See the treks" size="lg" onPress={() => router.navigate('/')} />
        <Button label="Host" size="lg" variant="secondary" onPress={() => requireAuth(() => router.push('/create'))} />
      </View>
    </Prose>
  );
}

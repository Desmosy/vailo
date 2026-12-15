import type { Metadata } from 'expo-router/server';
import { Link } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Prose } from '@/components/Prose';
import { Badge, Card, T } from '@/components/ui';
import { visibleArticles } from '@/content/articles';
import { space } from '@/theme';

export function generateMetadata(): Metadata {
  return {
    title: 'Trek articles · Synoh',
    description: 'How the main Nepal treks go day by day, the permits they need, and how to find people to walk them with.',
    alternates: { canonical: 'https://synoh.app/blog' },
  };
}

export default function Blog() {
  const articles = visibleArticles(__DEV__);
  return (
    <Prose title="Articles" intro="How the main treks go, day by day, what they need, and how to find people to walk them with.">
      {articles.length === 0 ? (
        <T tone="text2">The first articles are on their way.</T>
      ) : (
        <View style={{ gap: space[3] }}>
          {articles.map((a) => (
            <Link key={a.slug} href={`/blog/${a.slug}`} asChild>
              <Pressable accessibilityRole="link">
                <Card style={{ padding: space[5], gap: space[1] }}>
                  {a.status === 'draft' ? (
                    <View style={{ alignSelf: 'flex-start' }}>
                      <Badge label="Draft" tone="amber" />
                    </View>
                  ) : null}
                  <T v="h3">{a.title}</T>
                  <T v="small" tone="text2">
                    {a.description}
                  </T>
                </Card>
              </Pressable>
            </Link>
          ))}
        </View>
      )}
    </Prose>
  );
}

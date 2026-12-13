import { Linking, Pressable, View } from 'react-native';

import credits from '@/assets/photos/credits.json';
import { Prose } from '@/components/Prose';
import { T } from '@/components/ui';
import { useTheme } from '@/theme';

export default function Credits() {
  const t = useTheme();
  return (
    <Prose
      title="Photo credits"
      intro="The pictures on Synoh are real photographs of Nepal and one painting, all shared by their authors under open licences on Wikimedia Commons. Thank you to each of them.">
      <View>
        {credits.map((c) => (
          <Pressable
            key={c.file}
            accessibilityRole="link"
            onPress={() => Linking.openURL(c.source)}
            style={{ paddingVertical: 14, borderTopWidth: 1, borderTopColor: t.border, gap: 2 }}>
            <T v="strong" numberOfLines={2}>
              {c.title.replace(/\.(jpe?g|png|tif)$/i, '').replace(/_/g, ' ')}
            </T>
            <T v="small" tone="text2">
              {c.author} · {c.license}
            </T>
          </Pressable>
        ))}
      </View>
    </Prose>
  );
}

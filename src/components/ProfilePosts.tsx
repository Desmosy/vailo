import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { useUserPosts } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { timeAgo } from '@/lib/format';
import { radius, space, useTheme } from '@/theme';

import { artSource } from './Cover';
import { Heart, MessageCircle, X } from './Icon';
import { Enter, Tap } from './Motion';
import { Button, SectionTitle, T } from './ui';

/** The photos someone has posted, as a grid on their profile. Tap one to see it large. */
export function ProfilePosts({ userId, mine }: { userId: string; mine?: boolean }) {
  const t = useTheme();
  const { userId: me, profile, ready } = useAuth();
  const posts = useUserPosts(userId, ready && !!me && !!profile);
  const [open, setOpen] = useState<number | null>(null);
  const list = posts.data ?? [];

  if (list.length === 0) {
    if (!mine || posts.isLoading) return null;
    return (
      <View>
        <SectionTitle>Photos</SectionTitle>
        <View style={{ gap: space[3], alignItems: 'flex-start' }}>
          <T tone="text2">Photos you post to the feed show up here.</T>
          <Button label="Post a photo" size="sm" variant="secondary" onPress={() => router.navigate('/feed')} />
        </View>
      </View>
    );
  }

  const shown = list.find((p) => p.id === open);
  return (
    <View>
      <SectionTitle sub={list.length === 1 ? '1 photo' : `${list.length} photos`}>Photos</SectionTitle>
      {shown ? (
        <Enter style={{ marginBottom: space[3], gap: space[2], width: '100%', maxWidth: 440, alignSelf: 'center' }}>
          <View>
            <Image source={artSource(shown.image)} style={{ width: '100%', aspectRatio: 1, borderRadius: radius.md, backgroundColor: t.pill }} contentFit="cover" />
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Close photo"
              onPress={() => setOpen(null)}
              style={{ position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center' }}>
              <X size={16} />
            </Tap>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Heart size={18} />
              <T v="label">{shown.likes.length}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <MessageCircle size={18} />
              <T v="label">{shown.comments.length}</T>
            </View>
            <T v="small" tone="text2" style={{ flex: 1 }} numberOfLines={1}>
              {timeAgo(shown.created_at)}
              {shown.event ? ` · ${shown.event.title}` : ''}
            </T>
          </View>
          {shown.caption ? <T>{shown.caption}</T> : null}
        </Enter>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', margin: -2 }}>
        {list.map((p) => (
          <View key={p.id} style={{ width: '33.333%', padding: 2 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={p.caption ? `Photo: ${p.caption}` : 'Photo'}
              accessibilityState={{ selected: p.id === open }}
              onPress={() => setOpen(p.id === open ? null : p.id)}>
              <Image
                source={artSource(p.image)}
                style={{ width: '100%', aspectRatio: 1, borderRadius: radius.sm, backgroundColor: t.pill, opacity: open != null && p.id !== open ? 0.55 : 1 }}
                contentFit="cover"
                transition={150}
              />
            </Pressable>
          </View>
        ))}
      </View>
    </View>
  );
}

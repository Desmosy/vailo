import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { PublicGuideCard } from '@/components/GuideDashboard';
import { ProfilePosts } from '@/components/ProfilePosts';
import { ProfileHeader } from '@/components/ProfileHeader';
import { TopBar } from '@/components/TopBar';
import { Page } from '@/components/Page';
import { ReviewsAbout } from '@/components/Record';
import { ReportBox } from '@/components/ReportBox';
import { Button, Empty, ErrorNote, Loading, T } from '@/components/ui';
import { useBlocked, useFollowing, useProfile, useToggleBlock, useToggleFollow } from '@/lib/api';
import { useAuth, useRequireAuth } from '@/lib/auth';
import { space } from '@/theme';

import { Hosted } from '../(tabs)/profile';

export default function UserPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useAuth();
  const requireAuth = useRequireAuth();
  const person = useProfile(id);
  const blocks = useBlocked(userId);
  const toggleBlock = useToggleBlock(userId);
  const following = useFollowing(userId);
  const toggleFollow = useToggleFollow(userId);
  const isFollowing = !!following.data?.has(id);
  const [panel, setPanel] = useState<'none' | 'block' | 'report'>('none');
  const blocked = !!blocks.data?.has(id);
  const first = person.data?.name.split(' ')[0] ?? '';

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title={person.data?.name ?? 'Profile'} />
      <Page maxWidth={760}>
        {person.isLoading ? (
          <Loading />
        ) : !person.data ? (
          <Empty title="Person not found" body="This profile does not exist any more." />
        ) : (
          <View style={{ gap: space[8] }}>
            <ProfileHeader
              person={person.data}
              actions={
                userId === id ? (
                  <Button label="This is you" size="sm" variant="secondary" onPress={() => router.navigate('/profile')} />
                ) : blocked ? (
                  <Button
                    label="Unblock"
                    size="sm"
                    variant="secondary"
                    loading={toggleBlock.isPending}
                    onPress={() => toggleBlock.mutate({ other: id, blocked: true })}
                  />
                ) : (
                  <>
                    <Button
                      label={isFollowing ? 'Following' : 'Follow'}
                      size="sm"
                      variant={isFollowing ? 'secondary' : 'primary'}
                      loading={toggleFollow.isPending}
                      onPress={() => requireAuth(() => toggleFollow.mutate({ other: id, following: isFollowing }))}
                    />
                    <Button label="Message" size="sm" variant="secondary" onPress={() => requireAuth(() => router.push(`/chat/dm/${id}`))} />
                  </>
                )
              }
            />
            {userId && userId !== id ? (
              <View style={{ gap: space[2] }}>
                {blocked ? (
                  <T v="small" tone="text2">
                    You blocked {first}. You don&apos;t see each other&apos;s posts or comments, and neither of you can message the other.
                  </T>
                ) : null}
                {panel === 'block' ? (
                  <View style={{ gap: space[2] }}>
                    <T tone="text2">
                      Block {first}? You will not see each other&apos;s posts or comments, and neither of you can send the other a message. {first}{' '}
                      will not be told.
                    </T>
                    <View style={{ flexDirection: 'row', gap: space[2] }}>
                      <Button
                        label={`Block ${first}`}
                        size="sm"
                        variant="danger"
                        loading={toggleBlock.isPending}
                        onPress={() => toggleBlock.mutate({ other: id, blocked: false }, { onSuccess: () => setPanel('none') })}
                      />
                      <Button label="Never mind" size="sm" variant="ghost" onPress={() => setPanel('none')} />
                    </View>
                  </View>
                ) : panel === 'report' ? (
                  <ReportBox type="user" targetId={id} question={`What is wrong with ${first}'s profile or behaviour?`} onClose={() => setPanel('none')} />
                ) : (
                  <View style={{ flexDirection: 'row', gap: space[4] }}>
                    {blocked ? null : <TextLink label={`Block ${first}`} onPress={() => setPanel('block')} />}
                    <TextLink label={`Report ${first}`} onPress={() => setPanel('report')} />
                  </View>
                )}
                <ErrorNote message={toggleBlock.error?.message ?? toggleFollow.error?.message} />
              </View>
            ) : null}
            {blocked ? null : <ProfilePosts userId={id} />}
            <PublicGuideCard profileId={id} />
            <ReviewsAbout userId={id} />
            <Hosted userId={id} />
          </View>
        )}
      </Page>
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8}>
      <T v="small" tone="text3" style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}

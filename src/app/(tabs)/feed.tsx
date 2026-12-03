import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Cover, artSource } from '@/components/Cover';
import { Camera, ChevronDown, Heart, MessageCircle, Send, X } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { Page } from '@/components/Page';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Avatar, Button, Card, Empty, ErrorNote, Input, Loading, T } from '@/components/ui';
import { ReportBox } from '@/components/ReportBox';
import {
  useAddComment,
  useCreatePost,
  useDeletePost,
  useEvents,
  useFeed,
  useTaggableEvents,
  useToggleBlock,
  useToggleLike,
  type Post,
  type PostComment,
} from '@/lib/api';
import { VerifyNote } from '@/components/AboutYou';
import { useAuth } from '@/lib/auth';
import { compactRange, timeAgo } from '@/lib/format';
import { pickSquareImage } from '@/lib/pick';
import { pstyle, radius, space, useTheme, useWide, web } from '@/theme';
import { Tap } from '@/components/Motion';
import { haptic } from '@/lib/haptics';

export default function Feed() {
  const { userId, profile, ready, verified } = useAuth();
  const feed = useFeed(userId);
  const wide = useWide();
  const signedIn = ready && !!userId && !!profile;
  const posts = feed.data?.pages.flat() ?? [];

  const column = (
    <View style={{ gap: space[5] }}>
      <View>
        <T v="h1" accessibilityRole="header">
          Feed
        </T>
        <T v="small" tone="text2">
          Photos from the trail. Only members can see these.
        </T>
      </View>

      {!ready ? (
        <Loading />
      ) : !signedIn ? (
        <SignedOut title="The feed is for members" body="Sign in to see what other hikers are sharing, and to post your own photos." />
      ) : (
        <>
          {verified ? <Composer /> : <VerifyNote what="post, comment or like" />}
          {feed.isLoading ? (
            <Loading />
          ) : feed.error && !feed.data ? (
            <ErrorNote message={`Could not load the feed. ${feed.error.message}`} />
          ) : posts.length === 0 ? (
            <Empty title="Nothing here yet" body="Be the first to share a photo from a hike." />
          ) : (
            <>
              {posts.map((post) => (
                <PostCard key={post.id} post={post} me={userId!} verified={verified} />
              ))}
              {feed.hasNextPage ? (
                <Button
                  label="Load more"
                  variant="secondary"
                  onPress={() => feed.fetchNextPage()}
                  loading={feed.isFetchingNextPage}
                  style={{ alignSelf: 'center' }}
                />
              ) : (
                <T v="small" tone="text3" style={{ textAlign: 'center' }}>
                  You have seen every post.
                </T>
              )}
              <ErrorNote message={feed.isFetchNextPageError ? 'Could not load more posts. Try again.' : null} />
            </>
          )}
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <TopBar tabTitle="Feed" />
      <Page maxWidth={wide ? 980 : 560} footer={false}>
        {wide ? (
          // Desktop: the feed on the left, events to join on the right, so the page is not half empty.
          <View style={{ flexDirection: 'row', gap: space[10], paddingTop: space[3] }}>
            <View style={{ flex: 1, maxWidth: 560 }}>{column}</View>
            <View style={[{ width: 320, alignSelf: 'flex-start' }, web({ position: 'sticky', top: 76 })]}>
              <Aside />
            </View>
          </View>
        ) : (
          column
        )}
      </Page>
    </View>
  );
}

/** Right-hand column on desktop: a few events that leave soon, and the site links. */
function Aside() {
  const t = useTheme();
  const events = useEvents();
  const soon = (events.data ?? []).slice(0, 5);
  return (
    <View style={{ gap: space[5] }}>
      <View style={{ gap: space[3] }}>
        <T v="h2">Leaving soon</T>
        {soon.map((event) => (
          <Link key={event.id} href={`/t/${event.id}`} asChild>
            <Pressable accessibilityRole="link" style={styles.soon}>
              <Cover region={event.region} seed={event.cover_seed} url={event.cover_url} radius={radius.sm} aspect={1} style={{ width: 52 }} />
              <View style={{ flex: 1 }}>
                <T v="strong" numberOfLines={1}>
                  {event.title}
                </T>
                <T v="small" tone="text2" numberOfLines={1}>
                  {compactRange(event.start_date, event.end_date)} · {event.memberships.filter((m) => m.status === 'going').length} going
                </T>
              </View>
            </Pressable>
          </Link>
        ))}
        <Button label="See all treks" variant="secondary" size="sm" onPress={() => router.navigate('/')} />
      </View>
      <View style={{ height: 1, backgroundColor: t.border }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space[4], rowGap: 6 }}>
        {(
          [
            ['How it works', '/about'],
            ['Staying safe', '/safety'],
            ['Photo credits', '/credits'],
          ] as const
        ).map(([label, href]) => (
          <Link key={href} href={href}>
            <T v="small" tone="text2">
              {label}
            </T>
          </Link>
        ))}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------

/** Pick a photo, add a line, optionally say which event it is from, and post. */
function Composer() {
  const t = useTheme();
  const { userId, profile } = useAuth();
  const create = useCreatePost(userId);
  const taggable = useTaggableEvents(userId);
  const [photo, setPhoto] = useState<{ uri: string; mime: string } | null>(null);
  const [caption, setCaption] = useState('');
  const [eventId, setEventId] = useState<string>('none');
  const [error, setError] = useState<string | null>(null);

  // Only treks the person was part of can be tagged. The database checks this too.
  const events = [{ value: 'none', label: 'No trek' }, ...(taggable.data ?? []).map((tr) => ({ value: tr.id, label: tr.title }))];

  async function choose() {
    setError(null);
    try {
      const img = await pickSquareImage();
      if (img) setPhoto(img);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function post() {
    if (!photo) return;
    create.mutate(
      { uri: photo.uri, mime: photo.mime, caption: caption.trim(), eventId: eventId === 'none' ? null : eventId },
      {
        onSuccess: () => {
          setPhoto(null);
          setCaption('');
          setEventId('none');
        },
        onError: (e) => setError(`Could not post. ${e.message}`),
      },
    );
  }

  if (!photo) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={choose}
        style={pstyle(({ hovered }) => [styles.start, { borderColor: t.borderStrong, backgroundColor: hovered ? t.soft : t.bg }])}>
        {profile ? <Avatar person={profile} size={36} /> : null}
        <T tone="text2" style={{ flex: 1 }}>
          Share a photo from a hike
        </T>
        <Camera size={22} />
        <ErrorNote message={error} />
      </Pressable>
    );
  }

  return (
    <Card style={{ padding: space[3], gap: space[3] }}>
      <View>
        <Image source={photo.uri} style={{ width: '100%', aspectRatio: 1, borderRadius: radius.sm }} contentFit="cover" />
        <Tap accessibilityRole="button" accessibilityLabel="Remove photo" onPress={() => setPhoto(null)} style={[styles.remove, { backgroundColor: t.bg }]}>
          <X size={16} />
        </Tap>
      </View>
      <Input
        multiline
        accessibilityLabel="Caption"
        placeholder="Say something about it"
        value={caption}
        onChangeText={setCaption}
        maxLength={1000}
        style={{ minHeight: 64 }}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
        {events.length > 1 ? (
          <Menu label="Which trek" options={events} value={eventId} onChange={setEventId} width={280}>
            {() => (
              <View style={[styles.pick, { borderColor: t.borderStrong }]}>
                <T v="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {events.find((x) => x.value === eventId)?.label}
                </T>
                <ChevronDown size={15} />
              </View>
            )}
          </Menu>
        ) : (
          <View />
        )}
        <Button label="Post" onPress={post} loading={create.isPending} />
      </View>
      <ErrorNote message={error} />
    </Card>
  );
}

type PostMenuChoice = '' | 'delete' | 'report' | 'block';

function PostCard({ post, me, verified }: { post: Post; me: string; verified: boolean }) {
  const t = useTheme();
  const like = useToggleLike(me);
  const comment = useAddComment(me);
  const remove = useDeletePost();
  const block = useToggleBlock(me);
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const [panel, setPanel] = useState<'none' | 'delete' | 'report' | 'block'>('none');
  const [reporting, setReporting] = useState<number | null>(null);

  const mine = post.user_id === me;
  const removed = !!post.removed_at;
  const first = post.author.name.split(' ')[0];
  const liked = post.likes.some((l) => l.user_id === me);
  const shown = all ? post.comments : post.comments.slice(-2);

  const choices: { value: PostMenuChoice; label: string }[] = mine
    ? [{ value: 'delete', label: 'Delete post' }]
    : [
        { value: 'report', label: 'Report post' },
        { value: 'block', label: `Block ${first}` },
      ];

  function send() {
    const body = text.trim();
    if (!body) return;
    comment.mutate({ postId: post.id, body }, { onSuccess: () => setText('') });
  }

  return (
    <Card style={removed ? { opacity: 0.7 } : undefined}>
      <View style={styles.head}>
        <Link href={`/u/${post.user_id}`} style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Avatar person={post.author} size={36} />
            <View style={{ flexShrink: 1 }}>
              <T v="strong" numberOfLines={1}>
                {post.author.name}
              </T>
              <T v="small" tone="text2" numberOfLines={1}>
                {timeAgo(post.created_at)}
                {post.event ? ` · ${post.event.title}` : ''}
              </T>
            </View>
          </View>
        </Link>
        <Menu label="Post options" options={choices} value="" onChange={(v) => v && setPanel(v)} width={200}>
          {() => (
            <View style={[styles.more, { borderColor: t.border }]}>
              <ChevronDown size={16} color={t.text2} />
            </View>
          )}
        </Menu>
      </View>

      {removed ? (
        <View style={[styles.removed, { backgroundColor: t.soft }]}>
          <T v="strong">Removed by the Vailo team</T>
          <T v="small" tone="text2">
            Only you can see this post now. It broke the community rules.
          </T>
        </View>
      ) : null}

      {panel !== 'none' ? (
        <View style={{ paddingHorizontal: space[3], paddingBottom: space[3], gap: space[2] }}>
          {panel === 'delete' ? (
            <>
              <T tone="text2">Delete this post? This cannot be undone.</T>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Button label="Delete" size="sm" variant="danger" onPress={() => remove.mutate(post)} loading={remove.isPending} />
                <Button label="Keep" size="sm" variant="ghost" onPress={() => setPanel('none')} />
              </View>
            </>
          ) : panel === 'report' ? (
            <ReportBox type="post" targetId={String(post.id)} question="What is wrong with this post?" onClose={() => setPanel('none')} />
          ) : (
            <>
              <T tone="text2">
                Block {first}? You will not see each other&apos;s posts or comments, and neither of you can send the other a message. {first} will
                not be told. You can unblock from their profile.
              </T>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Button
                  label={`Block ${first}`}
                  size="sm"
                  variant="danger"
                  onPress={() => block.mutate({ other: post.user_id, blocked: false })}
                  loading={block.isPending}
                />
                <Button label="Never mind" size="sm" variant="ghost" onPress={() => setPanel('none')} />
              </View>
            </>
          )}
        </View>
      ) : null}

      <Pressable accessibilityLabel="Photo. Double tap the heart below to like." onPress={post.event ? () => router.push(`/t/${post.event!.id}`) : undefined}>
        <Image source={artSource(post.image)} style={{ width: '100%', aspectRatio: 1, backgroundColor: t.pill }} contentFit="cover" transition={150} />
      </Pressable>

      <View style={{ padding: space[3], gap: space[2] }}>
        {removed ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
            <Tap
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Unlike' : 'Like'}
              accessibilityState={{ selected: liked }}
              onPress={() => {
                if (!verified) return router.push('/verify');
                haptic.tap();
                like.mutate({ postId: post.id, liked });
              }}
              scale={0.9}
              style={[styles.action, liked && { backgroundColor: t.accentBg }]}>
              <Heart size={20} color={liked ? t.accent : t.text} />
              <T v="label" tone={liked ? 'accent' : 'text'}>
                {post.likes.length}
              </T>
            </Tap>
            <View style={styles.action}>
              <MessageCircle size={20} />
              <T v="label">{post.comments.length}</T>
            </View>
          </View>
        )}

        {post.caption ? (
          <T>
            <T v="strong">{first}</T> {post.caption}
          </T>
        ) : null}

        {post.comments.length > shown.length ? (
          <Pressable accessibilityRole="button" onPress={() => setAll(true)}>
            <T v="small" tone="text2">
              See all {post.comments.length} comments
            </T>
          </Pressable>
        ) : null}
        {shown.map((c) =>
          reporting === c.id ? (
            <ReportBox key={c.id} type="comment" targetId={String(c.id)} question="What is wrong with this comment?" onClose={() => setReporting(null)} />
          ) : (
            <CommentLine key={c.id} comment={c} me={me} onReport={() => setReporting(c.id)} />
          ),
        )}

        {verified && !removed ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: 2 }}>
            <Input
              accessibilityLabel="Add a comment"
              placeholder="Add a comment"
              value={text}
              onChangeText={setText}
              onSubmitEditing={send}
              maxLength={600}
              style={{ flex: 1, minHeight: 36, borderRadius: 18, fontSize: 14 }}
            />
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Send comment"
              disabled={!text.trim() || comment.isPending}
              onPress={send}
              style={[styles.send, { backgroundColor: t.primary, opacity: text.trim() ? 1 : 0.3 }]}>
              <Send size={16} color={t.onPrimary} />
            </Tap>
          </View>
        ) : null}
        <ErrorNote message={comment.error?.message ?? like.error?.message ?? remove.error?.message ?? block.error?.message} />
      </View>
    </Card>
  );
}

/** One comment. Other people's comments can be reported; your removed ones say so. */
function CommentLine({ comment: c, me, onReport }: { comment: PostComment; me: string; onReport: () => void }) {
  const mine = c.user_id === me;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
      <T v="small" style={{ flex: 1 }} tone={c.removed_at ? 'text3' : 'text'}>
        <T v="label">{c.profile.name.split(' ')[0]}</T> {c.body}
        {c.removed_at ? ' (Removed by the Vailo team. Only you can see it.)' : ''}
      </T>
      {mine ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel="Report comment" onPress={onReport} hitSlop={6}>
          <T v="small" tone="text3" style={{ textDecorationLine: 'underline' }}>
            Report
          </T>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  soon: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: 6, marginHorizontal: -6, borderRadius: radius.md },
  start: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.lg, borderWidth: 1.5, flexWrap: 'wrap' },
  remove: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1.5, maxWidth: 260 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3] },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 8, marginLeft: -8, borderRadius: 16 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  more: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  removed: { marginHorizontal: space[3], marginBottom: space[3], padding: space[3], borderRadius: radius.md, gap: 2 },
});

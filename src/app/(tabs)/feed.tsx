import { Image } from 'expo-image';
import { Link, router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Cover, artSource } from '@/components/Cover';
import { Camera, ChevronDown, Heart, HeartFull, MessageCircle, Plus, SendMark, Share2, Trash, X } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { Page } from '@/components/Page';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Avatar, Button, Card, Empty, ErrorNote, Input, Loading, Segmented, T, VerifiedTick } from '@/components/ui';
import { ReportBox } from '@/components/ReportBox';
import {
  useAddComment,
  useCreatePost,
  useDeletePost,
  useEvents,
  useFeed,
  type FeedScope,
  useHidePost,
  useTaggableEvents,
  useToggleBlock,
  useToggleLike,
  type Post,
  type PostComment,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { compactRange, timeAgo } from '@/lib/format';
import { pickSquareImage } from '@/lib/pick';
import { pstyle, radius, space, useTheme, useWide, web } from '@/theme';
import { Beat, HeartFlash, Tap } from '@/components/Motion';
import { prepareCard, shareCard } from '@/lib/storyCard';
import { haptic } from '@/lib/haptics';

export default function Feed() {
  const { userId, profile, ready } = useAuth();
  const [scope, setScope] = useState<FeedScope>('everyone');
  const feed = useFeed(userId, scope);
  const wide = useWide();
  const signedIn = ready && !!userId && !!profile;
  const posts = feed.data?.pages.flat() ?? [];
  const t = useTheme();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);

  async function choose() {
    setPickError(null);
    try {
      const img = await pickSquareImage();
      if (img) setPhoto(img);
    } catch (e) {
      setPickError((e as Error).message);
    }
  }

  const column = (
    <View style={{ gap: space[5] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[3] }}>
        <View style={{ flex: 1 }}>
          <T v="h1" accessibilityRole="header">
            Feed
          </T>
          <T v="small" tone="text2">
            Photos from the trail. Only members can see these.
          </T>
        </View>
        {signedIn ? (
          <Tap accessibilityRole="button" accessibilityLabel="New post" onPress={choose} style={[styles.plus, { backgroundColor: t.primary }]}>
            <Plus size={20} color={t.onPrimary} />
          </Tap>
        ) : null}
      </View>

      {!ready ? (
        <Loading />
      ) : !signedIn ? (
        <SignedOut title="The feed is for members" body="Sign in to see what other hikers are sharing, and to post your own photos." />
      ) : (
        <>
          <Composer photo={photo} setPhoto={setPhoto} choose={choose} pickError={pickError} />
          <Segmented
            value={scope}
            onChange={setScope}
            options={[
              { value: 'everyone', label: 'Everyone' },
              { value: 'following', label: 'Following' },
            ]}
          />
          {feed.isLoading ? (
            <Loading />
          ) : feed.error && !feed.data ? (
            <ErrorNote message={`Could not load the feed. ${feed.error.message}`} />
          ) : posts.length === 0 ? (
            scope === 'following' ? (
              <Empty
                title="Nobody you follow has posted"
                body="Follow people from their profile to see their photos here, and to hear when they host a trek."
              />
            ) : (
              <Empty title="Nothing here yet" body="Be the first to share a photo from a hike." />
            )
          ) : (
            <>
              {posts.map((post) => (
                <PostCard key={post.id} post={post} me={userId!} />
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
      <Page maxWidth={wide ? 900 : 560} footer={false} section="feed" onRefresh={signedIn ? () => feed.refetch() : undefined}>
        {wide ? (
          // Desktop: the feed on the left, events to join on the right, so the page is not half empty.
          <View style={{ flexDirection: 'row', gap: space[10], paddingTop: space[3] }}>
            {/* Narrow enough that a whole post, photo and comments, fits on one screen. */}
            <View style={{ flex: 1, maxWidth: 440 }}>{column}</View>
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
            ['Suggest a feature', '/feedback'],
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
type Photo = { uri: string; mime: string };

function Composer({
  photo,
  setPhoto,
  choose,
  pickError,
}: {
  photo: Photo | null;
  setPhoto: (p: Photo | null) => void;
  choose: () => void;
  pickError: string | null;
}) {
  const t = useTheme();
  const { userId, profile } = useAuth();
  const create = useCreatePost(userId);
  const taggable = useTaggableEvents(userId);
  const [caption, setCaption] = useState('');
  const [eventId, setEventId] = useState<string>('none');
  const [error, setError] = useState<string | null>(null);

  // Only treks the person was part of can be tagged. The database checks this too.
  const events = [{ value: 'none', label: 'No trek' }, ...(taggable.data ?? []).map((tr) => ({ value: tr.id, label: tr.title }))];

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
        <ErrorNote message={pickError} />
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

type PostMenuChoice = '' | 'hide' | 'report' | 'block';

function PostCard({ post, me }: { post: Post; me: string }) {
  const t = useTheme();
  const like = useToggleLike(me);
  const comment = useAddComment(me);
  const remove = useDeletePost();
  const block = useToggleBlock(me);
  const hide = useHidePost(me);
  const [plays, setPlays] = useState(0);
  const lastTap = useRef(0);
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  const [sharing, setSharing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [all, setAll] = useState(false);
  const [panel, setPanel] = useState<'none' | 'delete' | 'report' | 'block'>('none');
  const [reporting, setReporting] = useState<number | null>(null);

  const mine = post.user_id === me;
  const removed = !!post.removed_at;
  const first = post.author.name.split(' ')[0];
  const liked = post.likes.some((l) => l.user_id === me);
  const shown = all ? post.comments : post.comments.slice(-2);

  const choices: { value: PostMenuChoice; label: string }[] = [
    { value: 'hide', label: 'Hide this post' },
    { value: 'report', label: 'Report post' },
    { value: 'block', label: `Block ${first}` },
  ];
  // Your own uploaded photo can be passed on. Other people's stay inside Synoh.
  const canPassOn = mine && !removed && /^https?:/.test(post.image);

  function toggleLike() {
    haptic.tap();
    if (!liked) setPlays((n) => n + 1);
    like.mutate({ postId: post.id, liked });
  }

  // Two quick taps on the photo like it. A liked photo just shows the heart again.
  function photoTap() {
    const now = Date.now();
    if (now - lastTap.current < 320) {
      if (liked) setPlays((n) => n + 1);
      else toggleLike();
      lastTap.current = 0;
    } else lastTap.current = now;
  }

  async function passOn() {
    setSharing(true);
    setNote(null);
    try {
      const how = await shareCard(await prepareCard(post.image, `synoh-photo-${post.id}`), post.caption || 'A photo from the trail');
      if (how === 'saved') setNote('Photo saved. You can post it from there.');
    } catch (e) {
      setNote(`Could not share the photo. ${(e as Error).message}`);
    } finally {
      setSharing(false);
    }
  }

  function send() {
    const body = text.trim();
    if (!body) return;
    comment.mutate({ postId: post.id, body }, { onSuccess: () => setText('') });
  }

  return (
    <Card style={removed ? { opacity: 0.7 } : undefined}>
      <View style={styles.head}>
        <Link href={`/u/${post.user_id}`} asChild>
          <Pressable accessibilityRole="link" style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space[2] }}>
            <Avatar person={post.author} size={36} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <T v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {post.author.name}
                </T>
                {post.author.id_verified_at ? <VerifiedTick size={14} /> : null}
              </View>
              <T v="small" tone="text2" numberOfLines={1}>
                {timeAgo(post.created_at)}
                {post.event ? ` · ${post.event.title}` : ''}
              </T>
            </View>
          </Pressable>
        </Link>
        {mine ? (
          <Tap accessibilityRole="button" accessibilityLabel="Delete post" onPress={() => setPanel(panel === 'delete' ? 'none' : 'delete')} style={[styles.more, { borderColor: t.border }]}>
            <Trash size={17} color={t.text2} />
          </Tap>
        ) : (
          <Menu
            label="Post options"
            options={choices}
            value=""
            onChange={(v) => (v === 'hide' ? hide.mutate(post.id) : v && setPanel(v))}
            width={200}>
            {() => (
              <View style={[styles.more, { borderColor: t.border }]}>
                <ChevronDown size={16} color={t.text2} />
              </View>
            )}
          </Menu>
        )}
      </View>

      {removed ? (
        <View style={[styles.removed, { backgroundColor: t.soft }]}>
          <T v="strong">Removed by the Synoh team</T>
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

      <Pressable accessibilityLabel="Photo. Tap twice to like." disabled={removed} onPress={photoTap}>
        <Image source={artSource(post.image)} style={{ width: '100%', aspectRatio: 1, backgroundColor: t.pill }} contentFit="cover" transition={150} />
        <HeartFlash plays={plays} />
      </Pressable>

      <View style={{ padding: space[3], gap: space[2] }}>
        {removed ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[4] }}>
            <Tap
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Unlike' : 'Like'}
              accessibilityState={{ selected: liked }}
              onPress={toggleLike}
              scale={0.9}
              style={styles.action}>
              <Beat plays={plays}>
                {liked ? <HeartFull size={20} color="#E5352B" /> : <Heart size={20} />}
              </Beat>
              <T v="label">
                {post.likes.length}
              </T>
            </Tap>
            <View style={styles.action}>
              <MessageCircle size={20} />
              <T v="label">{post.comments.length}</T>
            </View>
            <View style={{ flex: 1 }} />
            {post.event ? (
              <Pressable accessibilityRole="link" onPress={() => router.push(`/t/${post.event!.id}`)} hitSlop={6}>
                <T v="label" style={{ textDecorationLine: 'underline' }}>
                  See the trek
                </T>
              </Pressable>
            ) : null}
            {canPassOn ? (
              <Tap accessibilityRole="button" accessibilityLabel="Share photo" disabled={sharing} onPress={passOn} style={[styles.action, { marginLeft: 0, marginRight: -8, opacity: sharing ? 0.4 : 1 }]}>
                <Share2 size={20} />
              </Tap>
            ) : null}
          </View>
        )}
        {note ? (
          <T v="small" tone="text2">
            {note}
          </T>
        ) : null}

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
            <CommentLine
              key={c.id}
              comment={c}
              me={me}
              onReport={() => setReporting(c.id)}
              onReply={() => {
                const name = `@${c.profile.name.split(' ')[0]} `;
                setText((cur) => (cur.startsWith(name) ? cur : name + cur));
                box.current?.focus();
              }}
            />
          ),
        )}

        {!removed ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space[2], marginTop: 2 }}>
            <Input
              ref={box}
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
              <SendMark size={18} color={t.onPrimary} />
            </Tap>
          </View>
        ) : null}
        <ErrorNote message={comment.error?.message ?? like.error?.message ?? remove.error?.message ?? block.error?.message ?? hide.error?.message} />
      </View>
    </Card>
  );
}

/** One comment. Other people's comments can be reported; your removed ones say so. */
function CommentLine({ comment: c, me, onReport, onReply }: { comment: PostComment; me: string; onReport: () => void; onReply: () => void }) {
  const mine = c.user_id === me;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space[2] }}>
      <T v="small" style={{ flex: 1 }} tone={c.removed_at ? 'text3' : 'text'}>
        <T v="label">{c.profile.name.split(' ')[0]}</T> {c.body}
        {c.removed_at ? ' (Removed by the Synoh team. Only you can see it.)' : ''}
      </T>
      {mine || c.removed_at ? null : (
        <Pressable accessibilityRole="button" accessibilityLabel={`Reply to ${c.profile.name.split(' ')[0]}`} onPress={onReply} hitSlop={6}>
          <T v="small" tone="text2" style={{ textDecorationLine: 'underline' }}>
            Reply
          </T>
        </Pressable>
      )}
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
  plus: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  start: { flexDirection: 'row', alignItems: 'center', gap: space[3], padding: space[3], borderRadius: radius.lg, borderWidth: 1.5, flexWrap: 'wrap' },
  remove: { position: 'absolute', top: 8, right: 8, width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1.5, maxWidth: 260 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space[2], padding: space[3] },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 8, marginLeft: -8, borderRadius: 16 },
  send: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  more: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  removed: { marginHorizontal: space[3], marginBottom: space[3], padding: space[3], borderRadius: radius.md, gap: 2 },
});

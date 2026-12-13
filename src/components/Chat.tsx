import { SendMark, X } from '@/components/Icon';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { requestId, type Outgoing } from '@/lib/api';
import { clock, parseDay, shortDate, nepalDay, today } from '@/lib/format';
import type { Message } from '@/lib/types';
import { pstyle, radius, space, useTheme } from '@/theme';

import { Avatar, Button, ErrorNote, Input, Loading, T } from './ui';
import { Tap } from './Motion';

function dayLabel(iso: string) {
  const day = nepalDay(new Date(iso));
  if (day === today()) return 'Today';
  const diff = Math.round((parseDay(today()).getTime() - parseDay(day).getTime()) / 86400000);
  return diff === 1 ? 'Yesterday' : shortDate(day);
}

/** The reactions people can leave. The database accepts exactly these. */
export const REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🙏'];

/** A phone or tablet: no mouse to hover with, so actions open on a hold. */
const TOUCH = Platform.OS !== 'web' || (typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches);

/** True on the second of two quick taps on the same message. Keeps track in `last`. */
function secondTap(last: { id: number; at: number }, id: number) {
  const now = Date.now();
  const again = last.id === id && now - last.at < 320;
  last.id = again ? 0 : id;
  last.at = again ? 0 : now;
  return again;
}

const first = (name: string | undefined) => (name ?? 'Someone').split(' ')[0];

/** "Maya", "Maya and Tashi", "Maya, Tashi and 2 more". */
function nameList(names: string[]) {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

/**
 * Message list and composer, shared by event group chats and direct messages.
 * Messages from the same person within a few minutes are grouped. Tapping a
 * message opens its actions: react, reply, copy, and unsend or report.
 */
export function Chat({
  messages,
  loading,
  me,
  showNames,
  onSend,
  error,
  emptyText,
  blocked,
  older,
  people,
  onReact,
  onUnsend,
  onReport,
  reads,
  others,
  onRead,
  typing,
  onTyping,
}: {
  messages: Message[] | undefined;
  loading: boolean;
  me: string;
  showNames: boolean;
  /** Rejects when the message wasn't saved, so the text can go back in the box. */
  onSend: (body: Outgoing) => Promise<unknown>;
  error?: string | null;
  emptyText: string;
  /** Shown instead of the message box, for people who can't send here. */
  blocked?: ReactNode;
  /** Earlier messages, a page at a time. Only the newest page loads at first. */
  older?: { hasOlder: boolean; loadOlder: () => void; loadingOlder: boolean; error?: string };
  /** Names of the people in this chat, for replies, reactions and "seen by". */
  people?: Record<string, { name: string }>;
  /** Leave, change or (with null) take back a reaction. */
  onReact?: (messageId: number, emoji: string | null) => void;
  /** Take back one of your own messages. Left out where that is not allowed. */
  onUnsend?: (messageId: number) => Promise<unknown>;
  /** Report someone else's message. Left out where messages cannot be reported one by one. */
  onReport?: (message: Message) => void;
  /** The newest message each other person has read: user id → message id. */
  reads?: Record<string, number>;
  /** How many other people are in the chat, to say "Seen by everyone". */
  others?: number;
  /** Called with the newest message once it is on screen in front of the viewer. */
  onRead?: (lastId: number) => void;
  /** Other people writing right now. */
  typing?: { id: string; name: string }[];
  /** Called as the viewer types. */
  onTyping?: () => void;
}) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [text, setText] = useState('');
  // Follow the conversation down only when a newer message arrives, not when earlier ones load above.
  const newestShown = useRef<number | null>(null);
  const newest = messages?.length ? messages[messages.length - 1].id : null;

  const [failed, setFailed] = useState<Outgoing[]>([]);
  /** The message whose actions are open. */
  const [open, setOpen] = useState<number | null>(null);
  const [confirmUnsend, setConfirmUnsend] = useState(false);
  const [copied, setCopied] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const box = useRef<ComponentRef<typeof TextInput>>(null);
  /** The message under the mouse. */
  const [hover, setHover] = useState<number | null>(null);
  const lastTap = useRef({ id: 0, at: 0 });

  const nameOf = (id: string, m?: Message) => (id === me ? 'You' : first(people?.[id]?.name ?? m?.profile?.name));
  const byId = new Map((messages ?? []).map((m) => [m.id, m]));

  // Mark the chat read up to the newest saved message, but only while the page is in front.
  const newestSaved = [...(messages ?? [])].reverse().find((m) => !m.pending)?.id ?? null;
  useEffect(() => {
    if (!onRead || newestSaved === null) return;
    const seen = () => {
      if (Platform.OS !== 'web' || document.visibilityState === 'visible') onRead(newestSaved);
    };
    seen();
    if (Platform.OS !== 'web') return;
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestSaved]);

  // "Seen" sits under the viewer's newest message.
  const myNewest = [...(messages ?? [])].reverse().find((m) => m.user_id === me && !m.pending)?.id ?? null;
  const seenBy = myNewest === null ? [] : Object.entries(reads ?? {}).filter(([, last]) => last >= myNewest).map(([id]) => id);
  const seenText = !seenBy.length
    ? null
    : others === undefined || others <= 1
      ? 'Seen'
      : seenBy.length >= others
        ? 'Seen by everyone'
        : `Seen by ${nameList(seenBy.map((id) => nameOf(id)))}`;

  function reply(m: Message) {
    setReplyTo(m);
    setOpen(null);
    box.current?.focus();
  }

  /**
   * On a touch screen a hold opens the actions, so a tap only closes them, and two quick taps
   * leave a heart. With a mouse, a click opens and closes them.
   */
  function tap(m: Message, mine: string | undefined) {
    if (!TOUCH) return toggle(m.id);
    if (open !== null) return setOpen(null);
    if (secondTap(lastTap.current, m.id) && onReact && mine !== '❤️') onReact(m.id, '❤️');
  }

  function toggle(id: number) {
    setConfirmUnsend(false);
    setCopied(false);
    setOpen((now) => (now === id ? null : id));
  }

  async function deliver(message: Outgoing) {
    setFailed((rows) => rows.filter((row) => row.clientId !== message.clientId));
    try {
      await onSend(message);
    } catch {
      setFailed((rows) => [...rows.filter((row) => row.clientId !== message.clientId), message]);
    }
  }

  function submit() {
    const body = text.trim();
    if (!body) return;
    setText('');
    void deliver({ body, clientId: requestId(), replyTo: replyTo?.id ?? null });
    setReplyTo(null);
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView
        ref={scroll}
        style={{ flex: 1 }}
        onContentSizeChange={() => {
          if (newest === newestShown.current) return;
          newestShown.current = newest;
          scroll.current?.scrollToEnd({ animated: false });
        }}
        contentContainerStyle={{ padding: space[4], alignItems: 'center', flexGrow: 1, justifyContent: 'flex-end' }}>
        <View style={{ width: '100%', maxWidth: 720 }}>
          {loading ? <Loading /> : null}
          {!loading && older?.hasOlder ? (
            <View style={{ alignItems: 'center', gap: space[1], marginBottom: space[2] }}>
              <Button size="sm" variant="secondary" label="Load earlier messages" onPress={older.loadOlder} loading={older.loadingOlder} />
              <ErrorNote message={older.error} />
            </View>
          ) : null}
          {!loading && messages?.length === 0 ? (
            <T v="small" tone="text2" style={{ textAlign: 'center', padding: space[8] }}>
              {emptyText}
            </T>
          ) : null}
          {(messages ?? []).map((m, i) => {
            const prev = messages![i - 1];
            const newDay = !prev || nepalDay(new Date(prev.created_at)) !== nepalDay(new Date(m.created_at));
            const grouped =
              !newDay &&
              prev.user_id === m.user_id &&
              new Date(m.created_at).getTime() - new Date(prev.created_at).getTime() < 5 * 60000;
            const mine = m.user_id === me;
            const isOpen = open === m.id;
            const quoted = m.reply_to ? byId.get(m.reply_to) : undefined;
            const myReaction = m.reactions?.find((r) => r.user_id === me)?.emoji;
            const counts = new Map<string, number>();
            for (const r of m.reactions ?? []) counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1);
            const tally = [...counts.entries()];

            return (
              <View key={m.id}>
                {newDay ? (
                  <T v="micro" tone="text3" style={{ textAlign: 'center', marginVertical: space[4] }}>
                    {dayLabel(m.created_at)}
                  </T>
                ) : null}
                <View style={[styles.line, { justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: grouped ? 3 : space[3] }]}>
                  {!mine && showNames ? (
                    <View style={{ width: 28, alignSelf: 'flex-start', marginTop: 20 }}>{!grouped && m.profile ? <Avatar person={m.profile} size={28} /> : null}</View>
                  ) : null}
                  <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start' }}>
                    {!mine && showNames && !grouped ? (
                      <T v="micro" tone="text3" style={{ marginBottom: 3, marginLeft: 4 }}>
                        {m.profile?.name} · {clock(m.created_at)}
                      </T>
                    ) : null}
                    {isOpen && onReact ? (
                          <View style={[styles.reactRow, { backgroundColor: t.bg, borderColor: t.border, marginBottom: 6 }]}>
                            {REACTIONS.map((emoji) => {
                              const on = myReaction === emoji;
                              return (
                                <Pressable
                                  key={emoji}
                                  accessibilityRole="button"
                                  accessibilityLabel={on ? `Remove ${emoji}` : `React ${emoji}`}
                                  accessibilityState={{ selected: on }}
                                  onPress={() => {
                                    onReact(m.id, on ? null : emoji);
                                    setOpen(null);
                                  }}
                                  style={pstyle(({ hovered }) => [styles.react, (on || hovered) && { backgroundColor: t.pill }])}>
                                  <T style={{ fontSize: 20, lineHeight: 26 }}>{emoji}</T>
                                </Pressable>
                              );
                            })}
                          </View>
                        ) : null}
                    <Pressable
                      onHoverIn={() => setHover(m.id)}
                      onHoverOut={() => setHover((now) => (now === m.id ? null : now))}
                      style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'center', gap: 4, maxWidth: '100%' }}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Message from ${nameOf(m.user_id, m)}: ${m.body}`}
                      accessibilityHint="Hold for reactions, reply and more. Double tap to like."
                      accessibilityState={{ expanded: isOpen }}
                      disabled={m.pending}
                      delayLongPress={280}
                      onLongPress={() => {
                        if (!isOpen) toggle(m.id);
                      }}
                      onPress={() => tap(m, myReaction)}
                      style={[styles.bubble, TOUCH && styles.noSelect, { flexShrink: 1 }, { backgroundColor: mine ? t.primary : t.card, borderWidth: 1, borderColor: mine ? t.primary : isOpen ? t.text : t.border, opacity: m.pending ? 0.6 : 1 }]}>
                      {m.reply_to ? (
                        <View style={[styles.quote, { borderLeftColor: mine ? t.onPrimary : t.borderStrong }]}>
                          <T v="micro" tone={mine ? 'onPrimary' : 'text2'} style={{ opacity: 0.85 }}>
                            {quoted ? nameOf(quoted.user_id, quoted) : 'Earlier message'}
                          </T>
                          {quoted ? (
                            <T v="small" tone={mine ? 'onPrimary' : 'text2'} numberOfLines={2} style={{ opacity: 0.85 }}>
                              {quoted.body}
                            </T>
                          ) : null}
                        </View>
                      ) : null}
                      <T tone={mine ? 'onPrimary' : 'text'}>{m.body}</T>
                    </Pressable>
                    {/* With a mouse, the two most used actions wait beside the message. */}
                    {!TOUCH && !m.pending ? (
                      <View style={{ flexDirection: 'row', gap: 2, opacity: hover === m.id || isOpen ? 1 : 0 }}>
                        {onReact ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="React"
                            onPress={() => toggle(m.id)}
                            style={pstyle(({ hovered }) => [styles.tool, hovered && { backgroundColor: t.pill }])}>
                            <T style={{ fontSize: 15, lineHeight: 20 }}>🙂</T>
                          </Pressable>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Reply"
                          onPress={() => reply(m)}
                          style={pstyle(({ hovered }) => [styles.tool, { paddingHorizontal: 8, width: undefined }, hovered && { backgroundColor: t.pill }])}>
                          <T v="micro" tone="text2">
                            Reply
                          </T>
                        </Pressable>
                      </View>
                    ) : null}
                    </Pressable>
                    {tally.length ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Reactions: ${(m.reactions ?? []).map((r) => `${nameOf(r.user_id)} ${r.emoji}`).join(', ')}`}
                        onPress={() => toggle(m.id)}
                        style={[styles.tally, { backgroundColor: t.bg, borderColor: t.border }]}>
                        {tally.map(([emoji, n]) => (
                          <T key={emoji} v="small">
                            {emoji}
                            {n > 1 ? ` ${n}` : ''}
                          </T>
                        ))}
                      </Pressable>
                    ) : null}
                    {isOpen ? (
                      <View style={{ gap: 6, marginTop: 6, alignItems: mine ? 'flex-end' : 'flex-start' }}>
                        {(m.reactions ?? []).length && showNames ? (
                          <T v="micro" tone="text3">
                            {(m.reactions ?? []).map((r) => `${nameOf(r.user_id)} ${r.emoji}`).join(' · ')}
                          </T>
                        ) : null}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
                          <T v="micro" tone="text3" style={{ marginRight: 4 }}>
                            {clock(m.created_at)}
                          </T>
                          <Button
                            size="sm"
                            variant="ghost"
                            label="Reply"
                            onPress={() => reply(m)}
                          />
                          <Button
                            size="sm"
                            variant="ghost"
                            label={copied ? 'Copied' : 'Copy'}
                            onPress={() => void Clipboard.setStringAsync(m.body).then(() => setCopied(true))}
                          />
                          {mine && onUnsend ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              label={confirmUnsend ? 'Tap again to unsend' : 'Unsend'}
                              onPress={() => {
                                if (!confirmUnsend) return setConfirmUnsend(true);
                                setOpen(null);
                                void onUnsend(m.id).catch(() => undefined);
                              }}
                            />
                          ) : null}
                          {!mine && onReport ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              label="Report"
                              onPress={() => {
                                setOpen(null);
                                onReport(m);
                              }}
                            />
                          ) : null}
                        </View>
                      </View>
                    ) : null}
                    {m.id === myNewest && seenText ? (
                      <T v="micro" tone="text3" style={{ marginTop: 3, marginRight: 4 }}>
                        {seenText}
                      </T>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      <View style={[styles.composer, { borderTopColor: t.border, backgroundColor: t.bg, paddingBottom: space[3] + insets.bottom }]}>
        <View style={{ width: '100%', maxWidth: 720, gap: 6 }}>
          {failed.map((message) => (
            <View key={message.clientId} style={{ flexDirection: 'row', alignItems: 'center', gap: space[1] }}>
              <T numberOfLines={2} style={{ flex: 1 }}>Unsent · {message.body}</T>
              <Button size="sm" label="Retry" onPress={() => void deliver(message)} />
              <Button size="sm" variant="ghost" label="Discard" onPress={() => setFailed((rows) => rows.filter((row) => row !== message))} />
            </View>
          ))}
          <ErrorNote message={error && failed.length ? error : undefined} />
          {typing?.length ? (
            <T v="micro" tone="text3" accessibilityLiveRegion="polite">
              {nameList(typing.map((p) => first(p.name)))} {typing.length === 1 ? 'is' : 'are'} typing…
            </T>
          ) : null}
          {replyTo && !blocked ? (
            <View style={[styles.replying, { borderLeftColor: t.text }]}>
              <View style={{ flex: 1 }}>
                <T v="micro" tone="text2">
                  Replying to {nameOf(replyTo.user_id, replyTo) === 'You' ? 'yourself' : nameOf(replyTo.user_id, replyTo)}
                </T>
                <T v="small" tone="text2" numberOfLines={1}>
                  {replyTo.body}
                </T>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel="Cancel reply" hitSlop={10} onPress={() => setReplyTo(null)} style={{ padding: 4 }}>
                <X size={18} color={t.text} />
              </Pressable>
            </View>
          ) : null}
          {blocked ?? (
          <View style={{ flexDirection: 'row', gap: space[2], alignItems: 'flex-end' }}>
            <Input
              accessibilityLabel="Message"
              placeholder="Message"
              ref={box}
              value={text}
              onChangeText={(value) => {
                setText(value);
                if (value) onTyping?.();
              }}
              onSubmitEditing={submit}
              submitBehavior="submit"
              maxLength={2000}
              style={{ flex: 1, borderRadius: 24, paddingHorizontal: 20 }}
            />
            <Tap
              accessibilityRole="button"
              accessibilityLabel="Send"
              disabled={!text.trim()}
              onPress={submit}
              style={[
                styles.send,
                { backgroundColor: t.primary, opacity: text.trim() ? 1 : 0.35 },
              ]}>
              <SendMark size={20} color={t.onPrimary} />
            </Tap>
          </View>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: space[2] },
  bubble: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: radius.lg + 4 },
  quote: { borderLeftWidth: 2, paddingLeft: 8, marginBottom: 6 },
  tally: { flexDirection: 'row', gap: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, borderWidth: 1, marginTop: -6 },
  reactRow: { flexDirection: 'row', gap: 2, padding: 4, borderRadius: 24, borderWidth: 1 },
  tool: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  noSelect: { userSelect: 'none' },
  react: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  replying: { flexDirection: 'row', alignItems: 'center', gap: space[2], borderLeftWidth: 2, paddingLeft: space[2] },
  composer: { borderTopWidth: 1, paddingTop: space[3], paddingHorizontal: space[4], alignItems: 'center' },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
});

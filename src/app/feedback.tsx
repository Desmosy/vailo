import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Page } from '@/components/Page';
import { SignedOut } from '@/components/SignedOut';
import { TopBar } from '@/components/TopBar';
import { Button, Chip, ErrorNote, Input, Loading, T } from '@/components/ui';
import { useSendFeedback } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

const KINDS = [
  { id: 'idea', label: 'An idea' },
  { id: 'problem', label: 'Something is broken' },
  { id: 'other', label: 'Something else' },
] as const;

/** Tell the team what to build or fix. */
export default function Feedback() {
  const { userId, ready } = useAuth();
  const send = useSendFeedback();
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('idea');
  const [body, setBody] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function submit() {
    const text = body.trim();
    if (text.length < 5) return setError('Write a little more, so we know what you mean.');
    setError(null);
    send.mutate(
      { kind, body: text },
      {
        onSuccess: () => {
          setSent(true);
          setBody('');
        },
        onError: (e) => setError(`Could not send it. ${e.message}`),
      },
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <TopBar back title="Tell us what to build" />
      <Page maxWidth={620} footer={false}>
        <View style={{ gap: space[4] }}>
          <View style={{ gap: 4 }}>
            <T v="h1" accessibilityRole="header">
              Tell us what to build
            </T>
            <T tone="text2">Missing something, or found a bug? Write it here. The team reads every note.</T>
          </View>
          {!ready ? (
            <Loading />
          ) : !userId ? (
            <SignedOut title="Sign in to send a note" body="We ask you to sign in so we can write back if we have a question." />
          ) : sent ? (
            <View style={{ gap: space[3] }}>
              <T v="h3">Thank you. We got it.</T>
              <View style={{ flexDirection: 'row', gap: space[2] }}>
                <Button label="Send another" variant="secondary" onPress={() => setSent(false)} />
                <Button label="Back to treks" onPress={() => router.navigate('/')} />
              </View>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {KINDS.map((k) => (
                  <Chip key={k.id} label={k.label} selected={kind === k.id} onPress={() => setKind(k.id)} />
                ))}
              </View>
              <Input
                multiline
                accessibilityLabel="Your note"
                placeholder={kind === 'problem' ? 'What did you do, and what happened?' : 'What would make Synoh better for you?'}
                value={body}
                onChangeText={setBody}
                maxLength={2000}
                style={{ minHeight: 140 }}
              />
              <ErrorNote message={error} />
              <Button label="Send" onPress={submit} loading={send.isPending} />
            </>
          )}
        </View>
      </Page>
    </View>
  );
}

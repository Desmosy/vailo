import { router } from 'expo-router';

import { Button, Empty } from './ui';

export function SignedOut({ title, body }: { title: string; body: string }) {
  return <Empty title={title} body={body} action={<Button label="Sign in" onPress={() => router.push('/sign-in')} />} />;
}

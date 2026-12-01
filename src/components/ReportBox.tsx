import { useState } from 'react';
import { View } from 'react-native';

import { fileReport, type ReportTarget } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { space } from '@/theme';

import { Button, ErrorNote, Input, T } from './ui';

/** Ask what is wrong, file a report, then say thanks. The reason is required. */
export function ReportBox({
  type,
  targetId,
  question,
  onClose,
}: {
  type: ReportTarget;
  targetId: string;
  question: string;
  onClose: () => void;
}) {
  const { userId } = useAuth();
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (sent) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space[2] }}>
        <T v="small" tone="text2">
          Thanks. The Vailo team will take a look.
        </T>
        <Button label="Close" size="sm" variant="ghost" onPress={onClose} />
      </View>
    );
  }

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await fileReport(userId!, type, targetId, reason.trim());
      setSent(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: space[2] }}>
      <Input
        autoFocus
        multiline
        accessibilityLabel={question}
        placeholder={question}
        value={reason}
        onChangeText={setReason}
        maxLength={1000}
        style={{ minHeight: 72 }}
      />
      <ErrorNote message={error} />
      <View style={{ flexDirection: 'row', gap: space[2] }}>
        <Button label="Send report" size="sm" variant="secondary" disabled={reason.trim().length < 3} loading={busy} onPress={send} />
        <Button label="Never mind" size="sm" variant="ghost" onPress={onClose} />
      </View>
    </View>
  );
}

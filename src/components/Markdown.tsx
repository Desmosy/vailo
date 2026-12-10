import { Link } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { sans, space, useTheme } from '@/theme';

import { T } from './ui';

/**
 * The small part of Markdown that Articles use: `## ` headings, `- ` lists,
 * paragraphs, **bold**, [links](/path) and `{{check: ...}}` notes. Check notes
 * are highlighted when `showChecks` is on (drafts) and dropped otherwise.
 */
export function Markdown({ source, showChecks }: { source: string; showChecks: boolean }) {
  const blocks = source.trim().split(/\n\s*\n/);
  return (
    <View style={{ gap: space[4] }}>
      {blocks.map((block, i) => {
        const lines = block.trim().split('\n');
        if (lines[0].startsWith('## ')) {
          return (
            <T key={i} v="h2" accessibilityRole="header" style={{ marginTop: space[3] }}>
              {lines[0].slice(3)}
            </T>
          );
        }
        if (lines.every((l) => l.startsWith('- '))) {
          return (
            <View key={i} style={{ gap: space[2] }}>
              {lines.map((l, j) => (
                <View key={j} style={{ flexDirection: 'row', gap: space[2] }}>
                  <T v="lead">•</T>
                  <T v="lead" style={{ flex: 1 }}>
                    <Inline text={l.slice(2)} showChecks={showChecks} />
                  </T>
                </View>
              ))}
            </View>
          );
        }
        return (
          <T key={i} v="lead">
            <Inline text={lines.join(' ')} showChecks={showChecks} />
          </T>
        );
      })}
    </View>
  );
}

const TOKEN = /(\{\{check:[^}]*\}\}|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g;

function Inline({ text, showChecks }: { text: string; showChecks: boolean }) {
  const t = useTheme();
  const parts: ReactNode[] = [];
  text.split(TOKEN).forEach((part, i) => {
    if (!part) return;
    if (part.startsWith('{{check:')) {
      if (showChecks) {
        parts.push(
          <T key={i} v="lead" style={{ backgroundColor: t.amberBg }}>
            [Check: {part.slice(8, -2).trim()}]
          </T>,
        );
      }
      return;
    }
    if (part.startsWith('**')) {
      parts.push(
        <T key={i} v="lead" style={{ fontFamily: sans.bold }}>
          {part.slice(2, -2)}
        </T>,
      );
      return;
    }
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part);
    if (link) {
      parts.push(
        <Link key={i} href={link[2] as never} style={{ color: t.accent, textDecorationLine: 'underline' }}>
          {link[1]}
        </Link>,
      );
      return;
    }
    parts.push(part);
  });
  return <>{parts}</>;
}

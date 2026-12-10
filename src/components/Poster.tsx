import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { region as regionOf } from '@/lib/catalog';
import { compactRange, durationLabel } from '@/lib/format';
import type { PosterStyle, Region } from '@/lib/types';
import { ink as inkEdge, sans } from '@/theme';

import { coverSource } from './Cover';

// One flat poster ink per region, so a wall of posters reads by colour.
const INK: Record<Region, { bg: string; fg: string }> = {
  everest: { bg: '#1F3FD6', fg: '#FFFFFF' },
  annapurna: { bg: '#E8472A', fg: '#FFFFFF' },
  langtang: { bg: '#155F43', fg: '#FFFFFF' },
  manaslu: { bg: '#191613', fg: '#FFFFFF' },
  mustang: { bg: '#F5B81E', fg: '#191613' },
  kathmandu: { bg: '#F27FA0', fg: '#191613' },
  other: { bg: '#6C5CE0', fg: '#FFFFFF' },
};

export const posterInk = (region: Region) => INK[region] ?? INK.other;

export type PosterEvent = {
  title: string;
  region: Region;
  start_date: string | null;
  end_date: string | null;
  cover_seed: number;
  cover_url?: string | null;
  poster_style?: PosterStyle | null;
  women_only?: boolean;
};

/** The Poster styles a Host can pick, in the order the picker shows them. */
export const POSTER_STYLES: { key: PosterStyle; label: string }[] = [
  { key: 'photo', label: 'Photo' },
  { key: 'plain', label: 'Just the photo' },
  { key: 'framed', label: 'Framed' },
  { key: 'block', label: 'Colour block' },
  { key: 'wash', label: 'Colour wash' },
];

// Before Hosts could choose, the seed picked one of the first three layouts.
const LEGACY: PosterStyle[] = ['photo', 'block', 'wash'];
export const posterStyleOf = (e: Pick<PosterEvent, 'poster_style' | 'cover_seed'>): PosterStyle =>
  e.poster_style ?? LEGACY[Math.abs(e.cover_seed) % 3];

/**
 * Every event gets a poster made from its own details, set the way trail and
 * gig posters are: a photograph, the name big in lowercase, the
 * dates in small type. The Host picks the Poster style; older events without
 * one get a layout from their seed. All sizes are fractions of the poster's
 * width so it holds together at any size.
 */
export function Poster({ event, style, layout }: { event: PosterEvent; style?: StyleProp<ViewStyle>; layout?: PosterStyle }) {
  const [w, setW] = useState(0);
  const ink = posterInk(event.region);
  const kind = layout ?? posterStyleOf(event);
  const src = coverSource(event.region, event.cover_seed, event.cover_url);
  const name = event.title || 'Your trek';
  const size = w * (name.length <= 14 ? 0.125 : name.length <= 24 ? 0.1 : name.length <= 38 ? 0.085 : 0.074);
  const when = event.start_date && event.end_date ? compactRange(event.start_date, event.end_date) : 'Dates to come';
  const long = event.start_date && event.end_date ? durationLabel(event.start_date, event.end_date) : '';
  const place = regionOf(event.region).short + (event.women_only ? ' · Women only' : '');
  const pad = w * 0.06;

  const title = (color: string, lines: number) => (
    <Text numberOfLines={lines} style={[{ fontFamily: 'DelaGothicOne_400Regular', fontSize: size, lineHeight: size * 1.12, letterSpacing: -size * 0.02, color, textTransform: 'lowercase' }, inkEdge(size)]}>
      {name}
    </Text>
  );
  const small = (text: string, color: string, opacity = 1) => (
    <Text numberOfLines={1} style={{ fontFamily: sans.bold, fontSize: w * 0.045, color, opacity, letterSpacing: w * 0.004, textTransform: 'uppercase' }}>
      {text}
    </Text>
  );
  const meta = (color: string) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: pad }}>
      {small(when, color)}
      {small(long, color, 0.85)}
    </View>
  );

  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ aspectRatio: 0.8, backgroundColor: ink.bg, overflow: 'hidden', borderRadius: 4 }, style]}>
      {w === 0 ? null : kind === 'plain' ? (
        // The photograph on its own, with a small label so the card still says what it is.
        <>
          <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          <View style={{ flex: 1, padding: pad, justifyContent: 'flex-end', alignItems: 'flex-start' }}>
            <View style={{ backgroundColor: 'rgba(255,252,245,0.94)', borderRadius: w * 0.02, paddingHorizontal: w * 0.035, paddingVertical: w * 0.022, gap: w * 0.006, maxWidth: '100%' }}>
              <Text numberOfLines={2} style={{ fontFamily: sans.bold, fontSize: w * 0.05, lineHeight: w * 0.06, color: '#191613' }}>
                {name}
              </Text>
              {small(when, '#191613', 0.7)}
            </View>
          </View>
        </>
      ) : kind === 'framed' ? (
        // A print on paper: the photograph inset, the name set under it.
        <View style={{ flex: 1, backgroundColor: '#F6F1E7', padding: pad, gap: w * 0.035 }}>
          <View style={{ flex: 1, borderRadius: 2, overflow: 'hidden' }}>
            <Image source={src} style={{ flex: 1 }} contentFit="cover" transition={150} />
          </View>
          <View style={{ gap: w * 0.02 }}>
            {title('#191613', 2)}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: pad }}>
              {small(place, '#191613', 0.75)}
              {small(when, '#191613', 0.75)}
            </View>
          </View>
        </View>
      ) : kind === 'photo' ? (
        // Full photograph, name across the bottom.
        <>
          <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          <LinearGradient colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.78)']} locations={[0, 0.22, 0.45, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ flex: 1, padding: pad, justifyContent: 'space-between' }}>
            {meta('#FFFFFF')}
            <View style={{ gap: w * 0.02 }}>
              {small(place, '#FFFFFF', 0.9)}
              {title('#FFFFFF', 4)}
            </View>
          </View>
        </>
      ) : kind === 'block' ? (
        // Flat colour with the name on top, photograph below.
        <>
          <View style={{ padding: pad, paddingBottom: pad * 0.8, gap: w * 0.03 }}>
            {meta(ink.fg)}
            {title(ink.fg, 3)}
          </View>
          <View style={{ flex: 1, marginHorizontal: pad, marginBottom: pad }}>
            <Image source={src} style={{ flex: 1 }} contentFit="cover" transition={150} />
          </View>
        </>
      ) : (
        // Photograph washed in the region's colour, name set large over it.
        <>
          <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: ink.bg, opacity: 0.62 }]} />
          <View style={{ flex: 1, padding: pad, justifyContent: 'space-between' }}>
            {title(ink.fg, 4)}
            <View style={{ gap: w * 0.015 }}>
              {small(place, ink.fg)}
              {meta(ink.fg)}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

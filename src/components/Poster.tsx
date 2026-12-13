import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { region as regionOf } from '@/lib/catalog';
import { compactRange, durationLabel } from '@/lib/format';
import type { PosterStyle, Region } from '@/lib/types';
import { ink as inkEdge, sans, useScheme, type Scheme } from '@/theme';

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

// The same inks at night, deepened so a wall of posters doesn't glare, with
// light titles throughout.
const INK_NIGHT: Record<Region, { bg: string; fg: string }> = {
  everest: { bg: '#2339A6', fg: '#FFFFFF' },
  annapurna: { bg: '#A8341E', fg: '#FFFFFF' },
  langtang: { bg: '#13513A', fg: '#FFFFFF' },
  manaslu: { bg: '#111213', fg: '#FFFFFF' },
  mustang: { bg: '#8A6512', fg: '#FFF8EC' },
  kathmandu: { bg: '#7A1F35', fg: '#FFF8EC' },
  other: { bg: '#4A3DA6', fg: '#FFFFFF' },
};

export const posterInk = (region: Region, scheme: Scheme = 'light') =>
  (scheme === 'dark' ? INK_NIGHT : INK)[region] ?? INK.other;

export type PosterEvent = {
  title: string;
  region: Region;
  start_date: string | null;
  end_date: string | null;
  cover_seed: number;
  cover_url?: string | null;
  poster_style?: PosterStyle | null;
  poster_color?: string | null;
  poster_text_color?: string | null;
  women_only?: boolean;
};

/** The Poster styles a Host can pick, in the order the picker shows them. */
export const POSTER_STYLES: { key: PosterStyle; label: string }[] = [
  { key: 'photo', label: 'Photo' },
  { key: 'framed', label: 'Framed' },
  { key: 'block', label: 'Colour block' },
  { key: 'wash', label: 'Colour wash' },
];

// Before Hosts could choose, the seed picked one of the first three layouts.
const LEGACY: PosterStyle[] = ['photo', 'block', 'wash'];
export const posterStyleOf = (e: Pick<PosterEvent, 'poster_style' | 'cover_seed'>): PosterStyle =>
  e.poster_style ?? LEGACY[Math.abs(e.cover_seed) % 3];

const PAPER = '#F6F1E7';
const INK_DARK = '#191613';

/** Colours a Host can give the poster: the frame, the block or the wash. */
export const POSTER_COLOURS = ['#E8472A', '#1F3FD6', '#155F43', '#191613', '#F5B81E', '#F27FA0', '#6C5CE0', '#2F7F8F', '#F6F1E7', '#FFFFFF'];
/** Colours for the poster's text. */
export const POSTER_TEXT_COLOURS = ['#FFFFFF', '#191613', '#F6F1E7', '#F5B81E', '#E8472A', '#1F3FD6', '#155F43', '#F27FA0'];

/** Whether a style has a poster colour to pick: Photo is all photograph. */
export const hasPosterColour = (s: PosterStyle) => s !== 'photo';

/** The colours a poster is drawn in: the Host's picks, else the style's defaults. */
export function posterColours(e: PosterEvent, kind: PosterStyle, scheme: Scheme = 'light') {
  // At night only the region's own ink deepens: a colour the Host picked stays as picked.
  const ink = posterInk(e.region, scheme);
  let bg = e.poster_color ?? (kind === 'framed' ? PAPER : ink.bg);
  let fg = e.poster_text_color ?? (kind === 'photo' ? '#FFFFFF' : kind === 'framed' ? INK_DARK : ink.fg);
  // Auto text never lands on its own colour: black on a black frame becomes white, and so on.
  if (!e.poster_text_color && kind !== 'photo' && fg.toUpperCase() === bg.toUpperCase()) fg = fg === INK_DARK ? '#FFFFFF' : INK_DARK;
  // Likewise an Auto poster colour under text picked in the same colour.
  if (e.poster_text_color && !e.poster_color && kind !== 'photo' && fg.toUpperCase() === bg.toUpperCase()) bg = fg === INK_DARK ? PAPER : INK_DARK;
  return { bg, fg };
}

/**
 * Every event gets a poster made from its own details, set the way trail and
 * gig posters are: a photograph, the name big in lowercase, the
 * dates in small type. The Host picks the Poster style; older events without
 * one get a layout from their seed. All sizes are fractions of the poster's
 * width so it holds together at any size.
 */
export function Poster({ event, style, layout }: { event: PosterEvent; style?: StyleProp<ViewStyle>; layout?: PosterStyle }) {
  const [w, setW] = useState(0);
  const kind = layout ?? posterStyleOf(event);
  const { bg, fg } = posterColours(event, kind, useScheme());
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
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ aspectRatio: 0.8, backgroundColor: bg, overflow: 'hidden', borderRadius: 4 }, style]}>
      {w === 0 ? null : kind === 'framed' ? (
        // A print on paper: the photograph inset, the name set under it.
        <View style={{ flex: 1, padding: pad, gap: w * 0.035 }}>
          <View style={{ flex: 1, borderRadius: 2, overflow: 'hidden' }}>
            <Image source={src} style={{ flex: 1 }} contentFit="cover" transition={150} />
          </View>
          <View style={{ gap: w * 0.02 }}>
            {title(fg, 2)}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: pad }}>
              {small(place, fg, 0.75)}
              {small(when, fg, 0.75)}
            </View>
          </View>
        </View>
      ) : kind === 'photo' ? (
        // Full photograph, name across the bottom.
        <>
          <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          <LinearGradient colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.78)']} locations={[0, 0.22, 0.45, 1]} style={StyleSheet.absoluteFill} />
          <View style={{ flex: 1, padding: pad, justifyContent: 'space-between' }}>
            {meta(fg)}
            <View style={{ gap: w * 0.02 }}>
              {small(place, fg, 0.9)}
              {title(fg, 4)}
            </View>
          </View>
        </>
      ) : kind === 'block' ? (
        // Flat colour with the name on top, photograph below.
        <>
          <View style={{ padding: pad, paddingBottom: pad * 0.8, gap: w * 0.03 }}>
            {meta(fg)}
            {title(fg, 3)}
          </View>
          <View style={{ flex: 1, marginHorizontal: pad, marginBottom: pad }}>
            <Image source={src} style={{ flex: 1 }} contentFit="cover" transition={150} />
          </View>
        </>
      ) : (
        // Photograph washed in the poster colour, name set large over it.
        <>
          <Image source={src} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: bg, opacity: 0.62 }]} />
          <View style={{ flex: 1, padding: pad, justifyContent: 'space-between' }}>
            {title(fg, 4)}
            <View style={{ gap: w * 0.015 }}>
              {small(place, fg)}
              {meta(fg)}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

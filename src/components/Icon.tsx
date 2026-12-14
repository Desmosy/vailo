import { Image } from 'expo-image';
import { SvgXml } from 'react-native-svg';

import { ICONS, type IconName } from '@/lib/icons';
import { useTheme } from '@/theme';

type Props = { size?: number; color?: string; strokeWidth?: number; fill?: string };

/** A hand-drawn line icon from the Doodle Icons set, drawn in the given colour. */
export function Icon({ name, size = 24, color }: { name: IconName } & Props) {
  const t = useTheme();
  return <SvgXml xml={ICONS[name]} width={size} height={size} color={color ?? t.text} />;
}

const make = (name: IconName) => {
  const C = ({ size, color }: Props) => <Icon name={name} size={size} color={color} />;
  C.displayName = `Icon(${name})`;
  return C;
};

const HEART_FULL = ICONS.heart.replace('fill="none"', 'fill="currentColor"');

/** The same hand-drawn heart, filled in: a photo you have liked. */
export function HeartFull({ size = 24, color }: Props) {
  const t = useTheme();
  return <SvgXml xml={HEART_FULL} width={size} height={size} color={color ?? t.accent} />;
}

// Named exports so screens can write <Plus /> or <Search />.
export const ArrowUp = make('arrow-up');
export const Bell = make('bell');
export const BadgeCheck = make('shield-check');
export const CalendarDays = make('calendar');
export const Camera = make('camera');
export const Check = make('check');
export const ChevronDown = make('chevron-down');
export const ChevronLeft = make('chevron-left');
export const ChevronRight = make('chevron-right');
export const Compass = make('globe');
export const DoorOpen = make('lock-open');
export const Gauge = make('gauge');
export const Heart = make('heart');
export const ImagePlus = make('image');
export const Link2 = make('link');
export const Map = make('map');
export const MapPin = make('map-pin');
export const MessageCircle = make('chat');
export const Minus = make('minus');
export const Mountain = make('clouds');
export const Plus = make('plus');
export const Search = make('search');
export const Smile = make('smile');
export const Reply = make('undo');
export const More = make('ellipsis-vertical');
export const Send = make('send');
export const Share2 = make('share');
export const Trash = make('trash');
export const Shuffle = make('refresh-cw');
export const Sparkles = make('stars');
export const Timer = make('ruler');
export const User = make('user');
export const Users = make('users');
export const X = make('x');

/** The send mark on message and comment buttons: "Send" by Gregor Cresnar from Noun Project, tinted. */
export function SendMark({ size = 20, color }: Props) {
  const t = useTheme();
  return <Image source={require('../../assets/images/send.png')} tintColor={color ?? t.onPrimary} style={{ width: size, height: size }} contentFit="contain" />;
}

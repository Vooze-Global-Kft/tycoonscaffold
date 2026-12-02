/**
 * The Shop's own parts, built from the tactile kit (../pop):
 * - `CountPill`: a currency in the header (icon, rolling figure), a landing place for what flies;
 * - `Rise`: a card's entrance (it rises and settles, each a little after the one before);
 * - `OfferCard`: a large slanted card for one offer (its picture, title, what it holds, its button);
 * - `Tile`: a small upright card for a grid (a pouch, a pack of Moonstones);
 * - `StoneButton`: a price in Moonstones that asks before it spends (the first press arms it, the
 *   second spends; it disarms by itself);
 * - `Toast`: what just arrived, rising over the screen for a moment.
 * Text is sized by hand from the font scale (never scaled by the system).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { RollingNumber } from '../../components/RollingNumber';
import { rollNumber } from '../../components/rollFormat';
import { useTarget } from '../../hints/targets';
import { MergeIcon } from '../art/MergeIcon';
import { usePulse, type PulseKey } from '../pop/feel';
import { PopButton, type PressPoint } from '../pop/PopButton';
import { Flag, Plate } from '../pop/PopPanel';
import { DISPLAY, PopText, displayWidth } from '../pop/PopText';
import { EDGE, POP, fade, type Tone } from '../pop/tokens';
import { S } from '../strings';

// ----------------------------------------------------------------------------- header pills

/** A currency in the Shop's header: its icon over a well, the figure rolling. Things fly to `target`; it bumps on `pulseKey`. */
export function CountPill({ icon, value, color, target, pulseKey, font, label }: { icon: string; value: number; color: string; target: string; pulseKey: PulseKey; font: number; label: string }) {
  const ref = useTarget(target);
  const bump = usePulse(pulseKey);
  const h = Math.round(font * 1.75);
  const box = Math.ceil(font * 1.2);
  // The figure's box: what it settles on, never under three digits (a text field has no width of its own).
  const shape = rollNumber(value).replace(/[0-9]/g, '0');
  const w = Math.max(displayWidth(shape, font), displayWidth('000', font)) + 4;
  return (
    <View {...ref} style={[styles.pill, { height: h + 6 }]} accessible accessibilityLabel={label}>
      <View style={[styles.pillWell, { height: h, borderRadius: h / 2, paddingLeft: h * 0.78, paddingRight: 9, marginLeft: h * 0.36 }]}>
        <RollingNumber value={value} allowFontScaling={false} style={[styles.pillText, DISPLAY, { color, fontSize: font, height: box, width: w }]} />
      </View>
      <Animated.View pointerEvents="none" style={[styles.pillIcon, { width: h + 6, height: h + 6 }, bump]}>
        <MergeIcon icon={icon} size={h + 6} />
      </Animated.View>
    </View>
  );
}

// ----------------------------------------------------------------------------- entrances

/** Its children rise into place `index` × 55 ms after mounting (the UI thread; nothing runs once settled). */
export function Rise({ index = 0, children, style }: { index?: number; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(Math.min(index, 8) * 55, withSpring(1, { damping: 13, stiffness: 190, mass: 0.7 }));
  }, [index, t]);
  const a = useAnimatedStyle(() => ({ opacity: Math.min(1, t.value * 1.6), transform: [{ translateY: (1 - t.value) * 26 }, { scale: 0.94 + 0.06 * t.value }] }));
  return <Animated.View style={[a, style]}>{children}</Animated.View>;
}

// ----------------------------------------------------------------------------- cards

/** The colours of a card: its face, the lip under it, the band of light across it. */
export interface CardLook {
  face: string;
  lip: string;
  light: string;
}

export const LOOKS: Record<'violet' | 'indigo' | 'teal' | 'gold' | 'rose' | 'night', CardLook> = {
  violet: { face: '#6A3FD8', lip: '#3B1F8C', light: '#9B78F5' },
  indigo: { face: '#3B48C4', lip: '#1F2878', light: '#6878EE' },
  teal: { face: '#1F8F9A', lip: '#0F525C', light: '#49C3CB' },
  gold: { face: '#E89A1C', lip: '#8E5606', light: '#FFCB5C' },
  rose: { face: '#C8447E', lip: '#7A2049', light: '#EE7FAF' },
  night: { face: POP.card, lip: POP.cardDeep, light: POP.cardLift },
};

/** A slanted sheen across a card's face (two bands of light, clipped by the face). */
function Sheen({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <View style={[styles.sheen, { left: '8%', width: 46, backgroundColor: fade(color, 0.5) }]} />
      <View style={[styles.sheen, { left: '30%', width: 16, backgroundColor: fade(color, 0.35) }]} />
    </View>
  );
}

/**
 * One offer, large: its picture on the left standing over the card's edge, its title and what it
 * holds, a ribbon, and its button. The picture breathes a little (a still card looks dead).
 */
export function OfferCard({ look, icon, iconSize = 92, title, titleSize, flag, flagTone = 'ember', children, footer }: { look: CardLook; icon: string; iconSize?: number; title: string; titleSize: number; flag?: string; flagTone?: Tone; children?: ReactNode; footer?: ReactNode }) {
  return (
    <Plate color={look.face} lip={look.lip} depth={5} radius={18} inner={styles.offerInner}>
      <Sheen color={look.light} />
      <View style={styles.offerRow}>
        <View style={[styles.offerArt, { width: iconSize + 8 }]}>
          <View style={[styles.offerDisc, { width: iconSize, height: iconSize, borderRadius: iconSize / 2, backgroundColor: fade('#FFFFFF', 0.16) }]} />
          <MergeIcon icon={icon} size={iconSize} />
        </View>
        <View style={styles.offerBody}>
          <PopText size={titleSize} align="left" lines={2}>
            {title}
          </PopText>
          {children}
        </View>
      </View>
      {footer ? <View style={styles.offerFoot}>{footer}</View> : null}
      {flag ? <Flag label={flag} tone={flagTone} style={styles.offerFlag} /> : null}
    </Plate>
  );
}

/** A small upright card for a grid: a ribbon, a picture, a figure, a button. */
export function Tile({ look, icon, iconSize = 60, flag, flagTone = 'jade', children, style }: { look: CardLook; icon: string; iconSize?: number; flag?: string; flagTone?: Tone; children?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Plate color={look.face} lip={look.lip} depth={4} radius={15} style={style} inner={styles.tileInner}>
      <Sheen color={look.light} />
      <View style={[styles.tileArt, { height: iconSize + 4 }]}>
        <MergeIcon icon={icon} size={iconSize} />
      </View>
      {children}
      {flag ? <Flag label={flag} tone={flagTone} size={10} style={styles.tileFlag} /> : null}
    </Plate>
  );
}

// ----------------------------------------------------------------------------- spending Moonstones

/**
 * A price in Moonstones. It asks before it spends: the first press arms it ("Tap again", breathing),
 * the second within three seconds spends. Too few Moonstones: slate, and a press goes to `onShort`
 * (the Shop turns to the Moonstone packs).
 */
export function StoneButton({ stones, can, enabled = true, onSpend, onShort, size = 'sm', label }: { stones: number; can: boolean; enabled?: boolean; onSpend: (at: PressPoint) => void; onShort: () => void; size?: 'sm' | 'md'; label?: string }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  const press = (at: PressPoint) => {
    if (!armed) {
      setArmed(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setArmed(false), 3000);
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    setArmed(false);
    onSpend(at);
  };
  if (!enabled) return <PopButton size={size} tone="slate" enabled={false} label={label ?? ''} price={{ icon: 'art:moonstone', text: String(stones) }} onPress={() => {}} accessibilityLabel={S.shop.stonesPrice(stones)} />;
  if (!can) return <PopButton size={size} tone="slate" label={label ?? ''} price={{ icon: 'art:moonstone', text: String(stones) }} onPress={onShort} accessibilityLabel={`${S.shop.stonesPrice(stones)}. ${S.shop.needStones}`} />;
  return armed ? (
    <PopButton size={size} tone="jade" label={S.shop.confirm} onPress={press} pulse />
  ) : (
    <PopButton size={size} tone="plum" label={label ?? ''} price={{ icon: 'art:moonstone', text: String(stones) }} onPress={press} accessibilityLabel={S.shop.stonesPrice(stones)} />
  );
}

// ----------------------------------------------------------------------------- toasts

export interface ToastItem {
  key: number;
  text: string;
  icon?: string;
}

/** One line of "what just arrived", rising and fading over the screen (the UI thread; it removes itself). */
export function Toast({ item, top, onDone, size }: { item: ToastItem; top: number; onDone: (key: number) => void; size: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withSequence(withSpring(1, { damping: 9, stiffness: 260, mass: 0.6 }), withDelay(900, withTiming(2, { duration: 320, easing: Easing.in(Easing.quad) })));
    const id = setTimeout(() => onDone(item.key), 1750);
    return () => clearTimeout(id);
    // one run per toast
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.key]);
  const a = useAnimatedStyle(() => {
    const v = t.value;
    return { opacity: v <= 1 ? Math.min(1, v * 2) : Math.max(0, 2 - v), transform: [{ translateY: v <= 1 ? (1 - v) * 18 : -(v - 1) * 34 }, { scale: v <= 1 ? 0.6 + 0.4 * v : 1 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[styles.toast, { top }, a]}>
      <View style={styles.toastPlate}>
        {item.icon ? <MergeIcon icon={item.icon} size={Math.round(size * 1.4)} /> : null}
        <PopText size={size} color={POP.gold}>
          {item.text}
        </PopText>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  pill: { justifyContent: 'center' },
  pillWell: { backgroundColor: POP.well, borderWidth: EDGE, borderColor: POP.ink, borderBottomColor: POP.wellEdge, justifyContent: 'center' },
  pillText: { padding: 0, margin: 0, borderWidth: 0, textAlign: 'left', textShadowColor: POP.ink, textShadowOffset: { width: 0, height: 1.5 }, textShadowRadius: 0.6 },
  pillIcon: { position: 'absolute', left: 0, top: 0 },
  sheen: { position: 'absolute', top: -20, bottom: -20, transform: [{ skewX: '-22deg' }] },
  offerInner: { paddingVertical: 12, paddingRight: 12, paddingLeft: 6 },
  offerRow: { flexDirection: 'row', alignItems: 'center' },
  offerArt: { alignItems: 'center', justifyContent: 'center' },
  offerDisc: { position: 'absolute' },
  offerBody: { flex: 1, gap: 4, minWidth: 0 },
  offerFoot: { marginTop: 10, marginLeft: 6 },
  offerFlag: { position: 'absolute', left: 8, top: 6 },
  tileInner: { paddingHorizontal: 8, paddingTop: 10, paddingBottom: 9, alignItems: 'stretch', gap: 5 },
  tileArt: { alignItems: 'center', justifyContent: 'center' },
  tileFlag: { position: 'absolute', left: 5, top: 5 },
  toast: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  toastPlate: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 22, backgroundColor: fade(POP.nightDeep, 0.94), borderWidth: EDGE, borderColor: POP.ink },
});

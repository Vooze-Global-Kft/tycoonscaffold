/**
 * The Shop's own parts, built from the tactile kit (../pop):
 * - `CountPill`: a currency in the header (icon, rolling figure), a landing place for what flies;
 * - `Rise`: a card's entrance (it rises and settles, each a little after the one before);
 * - `OfferCard`: a large slanted card for one offer (its picture, title, what it holds, its button);
 * - `Tile`: a small upright card for a grid (a pouch, a pack of Moonstones);
 * - `Row`: a row card (a picture, a title and a sentence, its buttons on the right); `Holds`: a
 *   line of what an offer holds;
 * - `StoneButton`: a price in Moonstones that asks before it spends (the first press arms it, the
 *   second spends; it disarms by itself), with what that price is in money on a line under it
 *   (docs/design/market-round2.md 5.8);
 * - `Toast`: what just arrived, rising over the screen for a moment.
 * Text is sized by hand from the font scale (never scaled by the system).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { RollingNumber } from '../../components/RollingNumber';
import { rollNumber } from '../../components/rollFormat';
import { useTarget } from '../../hints/targets';
import { MergeIcon } from '../art/MergeIcon';
import { textWidth } from '../hud/barMetrics';
import { usePulse, type PulseKey } from '../pop/feel';
import { PopButton, usePopScale, type PressPoint } from '../pop/PopButton';
import { Flag, Plate } from '../pop/PopPanel';
import { Body, DISPLAY, PopText, displayWidth } from '../pop/PopText';
import { EDGE, POP, fade, type Tone } from '../pop/tokens';
import { S } from '../strings';
import { useStonesMoney } from './money';
import { MONEY_PAD, TILE_PAD, moneyLine } from './views';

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

export const LOOKS: Record<'violet' | 'indigo' | 'azure' | 'teal' | 'gold' | 'rose' | 'plum' | 'night', CardLook> = {
  violet: { face: '#6A3FD8', lip: '#3B1F8C', light: '#9B78F5' },
  indigo: { face: '#3B48C4', lip: '#1F2878', light: '#6878EE' },
  azure: { face: '#2470CF', lip: '#123F82', light: '#5FA3F2' },
  teal: { face: '#1F8F9A', lip: '#0F525C', light: '#49C3CB' },
  gold: { face: '#E89A1C', lip: '#8E5606', light: '#FFCB5C' },
  rose: { face: '#C8447E', lip: '#7A2049', light: '#EE7FAF' },
  plum: { face: '#8C3DB4', lip: '#501F73', light: '#BC78DE' },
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
 * One offer, large: its picture on the left, its title and what it holds, a ribbon over the
 * picture's corner, and its button: across the card's foot (`footer`), or among `children` in the
 * words column (a card that must stay low). `dense`: less air above and below (a short screen);
 * `titleFit`: the title on one line, shrunk to this width. Nothing on it moves by itself.
 */
export function OfferCard({ look, icon, iconSize = 92, title, titleSize, titleFit, flag, flagTone = 'ember', children, footer, dense }: { look: CardLook; icon: string; iconSize?: number; title: string; titleSize: number; titleFit?: number; flag?: string; flagTone?: Tone; children?: ReactNode; footer?: ReactNode; dense?: boolean }) {
  return (
    <Plate color={look.face} lip={look.lip} depth={5} radius={18} inner={[styles.offerInner, dense ? styles.offerDense : null]}>
      <Sheen color={look.light} />
      <View style={styles.offerRow}>
        <View style={[styles.offerArt, { width: iconSize + 8 }]}>
          <View style={[styles.offerDisc, { width: iconSize, height: iconSize, borderRadius: iconSize / 2, backgroundColor: fade('#FFFFFF', 0.16) }]} />
          <MergeIcon icon={icon} size={iconSize} />
        </View>
        <View style={styles.offerBody}>
          <PopText size={titleSize} align="left" lines={titleFit !== undefined ? 1 : 2} fit={titleFit}>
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

/** A small upright card for a grid: a ribbon, a picture, a figure, a button. `dense`: less air round them (a short screen). */
export function Tile({ look, icon, iconSize = 60, flag, flagTone = 'jade', children, style, dense }: { look: CardLook; icon: string; iconSize?: number; flag?: string; flagTone?: Tone; children?: ReactNode; style?: StyleProp<ViewStyle>; dense?: boolean }) {
  return (
    <Plate color={look.face} lip={look.lip} depth={4} radius={15} style={style} inner={[styles.tileInner, dense ? styles.tileDense : null]}>
      <Sheen color={look.light} />
      <View style={[styles.tileArt, { height: iconSize + (dense ? 0 : 4) }]}>
        <MergeIcon icon={icon} size={iconSize} />
      </View>
      {children}
      {flag ? <Flag label={flag} tone={flagTone} size={10} style={styles.tileFlag} /> : null}
    </Plate>
  );
}

/** A line of what an offer holds: a small picture and a figure. */
export function Holds({ icon, text, size }: { icon: string; text: string; size: number }) {
  return (
    <View style={styles.holds}>
      <MergeIcon icon={icon} size={Math.round(size * 1.5)} />
      <PopText size={size} align="left" stroke={1} drop={1}>
        {text}
      </PopText>
    </View>
  );
}

/** A row card: a picture, a title and a sentence, and its buttons on the right. */
export function Row({ icon, iconSize = 46, title, what, note, look = LOOKS.night, children }: { icon: string; iconSize?: number; title: string; what?: string; note?: string; look?: CardLook; children?: ReactNode }) {
  const k = usePopScale();
  const size = (n: number) => Math.round(n * k * 2) / 2;
  return (
    <Plate color={look.face} lip={look.lip} depth={4} radius={15} inner={styles.rowInner}>
      <MergeIcon icon={icon} size={iconSize} />
      <View style={styles.rowBody}>
        <PopText size={size(15)} align="left" stroke={1} drop={1} lines={2}>
          {title}
        </PopText>
        {what ? (
          <Body size={size(12)} color={look === LOOKS.night ? POP.paperSoft : fade(POP.white, 0.92)} strong={look !== LOOKS.night}>
            {what}
          </Body>
        ) : null}
        {note ? (
          <Body size={size(11)} color={look === LOOKS.night ? POP.gold : POP.white} strong>
            {note}
          </Body>
        ) : null}
      </View>
      {children ? <View style={styles.rowButtons}>{children}</View> : null}
    </Plate>
  );
}

// ----------------------------------------------------------------------------- spending Moonstones

/**
 * A price in Moonstones. It asks before it spends: the first press arms it ("Tap again", breathing),
 * the second within three seconds spends. Too few Moonstones: slate, and a press goes to `onShort`
 * (the Shop turns to the Moonstone packs).
 *
 * Moonstones can be bought, so under the button, on a line of its own, stands what the price is in
 * money ("about $0.37": the smallest pack's rate at the store's own price, ./money.ts), also while
 * the button is slate, and it ends the button's accessibility label. Nothing while the store has
 * not given that price. The line is fitted to the button's width (./views.ts `moneyLine`): a long
 * amount in a narrow tile ("TZS 9,900.00" on a 360 pt phone at a large font scale) shrinks, or
 * takes a third row; it is never cut with dots. Used by the Shop's tiles and rows and by the
 * stall's and the ticket's sheets.
 */
export function StoneButton({ stones, can, enabled = true, onSpend, onShort, size = 'sm', label }: { stones: number; can: boolean; enabled?: boolean; onSpend: (at: PressPoint) => void; onShort: () => void; size?: 'sm' | 'md'; label?: string }) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const k = usePopScale();
  const money = useStonesMoney(stones);
  // The button's own width, measured: the money line under it is fitted to it.
  const [room, setRoom] = useState(0);
  const onRoom = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w !== room) setRoom(w);
  };
  const line = money ? moneyLine(money, room, k, (text, font) => textWidth(text, font, true)) : null;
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
  const price = { icon: 'art:moonstone', text: String(stones) };
  const says = money ? S.shop.stonesPriceAbout(stones, money) : S.shop.stonesPrice(stones);
  return (
    <View style={styles.stone} onLayout={onRoom}>
      {!enabled ? (
        <PopButton size={size} tone="slate" enabled={false} label={label ?? ''} price={price} onPress={() => {}} accessibilityLabel={says} />
      ) : !can ? (
        <PopButton size={size} tone="slate" label={label ?? ''} price={price} onPress={onShort} accessibilityLabel={`${S.shop.needStones}. ${says}`} />
      ) : armed ? (
        <PopButton size={size} tone="jade" label={S.shop.confirm} onPress={press} pulse accessibilityLabel={`${S.shop.confirm}. ${says}`} />
      ) : (
        <PopButton size={size} tone="plum" label={label ?? ''} price={price} onPress={press} accessibilityLabel={says} />
      )}
      {line ? (
        // Said by the button's own label: hidden from a screen reader here, so it is not read twice.
        <View style={styles.money} accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {/* Held to a slightly larger size at large font scales, and fitted: "about" over an amount that never wraps, whole. */}
          <Body size={line.font} color={POP.paper} strong center lines={line.rows}>
            {line.text}
          </Body>
        </View>
      ) : null}
    </View>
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
  const { width } = useWindowDimensions();
  const icon = Math.round(size * 1.4);
  // One line, fitted to the screen: a long amount ("+1,200 Moonstones and 15 Lucky Sparks") shrinks, it is never cut.
  const room = width - 2 * 12 - 2 * 16 - 2 * EDGE - (item.icon ? icon + 6 : 0) - 6;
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
        {item.icon ? <MergeIcon icon={item.icon} size={icon} /> : null}
        <PopText size={size} color={POP.gold} fit={room}>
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
  offerDense: { paddingVertical: 7 },
  holds: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  rowBody: { flex: 1, gap: 2, minWidth: 0 },
  rowButtons: { width: 104, gap: 5 },
  offerRow: { flexDirection: 'row', alignItems: 'center' },
  offerArt: { alignItems: 'center', justifyContent: 'center' },
  offerDisc: { position: 'absolute' },
  offerBody: { flex: 1, gap: 4, minWidth: 0 },
  offerFoot: { marginTop: 10, marginLeft: 6 },
  offerFlag: { position: 'absolute', left: 8, top: 6 },
  // The face fills its plate: a tile whose neighbour is taller (a line under its button) stays one piece over its lip.
  tileInner: { flexGrow: 1, paddingHorizontal: TILE_PAD, paddingTop: 10, paddingBottom: 9, alignItems: 'stretch', gap: 5 },
  tileDense: { paddingTop: 7, paddingBottom: 7, gap: 3 },
  tileArt: { alignItems: 'center', justifyContent: 'center' },
  tileFlag: { position: 'absolute', left: 5, top: 5 },
  stone: { alignSelf: 'stretch', gap: 3 },
  // A darker strip, so the line reads on any card's face.
  money: { alignSelf: 'center', maxWidth: '100%', paddingHorizontal: MONEY_PAD, paddingVertical: 1, borderRadius: 8, backgroundColor: fade(POP.ink, 0.3) },
  toast: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 50 },
  toastPlate: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 6, borderRadius: 22, backgroundColor: fade(POP.nightDeep, 0.94), borderWidth: EDGE, borderColor: POP.ink },
});

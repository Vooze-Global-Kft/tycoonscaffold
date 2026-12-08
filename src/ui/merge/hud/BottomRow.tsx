/**
 * The bottom row (spec 4.1, 4.2, M56), 48 pt on a compact phone and 58 on a roomy one: five tiles of
 * the tactile kit (a face with a lip that goes down under the finger): the Basket at the rectangle
 * mergeLayout gives it (the play canvas's hit test drops onto that rectangle; a tap here with a good
 * armed sells it, tap-tap 2.5; it turns gold while a good is armed, so "this sells" is seen), the
 * 4 s undo chip floating above it, and the Book, Lanterns, Season and Shop tiles (the three spokes
 * and the Shop open through uiState). The Shop's tile is gold and wears a badge while something free
 * waits there: it counts the things, not their size (the daily gift, the Loyalty Card's rewards;
 * never a thing that costs money: docs/design/market-round2.md 5.6), and a press on the tile while
 * it wears the badge opens the Shop at Offers, where both stand. A mark that reached a reward while
 * the card's chip is absent lands on this tile (flight key `button:shop`): the tile bumps once, then
 * wears the badge. An icon over its label, sized by hand (barMetrics.ts `buttonMetrics`); every tile
 * registers its hint key. Owned by the bars package (BARS, 7a).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as R from '../../../engine/merge';
import { useTarget } from '../../hints/targets';
import { MergeIcon } from '../art/MergeIcon';
import { NIGHT } from '../art/palette';
import { useAsHeld } from '../card/held';
import type { MergeLayout, Rect } from '../layout';
import { pressIn, usePulse, type PulseKey } from '../pop/feel';
import { Badge } from '../pop/PopPanel';
import { PopText, displayWidth } from '../pop/PopText';
import { EDGE, POP, TONES, fade, type Tone } from '../pop/tokens';
import { NO_SELECT } from '../sheets/parts';
import { dropArmedOn } from '../play/input';
import { S } from '../strings';
import { useMergeUi, type MergeSpoke } from '../uiState';
import { useShopBadge } from '../useMerge';
import { buttonMetrics } from './barMetrics';
import { useFontScale } from './fontScale';
import { UndoChip } from './UndoChip';

type Slot = { key: 'book' | 'lanterns' | 'season' | 'shop'; icon: string; label: string };

const SLOTS: readonly Slot[] = [
  { key: 'book', icon: 'art:book', label: S.hud.book },
  { key: 'lanterns', icon: 'art:gate', label: S.hud.lanterns },
  { key: 'season', icon: 'art:scroll', label: S.hud.season },
  { key: 'shop', icon: 'art:shop', label: S.hud.shop },
];

/** Every label of the row, measured at the narrowest tile: one font and one baseline for all five. */
const ROW_LABELS: readonly string[] = [S.hud.basket, ...SLOTS.map((s) => s.label)];

function Tile({ rect, narrow, icon, label, target, onPress, tone = 'night', badge, pulseKey = 'none' }: { rect: Rect; narrow: number; icon: string; label: string; target: string; onPress: () => void; tone?: Tone; badge?: number; pulseKey?: PulseKey }) {
  const fontScale = useFontScale();
  // A tile bumps when something lands on it (the Shop's: a purchase's thanks, the daily gift coming due).
  const bump = usePulse(pulseKey);
  const m = buttonMetrics(narrow, rect.h, fontScale, ROW_LABELS, displayWidth);
  const ref = useTarget(target);
  const t = TONES[tone];
  const p = useSharedValue(0);
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: p.value * m.lip }] }));
  const iconStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 - 0.08 * p.value }] }));
  const w = rect.w - 2;
  return (
    <Pressable
      {...ref}
      onPressIn={() => {
        pressIn();
        p.value = withTiming(1, { duration: 55 });
      }}
      onPressOut={() => {
        p.value = withSpring(0, { damping: 8, stiffness: 520, mass: 0.5 });
      }}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[styles.button, { left: rect.x, top: rect.y, width: rect.w, height: rect.h }]}
    >
      <Animated.View pointerEvents="none" style={[styles.fill, bump]}>
      <View pointerEvents="none" style={[styles.lip, { left: 1, width: w, top: m.tileTop + m.lip, height: m.tileH, backgroundColor: t.lip }]} />
      <Animated.View style={[styles.face, { left: 1, width: w, top: m.tileTop, height: m.tileH, backgroundColor: t.face }, faceStyle]}>
        <View pointerEvents="none" style={[styles.gloss, { backgroundColor: fade(t.lift, 0.55) }]} />
        <Animated.View style={[styles.abs, { top: m.iconTop, left: (w - 2 * EDGE - m.iconSize) / 2 }, iconStyle]}>
          <MergeIcon icon={icon} size={m.iconSize} />
        </Animated.View>
        <View style={[styles.abs, styles.labelBox, { top: m.labelTop, height: m.labelH }]}>
          <PopText size={m.labelFont} color={t.text} edge={t.textEdge} stroke={1} drop={1}>
            {label}
          </PopText>
        </View>
      </Animated.View>
      {badge ? <Badge count={badge > 9 ? '9+' : badge} style={styles.badge} /> : null}
      </Animated.View>
    </Pressable>
  );
}

export function BottomRow({ layout }: { layout: MergeLayout }) {
  const armed = useMergeUi((s) => s.armed);
  // What waits in the Shop for free. While a mark is on its way to this tile the badge shows what it showed (it comes with the mark: ../card/held.ts).
  const shopBadge = useAsHeld(useShopBadge());
  const row = layout.bottomRow;
  const narrow = Math.min(layout.basket.w, ...layout.buttons.map((b) => b.w));
  const open = (key: Slot['key']) => () => {
    const ui = useMergeUi.getState();
    // While the tile wears its badge the Shop opens at Offers (the daily gift and the card's line); else where it was.
    if (key === 'shop') ui.openShop(shopBadge > 0 ? 'offers' : undefined);
    else ui.openSpoke(key as MergeSpoke);
  };
  const basket = () => {
    // Tap-tap (2.5): the armed good dropped on the Basket, as the drag would (the canvas's drop path, so its beat runs).
    dropArmedOn(R.TARGET_BASKET);
  };
  return (
    <>
      <View style={[styles.ground, { top: row.y, height: layout.height - row.y }]} pointerEvents="none" />
      <Tile rect={layout.basket} narrow={narrow} icon="art:basket" label={S.hud.basket} target="basket" onPress={basket} tone={armed !== null ? 'gold' : 'night'} />
      {layout.buttons.map((r, i) => {
        const s = SLOTS[i];
        if (!s) return null;
        const shop = s.key === 'shop';
        return <Tile key={s.key} rect={r} narrow={narrow} icon={s.icon} label={s.label} target={`button:${s.key}`} onPress={open(s.key)} tone={shop ? 'gold' : 'night'} badge={shop ? shopBadge : 0} pulseKey={shop ? 'shop' : 'none'} />;
      })}
      <UndoChip basket={layout.basket} />
    </>
  );
}

const styles = StyleSheet.create({
  ground: { position: 'absolute', left: 0, right: 0, backgroundColor: NIGHT.indigoDeep, borderTopWidth: EDGE, borderColor: POP.ink },
  button: { position: 'absolute', ...NO_SELECT },
  abs: { position: 'absolute' },
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  lip: { position: 'absolute', borderRadius: 12, borderWidth: EDGE, borderColor: POP.ink },
  face: { position: 'absolute', borderRadius: 12, borderWidth: EDGE, borderColor: POP.ink, overflow: 'hidden' },
  gloss: { position: 'absolute', left: 0, right: 0, top: 0, height: '42%' },
  labelBox: { left: 0, right: 0, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: 0, top: 0 },
});

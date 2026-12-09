/**
 * The kit's button: a face in a tone, a lighter band across its top, a darker lip under it and one
 * ink edge round the lot (./tokens.ts). A finger pushes the face down into the lip (the UI thread:
 * one shared value), it springs back on release, and the press is felt and heard (./feel.ts).
 * A button that cannot be used is slate, says why in its second line, and answers a press with the
 * soft crumple and `onDenied` (where a caller offers the way out: the shop, say).
 *
 * - `price`: an icon and a figure after the label (coins, Moonstones, or the store's price string);
 * - `sub`: a second, smaller line (what it gives, when it is ready): two lines as a rule, and a
 *   third or a fourth before a word of it is lost (./buttonMetrics.ts `SUB_LINES`);
 * - `pulse`: a slow breath, for the one thing to do on a screen; `shine`: a light crossing the face
 *   now and then. Both stop with the component (nothing invisible animates).
 * At least 44 pt tall with its lip (`md`); `sm` is for rows inside cards and keeps a 44 pt hit slop.
 * A button that hugs its content (`hug`) is never under 44 pt wide, whatever its label. The sizes
 * are the plain numbers of ./buttonMetrics.ts, with their tests.
 * Text is sized by hand from the font scale (never scaled by the system) and shrinks to fit.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useTarget } from '../../hints/targets';
import { MergeIcon } from '../art/MergeIcon';
import { barScale } from '../hud/barMetrics';
import { useFontScale } from '../hud/fontScale';
import { appeared, armPress, disarmed, type ArmState } from './arm';
import { FACE_PAD, HIT_SLOP, SUB_LINES, TOUCH_MIN, buttonFont, faceHeight, iconSize as iconSizeOf, labelRoom, subFont } from './buttonMetrics';
import { denied, pressIn } from './feel';
import { Body, PopText, displayWidth } from './PopText';
import { DEPTH, EDGE, POP, RADIUS, TONES, fade, type PopSize, type Tone } from './tokens';

/** The kit's text scale: the phone's font scale, held to 0.85 to 1.35 (as the bars). */
export function usePopScale(): number {
  return barScale(useFontScale());
}

/** Where a press landed, in window points. */
export interface PressPoint {
  x: number;
  y: number;
}

export interface PopButtonProps {
  label: string;
  sub?: string;
  icon?: string;
  price?: { icon?: string; text: string };
  tone?: Tone;
  size?: PopSize;
  enabled?: boolean;
  /** `at`: where the finger pressed, in window points (for whatever flies from the button). */
  onPress: (at: PressPoint) => void;
  onDenied?: () => void;
  /** The hint key it registers (src/ui/hints/targets.ts). */
  target?: string | null;
  pulse?: boolean;
  shine?: boolean;
  /** Hug its content instead of filling the row (never under 44 pt wide). */
  hug?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** A light band crossing a face every few seconds (clipped by the face). */
function Shine({ width }: { width: number }) {
  const x = useSharedValue(0);
  useEffect(() => {
    x.value = 0;
    x.value = withRepeat(withSequence(withDelay(2400, withTiming(1, { duration: 650, easing: Easing.inOut(Easing.quad) })), withTiming(0, { duration: 0 })), -1);
    return () => cancelAnimation(x);
  }, [x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -60 + x.value * (width + 120) }, { skewX: '-20deg' }] }));
  return <Animated.View pointerEvents="none" style={[styles.shine, style]} />;
}

export function PopButton({ label, sub, icon, price, tone = 'gold', size = 'md', enabled = true, onPress, onDenied, target, pulse, shine, hug, style, accessibilityLabel }: PopButtonProps) {
  const k = usePopScale();
  const ref = useTarget(target ?? null);
  const t = TONES[enabled ? tone : 'slate'];
  const depth = DEPTH[size];
  const r = RADIUS[size];
  const p = useSharedValue(0);
  const breath = useSharedValue(1);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!pulse || !enabled) {
      cancelAnimation(breath);
      breath.value = 1;
      return;
    }
    breath.value = withRepeat(withSequence(withTiming(1.045, { duration: 620, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 620, easing: Easing.inOut(Easing.quad) })), -1);
    return () => cancelAnimation(breath);
  }, [pulse, enabled, breath]);
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: p.value * depth }] }));
  const wrapStyle = useAnimatedStyle(() => ({ transform: [{ scale: breath.value * (1 - 0.025 * p.value) }] }));

  const font = buttonFont(size, k);
  const iconSize = iconSizeOf(size, k);
  const pad = FACE_PAD[size];
  const slop = HIT_SLOP[size];
  // The room the label may take: the face's width less its padding, the icon and the price.
  const priceW = price ? (price.icon ? iconSize * 0.9 + 3 : 0) + displayWidth(price.text, font) + 12 : 0;
  const room = w > 0 ? labelRoom(w, size, k, !!icon, priceW) : undefined;
  const onLayout = (e: LayoutChangeEvent) => {
    const next = Math.round(e.nativeEvent.layout.width);
    if (next !== w) setW(next);
  };
  return (
    <Animated.View style={[hug ? styles.hug : styles.fill, wrapStyle, style]}>
      <Pressable
        {...ref}
        onLayout={onLayout}
        onPressIn={() => {
          if (enabled) pressIn();
          p.value = withTiming(1, { duration: 55 });
        }}
        onPressOut={() => {
          p.value = withSpring(0, { damping: 8, stiffness: 520, mass: 0.5 });
        }}
        onPress={(e) => {
          if (enabled) onPress({ x: e.nativeEvent.pageX, y: e.nativeEvent.pageY });
          else {
            denied();
            onDenied?.();
          }
        }}
        hitSlop={slop > 0 ? { top: slop, bottom: slop } : undefined}
        accessibilityRole="button"
        accessibilityState={{ disabled: !enabled }}
        accessibilityLabel={accessibilityLabel ?? [label, price?.text, sub].filter(Boolean).join(', ')}
        style={{ paddingBottom: depth }}
      >
        <View pointerEvents="none" style={[styles.lip, { top: depth, borderRadius: r, backgroundColor: t.lip }]} />
        <Animated.View style={[styles.face, { minHeight: faceHeight(size, k), borderRadius: r, backgroundColor: t.face, paddingHorizontal: pad }, faceStyle]}>
          <View pointerEvents="none" style={[styles.gloss, { backgroundColor: fade(t.lift, 0.7) }]} />
          <View pointerEvents="none" style={styles.glint} />
          <View style={styles.row}>
            {icon ? <MergeIcon icon={icon} size={iconSize} style={styles.icon} /> : null}
            <PopText size={font} color={t.text} edge={t.textEdge} fit={room} style={styles.label}>
              {label}
            </PopText>
            {price ? (
              <View style={styles.price}>
                {price.icon ? <MergeIcon icon={price.icon} size={Math.round(iconSize * 0.9)} /> : null}
                <PopText size={font} color={t.text} edge={t.textEdge}>
                  {price.text}
                </PopText>
              </View>
            ) : null}
          </View>
          {sub ? (
            <Body size={subFont(k)} color={enabled && tone !== 'night' ? t.textEdge : POP.paperSoft} strong center lines={SUB_LINES} style={styles.sub}>
              {sub}
            </Body>
          ) : null}
          {shine && enabled && w > 0 ? <Shine width={w} /> : null}
        </Animated.View>
      </Pressable>
    </Animated.View>
  );
}

/** Sentences in a row, each with its own full stop ("Tap again. Next card. Next card begins card 2."). */
export const sentences = (parts: readonly (string | undefined)[]): string =>
  parts
    .filter((p): p is string => !!p)
    .map((p) => (/[.!?]$/.test(p) ? p : `${p}.`))
    .join(' ');

/** The time the press rule reads, ms: a clock that never runs backwards where the phone has one. */
const clock = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/**
 * A button for a step that cannot be undone and is not a spend of Moonstones (those have their own:
 * shop/parts.tsx StoneButton). It asks before it acts: the first press arms it (its label becomes
 * `armedLabel`, its second line `armedSub`: what the step does, in plain words), a second press
 * within `hold` ms acts, and without one it goes back by itself. Arming changes this button only:
 * nothing else on the screen moves, and unless `breathe` is set the armed button does not pulse
 * (docs/design/market-round2.md 5.3: no control beside it may be made to look like the way out).
 *
 * `quiet` (ms, default none): a press less than that after the button appeared (it mounted, or
 * became enabled) or after it armed does nothing (the face goes down, nothing arms, nothing acts),
 * so the taps meant for a button that stood in this place a moment ago, and a double tap, never
 * take the step. Which press does what is the pure rule of ./arm.ts; this component only keeps its
 * state and shows it.
 *
 * To a screen reader the armed button says its armed label, its armed second line and then the
 * caller's `accessibilityLabel` (what the step does: a sentence that stands in plain text beside
 * the button need not be printed on it to be said), and arming is announced, because a label that
 * changes under the finger is not read out by itself.
 */
export function ArmButton({ label, sub, armedLabel, armedSub, tone = 'night', armedTone = 'jade', size = 'md', enabled = true, onConfirm, onDenied, hold = 4000, quiet = 0, breathe = false, icon, target, style, accessibilityLabel }: {
  label: string;
  sub?: string;
  armedLabel: string;
  armedSub?: string;
  tone?: Tone;
  armedTone?: Tone;
  size?: PopSize;
  enabled?: boolean;
  onConfirm: (at: PressPoint) => void;
  onDenied?: () => void;
  /** How long it stays armed, ms (counted from the press that armed it). */
  hold?: number;
  /** The quiet time after it appeared and after it armed, ms. */
  quiet?: number;
  breathe?: boolean;
  icon?: string;
  target?: string | null;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const [armed, setArmed] = useState(false);
  // What the press rule remembers: when the button appeared (this mount: the first value is kept) and when it armed.
  const state = useRef<ArmState>(appeared(clock()));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  // A button that becomes enabled has appeared then: never armed from before, its quiet time running.
  const wasEnabled = useRef(enabled);
  useEffect(() => {
    if (enabled && !wasEnabled.current) {
      if (timer.current) clearTimeout(timer.current);
      state.current = appeared(clock());
      setArmed(false);
    }
    wasEnabled.current = enabled;
  }, [enabled]);
  const armedSays = sentences([armedLabel, armedSub, accessibilityLabel]);
  const press = (at: PressPoint) => {
    const { does, next } = armPress(state.current, clock(), { quiet, hold });
    state.current = next;
    if (does === 'nothing') return;
    if (timer.current) clearTimeout(timer.current);
    if (does === 'arm') {
      setArmed(true);
      timer.current = setTimeout(() => {
        state.current = disarmed(state.current);
        setArmed(false);
      }, hold);
      AccessibilityInfo.announceForAccessibility(armedSays);
      return;
    }
    setArmed(false);
    onConfirm(at);
  };
  const on = armed && enabled;
  return (
    <PopButton
      label={on ? armedLabel : label}
      sub={on ? armedSub : sub}
      icon={icon}
      tone={on ? armedTone : tone}
      size={size}
      enabled={enabled}
      onPress={press}
      onDenied={onDenied}
      pulse={on && breathe}
      target={target}
      style={style}
      accessibilityLabel={on ? armedSays : accessibilityLabel}
    />
  );
}

/**
 * A square control of the kit (close, back, a bar's button): the same face, lip and press, holding
 * an icon or any small child. `size` is its side in points (the lip adds to its height).
 */
export function PopSquare({ children, icon, tone = 'night', size = 40, onPress, target, label, style, depth = 3 }: { children?: ReactNode; icon?: string; tone?: Tone; size?: number; onPress: () => void; target?: string | null; label: string; style?: StyleProp<ViewStyle>; depth?: number }) {
  const ref = useTarget(target ?? null);
  const t = TONES[tone];
  const p = useSharedValue(0);
  const faceStyle = useAnimatedStyle(() => ({ transform: [{ translateY: p.value * depth }] }));
  const r = Math.min(13, Math.round(size * 0.3));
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
      hitSlop={Math.max(0, Math.ceil((44 - size) / 2))}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[{ width: size, height: size + depth }, style]}
    >
      <View pointerEvents="none" style={[styles.lip, { top: depth, borderRadius: r, backgroundColor: t.lip }]} />
      <Animated.View style={[styles.face, styles.square, { height: size, borderRadius: r, backgroundColor: t.face }, faceStyle]}>
        <View pointerEvents="none" style={[styles.gloss, { backgroundColor: fade(t.lift, 0.7) }]} />
        {icon ? <MergeIcon icon={icon} size={Math.round(size * 0.7)} /> : children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { alignSelf: 'stretch' },
  hug: { alignSelf: 'center', minWidth: TOUCH_MIN },
  lip: { position: 'absolute', left: 0, right: 0, bottom: 0, borderWidth: EDGE, borderColor: POP.ink },
  face: { borderWidth: EDGE, borderColor: POP.ink, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingVertical: 3 },
  square: { paddingVertical: 0 },
  gloss: { position: 'absolute', left: 0, right: 0, top: 0, height: '46%' },
  glint: { position: 'absolute', left: 6, right: 6, top: 2, height: 2, borderRadius: 1, backgroundColor: fade('#FFFFFF', 0.45) },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', maxWidth: '100%' },
  icon: { marginRight: 6 },
  label: { flexShrink: 1 },
  price: { flexDirection: 'row', alignItems: 'center', marginLeft: 8, gap: 1 },
  sub: { marginBottom: 2 },
  shine: { position: 'absolute', top: -8, bottom: -8, left: 0, width: 26, backgroundColor: fade('#FFFFFF', 0.32) },
});

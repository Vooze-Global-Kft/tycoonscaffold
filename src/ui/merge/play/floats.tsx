/**
 * Words that rise over the play canvas for a moment (Decision M58): what a ticket just paid
 * ("+4.67K"), a run of quick merges ("×4", then "Blazing!"), a good made for the first time. The
 * canvas only announces them:
 *
 *   floatText({ text: '+4.67K', x, y, size: 20, color: POP.gold });
 *
 * (x, y) are window points: where the words appear, centred. One layer above the canvas (and under
 * every sheet) draws them from a fixed pool of animated views in the kit's outlined display face;
 * each pops in, drifts up and fades on the UI thread, and never takes a touch. An eighth word while
 * seven are up reuses the oldest, and a callout (`big`) always takes over the one place callouts
 * have. Words come from strings.ts and the rules' figures, never from here.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { PopText } from '../pop/PopText';
import { POP } from '../pop/tokens';
import { fxSlow } from './devSlow';

export interface FloatWords {
  text: string;
  x: number;
  y: number;
  size?: number;
  color?: string;
  /** How far it drifts up, points (default 34). */
  rise?: number;
  /** How long it stays before it fades, ms (default 520). */
  hold?: number;
  /** A callout: it lands larger, with a tilt, and stays a little longer. */
  big?: boolean;
  /** Wait before it appears, ms. */
  delay?: number;
}

type Listener = (w: FloatWords) => void;
const listeners = new Set<Listener>();

export function floatText(w: FloatWords): void {
  listeners.forEach((l) => l(w));
}

const POOL = 8;
const WIDTH = 260;

interface Handle {
  show(w: FloatWords): void;
}

const Word = forwardRef<Handle, object>(function Word(_p, ref) {
  const [w, setW] = useState<FloatWords | null>(null);
  const t = useSharedValue(0);
  const up = useSharedValue(34);
  const tilt = useSharedValue(0);
  useImperativeHandle(ref, () => ({
    show(next: FloatWords) {
      setW(next);
      up.value = next.rise ?? 34;
      tilt.value = next.big ? -5 : 0;
      t.value = 0;
      // The preview's slow motion (`?fxSlow`) stretches the wait, the stay and the fade with the canvas's beats; 1 on a phone.
      const hold = (next.hold ?? (next.big ? 760 : 520)) * fxSlow;
      // 0 → 1: the pop; 1 → 2: the drift and the fade.
      t.value = withDelay((next.delay ?? 0) * fxSlow, withSequence(withSpring(1, { damping: next.big ? 7 : 10, stiffness: 300, mass: 0.6 }), withDelay(hold, withTiming(2, { duration: 300 * fxSlow, easing: Easing.in(Easing.quad) }))));
    },
  }));
  const style = useAnimatedStyle(() => {
    const v = t.value;
    const shown = Math.min(1, v);
    const gone = Math.max(0, v - 1);
    return {
      opacity: v <= 0 ? 0 : v <= 1 ? Math.min(1, v * 3) : 1 - gone,
      transform: [{ translateY: -up.value * (0.35 * shown + 0.65 * gone) }, { scale: 0.3 + 0.7 * shown }, { rotate: `${tilt.value * (1 - gone)}deg` }],
    };
  });
  if (!w) return null;
  return (
    <Animated.View pointerEvents="none" style={[styles.word, { left: w.x - WIDTH / 2, top: w.y - (w.size ?? 18) }, style]}>
      <PopText size={w.size ?? 18} color={w.color ?? POP.white} fit={WIDTH - 8}>
        {w.text}
      </PopText>
    </Animated.View>
  );
});

export function FloatLayer() {
  const words = useRef<(Handle | null)[]>([]);
  const cursor = useRef(0);
  useEffect(() => {
    const listener: Listener = (w) => {
      // A callout has its own place: the next one takes over from the one still up, so two never lie on each other.
      if (w.big) {
        words.current[POOL - 1]?.show(w);
        return;
      }
      words.current[cursor.current % (POOL - 1)]?.show(w);
      cursor.current++;
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: POOL }, (_, i) => (
        <Word
          key={i}
          ref={(h) => {
            words.current[i] = h;
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  word: { position: 'absolute', width: WIDTH, alignItems: 'center' },
});

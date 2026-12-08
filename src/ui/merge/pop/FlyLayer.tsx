/**
 * "Something flies from here to there", for everything outside the play canvas (the canvas flies
 * its own coins, play/beats.ts): coins from a bought pouch to the purse, Moonstones from a claimed
 * gift to their pill, Lucky Sparks to wherever they are shown. A screen only announces the flight:
 *
 *   flyTo({ icon: 'art:coin', from: at, to: ['shop:purse', 'purse'], count: 8, pulse: 'purse' });
 *
 * `from` is in window points (a button's press point), `to` a list of hint-target keys
 * (src/ui/hints/targets.ts): the first one on screen is flown to. One layer, mounted once by
 * MergeShell above every sheet, draws them all: a fixed pool of animated views (cached icons, no
 * canvas, no React render per frame). Each piece that lands pulses `pulse` (./feel.ts), so the
 * counter it lands on bumps; `pulse` may be a map from landing place to key, so that a flight with
 * a second landing place bumps the control it really landed on:
 *
 *   flyTo({ icon: 'art:mark', from: at, to: ['loyalty', 'button:shop'], count: 1, pulse: { loyalty: 'loyalty', 'button:shop': 'shop' } });
 *
 * Flights that arrive while the pool is busy reuse the oldest pieces.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { targets } from '../../hints/targets';
import { MergeIcon } from '../art/MergeIcon';
import { pulse, type PulseKey } from './feel';

export interface PopFlight {
  /** A MergeIcon name ("art:coin", "art:moonstone", "art:spark"). */
  icon: string;
  from: { x: number; y: number };
  /** Hint-target keys, the first on screen wins. */
  to: readonly string[];
  count: number;
  /** The key bumped at each landing: one for the whole list, or one a landing place (a place the map lacks bumps nothing). */
  pulse?: PulseKey | Readonly<Record<string, PulseKey>>;
  /** How long each piece flies, ms, for a flight that must land by a moment (a ticket's mark, before its coins leave). Without it each piece takes 520 to 690 ms, a little different each. */
  duration?: number;
}

/** The key a flight bumps when it lands on `place` (null: nowhere on screen; a map then bumps its first key's control). */
function pulseOf(f: PopFlight, place: string | null): PulseKey {
  const p = f.pulse;
  if (!p) return 'none';
  if (typeof p === 'string') return p;
  if (place !== null) return p[place] ?? 'none';
  for (const key of f.to) if (p[key]) return p[key];
  return 'none';
}

type Listener = (f: PopFlight) => void;
const listeners = new Set<Listener>();

/** Announces a flight (nothing happens while no layer is mounted). */
export function flyTo(f: PopFlight): void {
  listeners.forEach((l) => l(f));
}

const POOL = 20;
const PER_FLIGHT = 10;
const SIZE = 26;

interface Launch {
  icon: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  cx: number;
  cy: number;
  delay: number;
  duration: number;
  pulse: PulseKey;
  last: boolean;
}

interface PieceHandle {
  launch(l: Launch): void;
}

const land = (key: PulseKey, strength: number) => pulse.emit(key, strength);

const Piece = forwardRef<PieceHandle, object>(function Piece(_props, ref) {
  const p = useSharedValue(0);
  const on = useSharedValue(0);
  const pts = useSharedValue({ x0: 0, y0: 0, x1: 0, y1: 0, cx: 0, cy: 0 });
  const [icon, setIcon] = useState('art:coin');
  useImperativeHandle(ref, () => ({
    launch(l: Launch) {
      setIcon(l.icon);
      pts.value = { x0: l.x0, y0: l.y0, x1: l.x1, y1: l.y1, cx: l.cx, cy: l.cy };
      p.value = 0;
      on.value = 1;
      p.value = withDelay(
        l.delay,
        withTiming(1, { duration: l.duration, easing: Easing.in(Easing.quad) }, (done) => {
          if (!done) return;
          on.value = 0;
          runOnJS(land)(l.pulse, l.last ? 1 : 0.45);
        }),
      );
    },
  }));
  const style = useAnimatedStyle(() => {
    const t = p.value;
    const { x0, y0, x1, y1, cx, cy } = pts.value;
    // A quadratic curve: up and over to the counter; it swells as it leaves and shrinks as it lands.
    const u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    const s = t < 0.15 ? 0.4 + (t / 0.15) * 0.8 : 1.2 - (t - 0.15) * 0.6;
    return {
      opacity: on.value * (t <= 0 ? 0 : t > 0.93 ? (1 - t) / 0.07 : 1),
      transform: [{ translateX: x - SIZE / 2 }, { translateY: y - SIZE / 2 }, { scale: s }, { rotate: `${t * 200}deg` }],
    };
  });
  return (
    <Animated.View style={[styles.piece, style]} pointerEvents="none">
      <MergeIcon icon={icon} size={SIZE} />
    </Animated.View>
  );
});

/** A seeded scatter (no Math.random in a render path that tests may replay): a small LCG per layer. */
function scatter() {
  let s = 1234567;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

export function PopFlyLayer() {
  const pieces = useRef<(PieceHandle | null)[]>([]);
  const cursor = useRef(0);
  const rnd = useRef(scatter());
  useEffect(() => {
    const listener: Listener = (f) => {
      const hit = targets.first(f.to);
      if (!hit) {
        // Nowhere to fly to (the counter is not on screen): the landing still happens.
        const key = pulseOf(f, null);
        if (key !== 'none') pulse.emit(key, 1);
        return;
      }
      const x1 = hit.rect.x + Math.min(hit.rect.width / 2, 18);
      const y1 = hit.rect.y + hit.rect.height / 2;
      const n = Math.max(1, Math.min(PER_FLIGHT, Math.round(f.count)));
      const r = rnd.current;
      for (let i = 0; i < n; i++) {
        const piece = pieces.current[cursor.current % POOL];
        cursor.current++;
        if (!piece) continue;
        const sx = f.from.x + (r() - 0.5) * 44;
        const sy = f.from.y + (r() - 0.5) * 26;
        piece.launch({
          icon: f.icon,
          x0: sx,
          y0: sy,
          x1,
          y1,
          cx: (sx + x1) / 2 + (r() - 0.5) * 130,
          cy: Math.min(sy, y1) - 30 - r() * 80,
          delay: i * 42,
          duration: f.duration ?? 520 + r() * 170,
          pulse: pulseOf(f, hit.key),
          last: i === n - 1,
        });
      }
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);
  return (
    <View style={[StyleSheet.absoluteFill, styles.layer]} pointerEvents="none">
      {Array.from({ length: POOL }, (_, i) => (
        <Piece
          key={i}
          ref={(h) => {
            pieces.current[i] = h;
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  // Above every sheet and spoke.
  layer: { zIndex: 1200, elevation: 40 },
  piece: { position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE },
});

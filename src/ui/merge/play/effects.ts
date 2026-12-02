/**
 * The play canvas's moments (spec 4.2, 3.1): short tweens of atlas sprites driven by ONE frame
 * callback on the UI thread (./usePlayAnim.ts). The JavaScript thread only appends a description
 * (a `Tween`, plain numbers and a sprite id) to a queue it writes as one shared value; the UI thread
 * stamps each tween's start on the first frame that sees it and draws it until it ends. So nothing
 * per frame crosses threads, no React render happens per frame, and an effect never blocks input
 * (the board's state has already changed when its beat plays).
 *
 * The beats are composed from tweens in ./beats.ts from the rules' events. Kinds:
 * - K_SPRITE: an atlas sprite (layer 0: items, layer 1: fx) moving from (x0, y0) to (x1, y1) along
 *   an arc, scaling a0 → a1 (drawn points / design points), fading o0 → o1, turning `spin` radians,
 *   tinted `tint` (0xRRGGBB, the white fx sprites; −1: as drawn);
 * - K_ARRIVE, K_SHAKE: a counter's customer stepping up, a wrong ticket's shake (counter j = x0);
 * - K_PAID: a paid ticket's FILLED stamp over its snapshot (slot = x0);
 * - K_HAPPY: a customer's hop (counter j = x0; `a0` its height in points, `spin` hops);
 * - K_POP: a ticket's little swell as a line lands (counter j = x0);
 * - K_FRONT: a stall front's squash and stretch (chain = x0; `a0` its depth, 0.05 a drop, 0.16 an upgrade);
 * - K_LEAVE: a paid customer's happy bust hopping, then stepping away (slot = x0, at (x1, y1)).
 */
import { fxSlow } from './devSlow';

export const K_SPRITE = 0;
export const K_ARRIVE = 1;
export const K_SHAKE = 2;
export const K_PAID = 3;
export const K_HAPPY = 4;
export const K_POP = 5;
export const K_FRONT = 6;
export const K_LEAVE = 7;

/** Easing curves. */
export const E_LINEAR = 0;
export const E_OUT = 1;
export const E_BACK = 2;
export const E_INOUT = 3;
/** Accelerating (a thing falling, a particle pulled away). */
export const E_IN = 4;
/** A springy overshoot that settles (a pop that wobbles once). */
export const E_SPRING = 5;

export interface Tween {
  id: number;
  k: number;
  /** 0: the items atlas (goods), 1: the fx atlas. */
  layer: number;
  s: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  a0: number;
  a1: number;
  o0: number;
  o1: number;
  /** Points lifted at the middle of the path (up is positive). */
  arc: number;
  spin: number;
  ease: number;
  /** Seconds: wait, move, then stay at the end for `hold`. */
  delay: number;
  d: number;
  hold: number;
  /** 0xRRGGBB to tint a white fx sprite, or −1 to draw it as it is. */
  tint: number;
}

export const NO_TWEENS: Tween[] = [];

/** Total life of a tween, s. */
export function tweenLife(t: Pick<Tween, 'delay' | 'd' | 'hold'>): number {
  'worklet';
  return t.delay + t.d + t.hold;
}

export function ease(kind: number, u: number): number {
  'worklet';
  const v = Math.min(1, Math.max(0, u));
  if (kind === E_OUT) return 1 - (1 - v) * (1 - v) * (1 - v);
  if (kind === E_BACK) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(v - 1, 3) + c1 * Math.pow(v - 1, 2);
  }
  if (kind === E_INOUT) return v * v * (3 - 2 * v);
  if (kind === E_IN) return v * v;
  if (kind === E_SPRING) return 1 - Math.cos(v * Math.PI * 3.2) * Math.exp(-v * 5.2);
  return v;
}

/** A tween's state at `age` seconds after its start: null before its delay or after its life. */
export function tweenAt(t: Tween, age: number): { x: number; y: number; a: number; o: number; r: number; u: number } | null {
  'worklet';
  if (age < t.delay || age > t.delay + t.d + t.hold) return null;
  const raw = t.d > 0 ? Math.min(1, (age - t.delay) / t.d) : 1;
  const e = ease(t.ease, raw);
  const x = t.x0 + (t.x1 - t.x0) * e;
  const y = t.y0 + (t.y1 - t.y0) * e - Math.sin(Math.min(1, raw) * Math.PI) * t.arc;
  const a = t.a0 + (t.a1 - t.a0) * e;
  // Opacity follows time, not the overshooting curve.
  const o = t.o0 + (t.o1 - t.o0) * raw;
  return { x, y, a, o, r: t.spin * e, u: raw };
}

/**
 * The JavaScript side's queue: `push` appends tweens (all stamped by the same UI frame when pushed
 * together), keeps only those that can still be running, and hands the list to `write` (the
 * shared value's setter). Ids only grow.
 */
export class TweenQueue {
  private list: { t: Tween; until: number }[] = [];
  private next = 1;
  constructor(
    private readonly write: (list: Tween[]) => void,
    private readonly now: () => number = () => Date.now() / 1000,
    private readonly max = 160,
  ) {}

  push(tweens: Omit<Tween, 'id'>[]): void {
    if (tweens.length === 0) return;
    const t = this.now();
    // A tween may start a frame or two late on the UI thread: keep it a second past its life.
    this.list = this.list.filter((e) => e.until > t);
    for (const raw of tweens) {
      const tw = fxSlow === 1 ? raw : { ...raw, delay: raw.delay * fxSlow, d: raw.d * fxSlow, hold: raw.hold * fxSlow };
      this.list.push({ t: { ...tw, id: this.next++ }, until: t + tweenLife(tw) + 1 });
    }
    if (this.list.length > this.max) this.list = this.list.slice(this.list.length - this.max);
    this.write(this.list.map((e) => e.t));
  }

  /** Tweens still listed (tests). */
  size(): number {
    return this.list.length;
  }
}

/** A sprite tween with defaults: no arc, no spin, ease out, full opacity, no delay or hold. */
export function sprite(layer: 0 | 1, s: string, from: { x: number; y: number }, to: { x: number; y: number }, d: number, o: Partial<Omit<Tween, 'id' | 'k' | 'layer' | 's' | 'x0' | 'y0' | 'x1' | 'y1' | 'd'>> = {}): Omit<Tween, 'id'> {
  return { k: K_SPRITE, layer, s, x0: from.x, y0: from.y, x1: to.x, y1: to.y, d, a0: o.a0 ?? 1, a1: o.a1 ?? o.a0 ?? 1, o0: o.o0 ?? 1, o1: o.o1 ?? o.o0 ?? 1, arc: o.arc ?? 0, spin: o.spin ?? 0, ease: o.ease ?? E_OUT, delay: o.delay ?? 0, hold: o.hold ?? 0, tint: o.tint ?? -1 };
}

/** A counter tween (arrive, shake, hop, pop), a stall front's bump or a paid slot: `index` in x0; `a0` its size where the kind has one. */
export function marker(k: number, index: number, d: number, delay = 0, a0 = 1, spin = 0): Omit<Tween, 'id'> {
  return { k, layer: 0, s: '', x0: index, y0: 0, x1: index, y1: 0, d, a0, a1: 1, o0: 1, o1: 1, arc: 0, spin, ease: E_LINEAR, delay, hold: 0, tint: -1 };
}

/** A hex colour ("#F2A541") as the number a tween's `tint` takes. */
export function tintOf(hex: string): number {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return Number.isFinite(n) ? n : -1;
}

/**
 * A burst of `n` small fx sprites flung out from `at` and falling: each leaves at its own angle (a
 * seeded spread, so a burst looks the same every time it is replayed slowly), flies `reach` points,
 * sinks `fall` points on the way and fades. `tints` are cycled. Pure: the caller queues the result.
 */
export function burst(s: string, at: { x: number; y: number }, n: number, reach: number, o: { delay?: number; d?: number; size?: number; tints?: readonly number[]; fall?: number; seed?: number; up?: number } = {}): Omit<Tween, 'id'>[] {
  const out: Omit<Tween, 'id'>[] = [];
  let r = ((o.seed ?? 7) * 9301 + 49297) % 233280;
  const rnd = () => ((r = (r * 9301 + 49297) % 233280) / 233280);
  const d = o.d ?? 0.55;
  const size = o.size ?? 1;
  for (let i = 0; i < n; i++) {
    const a = ((i + rnd() * 0.7) / n) * Math.PI * 2;
    const dist = reach * (0.55 + rnd() * 0.6);
    const to = { x: at.x + Math.cos(a) * dist, y: at.y + Math.sin(a) * dist * 0.8 + (o.fall ?? reach * 0.35) - (o.up ?? 0) };
    out.push(
      sprite(1, s, at, to, d * (0.75 + rnd() * 0.5), {
        a0: size * (0.7 + rnd() * 0.6),
        a1: size * 0.25,
        o0: 1,
        o1: 0,
        arc: reach * 0.22 + (o.up ?? 0) * 0.5,
        spin: (rnd() - 0.5) * 7,
        delay: (o.delay ?? 0) + rnd() * 0.04,
        ease: E_OUT,
        tint: o.tints && o.tints.length ? o.tints[i % o.tints.length] : -1,
      }),
    );
  }
  return out;
}

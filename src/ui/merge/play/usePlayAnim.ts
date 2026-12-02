/**
 * The play canvas's one frame callback (spec 4.5, Decision M58): on the UI thread it advances every
 * moving thing from one clock and writes what the canvas reads:
 * - the sprite buffers of the two moment layers (items: goods in flight; fx: puffs, flashes, bursts
 *   of tinted stars and paper bits, the ticket's fold, the lantern, coins) and the standing marks
 *   (the "an upgrade is affordable" badges, bobbing), changed in place and announced with notifyChange;
 * - each counter's customer: a bob, a slow sway and a breath while it waits; a springy step-up when
 *   it arrives; a hop when one of its lines is filled; its ticket's shake, lit rows and little swell;
 * - the paid tickets' FILLED stamp (two slots) and the paid customers' happy send-off (two slots);
 * - each stall front's squash and stretch (a drop, an upgrade, its opening);
 * - the pulse of the match glow, and the tilt of the good under the finger (it leans into its move).
 * It draws every vsync only while a finger is down or a moment plays, else at most 30 frames a
 * second, and it stops while a full-screen spoke covers the canvas (nothing invisible animates).
 * The JavaScript thread never reads a value written here.
 * Code in here runs on the UI thread: it calls only worklets and Skia host methods.
 */
import { Skia, notifyChange, type SkColor, type SkHostRect, type SkRSXform } from '@shopify/react-native-skia';
import { useCallback, useEffect, useMemo } from 'react';
import { makeMutable, useFrameCallback, useSharedValue, type FrameInfo, type SharedValue } from 'react-native-reanimated';
import { E_OUT, E_SPRING, K_ARRIVE, K_FRONT, K_HAPPY, K_LEAVE, K_PAID, K_POP, K_SHAKE, K_SPRITE, ease, tweenAt, type Tween } from './effects';

/** Sprites drawn at once in each moment layer. */
export const ITEM_SLOTS = 28;
export const FX_SLOTS = 120;
export const COUNTERS = 4;
export const FRONTS = 6;
export const PAID_SLOTS = 2;
export const LEAVE_SLOTS = 2;
/** Least time between two drawn frames when nothing moves fast (30 a second). */
const SLOW_MS = 32;
/** The stamp falls in 0.22 s and rests on the ticket until the fold begins at 0.7 s. */
const STAMP_IN = 0.22;
/** The paid slot's life at normal speed (beats.ts: the fold begins then). */
const PAID_D = 0.9;
/** The stamp falls once the last good has landed on the ticket. */
const STAMP_AT = 0.18;
const OFF = [{ translateX: -9999 }, { translateY: -9999 }];
const STILL = [{ scaleX: 1 }, { scaleY: 1 }];

/** The live drag as the JavaScript thread writes it (screen points); `on` 0 when no finger drags a good. */
export interface DragState {
  on: number;
  x: number;
  y: number;
  /** The outlined target's centre and which outline (0 none, 1 cell, 2 counter, 3 banner, 4 Basket). */
  tx: number;
  ty: number;
  tk: number;
}
export const NO_DRAG: DragState = { on: 0, x: 0, y: 0, tx: 0, ty: 0, tk: 0 };

/** A standing mark: an fx sprite that stays where it is and bobs (an upgrade badge on a stall front). */
export interface Mark {
  s: string;
  x: number;
  y: number;
  /** Drawn points / design points. */
  a: number;
}
export const NO_MARKS: Mark[] = [];

export interface PlayAnim {
  xfI: SharedValue<SkRSXform[]>;
  rcI: SharedValue<SkHostRect[]>;
  colI: SharedValue<SkColor[]>;
  xfF: SharedValue<SkRSXform[]>;
  rcF: SharedValue<SkHostRect[]>;
  colF: SharedValue<SkColor[]>;
  /** A customer's transform, about the foot of its bust: lift, squash, sway. */
  bust: SharedValue<any[]>[];
  ticket: SharedValue<any[]>[];
  lit: SharedValue<number>[];
  /** Off screen while there is nothing to show (a Group's opacity alone does not hide a Picture on the web). */
  litXf: SharedValue<any[]>[];
  /** A paid ticket's snapshot: in place under its stamp, then drawn in about its middle as it becomes the lantern. */
  paidXf: SharedValue<any[]>[];
  paidOp: SharedValue<number>[];
  stamp: SharedValue<any[]>[];
  stampOp: SharedValue<number>[];
  /** A paid customer's send-off (a picture centred on the origin, placed and scaled here). */
  leaveXf: SharedValue<any[]>[];
  leaveOp: SharedValue<number>[];
  /** A stall front's squash and stretch, about its foot. */
  front: SharedValue<any[]>[];
  glow: SharedValue<number>;
  /** The floating good's lean, radians. */
  tilt: SharedValue<number>;
  /** The standing marks (the JavaScript thread sets the list; the frame draws them). */
  marks: SharedValue<Mark[]>;
}

function hide(xf: SkRSXform) {
  'worklet';
  xf.set(0, 0, -9999, -9999);
}

/** Places sprite `s` ([x, y, w, h, ax, ay] in atlas pixels) with its anchor at (x, y); `tint` 0xRRGGBB or −1. */
function put(xf: SkRSXform, rc: SkHostRect, col: SkColor, s: number[] | undefined, density: number, x: number, y: number, ang: number, size: number, alpha: number, tint: number): boolean {
  'worklet';
  if (!s || alpha <= 0.003) return false;
  const k = size / density;
  const sc = k * Math.cos(ang);
  const ss = k * Math.sin(ang);
  xf.set(sc, ss, x - (sc * s[4] - ss * s[5]), y - (ss * s[4] + sc * s[5]));
  rc.setXYWH(s[0], s[1], s[2], s[3]);
  const a = Math.min(1, alpha);
  if (tint < 0) {
    col[0] = a;
    col[1] = a;
    col[2] = a;
  } else {
    col[0] = (((tint >> 16) & 255) / 255) * a;
    col[1] = (((tint >> 8) & 255) / 255) * a;
    col[2] = ((tint & 255) / 255) * a;
  }
  col[3] = a;
  return true;
}

export function usePlayAnim(tweens: SharedValue<Tween[]>, drag: SharedValue<DragState>, items: Record<string, number[]>, itemsDensity: number, fx: Record<string, number[]>, fxDensity: number, active: boolean): PlayAnim {
  const bufs = useMemo(
    () => ({
      xfI: makeMutable(Array.from({ length: ITEM_SLOTS }, () => Skia.RSXform(0, 0, -9999, -9999))),
      rcI: makeMutable(Array.from({ length: ITEM_SLOTS }, () => Skia.XYWHRect(0, 0, 1, 1))),
      colI: makeMutable(Array.from({ length: ITEM_SLOTS }, () => Skia.Color('white'))),
      xfF: makeMutable(Array.from({ length: FX_SLOTS }, () => Skia.RSXform(0, 0, -9999, -9999))),
      rcF: makeMutable(Array.from({ length: FX_SLOTS }, () => Skia.XYWHRect(0, 0, 1, 1))),
      colF: makeMutable(Array.from({ length: FX_SLOTS }, () => Skia.Color('white'))),
      bust: Array.from({ length: COUNTERS }, () => makeMutable<any[]>([{ translateY: 0 }])),
      ticket: Array.from({ length: COUNTERS }, () => makeMutable<any[]>([{ translateX: 0 }, { translateY: 0 }])),
      lit: Array.from({ length: COUNTERS }, () => makeMutable(0)),
      litXf: Array.from({ length: COUNTERS }, () => makeMutable<any[]>(OFF)),
      paidXf: Array.from({ length: PAID_SLOTS }, () => makeMutable<any[]>(OFF)),
      paidOp: Array.from({ length: PAID_SLOTS }, () => makeMutable(0)),
      stamp: Array.from({ length: PAID_SLOTS }, () => makeMutable<any[]>(OFF)),
      stampOp: Array.from({ length: PAID_SLOTS }, () => makeMutable(0)),
      leaveXf: Array.from({ length: LEAVE_SLOTS }, () => makeMutable<any[]>(OFF)),
      leaveOp: Array.from({ length: LEAVE_SLOTS }, () => makeMutable(0)),
      front: Array.from({ length: FRONTS }, () => makeMutable<any[]>(STILL)),
      glow: makeMutable(1),
      tilt: makeMutable(0),
      marks: makeMutable<Mark[]>(NO_MARKS),
    }),
    [],
  );
  // UI-only: when each tween was first seen (ms), the last drawn frame, whether the last frame drew a moment.
  const born = useSharedValue<Record<number, number>>({});
  const lastDraw = useSharedValue(-1e9);
  const wasBusy = useSharedValue(1);
  const lastX = useSharedValue(0);
  const frontOn = useSharedValue(0);

  const { xfI, rcI, colI, xfF, rcF, colF, bust, ticket, lit, litXf, paidXf, paidOp, stamp, stampOp, leaveXf, leaveOp, front, glow, tilt, marks } = bufs;

  const onFrame = useCallback(
    (info: FrameInfo) => {
      'worklet';
      const ts = info.timestamp;
      const list = tweens.value;
      const b = born.value;
      // Stamp new tweens, and see whether any still runs.
      let busy = false;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        let t0 = b[t.id];
        if (t0 === undefined) {
          t0 = ts;
          b[t.id] = ts;
        }
        if ((ts - t0) / 1000 <= t.delay + t.d + t.hold) busy = true;
      }
      const d = drag.value;
      const fast = busy || d.on !== 0;
      if (!fast && !wasBusy.value && ts - lastDraw.value < SLOW_MS) return;
      lastDraw.value = ts;
      wasBusy.value = busy ? 1 : 0;
      const sec = ts / 1000;

      // The good under the finger leans into its move and rights itself.
      const want = d.on !== 0 ? Math.max(-0.32, Math.min(0.32, (d.x - lastX.value) * 0.035)) : 0;
      lastX.value = d.x;
      const lean = tilt.value + (want - tilt.value) * 0.22;
      if (Math.abs(lean - tilt.value) > 0.0005) tilt.value = Math.abs(lean) < 0.001 ? 0 : lean;

      // Idle life: each customer bobs, sways and breathes (one clock, a phase each); the match glow pulses.
      const lift = [0, 0, 0, 0];
      const sway = [0, 0, 0, 0];
      const sqz = [1, 1, 1, 1];
      const dx = [0, 0, 0, 0];
      const dy = [0, 0, 0, 0];
      const lt = [0, 0, 0, 0];
      const pop = [1, 1, 1, 1];
      for (let j = 0; j < COUNTERS; j++) {
        lift[j] = -2 * Math.abs(Math.sin(sec * 1.25 + j * 1.9));
        sway[j] = 0.035 * Math.sin(sec * 0.8 + j * 2.3);
        sqz[j] = 1 + 0.014 * Math.sin(sec * 2.1 + j * 1.3);
      }
      glow.value = 0.62 + 0.38 * (0.5 + 0.5 * Math.sin(sec * 4.2));
      const pOp = [0, 0];
      const pS = [1, 1];
      const sX = [0, 0];
      const sY = [0, 0];
      const sS = [1, 1];
      const sO = [0, 0];
      const lOp = [0, 0];
      const lX = [0, 0];
      const lY = [0, 0];
      const lS = [1, 1];
      const fY = [1, 1, 1, 1, 1, 1];
      let anyFront = 0;

      const I = xfI.value;
      const RI = rcI.value;
      const CI = colI.value;
      const F = xfF.value;
      const RF = rcF.value;
      const CF = colF.value;
      let ni = 0;
      let nf = 0;
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const age = (ts - b[t.id]) / 1000;
        if (t.k === K_SPRITE) {
          const st = tweenAt(t, age);
          if (!st) continue;
          if (t.layer === 0) {
            if (ni < I.length && put(I[ni], RI[ni], CI[ni], items[t.s], itemsDensity, st.x, st.y, st.r, st.a, st.o, -1)) ni++;
          } else if (nf < F.length && put(F[nf], RF[nf], CF[nf], fx[t.s], fxDensity, st.x, st.y, st.r, st.a, st.o, t.tint)) nf++;
          continue;
        }
        if (age < t.delay || age > t.delay + t.d) continue;
        const u = Math.min(1, (age - t.delay) / t.d);
        const j = t.x0;
        if (t.k === K_ARRIVE) {
          if (j < 0 || j >= COUNTERS) continue;
          // The customer springs up from behind the counter; the ticket drops into place.
          dy[j] += 30 * (1 - ease(E_SPRING, u));
          sqz[j] *= 1 + 0.12 * Math.sin(u * Math.PI) * (1 - u);
        } else if (t.k === K_SHAKE) {
          if (j < 0 || j >= COUNTERS) continue;
          const fall = 1 - u;
          dx[j] += Math.sin(age * 46) * 5 * fall * (u < 0.65 ? 1 : 0);
          lt[j] = Math.max(lt[j], fall);
          sway[j] += Math.sin(age * 30) * 0.06 * fall;
        } else if (t.k === K_HAPPY) {
          if (j < 0 || j >= COUNTERS) continue;
          const hops = Math.max(1, t.spin);
          const h = Math.abs(Math.sin(u * Math.PI * hops));
          lift[j] -= t.a0 * h * (1 - 0.35 * u);
          // It stretches as it leaves the ground and squashes as it lands.
          sqz[j] *= 1 + 0.1 * (h - 0.35);
        } else if (t.k === K_POP) {
          if (j < 0 || j >= COUNTERS) continue;
          pop[j] = Math.max(pop[j], 1 + 0.1 * Math.sin(u * Math.PI));
        } else if (t.k === K_FRONT) {
          if (j < 0 || j >= FRONTS) continue;
          // Squash, then a stretch that settles.
          fY[j] *= 1 - t.a0 * Math.sin(u * Math.PI * 2) * (1 - u) * 1.4;
          anyFront = 1;
        } else if (t.k === K_PAID) {
          if (j < 0 || j >= PAID_SLOTS) continue;
          const k = t.d / PAID_D;
          const v = Math.max(0, Math.min(1, (age - t.delay - STAMP_AT * k) / (STAMP_IN * k)));
          // Its last fifth: the ticket draws itself in to where the lantern will be.
          const gone = u > 0.8 ? (u - 0.8) / 0.2 : 0;
          pOp[j] = 1 - gone * gone;
          pS[j] = 1 - 0.72 * gone * gone;
          sX[j] = t.x1;
          sY[j] = t.y1;
          sS[j] = 1.7 - 0.7 * ease(E_OUT, v);
          sO[j] = Math.min(1, v * 1.6);
        } else if (t.k === K_LEAVE) {
          if (j < 0 || j >= LEAVE_SLOTS) continue;
          // Two happy hops where it stood, then it steps down behind the counter and is gone.
          const hop = u < 0.62 ? Math.abs(Math.sin((u / 0.62) * Math.PI * 2)) * 13 : 0;
          const out = u < 0.62 ? 0 : (u - 0.62) / 0.38;
          lOp[j] = 1 - out * out;
          lX[j] = t.x1;
          lY[j] = t.y1 - hop + out * out * 34;
          lS[j] = 1 + (u < 0.62 ? 0.06 * Math.sin((u / 0.62) * Math.PI * 4) : -0.1 * out);
        }
      }
      // The standing marks bob, each a little out of step with its neighbour.
      const ms = marks.value;
      for (let i = 0; i < ms.length && nf < F.length; i++) {
        const m = ms[i];
        const bob = Math.sin(sec * 3.4 + i * 1.7);
        if (put(F[nf], RF[nf], CF[nf], fx[m.s], fxDensity, m.x, m.y - 1.5 - bob * 1.8, 0, m.a * (1 + 0.06 * bob), 1, -1)) nf++;
      }
      for (let i = ni; i < I.length; i++) hide(I[i]);
      for (let i = nf; i < F.length; i++) hide(F[i]);
      notifyChange(xfI);
      notifyChange(rcI);
      notifyChange(colI);
      notifyChange(xfF);
      notifyChange(rcF);
      notifyChange(colF);
      for (let j = 0; j < COUNTERS; j++) {
        bust[j].value = [{ translateY: lift[j] + dy[j] }, { rotate: sway[j] }, { scaleX: 2 - sqz[j] }, { scaleY: sqz[j] }];
        ticket[j].value = [{ translateX: dx[j] }, { translateY: dy[j] * 0.5 }, { scale: pop[j] }];
        if (lit[j].value !== lt[j]) {
          if ((lit[j].value > 0) !== (lt[j] > 0)) litXf[j].value = lt[j] > 0 ? [{ translateX: 0 }] : OFF;
          lit[j].value = lt[j];
        }
      }
      for (let s = 0; s < PAID_SLOTS; s++) {
        if (pOp[s] > 0) {
          paidXf[s].value = pS[s] === 1 ? [{ translateX: 0 }] : [{ translateX: sX[s] }, { translateY: sY[s] }, { scale: pS[s] }, { translateX: -sX[s] }, { translateY: -sY[s] }];
          if (paidOp[s].value !== pOp[s]) paidOp[s].value = pOp[s];
        } else if (paidOp[s].value !== 0) {
          paidOp[s].value = 0;
          paidXf[s].value = OFF;
        }
        if (stampOp[s].value !== sO[s]) stampOp[s].value = sO[s];
        if (sO[s] > 0) stamp[s].value = [{ translateX: sX[s] }, { translateY: sY[s] }, { scale: sS[s] }];
      }
      for (let s = 0; s < LEAVE_SLOTS; s++) {
        if (lOp[s] > 0) {
          leaveXf[s].value = [{ translateX: lX[s] }, { translateY: lY[s] }, { scale: lS[s] }];
          leaveOp[s].value = lOp[s];
        } else if (leaveOp[s].value !== 0) {
          leaveOp[s].value = 0;
          leaveXf[s].value = OFF;
        }
      }
      // Stall fronts: written only while one moves, and once more to come to rest.
      if (anyFront || frontOn.value) {
        for (let c = 0; c < FRONTS; c++) front[c].value = fY[c] === 1 ? STILL : [{ scaleX: 2 - fY[c] }, { scaleY: fY[c] }];
        frontOn.value = anyFront;
      }
      // Forget tweens no longer listed (the JavaScript side drops ended ones).
      let keys = 0;
      for (const k in b) {
        keys++;
        if (keys > 260) break;
      }
      if (keys > 260) {
        const keep: Record<number, number> = {};
        for (let i = 0; i < list.length; i++) keep[list[i].id] = b[list[i].id];
        born.value = keep;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tweens, drag, items, itemsDensity, fx, fxDensity],
  );
  const cb = useFrameCallback(onFrame, false);
  useEffect(() => {
    cb.setActive(active);
    return () => cb.setActive(false);
  }, [active, cb]);

  return bufs as PlayAnim;
}

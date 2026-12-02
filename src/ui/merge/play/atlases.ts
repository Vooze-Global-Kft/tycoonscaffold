/**
 * The play canvas's four atlases (art kit `mergeAtlas`: baked once per app, never freed). A bake
 * costs up to a second of the JavaScript thread each, so they are queued as soon as this module
 * loads (behind the loading screen, one per timer turn, not in a render); a canvas that mounts
 * earlier draws without sprites and re-renders when the last one is ready. The stall fronts are
 * baked at the screen's density (art README: drawn near 1:1, no shimmer).
 *
 * The stall fronts come in two kits (Decision M56): the classic 60 × 40 fronts and the tall 60 × 66
 * ones of a roomy phone, under the same sprite ids. Only the kit the street draws is baked: the
 * module guesses it from the window before any layout exists (so the bake still happens behind the
 * loading screen), and `usePlayAtlases(kit)` bakes the other one if the real layout says otherwise.
 */
import { useEffect, useState } from 'react';
import { Dimensions, PixelRatio } from 'react-native';
import { mergeAtlas, type BakeKind, type MergeAtlas } from '../art/atlas';
import { mergeLayout } from '../layout';

export type FrontKit = 'classic' | 'tall';

export interface PlayAtlases {
  items: MergeAtlas;
  animals: MergeAtlas;
  /** The stall fronts of `kit`. */
  stalls: MergeAtlas;
  kit: FrontKit;
  fx: MergeAtlas;
}

type Baked = Partial<Record<BakeKind, MergeAtlas>>;

const kindOf = (kit: FrontKit): BakeKind => (kit === 'tall' ? 'stallsTall' : 'stalls');
/** The stall fronts at the screen's own density (drawn near 1:1); the busts at 1.5 times it (they are drawn up to 1.5 times their box). */
const density = (k: BakeKind): number | undefined => (k === 'stalls' ? Math.max(1, Math.min(4.8, PixelRatio.get())) : k === 'animals' ? Math.max(1.5, Math.min(4.5, PixelRatio.get() * 1.5)) : undefined);

/** The kit the street will most likely draw, from the window alone (typical insets): a wrong guess only costs a second bake. */
function guessKit(): FrontKit {
  try {
    const { width, height } = Dimensions.get('window');
    return mergeLayout(width, height, { top: 44, bottom: 24 }).frontKit;
  } catch {
    return 'classic';
  }
}

const baked: Baked = {};
let failed = false;
const waiters = new Set<() => void>();
const queue: BakeKind[] = [];
let running = false;

function bake(kind: BakeKind): void {
  if (baked[kind] || queue.includes(kind)) return;
  queue.push(kind);
  if (!running) {
    running = true;
    setTimeout(next, 0);
  }
}

function next(): void {
  const kind = queue.shift();
  if (!kind) {
    running = false;
    waiters.forEach((f) => f());
    return;
  }
  try {
    const a = mergeAtlas(kind, density(kind));
    if (a) baked[kind] = a;
    else failed = true;
  } catch {
    failed = true;
  }
  setTimeout(next, 0);
}

export function queueAtlases(kit: FrontKit = guessKit()): void {
  bake('items');
  bake(kindOf(kit));
  bake('fx');
  bake('animals');
}
queueAtlases();

function ready(kit: FrontKit): PlayAtlases | null {
  const stalls = baked[kindOf(kit)];
  return baked.items && baked.animals && baked.fx && stalls ? { items: baked.items, animals: baked.animals, stalls, kit, fx: baked.fx } : null;
}

/** The atlases once all four are baked for `kit`, else null (the canvas draws its pictures without sprites). */
export function usePlayAtlases(kit: FrontKit): PlayAtlases | null {
  const [a, setA] = useState<PlayAtlases | null>(() => ready(kit));
  useEffect(() => {
    const have = ready(kit);
    if (have) {
      setA((prev) => (prev && prev.kit === kit ? prev : have));
      return;
    }
    if (failed) return;
    const done = () => {
      const r = ready(kit);
      if (r) setA(r);
    };
    waiters.add(done);
    queueAtlases(kit);
    return () => {
      waiters.delete(done);
    };
  }, [kit]);
  return a && a.kit === kit ? a : null;
}

/** Sprite rectangles as plain numbers [x, y, w, h, ax, ay] (pixels) for the UI thread. */
export function spriteTable(a: MergeAtlas): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const [k, s] of Object.entries(a.sprites)) out[k] = [s.rect.x, s.rect.y, s.rect.width, s.rect.height, s.ax, s.ay];
  return out;
}

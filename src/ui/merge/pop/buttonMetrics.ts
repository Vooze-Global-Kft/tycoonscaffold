/**
 * The sizes of the kit's button (./PopButton.tsx), in points, as plain numbers with their tests
 * (./buttonMetrics.test.ts): what a finger needs is a rule of the kit, not a habit of its callers.
 *
 * - No button is lower than 44 pt to a finger: `md` and `lg` are that tall with their lip, `sm`
 *   (for rows inside cards) with its hit slop above and below.
 * - No button is narrower than 44 pt: one that fills its row never is, and one that hugs its
 *   content (`hug`) is at least `TOUCH_MIN` wide whatever its label ("OK" in the small size is 46 pt
 *   at font scale 1 and 43 pt at the smallest font scale without this rule).
 * - A button's words are read whole: the label shrinks to its room (`labelRoom`; the kit's fit,
 *   never under 8 pt), and a second line that two lines cannot hold takes a third, and a fourth in
 *   reserve (`SUB_LINES`), before a word of it is lost. Under that it is the caller that gives the
 *   button the width for its words (`wrapLines` counts them: sheets/metrics.test.ts holds the
 *   stall's and the ticket's ad buttons, which need three lines at most from 360 pt up).
 *
 * Pure: no React.
 */
import { DEPTH, EDGE, type PopSize } from './tokens';

/** The least a finger needs, each way, in points. */
export const TOUCH_MIN = 44;

/** A face's height, its label's font and its icon, at font scale 1. */
export const FACE_H: Record<PopSize, number> = { lg: 50, md: 41, sm: 31 };
export const FONT: Record<PopSize, number> = { lg: 20, md: 16.5, sm: 13.5 };
export const ICON: Record<PopSize, number> = { lg: 28, md: 22, sm: 18 };
/** A face's padding left and right of its content. */
export const FACE_PAD: Record<PopSize, number> = { lg: 14, md: 14, sm: 10 };
/** The hit slop above and below a button: what the small size lacks to 44 pt and a little. */
export const HIT_SLOP: Record<PopSize, number> = { lg: 0, md: 0, sm: 6 };

/** The label's font at the kit's text scale `k`, in half points. */
export const buttonFont = (size: PopSize, k: number): number => Math.round(FONT[size] * k * 2) / 2;

/** The face's least height at the kit's text scale `k` (it grows with a second line). */
export const faceHeight = (size: PopSize, k: number): number => Math.round(FACE_H[size] * Math.max(1, k * 0.96));

/** How tall a button is to a finger: its face, its lip and its hit slop. */
export const touchHeight = (size: PopSize, k: number): number => faceHeight(size, k) + DEPTH[size] + 2 * HIT_SLOP[size];

/**
 * How wide a button is that hugs content `content` points wide (its label, with its icon and price):
 * the content, the face's padding and its edges, and never under `TOUCH_MIN` (the wrapper's
 * `minWidth` in PopButton.tsx is this same number).
 */
export function hugWidth(content: number, size: PopSize): number {
  return Math.max(TOUCH_MIN, Math.max(0, content) + 2 * FACE_PAD[size] + 2 * EDGE);
}

/** The icon before a label at the kit's text scale `k` (it grows with the text, to 1.15 at most). */
export const iconSize = (size: PopSize, k: number): number => Math.round(ICON[size] * Math.min(1.15, k));

/**
 * The room a button `w` points wide has for its label: the face less its padding and its edges, the
 * icon and its gap, the price (`priceW`, with its own gap) and a little air. The label is fitted to
 * this (PopText's `fit`).
 */
export function labelRoom(w: number, size: PopSize, k: number, icon: boolean, priceW = 0): number {
  return Math.max(40, w - 2 * FACE_PAD[size] - 2 * EDGE - (icon ? iconSize(size, k) + 6 : 0) - priceW - 6);
}

/** The second line's font at the kit's text scale `k`, in half points. */
export const subFont = (k: number): number => Math.round(11 * k * 2) / 2;

/**
 * The lines a second line may take: two as a rule, a third where the phone is narrow and the text
 * large (the ticket's ad button at 360 pt and font scale 1.3), and a fourth in reserve (a 320 pt
 * phone, a wider system face) before a word of it is lost.
 */
export const SUB_LINES = 4;

/** The room a button `w` points wide has for its second line: the face less its padding and its edges. */
export const subRoom = (w: number, size: PopSize): number => w - 2 * FACE_PAD[size] - 2 * EDGE;

/**
 * The lines `text` takes in `room` points, word by word as a phone wraps a sentence, by `measure`
 * (the width of a run of words). A word wider than the room stands on a line of its own.
 */
export function wrapLines(text: string, room: number, measure: (text: string) => number): number {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return 0;
  let lines = 1;
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > room) {
      lines++;
      line = word;
    } else line = next;
  }
  return lines;
}

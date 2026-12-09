/**
 * What a finger needs from the kit's button (./buttonMetrics.ts; docs/design/market-round2.md 5.6,
 * the "OK" of a row): never under 44 pt either way, whatever the label and the font scale.
 */
import { describe, expect, it } from 'vitest';
import { S } from '../strings';
import { FACE_PAD, HIT_SLOP, ICON, SUB_LINES, TOUCH_MIN, buttonFont, faceHeight, hugWidth, iconSize, labelRoom, subFont, subRoom, touchHeight, wrapLines } from './buttonMetrics';
import { DEPTH, EDGE, type PopSize } from './tokens';

const SIZES: readonly PopSize[] = ['sm', 'md', 'lg'];
/** The kit's text scale runs from 0.85 to 1.35 (hud/barMetrics.ts `barScale`). */
const SCALES = [0.85, 0.9, 1, 1.15, 1.3, 1.35];
/** The display face's advances of the two letters of the shortest label, in em (src/generated/activeGame.ts for this game's font), and the 2 pt its outline adds. */
const OK_EM = 0.756 + 0.709;
const OUTLINE = 2;
const okWidth = (font: number) => OK_EM * font + OUTLINE;

describe('the kit button and a finger', () => {
  it('the least a finger needs is 44 pt', () => {
    expect(TOUCH_MIN).toBe(44);
  });

  it('a small button that hugs the shortest label ("OK") is 44 pt wide at least, at every font scale', () => {
    expect(S.paid.lapsedClose).toBe('OK');
    for (const k of SCALES) {
      const font = buttonFont('sm', k);
      const content = okWidth(font);
      const natural = content + 2 * FACE_PAD.sm + 2 * EDGE;
      const w = hugWidth(content, 'sm');
      expect(w, `font scale ${k}`).toBeGreaterThanOrEqual(44);
      // Never narrower than its content asks, and exactly the least width where the content asks for less.
      expect(w, `font scale ${k}`).toBe(Math.max(44, natural));
    }
    // What the rule is for: at the small font scales the two letters and the face's padding come to less than 44 pt
    // (measured in the preview at 360 x 640: 42.9 pt at font scale 0.85, 43.6 at 0.9, 45.8 at 1).
    expect(okWidth(buttonFont('sm', 0.85)) + 2 * FACE_PAD.sm + 2 * EDGE).toBeLessThan(44);
    expect(hugWidth(okWidth(buttonFont('sm', 0.85)), 'sm')).toBe(44);
    expect(okWidth(buttonFont('sm', 1)) + 2 * FACE_PAD.sm + 2 * EDGE).toBeCloseTo(45.8, 1);
  });

  it('whatever it holds, a hugging button of any size is never under 44 pt wide', () => {
    for (const size of SIZES)
      for (let content = 0; content <= 120; content += 0.5) {
        const w = hugWidth(content, size);
        expect(w).toBeGreaterThanOrEqual(TOUCH_MIN);
        expect(w).toBeGreaterThanOrEqual(content + 2 * FACE_PAD[size] + 2 * EDGE);
      }
    // No content at all (a label still to come) and a nonsense width: still a button a finger can hit.
    expect(hugWidth(0, 'sm')).toBe(44);
    expect(hugWidth(-5, 'sm')).toBe(44);
  });

  it('every size is at least 44 pt tall to a finger at every font scale: the small one with its hit slop', () => {
    for (const size of SIZES)
      for (const k of SCALES) {
        expect(touchHeight(size, k), `${size} at ${k}`).toBeGreaterThanOrEqual(TOUCH_MIN);
        expect(touchHeight(size, k)).toBe(faceHeight(size, k) + DEPTH[size] + 2 * HIT_SLOP[size]);
      }
    // The middle and large sizes need no slop: their face and lip are 44 pt and more.
    expect([HIT_SLOP.md, HIT_SLOP.lg]).toEqual([0, 0]);
    expect(faceHeight('md', 1) + DEPTH.md).toBeGreaterThanOrEqual(44);
    // The small one: 31 pt of face and 3 of lip, so 6 pt of slop above and below.
    expect([faceHeight('sm', 1), DEPTH.sm, HIT_SLOP.sm]).toEqual([31, 3, 6]);
    expect(touchHeight('sm', 1)).toBe(46);
  });

  it('the label is set in half points and grows with the font scale', () => {
    expect([buttonFont('sm', 1), buttonFont('md', 1), buttonFont('lg', 1)]).toEqual([13.5, 16.5, 20]);
    expect(buttonFont('sm', 0.85)).toBe(11.5);
    expect(buttonFont('sm', 1.3)).toBe(17.5);
    for (const size of SIZES) for (const k of SCALES) expect((buttonFont(size, k) * 2) % 1).toBe(0);
  });
});

describe("the kit button's words are read whole", () => {
  it('the icon before a label grows with the text, to 1.15 at most', () => {
    expect([iconSize('sm', 1), iconSize('md', 1), iconSize('lg', 1)]).toEqual([ICON.sm, ICON.md, ICON.lg]);
    expect(iconSize('md', 0.85)).toBe(19);
    expect(iconSize('md', 1.3)).toBe(25);
    expect(iconSize('md', 1.35)).toBe(iconSize('md', 1.15));
  });

  it("the label's room: the face less its padding, its edges, the icon, the price and a little air", () => {
    // A middle button 207 pt wide with the video mark (the stall's ad button on a 360 pt phone): 141 pt for its label.
    expect(labelRoom(207, 'md', 1, true)).toBe(207 - 2 * FACE_PAD.md - 2 * EDGE - (22 + 6) - 6);
    expect(labelRoom(207, 'md', 1, true)).toBe(141);
    // No icon, and a price 60 pt wide.
    expect(labelRoom(207, 'md', 1, false)).toBe(169);
    expect(labelRoom(207, 'md', 1, false, 60)).toBe(109);
    // A larger text scale takes a larger icon from the room.
    expect(labelRoom(207, 'md', 1.3, true)).toBe(138);
    // Never a room no label could stand in: the fit's floor does the rest.
    expect(labelRoom(50, 'sm', 1, true)).toBe(40);
    for (const size of SIZES) for (let w = 60; w <= 400; w += 20) expect(labelRoom(w + 10, size, 1, true)).toBeGreaterThanOrEqual(labelRoom(w, size, 1, true));
  });

  it('the second line: 11 pt at font scale 1, in half points, in the face less its padding and its edges', () => {
    expect([subFont(0.85), subFont(1), subFont(1.3), subFont(1.35)]).toEqual([9.5, 11, 14.5, 15]);
    for (const k of SCALES) expect((subFont(k) * 2) % 1).toBe(0);
    expect(subRoom(207, 'md')).toBe(207 - 2 * FACE_PAD.md - 2 * EDGE);
    expect([subRoom(207, 'md'), subRoom(207, 'sm')]).toEqual([175, 183]);
    // Two lines as a rule, a third where the phone is narrow and the text large, a fourth in reserve.
    expect(SUB_LINES).toBe(4);
  });

  it('`wrapLines` counts lines as a phone wraps a sentence: whole words, as many to a line as fit', () => {
    /** Every letter and every space one point wide. */
    const mono = (t: string) => t.length;
    expect(wrapLines('', 10, mono)).toBe(0);
    expect(wrapLines('   ', 10, mono)).toBe(0);
    expect(wrapLines('gear', 10, mono)).toBe(1);
    expect(wrapLines('gear rush', 9, mono)).toBe(1);
    expect(wrapLines('gear rush', 8, mono)).toBe(2);
    // "each open" (9) fits ten points, "each open gear" does not: three lines of two words and one.
    expect(wrapLines('each open gear drops goods', 10, mono)).toBe(3);
    expect(wrapLines('each open gear drops goods', 14, mono)).toBe(2);
    expect(wrapLines('each open gear drops goods', 26, mono)).toBe(1);
    // A word wider than the room stands on a line of its own; it does not push a count of nothing.
    expect(wrapLines('a thousand-thread board', 6, mono)).toBe(3);
    expect(wrapLines('thousand-thread', 6, mono)).toBe(1);
    // Runs of spaces count as one, as on a phone.
    expect(wrapLines('gear   rush', 9, mono)).toBe(1);
    // More room never takes more lines.
    for (let room = 4; room < 40; room++) expect(wrapLines('each open gear drops up to 6 goods now', room + 1, mono)).toBeLessThanOrEqual(wrapLines('each open gear drops up to 6 goods now', room, mono));
  });
});

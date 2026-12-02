/**
 * The bars' text rule (spec 4.1 "Text" with Decision M56, 10.1 check 5, AGENTS.md fixed-height
 * rule): at 320 to 430 pt wide, at font scale 0.85 to 2, in both profiles' bar heights (40 / 20 / 48
 * compact, 46 / 26 / 58 roomy), every box adds up inside its bar, nothing overlaps, the purse fits
 * its longest form, the season chip shortens to its count and then hides before anything else gives
 * way (M35), the goal line's parts fit its width, and each bottom-row label fits its tile.
 */
import { describe, expect, it } from 'vitest';
import { BOTTOM_ROW, BOTTOM_ROW_ROOMY, GOAL_LINE, GOAL_LINE_ROOMY, TOP_BAR, TOP_BAR_ROOMY } from '../layout';
import { S } from '../strings';
import { BAR_GUTTER, DISPLAY_BOX, TOP_GAP, buttonMetrics, goalMetrics, guessDisplay, lineOf, textWidth, topBarMetrics, type PillMetrics } from './barMetrics';

const WIDTHS = [320, 360, 375, 390, 430];
const SCALES = [0.85, 1, 1.3, 2];
const TOPS = [TOP_BAR, TOP_BAR_ROOMY];

/** A pill's parts sit left to right inside it, each inside the bar's height. */
function checkPill(p: PillMetrics, h: number, pillTop: number, pillH: number, text: string) {
  expect(p.icon).toBeLessThanOrEqual(h);
  expect(p.wellX).toBeGreaterThanOrEqual(p.x);
  expect(p.textX).toBeGreaterThanOrEqual(p.wellX);
  expect(p.textW).toBeGreaterThanOrEqual(guessDisplay(text, p.font));
  expect(p.textX + p.textW).toBeLessThanOrEqual(p.plusX);
  expect(p.plusX + p.plus).toBeLessThanOrEqual(p.wellX + p.wellW);
  expect(p.wellX + p.wellW).toBe(p.x + p.w);
  // The figure's box holds its line and is centred in the well; the plus fits the well.
  expect(p.box).toBeGreaterThanOrEqual(Math.ceil(p.font * DISPLAY_BOX));
  expect(p.box).toBeLessThanOrEqual(pillH);
  expect(p.plus).toBeLessThanOrEqual(pillH - 4);
  expect(pillTop + pillH).toBeLessThanOrEqual(h);
}

describe('top bar', () => {
  for (const h of TOPS)
    for (const w of WIDTHS)
      for (const fs of SCALES)
        for (const bag of [false, true])
          it(`${w} pt wide, ${h} tall, font scale ${fs}, ${bag ? 'with' : 'without'} the gift bag`, () => {
            for (const [purse, stones] of [
              ['0', '10'],
              ['000.00K', '000'],
              ['000.00M', '00.0K'],
            ]) {
              const full = S.hud.festivalCount(5, 6);
              const count = S.hud.festivalShort(5, 6);
              const m = topBarMetrics(w, h, fs, purse, stones, full, count, bag);
              checkPill(m.purse, h, m.pillTop, m.pillH, purse);
              checkPill(m.stones, h, m.pillTop, m.pillH, stones);
              // Left to right without overlap: purse, Moonstones, chip, bag, menu.
              expect(m.purse.x).toBe(BAR_GUTTER);
              expect(m.purse.x + m.purse.w + TOP_GAP).toBeLessThanOrEqual(m.stones.x);
              const right = (m.bagX ?? m.menuX) - TOP_GAP;
              if (m.chip.form !== 'none') {
                expect(m.stones.x + m.stones.w + TOP_GAP).toBeLessThanOrEqual(m.chip.x);
                expect(m.chip.x + m.chip.w).toBeLessThanOrEqual(right);
                expect(guessDisplay(m.chip.text, m.chip.font) + m.chip.icon).toBeLessThanOrEqual(m.chip.w);
                expect(m.chip.text).toBe(m.chip.form === 'full' ? full : count);
              }
              // The pills themselves always fit from 360 pt up (at 320 the play canvas is scaled, and only the longest purse may crowd).
              if (w >= 360 || purse.length <= 6) expect(m.stones.x + m.stones.w).toBeLessThanOrEqual(right);
              if (m.bagX !== null) expect(m.bagX + m.button + TOP_GAP).toBeLessThanOrEqual(m.menuX);
              expect(m.menuX + m.button + BAR_GUTTER).toBe(w);
              expect(m.button).toBeLessThanOrEqual(h);
              // Buttons are at least 32 pt (their hit slop makes 44).
              expect(m.button).toBeGreaterThanOrEqual(32);
            }
          });

  it('the chip shortens before it hides: full on a wide bar, the count alone on a phone, hidden only when even that has no room', () => {
    const full = S.hud.festivalCount(0, 5);
    const count = S.hud.festivalShort(0, 5);
    expect(topBarMetrics(600, TOP_BAR_ROOMY, 1, '00.00K', '00', full, count, false).chip.form).toBe('full');
    expect(topBarMetrics(390, TOP_BAR_ROOMY, 1, '00.00K', '00', full, count, false).chip.form).toBe('count');
    expect(topBarMetrics(375, TOP_BAR, 1, '0.00K', '00', full, count, false).chip.form).toBe('count');
    // With the gift bag showing on a narrow bar the chip gives way first; the purse never does.
    const tight = topBarMetrics(320, TOP_BAR, 1.3, '000.00M', '00.0K', full, count, true);
    expect(tight.chip.form).toBe('none');
    expect(tight.purse.textW).toBeGreaterThanOrEqual(guessDisplay('000.00M', tight.purse.font));
  });

  it('where the bar has room the chip names the season over the count, in two rows that add up inside the well; else it falls back', () => {
    const full = S.hud.festivalCount(0, 5);
    const count = S.hud.festivalShort(0, 5);
    for (const h of TOPS)
      for (const w of [...WIDTHS, 412, 440, 600])
        for (const fs of SCALES)
          for (const bag of [false, true])
            for (const name of ['Autumn Moon', 'Summer Fireflies']) {
              const m = topBarMetrics(w, h, fs, '00.00K', '00', full, count, bag, undefined, name);
              const plain = topBarMetrics(w, h, fs, '00.00K', '00', full, count, bag);
              const right = (m.bagX ?? m.menuX) - TOP_GAP;
              if (m.chip.form === 'named') {
                expect(m.chip.name).toBe(name);
                expect(m.chip.text).toBe(count);
                // Rows: the name's line and the count's box, inside the well.
                expect(m.chip.nameH).toBeGreaterThanOrEqual(Math.ceil(m.chip.nameFont * 1.15));
                expect(m.chip.nameH + Math.ceil(m.chip.font * DISPLAY_BOX)).toBeLessThanOrEqual(m.pillH);
                expect(m.chip.font).toBeGreaterThanOrEqual(9);
                // Width: the icon and the wider of the two rows; it never reaches the pills or the buttons.
                expect(m.chip.icon + Math.max(textWidth(name, m.chip.nameFont, true), guessDisplay(count, m.chip.font))).toBeLessThanOrEqual(m.chip.w);
                expect(m.stones.x + m.stones.w + TOP_GAP).toBeLessThanOrEqual(m.chip.x);
                expect(m.chip.x + m.chip.w).toBeLessThanOrEqual(right);
              } else {
                // No room for the name: exactly what a bar without a name shows.
                expect(m.chip.name).toBe('');
                expect({ form: m.chip.form, x: m.chip.x, w: m.chip.w, text: m.chip.text }).toEqual({ form: plain.chip.form, x: plain.chip.x, w: plain.chip.w, text: plain.chip.text });
              }
              // The pills and the buttons never move for the chip.
              expect(m.purse).toEqual(plain.purse);
              expect(m.stones).toEqual(plain.stones);
              expect(m.menuX).toBe(plain.menuX);
            }
    // A large phone without the gift bag names the season; the same phone at 320 pt never does.
    expect(topBarMetrics(430, TOP_BAR_ROOMY, 1, '00.00K', '00', full, count, false, undefined, 'Summer Fireflies').chip.form).toBe('named');
    expect(topBarMetrics(320, TOP_BAR, 1, '00.00K', '00', full, count, false, undefined, 'Autumn Moon').chip.form).not.toBe('named');
  });

  it('the figures keep one size from 375 pt up at font scale 1 without the gift bag (a longer purse does not shrink them)', () => {
    for (const w of [375, 390, 430]) {
      const a = topBarMetrics(w, TOP_BAR_ROOMY, 1, '0', '10', 'Festival 0/5', '0/5', false);
      const b = topBarMetrics(w, TOP_BAR_ROOMY, 1, '000.00K', '000', 'Festival 0/5', '0/5', false);
      expect(b.purse.font).toBe(a.purse.font);
      expect(a.purse.font).toBeGreaterThanOrEqual(15);
      // With the bag too, the longest figures give at most a point and a half.
      const c = topBarMetrics(w, TOP_BAR_ROOMY, 1, '000.00K', '000', 'Festival 0/5', '0/5', true);
      expect(a.purse.font - c.purse.font).toBeLessThanOrEqual(1.5);
    }
  });
});

describe('goal line', () => {
  const words = 'Grill gear 11: Twin Skewers drop and then some more words that run long';
  for (const h of [GOAL_LINE, GOAL_LINE_ROOMY])
    for (const w of WIDTHS)
      for (const fs of SCALES)
        it(`${w} pt wide, ${h} tall, font scale ${fs}`, () => {
          const m = goalMetrics(w, h, fs, words, '1.78K', S.hud.about(20, 's'), 10);
          expect(m.pillTop + m.pillH).toBeLessThanOrEqual(h);
          expect(lineOf(m.font)).toBeLessThanOrEqual(m.pillH);
          expect(m.icon).toBeLessThanOrEqual(m.pillH);
          expect(m.w).toBeLessThanOrEqual(w - 2 * BAR_GUTTER);
          expect(m.wordsW + m.priceW + m.estW + m.icon + 10).toBeLessThanOrEqual(m.w);
          expect(m.wordsW).toBeGreaterThan(60);
        });

  it('a short goal is not stretched: its pill hugs its words', () => {
    const m = goalMetrics(375, GOAL_LINE_ROOMY, 1, S.hud.goalShutter, '30', '', 10);
    expect(m.wordsW).toBeLessThanOrEqual(textWidth(S.hud.goalShutter, m.font, true) + 2);
    expect(m.w).toBeLessThan(375 - 2 * BAR_GUTTER);
  });
});

describe('bottom row', () => {
  const labels = [S.hud.basket, S.hud.book, S.hud.lanterns, S.hud.season, S.hud.shop];
  for (const h of [BOTTOM_ROW, BOTTOM_ROW_ROOMY])
    for (const fs of SCALES)
      it(`${h} tall, font scale ${fs}: a tile with its lip, icon over label, rows add up, labels fit`, () => {
        for (const w of [56, 63, 67, 69, 77]) {
          const m = buttonMetrics(w, h, fs, labels);
          // The tile and its lip sit inside the row.
          expect(m.tileTop).toBeGreaterThanOrEqual(0);
          expect(m.tileTop + m.tileH + m.lip).toBeLessThanOrEqual(h);
          // Inside the tile: icon, then label, adding up.
          expect(m.iconTop).toBeGreaterThanOrEqual(0);
          expect(m.iconTop + m.iconSize).toBeLessThanOrEqual(m.labelTop);
          expect(m.labelTop + m.labelH).toBeLessThanOrEqual(m.tileH);
          expect(m.iconSize).toBeGreaterThanOrEqual(16);
          for (const label of labels) expect(guessDisplay(label, m.labelFont)).toBeLessThanOrEqual(w - 4);
          expect(m.labelFont).toBeGreaterThanOrEqual(7.5);
        }
      });
  it('every tile of the row shares one icon size and one label baseline (review: "Lanterns" sat lower)', () => {
    for (const fs of SCALES) {
      const row = buttonMetrics(67, BOTTOM_ROW, fs, labels);
      // The row's one font is the one its longest label fits, so no label is fitted smaller than another.
      for (const label of labels) expect(guessDisplay(label, row.labelFont)).toBeLessThanOrEqual(67 - 6);
      expect(row.labelFont).toBeLessThanOrEqual(buttonMetrics(67, BOTTOM_ROW, fs, S.hud.book).labelFont);
    }
  });
  it('the roomy row gives the icon more room than the compact one', () => {
    expect(buttonMetrics(69, BOTTOM_ROW_ROOMY, 1, labels).iconSize).toBeGreaterThan(buttonMetrics(67, BOTTOM_ROW, 1, labels).iconSize);
  });
});

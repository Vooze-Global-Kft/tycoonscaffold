/**
 * The bars' text rule (spec 4.1 "Text" with Decision M56, 10.1 check 5, AGENTS.md fixed-height
 * rule): at 320 to 430 pt wide, at font scale 0.85 to 2, in both profiles' bar heights (40 / 20 / 48
 * compact, 46 / 26 / 58 roomy), every box adds up inside its bar, nothing overlaps, the purse fits
 * its longest form, the season chip shortens to its count and then hides before anything else gives
 * way (M35), the goal line's parts fit its width, and each bottom-row label fits its tile.
 * The Loyalty Card's chip (docs/design/market-round2.md 5.1; an argument that is off by default): it
 * never overlaps the pills, the season chip or the buttons, has two widths that come from the font
 * scale and never from its count, shortens to its picture and then hides, and the pills' figures
 * give at most a point and a half to keep it.
 */
import { describe, expect, it } from 'vitest';
import { BOTTOM_ROW, BOTTOM_ROW_ROOMY, GOAL_LINE, GOAL_LINE_ROOMY, TOP_BAR, TOP_BAR_ROOMY } from '../layout';
import { S } from '../strings';
import { BAR_GUTTER, CARD_BADGE_OUT, CARD_CHIP_END, CARD_CHIP_GIVE, CARD_CHIP_SHAPE, CARD_CHIP_SHORT, DISPLAY_BOX, TOP_GAP, badgeWidth, buttonMetrics, cardBadgeRoom, goalMetrics, guessDisplay, lineOf, textWidth, topBarMetrics, type PillMetrics } from './barMetrics';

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
              // The card's chip is off unless asked for: nothing of it is on the bar.
              expect(m.loyalty.form).toBe('none');
              expect(m.loyalty.w).toBe(0);

              // The same bar once the Loyalty Card has started: its chip stands left of the gift bag and the menu.
              const c = topBarMetrics(w, h, fs, purse, stones, full, count, bag, undefined, '', true);
              checkPill(c.purse, h, c.pillTop, c.pillH, purse);
              checkPill(c.stones, h, c.pillTop, c.pillH, stones);
              expect(c.menuX).toBe(m.menuX);
              expect(c.bagX).toBe(m.bagX);
              expect(c.purse.x + c.purse.w + TOP_GAP).toBeLessThanOrEqual(c.stones.x);
              if (w >= 360 || purse.length <= 6) expect(c.stones.x + c.stones.w).toBeLessThanOrEqual(right);
              const fullW = c.loyalty.icon + 2 + guessDisplay(CARD_CHIP_SHAPE, c.loyalty.font) + 10;
              if (c.loyalty.form !== 'none') {
                // Never over the pills or the buttons; one of its two widths.
                expect(c.stones.x + c.stones.w + TOP_GAP).toBeLessThanOrEqual(c.loyalty.x);
                expect(c.loyalty.x + c.loyalty.w).toBe(right);
                expect(c.loyalty.w).toBe(c.loyalty.form === 'full' ? fullW : CARD_CHIP_SHORT);
                // Its picture fits the well's height, and its count's box holds the display face's line.
                expect(c.loyalty.icon).toBeLessThanOrEqual(c.pillH - 4.5);
                expect(Math.ceil(c.loyalty.font * DISPLAY_BOX)).toBeLessThanOrEqual(c.pillH - 4.5);
              } else expect(c.loyalty.w).toBe(0);
              // It is full when the room holds its full width, else short when it holds 32 pt, else absent.
              const between = right - (c.stones.x + c.stones.w + TOP_GAP);
              expect(c.loyalty.form).toBe(between >= fullW ? 'full' : between >= CARD_CHIP_SHORT ? 'short' : 'none');
              // The figures give at most a point and a half for it, and nothing when even that does not keep it.
              expect(m.purse.font - c.purse.font).toBeLessThanOrEqual(CARD_CHIP_GIVE);
              expect(c.stones.font).toBe(c.purse.font);
              if (c.loyalty.form !== 'short') expect(c.purse).toEqual(m.purse);
              if (c.purse.font < m.purse.font) expect(right - (m.stones.x + m.stones.w + TOP_GAP)).toBeLessThan(CARD_CHIP_SHORT);
              // The season chip takes what is left: left of the card's chip, never under it, and only beside the full form.
              if (c.chip.form !== 'none') {
                expect(c.loyalty.form).toBe('full');
                expect(c.stones.x + c.stones.w + TOP_GAP).toBeLessThanOrEqual(c.chip.x);
                expect(c.chip.x + c.chip.w + TOP_GAP).toBeLessThanOrEqual(c.loyalty.x);
                expect(guessDisplay(c.chip.text, c.chip.font) + c.chip.icon).toBeLessThanOrEqual(c.chip.w);
              }
            }
          });

  it("the card's chip has two widths, set from the font scale and never from its count: 74 pt at font scale 1, or 32", () => {
    for (const h of TOPS) {
      const m = topBarMetrics(600, h, 1, '00.00K', '00', 'Festival 0/5', '0/5', false, undefined, '', true);
      expect(m.loyalty.form).toBe('full');
      expect(m.loyalty.w).toBe(74);
      expect(m.loyalty.w).toBe(m.loyalty.icon + 2 + m.loyalty.textW + 10);
      // Every count the card can show fits the box the chip is sized for, at the chip's font: the chip never moves with the marks.
      for (const size of [10, 20, 30, 40, 50, 60])
        for (let done = 0; done <= size; done++) expect(guessDisplay(S.card.chip(done, size), m.loyalty.font), `${done}/${size}`).toBeLessThanOrEqual(m.loyalty.textW);
      expect(guessDisplay(S.card.chipNext, m.loyalty.font)).toBeLessThanOrEqual(m.loyalty.textW);
      // A larger font scale gives a wider full form, the same short one.
      const big = topBarMetrics(600, h, 1.3, '00.00K', '00', 'Festival 0/5', '0/5', false, undefined, '', true);
      expect(big.loyalty.w).toBeGreaterThan(74);
      expect(big.loyalty.w).toBe(big.loyalty.icon + 2 + big.loyalty.textW + 10);
      expect(topBarMetrics(390, h, 1.3, '0.00K', '10', 'Festival 0/5', '0/5', true, undefined, '', true).loyalty.w).toBe(CARD_CHIP_SHORT);
    }
  });

  it("the card's chip shortens before it hides, and the pills' figures give up to a point and a half to keep it beside the gift bag", () => {
    const at = (w: number, h: number, fs: number, purse: string, stones: string, bag: boolean) => topBarMetrics(w, h, fs, purse, stones, 'Festival 0/5', '0/5', bag, undefined, '', true);
    // A phone with a short purse: the full form; with the gift bag beside it, the picture alone.
    expect(at(375, TOP_BAR, 1, '0.00K', '10', false).loyalty.form).toBe('full');
    expect(at(360, TOP_BAR, 1, '0.00K', '10', true).loyalty.form).toBe('short');
    // A seven-character purse and four-digit Moonstones on a narrow bar: short, the figures a little smaller for it.
    const tight = at(375, TOP_BAR_ROOMY, 1, '000.00M', '0.00K', false);
    const bare = topBarMetrics(375, TOP_BAR_ROOMY, 1, '000.00M', '0.00K', 'Festival 0/5', '0/5', false);
    expect(tight.loyalty.form).toBe('short');
    expect(bare.purse.font - tight.purse.font).toBeGreaterThan(0);
    expect(bare.purse.font - tight.purse.font).toBeLessThanOrEqual(CARD_CHIP_GIVE);
    // Beside the bag too there is no room for it: absent, and the figures keep the size they had without it.
    const none = at(375, TOP_BAR_ROOMY, 1, '000.00M', '0.00K', true);
    expect(none.loyalty.form).toBe('none');
    expect(none.purse).toEqual(topBarMetrics(375, TOP_BAR_ROOMY, 1, '000.00M', '0.00K', 'Festival 0/5', '0/5', true).purse);
  });

  it("the chip's badge never lies on its count: the count is fitted to the room the badge leaves, for one figure and for ten rewards and more", () => {
    for (const h of TOPS)
      for (const fs of SCALES) {
        const m = topBarMetrics(600, h, fs, '00.00K', '00', 'Festival 0/5', '0/5', false, undefined, '', true);
        const size = Math.max(16, m.badgeFont + 6);
        // A badge is never narrower than it is tall (round about one narrow figure); "9+" is wider and takes more of the count's box.
        expect(badgeWidth('3', size, () => 4)).toBe(size);
        expect(badgeWidth('3', size)).toBeGreaterThanOrEqual(size);
        expect(badgeWidth('9+', size)).toBeGreaterThan(badgeWidth('3', size));
        for (const wears of ['1', '9', '9+']) {
          const room = cardBadgeRoom(badgeWidth(wears, size));
          expect(room).toBeGreaterThan(0);
          // The count keeps some room even under the widest badge (it shrinks to fit it, never to nothing).
          expect(m.loyalty.textW - room).toBeGreaterThanOrEqual(m.loyalty.textW / 2);
          // The badge's left edge, measured from the chip's right end, is not left of where the fitted count may end (less the corner's point and a half).
          const badgeLeft = badgeWidth(wears, size) - CARD_BADGE_OUT;
          expect(badgeLeft - 1.5).toBeLessThanOrEqual(CARD_CHIP_END + room);
        }
        expect(cardBadgeRoom(badgeWidth('9+', size))).toBeGreaterThan(cardBadgeRoom(badgeWidth('3', size)));
      }
    expect(cardBadgeRoom(0)).toBe(0);
  });

  it("once the card's chip is on the bar the season chip shows only where both fit: on a wide bar without the gift bag", () => {
    const full = S.hud.festivalCount(0, 5);
    const count = S.hud.festivalShort(0, 5);
    for (const h of TOPS)
      for (const w of [360, 375, 390])
        for (const bag of [false, true]) expect(topBarMetrics(w, h, 1, '00.00K', '00', full, count, bag, undefined, 'Autumn Moon', true).chip.form, `${w} wide`).toBe('none');
    const wide = topBarMetrics(600, TOP_BAR_ROOMY, 1, '00.00K', '00', full, count, false, undefined, 'Autumn Moon', true);
    expect(wide.chip.form).not.toBe('none');
    expect(wide.loyalty.form).toBe('full');
    expect(wide.chip.x + wide.chip.w + TOP_GAP).toBe(wide.loyalty.x);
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

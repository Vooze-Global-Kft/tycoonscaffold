/**
 * The bars' text rule (spec 4.1 "Text" with Decision M56, 10.1 check 5, AGENTS.md fixed-height
 * rule): at 320 to 430 pt wide, at font scale 0.85 to 2, in both profiles' bar heights (40 / 20 / 48
 * compact, 46 / 26 / 58 roomy), every box adds up inside its bar, nothing overlaps, the purse fits
 * its longest form, the season chip shortens to its count and then hides before anything else gives
 * way (M35), the goal line's parts fit its width, and each bottom-row label fits its tile.
 * The Loyalty Card's chip (docs/design/market-round2.md 5.1; an argument that is off by default): it
 * never overlaps the pills, the season chip or the buttons, has two widths that come from the font
 * scale and never from its count, shortens to its picture and then hides, and the pills' figures
 * give at most a point and a half to keep it. Where the season chip still shows beside it is
 * measured with the game's own font and pinned (5.1's widths).
 */
import { describe, expect, it } from 'vitest';
import night from '../../../../games/night-market/game.json';
import games from '../../../../scripts/lib/games.js';
import { BOTTOM_ROW, BOTTOM_ROW_ROOMY, GOAL_LINE, GOAL_LINE_ROOMY, TOP_BAR, TOP_BAR_ROOMY } from '../layout';
import { S } from '../strings';
import { BAR_GUTTER, CARD_BADGE_OUT, CARD_CHIP_END, CARD_CHIP_GIVE, CARD_CHIP_SHAPE, CARD_CHIP_SHORT, DISPLAY_BOX, GOAL_EST_KEEP, GOAL_FONT_MIN, TOP_GAP, advanceWidth, badgeWidth, buttonMetrics, cardBadgeRoom, cutAtWord, fitSize, goalMetrics, guessDisplay, lineOf, textWidth, topBarMetrics, type Measure, type PillMetrics } from './barMetrics';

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

describe("the season chip beside the card's chip, measured with the game's own font (market-round2.md 5.1)", () => {
  // The display face's own advances, read from the game's font file as the build reads them into
  // src/generated/activeGame.ts: what the bar is laid out by on a phone (pop/PopText.tsx `displayWidth`).
  const font = games.displayFontMetrics('night-market', games.readGameJson('night-market'));
  const real: Measure = (text, size) => advanceWidth(font?.advances, text, size);
  /** Every count the Festival's chip can show in the shipped game ("0/5" to "5/5" in the first season, "0/6" to "6/6" after it). */
  const counts = [...new Set(night.merge.festival.map((lines) => lines.length))].flatMap((lines) => Array.from({ length: lines + 1 }, (_, filled) => [filled, lines] as const));
  /** The shortest purse and Moonstones: a pill is never narrower than four figures and two. */
  const SHORT = { purse: '0', stones: '10' };
  const bar = (w: number, h: number, fs: number, filled: number, lines: number, o: { purse?: string; stones?: string; bag?: boolean; card?: boolean } = {}) =>
    topBarMetrics(w, h, fs, o.purse ?? SHORT.purse, o.stones ?? SHORT.stones, S.hud.festivalCount(filled, lines), S.hud.festivalShort(filled, lines), o.bag ?? false, real, 'Autumn Moon', o.card ?? true);
  /** The narrowest bar, in whole points, on which the season chip shows. */
  const narrowest = (h: number, fs: number, filled: number, lines: number, o: Parameters<typeof bar>[5] = {}): number => {
    for (let w = 300; w <= 800; w++) if (bar(w, h, fs, filled, lines, o).chip.form !== 'none') return w;
    return Infinity;
  };

  it('reads the font file, and knows the two Festivals of the shipped game', () => {
    expect(font?.advances['0']).toBeGreaterThan(0.5);
    expect(font?.advances.A).toBeGreaterThan(0.5);
    expect(counts.map(([filled, lines]) => `${filled}/${lines}`)).toEqual(['0/5', '1/5', '2/5', '3/5', '4/5', '5/5', '0/6', '1/6', '2/6', '3/6', '4/6', '5/6', '6/6']);
    // The kit's measure with no font table is the generous guess for every glyph.
    expect(advanceWidth(null, 'A0 a', 10)).toBe(Math.ceil((0.72 + 0.72 + 0.26 + 0.66) * 10));
    expect(advanceWidth({ A: 0.5 }, 'AA', 10, 2)).toBe(12);
  });

  it('once the card has started, with no gift bag and the shortest purse and Moonstones, the season chip shows from 417 pt (the roomy bar, font scale 1, "0/5")', () => {
    expect(narrowest(TOP_BAR_ROOMY, 1, 0, 5)).toBe(417);
    const at = bar(417, TOP_BAR_ROOMY, 1, 0, 5);
    // What stands on that bar, left to right, with nothing to spare: the two pills, the season chip in its shortest form, the card's full chip, the menu.
    expect(at.chip.form).toBe('count');
    expect(at.loyalty.form).toBe('full');
    expect([at.purse.w, at.stones.w, at.chip.w, at.loyalty.w, at.button]).toEqual([115, 92, 57, 75, 38]);
    expect(BAR_GUTTER + at.purse.w + TOP_GAP + at.stones.w + TOP_GAP + at.chip.w + TOP_GAP + at.loyalty.w + TOP_GAP + at.button + BAR_GUTTER).toBe(417);
    expect(bar(416, TOP_BAR_ROOMY, 1, 0, 5).chip.form).toBe('none');
    // The chip's width is its count's, so the width moves by a point or two with the figures: 414 to 418 pt over every count of the game.
    const all = counts.map(([filled, lines]) => narrowest(TOP_BAR_ROOMY, 1, filled, lines));
    expect([Math.min(...all), Math.max(...all)]).toEqual([414, 418]);
    expect(narrowest(TOP_BAR_ROOMY, 1, 1, 5)).toBe(414);
    expect(narrowest(TOP_BAR_ROOMY, 1, 0, 6)).toBe(418);
  });

  it('a tall 412 pt phone (the roomy bar) never shows the season chip once the card has started; a short one (412 x 732: the compact bar) does; before the card starts both do', () => {
    for (const [filled, lines] of counts) {
      expect(bar(412, TOP_BAR_ROOMY, 1, filled, lines).chip.form, `${filled}/${lines}`).toBe('none');
      expect(bar(412, TOP_BAR, 1, filled, lines).chip.form, `${filled}/${lines}`).toBe('count');
      for (const h of TOPS) {
        // Before the card starts the same bar has the chip, and it keeps the card's chip in its full form after.
        expect(bar(412, h, 1, filled, lines, { card: false }).chip.form, `${filled}/${lines}`).not.toBe('none');
        expect(bar(412, h, 1, filled, lines).loyalty.form).toBe('full');
      }
    }
    // The compact bar's own widths over every count of the game, and the bar with no card's chip on it.
    const compact = counts.map(([filled, lines]) => narrowest(TOP_BAR, 1, filled, lines));
    expect([Math.min(...compact), Math.max(...compact)]).toEqual([392, 396]);
    expect(narrowest(TOP_BAR_ROOMY, 1, 0, 5, { card: false })).toBe(336);
  });

  it('the width grows with the font scale, with the figures and with the gift bag', () => {
    // Font scales 0.85, 1.15 and 1.3 on the roomy bar.
    expect([0.85, 1, 1.15, 1.3].map((fs) => narrowest(TOP_BAR_ROOMY, fs, 0, 5))).toEqual([395, 417, 438, 459]);
    // The compact bar (a short phone) is 22 pt narrower in its buttons and pills.
    expect([0.85, 1, 1.15, 1.3].map((fs) => narrowest(TOP_BAR, fs, 0, 5))).toEqual([373, 395, 416, 434]);
    // A five-character purse and three-digit Moonstones; the gift bag.
    expect(narrowest(TOP_BAR_ROOMY, 1, 0, 5, { purse: '0.00K', stones: '000' })).toBe(432);
    expect(narrowest(TOP_BAR_ROOMY, 1, 0, 5, { bag: true })).toBe(461);
    // Wherever it shows it stands between the pills and the card's full chip, never over either.
    for (const w of [417, 420, 428, 430, 440, 480, 600])
      for (const [filled, lines] of counts) {
        const m = bar(w, TOP_BAR_ROOMY, 1, filled, lines);
        if (m.chip.form === 'none') continue;
        expect(m.loyalty.form).toBe('full');
        expect(m.stones.x + m.stones.w + TOP_GAP).toBeLessThanOrEqual(m.chip.x);
        expect(m.chip.x + m.chip.w + TOP_GAP).toBe(m.loyalty.x);
        expect(real(m.chip.text, m.chip.font) + m.chip.icon).toBeLessThanOrEqual(m.chip.w);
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
    // The words' own width with the goal line's margin (3 %) and two points, no more.
    expect(m.wordsW).toBeLessThanOrEqual(Math.ceil(textWidth(S.hud.goalShutter, m.font, true) * 1.03) + 2);
    expect(m.w).toBeLessThan(375 - 2 * BAR_GUTTER);
  });
});

/**
 * The goal is read whole (the lead's ruling S8 on the review of round two; before it, "Noodles gear
 * level 16" stood as "Noodles gear le…" beside its price and estimate at 390 x 844 and font scale
 * 1.3). Every goal below is made from the shipped game's own names and limits with the screens' own
 * words, as GoalLine.tsx `goalWords` makes them.
 */
describe('the goal line holds every goal the content can produce', () => {
  const k = night.merge;
  /** The widest price the rules print (three figures and a suffix) and the widest estimate. */
  const PRICE = '88.8M';
  const EST = S.hud.about(59, 'min');
  const goals: { kind: string; words: string; priced: boolean }[] = [];
  for (const ch of k.chains) {
    goals.push({ kind: 'gear', words: S.hud.goalGear(ch.name, k.costs.gearMaxLevel), priced: true });
    // The Festival's gear level (M31): the level that begins a base tier, named with the good that then drops.
    for (let b = 1; b < k.gear.maxBase; b++) goals.push({ kind: 'festivalGear', words: S.hud.goalFestivalGear(ch.name, k.gear.step * b + 1, ch.tiers[b]), priced: true });
    goals.push({ kind: 'stall', words: S.hud.goalStall(ch.name, k.costs.stallMaxLevel), priced: true });
    goals.push({ kind: 'minderHire', words: S.hud.goalHire(ch.minder.name), priced: true });
    goals.push({ kind: 'minderLevel', words: S.hud.goalMinderLevel(ch.minder.name, k.costs.minderMaxLevel), priced: true });
    goals.push({ kind: 'openStall', words: S.hud.goalOpenStall(ch.name), priced: true });
    for (const tier of ch.tiers) {
      goals.push({ kind: 'festival', words: S.hud.goalFestival(tier), priced: false });
      goals.push({ kind: 'basket', words: S.hud.goalBasket(tier), priced: false });
    }
  }
  goals.push({ kind: 'shutter', words: S.hud.goalShutter, priced: true });
  const mostAsked = Math.max(...k.lanterns.map((l) => (l.feat as { count?: number }).count ?? 0));
  goals.push({ kind: 'lantern', words: S.hud.goalLantern(mostAsked - 1, mostAsked), priced: false });
  for (const who of k.tickets.customers) goals.push({ kind: 'fillTicket', words: S.hud.goalTicket(who), priced: false });
  goals.push({ kind: 'fillTicket', words: S.hud.goalDragonTicket, priced: false });
  const longest = (kind: string) => goals.filter((g) => g.kind === kind).sort((a, b) => textWidth(b.words, 12, true) - textWidth(a.words, 12, true))[0].words;

  /** The three phones of the review and the two bar heights they have; the compact bar also at 390 pt and the roomy one from 360 (a tall narrow phone). */
  const LINES: [number, number][] = [
    [360, GOAL_LINE],
    [375, GOAL_LINE],
    [390, GOAL_LINE],
    [360, GOAL_LINE_ROOMY],
    [375, GOAL_LINE_ROOMY],
    [390, GOAL_LINE_ROOMY],
    [430, GOAL_LINE_ROOMY],
  ];

  it('knows the game: 153 goals, the longest of each kind', () => {
    expect(goals.length).toBe(6 * (1 + 3 + 1 + 1 + 1 + 1 + 16) + 1 + 1 + 6 + 1);
    expect(longest('gear')).toBe('Steamer gear level 40');
    expect(longest('festivalGear')).toBe('Steamer gear 21: Glazed Dumplings drop');
    expect(longest('stall')).toBe('Steamer stall level 31');
    expect(longest('minderLevel')).toBe('Old Brindle level 4');
    expect(longest('openStall')).toBe('Open the Steamer stall');
    expect(longest('festival')).toBe('The Festival waits for a Thousand-Thread Board');
    expect(longest('basket')).toBe('The board is full: sell a Thousand-Thread Board in the Basket');
    expect(longest('lantern')).toBe('The next lantern · 1999/2000');
    expect(longest('fillTicket')).toBe("Fill the paper dragon's ticket");
  });

  for (const [w, h] of LINES)
    for (const fs of [0.85, 1, 1.15, 1.3, 2])
      it(`${w} pt wide, ${h} tall, font scale ${fs}: every goal is whole, with its widest price, with and without the estimate`, () => {
        for (const g of goals)
          for (const est of g.priced ? [EST, ''] : [''])
            for (const price of g.priced ? [PRICE] : ['']) {
              const m = goalMetrics(w, h, fs, g.words, price, est, 10);
              expect(m.whole, g.words).toBe(true);
              expect(m.words, g.words).toBe(g.words);
              // Never under the smallest size, never over the size the font scale asks for (the size of a short goal).
              expect(m.font, g.words).toBeGreaterThanOrEqual(GOAL_FONT_MIN);
              expect(m.font, g.words).toBeLessThanOrEqual(goalMetrics(w, h, fs, 'Go', '', '', 10).font);
              // The row adds up inside the pill: its two sides (11 each), the icon and its gap, the three texts, the chevron and its gap.
              expect(22 + m.icon + 4 + m.wordsW + m.priceW + m.estW + 12, g.words).toBeLessThanOrEqual(m.w);
              expect(m.w).toBeLessThanOrEqual(w - 2 * BAR_GUTTER);
              expect(lineOf(m.font)).toBeLessThanOrEqual(m.pillH);
            }
      });

  it('what the review saw cut is whole with its price and its estimate, a little smaller (390 pt, the roomy bar, font scale 1.3)', () => {
    const asked = goalMetrics(390, GOAL_LINE_ROOMY, 1.3, 'Go', '', '', 10).font;
    expect(asked).toBe(15.6);
    const m = goalMetrics(390, GOAL_LINE_ROOMY, 1.3, S.hud.goalGear('Noodles', 16), '1.49M', S.hud.about(1, 'min'), 10);
    expect([m.words, m.whole, m.showEst, m.font]).toEqual(['Noodles gear level 16', true, true, 13]);
    // At font scale 1 the same goal keeps the size asked for.
    const one = goalMetrics(390, GOAL_LINE_ROOMY, 1, S.hud.goalGear('Noodles', 16), '1.49M', S.hud.about(1, 'min'), 10);
    expect([one.whole, one.showEst, one.font]).toEqual([true, true, 12]);
  });

  it('the estimate goes before the line is under 80 % of the size asked for, and comes with a smaller size above that', () => {
    for (const [w, h] of LINES)
      for (const fs of [0.85, 1, 1.15, 1.3, 2]) {
        const asked = goalMetrics(w, h, fs, 'Go', '', '', 10).font;
        for (const g of goals.filter((x) => x.priced)) {
          const m = goalMetrics(w, h, fs, g.words, PRICE, EST, 10);
          const bare = goalMetrics(w, h, fs, g.words, PRICE, '', 10);
          if (m.showEst) {
            expect(m.font, g.words).toBeGreaterThanOrEqual(Math.max(GOAL_FONT_MIN, asked * GOAL_EST_KEEP) - 1e-9);
            expect(m.estW).toBeGreaterThan(0);
          } else {
            // Without it the line is exactly the line of a goal that has no estimate (an affordable one): as large as the words and the price allow.
            expect([m.font, m.estW, m.w], g.words).toEqual([bare.font, 0, bare.w]);
          }
          expect(m.font).toBeLessThanOrEqual(bare.font);
        }
      }
    // A short goal keeps everything at the size asked for; the longest priced one gives the estimate up at 360 pt and stays whole.
    const short = goalMetrics(360, GOAL_LINE, 1, S.hud.goalShutter, '192', EST, 10);
    expect([short.showEst, short.font]).toEqual([true, 12]);
    const long = goalMetrics(360, GOAL_LINE, 1, longest('festivalGear'), PRICE, EST, 10);
    expect([long.whole, long.showEst, long.font]).toEqual([true, false, 10.5]);
  });

  it('the longest goal there is (61 letters) is whole at 9 pt and more from 360 pt; narrower, it ends after a whole word, never inside one', () => {
    const words = longest('basket');
    expect(words.length).toBe(61);
    for (const fs of [0.85, 1, 1.3, 2]) {
      expect(goalMetrics(360, GOAL_LINE, fs, words, '', '', 10).font).toBe(9);
      expect(goalMetrics(390, GOAL_LINE_ROOMY, fs, words, '', '', 10).font).toBeGreaterThanOrEqual(9.5);
      const m = goalMetrics(320, GOAL_LINE, fs, words, '', '', 10);
      expect([m.whole, m.font, m.words]).toEqual([false, GOAL_FONT_MIN, 'The board is full: sell a Thousand-Thread Board in…']);
      expect(m.wordsW + 22 + m.icon + 4 + 12).toBeLessThanOrEqual(m.w);
    }
    // Whatever the words and the room, a cut form is whole words of the goal and an ellipsis.
    for (const g of goals)
      for (const w of [200, 240, 280, 320]) {
        const m = goalMetrics(w, GOAL_LINE, 1.3, g.words, g.priced ? PRICE : '', g.priced ? EST : '', 10);
        if (m.whole) continue;
        expect(m.font).toBe(GOAL_FONT_MIN);
        expect(m.showEst).toBe(false);
        expect(m.words.endsWith('…'), m.words).toBe(true);
        const kept = m.words.slice(0, -1);
        expect(g.words.startsWith(kept), m.words).toBe(true);
        // What follows the kept part in the goal is a space, or a mark and then a space: the cut is between words.
        expect(/^[:;,.]? /.test(g.words.slice(kept.length)), m.words).toBe(true);
        expect(/[:;,.· ]$/.test(kept), m.words).toBe(false);
      }
  });

  it('cutAtWord ends after a whole word, without the mark that stood there', () => {
    const chars = (t: string) => t.length;
    expect(cutAtWord('The board is full: sell a Pepper Skewer in the Basket', 30, chars)).toBe('The board is full: sell a…');
    expect(cutAtWord('The board is full: sell a Pepper Skewer in the Basket', 20, chars)).toBe('The board is full…');
    expect(cutAtWord('The next lantern · 3/25', 22, chars)).toBe('The next lantern…');
    expect(cutAtWord('The next lantern · 3/25', 12, chars)).toBe('The next…');
    // Not even two words fit: the first alone. One word cannot be ended between words: it is left as it is.
    expect(cutAtWord('Steamer gear level 40', 3, chars)).toBe('Steamer…');
    expect(cutAtWord('Steamer', 3, chars)).toBe('Steamer');
    expect(cutAtWord('', 3, chars)).toBe('');
  });

  it('the widths it measures with are not short of the web preview\'s face (measured there, in em: words at weight 800, prices at 900, estimates at 600)', () => {
    // Wide enough for each text to stand at the size asked for (12 pt).
    const at = (words: string, price: string, est: string) => goalMetrics(2000, GOAL_LINE_ROOMY, 1, words, price, est, 10);
    const WORDS: [string, number][] = [
      ['Open a shutter', 7.25],
      ['Hire Marlo', 5.11],
      ['Hire Nettle', 5.22],
      ['Steamer gear level 40', 10.82],
      ['Open the Steamer stall', 11.22],
      ['Steamer gear 31: Dumpling Bundles drop', 20.06],
      ["Fill the paper dragon's ticket", 14.05],
      ['The Festival waits for a Thousand-Thread Board', 23.65],
      ['The board is full: sell a Thousand-Thread Board in the Basket', 29.9],
    ];
    for (const [words, em] of WORDS) {
      const m = at(words, '', '');
      expect(m.font).toBe(12);
      expect(m.wordsW, words).toBeGreaterThanOrEqual(em * 12);
    }
    const PRICES: [string, number][] = [
      ['20', 1.36],
      ['192', 1.77],
      ['444K', 2.87],
      ['996K', 2.78],
      ['888M', 2.99],
      ['1.49M', 3.16],
      ['3.84M', 3.33],
      ['6.55M', 3.31],
      ['99.9K', 3.11],
    ];
    for (const [price, em] of PRICES) {
      const m = at('Go', price, '');
      // The price's box holds its gap (7), the coin (0.8 of the icon), the coin's gap (2) and the figure.
      expect(m.priceW - 9 - Math.round(m.icon * 0.8), price).toBeGreaterThanOrEqual(em * 12);
    }
    const ESTS: [string, number][] = [
      [S.hud.about(20, 's'), 5.11],
      [S.hud.about(40, 's'), 5.15],
      [S.hud.about(1, 'min'), 5.47],
      [S.hud.about(59, 'min'), 6.32],
      [S.hud.about(12, 'h'), 4.93],
      [S.hud.about(888, 'h'), 5.81],
    ];
    // The estimate stands after " · " (0.83 em there).
    for (const [est, em] of ESTS) expect(at('Go', '20', est).estW, est).toBeGreaterThanOrEqual((em + 0.83) * 12);
    // A cut form's ellipsis is a full em and more in a heavy face (1.06 of the 25.52 em below).
    const cut = goalMetrics(320, GOAL_LINE, 1, 'The board is full: sell a Thousand-Thread Board in the Basket', '', '', 10);
    expect(cut.words).toBe('The board is full: sell a Thousand-Thread Board in…');
    expect(cut.wordsW).toBeGreaterThanOrEqual(25.52 * GOAL_FONT_MIN);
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

describe("the kit's fit (`fitSize`: pop/PopText.tsx fits every label with it)", () => {
  it('a text that has room keeps its size; one that has not shrinks in half points until it has', () => {
    expect(fitSize(100, 100, 16.5)).toBe(16.5);
    expect(fitSize(60, 100, 16.5)).toBe(16.5);
    // 200 pt wide at 16 pt in a room of 100: half the size.
    expect(fitSize(200, 100, 16)).toBe(8);
    // Rounded down to the half point, so the fitted text is never wider than its room.
    expect(fitSize(120, 100, 16.5)).toBe(13.5);
    for (let w = 98; w <= 190; w += 3) {
      const size = fitSize(w, 97, 16.5);
      expect((size * 2) % 1).toBe(0);
      expect(size).toBeLessThan(16.5);
      expect((w * size) / 16.5).toBeLessThanOrEqual(97);
      // And the next half point up would not fit.
      expect((w * (size + 0.5)) / 16.5).toBeGreaterThan(97);
    }
  });

  it('never under its floor (8 pt unless told): there a text may still be too wide, and that is the caller\'s room to give', () => {
    expect(fitSize(400, 100, 16)).toBe(8);
    expect((400 * fitSize(400, 100, 16)) / 16).toBeGreaterThan(100);
    expect(fitSize(400, 100, 16, 10)).toBe(10);
    expect(fitSize(400, 100, 16, 4)).toBe(4);
    // Nothing to fit: the size asked for.
    expect(fitSize(0, 100, 16)).toBe(16);
    expect(fitSize(0, 0, 16)).toBe(16);
  });
});

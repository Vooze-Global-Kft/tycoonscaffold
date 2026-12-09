/**
 * The sheets' sums (./metrics.ts) and what they are for: the words of the stall's and the ticket's
 * ad buttons, and every sheet's title, are read whole (the lead's ruling S9 on the review of round
 * two; docs/design/market-round2.md 5.8), from 320 to 430 pt wide and at font scale 0.85 to 2.
 *
 * - The label is in the game's own face, whose advances the build reads from the font file: its
 *   width is known to the point, on a phone as in the web preview, so the kit's fit is checked
 *   exactly.
 * - The second line is in the phone's own face, which a test cannot read: it is counted with the
 *   bars' guess (hud/barMetrics.ts `textWidth`) made a fifth wider, and the guess itself is pinned
 *   against what the web preview's face measured.
 */
import { describe, expect, it } from 'vitest';
import night from '../../../../games/night-market/game.json';
import games from '../../../../scripts/lib/games.js';
import { advanceWidth, barScale, fitSize, textWidth } from '../hud/barMetrics';
import { SUB_LINES, buttonFont, labelRoom, subFont, subRoom, wrapLines } from '../pop/buttonMetrics';
import { EDGE } from '../pop/tokens';
import { S } from '../strings';
import { AD_GAP, AD_STONES_W, CARD_GAP, CARD_PAD, COMPACT_UNDER, HEADER_GAP, HEADER_PAD, HEAD_CLOSE, HEAD_ICON, PANEL_EDGE, SHEET_PAD, adButtonWidth, cardBodyWidth, cardInnerWidth, sheetContentWidth, sheetType, titleRoom } from './metrics';
import { cooldownParts } from './views';

const WIDTHS = [320, 360, 375, 390, 430];
/** The widths the lead's pictures are taken at, and wider. */
const FROM_360 = WIDTHS.filter((w) => w >= 360);
const SCALES = [0.85, 1, 1.15, 1.3, 2];
/** The kit's smallest fitted size (pop/PopText.tsx `fitDisplay`). */
const FLOOR = 8;
/** The picture beside the gear's sentences in the stall's sheet (StallSheet.tsx `iconSize`). */
const GEAR_ICON = 52;

// The display face's own advances, as the build reads them into src/generated/activeGame.ts.
const font = games.displayFontMetrics('night-market', games.readGameJson('night-market'));
const display = (text: string, size: number) => advanceWidth(font?.advances, text, size);
/** A second line's width in the phone's face: the bars' guess for a heavy weight, and a fifth more. */
const WIDE = 1.2;
const wide = (size: number) => (text: string) => textWidth(text, size, true) * WIDE;
const guess = (size: number) => (text: string) => textWidth(text, size, true);

const ads = night.merge.ads;
/** A wait as the sheets print it (./views.ts `cooldownParts`: whole minutes from a minute up, else seconds). */
const wait = (seconds: number) => {
  const p = cooldownParts(seconds);
  return p.unit === 'min' ? S.sheets.minutes(p.n) : S.sheets.seconds(p.n);
};
/** The waits a cooldown of `seconds` passes through: all of it, its last minute, its last seconds. */
const waits = (seconds: number) => [seconds, 60, 59].map(wait);
/** Every second line the stall's ad button can show. */
const STALL_SUBS = [S.sheets.gearRushWhat(ads.gearRushGoods), S.sheets.adNotLoaded, ...waits(ads.gearRushCooldown).map((t) => S.sheets.adReadyAfter(t))];
/** Every second line the ticket's ad button can show. */
const TICKET_SUBS = [S.sheets.fillLineWhat, S.sheets.adNotLoaded, ...waits(ads.fillLineCooldown).map((t) => S.sheets.adReadyAfter(t))];
/** The two labels of each: with the video, and without it once "Watch ad" buttons give at once. */
const STALL_LABELS: [string, boolean][] = [
  [S.sheets.gearRush, true],
  [S.sheets.adGearRush, false],
];
const TICKET_LABELS: [string, boolean][] = [
  [S.sheets.fillLine, true],
  [S.sheets.adFillLine, false],
];

/** The stall's ad button: under the gear's picture and sentences, the card's whole width, beside its price in Moonstones. */
const stallButton = (w: number) => adButtonWidth(cardInnerWidth(w), true);
/** Where it stood until the review: in the column beside the picture. */
const stallButtonBefore = (w: number) => adButtonWidth(cardBodyWidth(w, GEAR_ICON), true);
/** The ticket's ad button: the sheet's whole width, beside its price in Moonstones. */
const ticketButton = (w: number) => adButtonWidth(sheetContentWidth(w), true);

/** The size the kit's fit gives a label on a middle button `button` pt wide, and the label's width at it. */
function fitted(label: string, button: number, k: number, icon: boolean) {
  const asked = buttonFont('md', k);
  const room = labelRoom(button, 'md', k, icon);
  const size = fitSize(display(label, asked), room, asked, FLOOR);
  return { asked, room, size, width: display(label, size), whole: display(label, size) <= room };
}

describe("the sheets' sums", () => {
  it('a 360 pt phone: the content, a card, the column beside a picture, the title', () => {
    expect(PANEL_EDGE).toBe(EDGE + 0.5);
    expect(sheetContentWidth(360)).toBe(360 - 2 * PANEL_EDGE - 2 * SHEET_PAD);
    expect([sheetContentWidth(360), cardInnerWidth(360), cardBodyWidth(360, GEAR_ICON)]).toEqual([331, 307, 245]);
    expect(cardInnerWidth(360)).toBe(331 - 2 * (EDGE + CARD_PAD));
    expect(cardBodyWidth(360, GEAR_ICON)).toBe(307 - GEAR_ICON - CARD_GAP);
    // The title: the header less its sides, its picture, the close button, their gaps, and the outline's 5 pt.
    expect(titleRoom(360, true)).toBe(360 - 2 * PANEL_EDGE - 2 * HEADER_PAD - HEAD_ICON - HEADER_GAP - HEADER_GAP - HEAD_CLOSE - 5);
    expect([titleRoom(360, true), titleRoom(360, false)]).toEqual([220, 276]);
    expect(titleRoom(60, true)).toBe(40);
  });

  it('an ad button takes the row, or what its price in Moonstones leaves', () => {
    expect(adButtonWidth(331, false)).toBe(331);
    expect(adButtonWidth(331, true)).toBe(331 - AD_GAP - AD_STONES_W);
    expect([AD_GAP, AD_STONES_W]).toEqual([8, 92]);
    // Measured in the preview at 360 pt (device scale 1, where the sheet's 2.5 pt edge is drawn 2 pt wide): 208 and 232 pt.
    expect([stallButton(360), ticketButton(360)]).toEqual([207, 231]);
    expect([stallButton(375), ticketButton(375)]).toEqual([222, 246]);
    expect([stallButton(390), ticketButton(390)]).toEqual([237, 261]);
    // The sums are never over what the phone gives.
    expect(stallButton(360)).toBeLessThanOrEqual(208);
    expect(ticketButton(360)).toBeLessThanOrEqual(232);
  });

  it("the sheets' text sizes are half points, a little smaller on a short screen", () => {
    expect(COMPACT_UNDER).toBe(740);
    expect(sheetType(1, false)).toEqual({ title: 18, body: 14, small: 12, tiny: 11, big: 17 });
    expect(sheetType(1, true)).toEqual({ title: 17, body: 13.5, small: 11.5, tiny: 10.5, big: 16 });
    expect(sheetType(1.3, true).title).toBe(22);
    expect(sheetType(1.3, false).title).toBe(23.5);
    for (const k of [0.85, 1, 1.15, 1.3, 1.35]) for (const compact of [true, false]) for (const n of Object.values(sheetType(k, compact))) expect((n * 2) % 1).toBe(0);
  });
});

describe("the ad buttons' labels are read whole (S9)", () => {
  it('the labels and the font the sums are done with', () => {
    expect([S.sheets.gearRush, S.sheets.adGearRush, S.sheets.fillLine, S.sheets.adFillLine]).toEqual(['Watch ad: gear rush', 'Gear rush', 'Watch ad: fill one line', 'Fill one line']);
    expect(font?.advances.W).toBeGreaterThan(0.5);
    expect(display(S.sheets.gearRush, 8)).toBeCloseTo(90, 0);
  });

  it('where it stood, beside the picture, the stall\'s label was cut at the smallest size on a 360 pt phone', () => {
    expect(stallButtonBefore(360)).toBe(145);
    for (const fs of [1, 1.3]) {
      const f = fitted(S.sheets.gearRush, stallButtonBefore(360), barScale(fs), true);
      expect(f.room).toBeLessThan(80);
      expect(f.size).toBe(FLOOR);
      expect(f.width).toBeGreaterThan(f.room + 10);
      expect(f.whole).toBe(false);
    }
    // And its second line needed a third line there, when two were all it had.
    expect(wrapLines(STALL_SUBS[0], subRoom(stallButtonBefore(360), 'md'), guess(subFont(1)))).toBe(3);
  });

  for (const [name, button, labels] of [
    ['the stall', stallButton, STALL_LABELS],
    ['the ticket', ticketButton, TICKET_LABELS],
  ] as const)
    it(`${name}'s ad button: every label whole at every width and font scale, and not small from 360 pt up`, () => {
      for (const w of WIDTHS)
        for (const fs of SCALES)
          for (const [label, icon] of labels) {
            const f = fitted(label, button(w), barScale(fs), icon);
            expect(f.whole, `${label} at ${w} pt, font scale ${fs}: ${f.width} in ${f.room}`).toBe(true);
            expect(f.size).toBeGreaterThanOrEqual(FLOOR);
            expect(f.size).toBeLessThanOrEqual(f.asked);
            // From 360 pt up the label is 12 pt and more (it was the 8 pt of the kit's floor, and cut).
            if (w >= 360) expect(f.size, `${label} at ${w} pt, font scale ${fs}`).toBeGreaterThanOrEqual(12);
          }
    });

  it('the sizes the pictures show (360, 375 and 390 pt, font scale 1 and 1.3)', () => {
    const sizes = (label: string, button: (w: number) => number, fs: number) => [360, 375, 390].map((w) => fitted(label, button(w), barScale(fs), true).size);
    // Measured in the preview: 12.5, 14, 15 and 12, 13.5, 15 pt (the stall's); 13.5, 15, 16 at both font scales (the ticket's).
    // The preview's buttons are a point wider than these sums (see above), which is where its 14 for 13.5 comes from.
    expect(sizes(S.sheets.gearRush, stallButton, 1)).toEqual([12.5, 13.5, 15]);
    expect(sizes(S.sheets.gearRush, stallButton, 1.3)).toEqual([12, 13.5, 15]);
    expect(sizes(S.sheets.fillLine, ticketButton, 1)).toEqual([13.5, 15, 16]);
    expect(sizes(S.sheets.fillLine, ticketButton, 1.3)).toEqual([13.5, 14.5, 16]);
  });
});

describe("the ad buttons' second lines are read whole (S9)", () => {
  it('the second lines', () => {
    expect(STALL_SUBS).toEqual(['Each open gear drops up to 6 goods now', 'Ad not ready', 'ready after 15 min of play', 'ready after 1 min of play', 'ready after 59 s of play']);
    expect(TICKET_SUBS).toEqual(['Fills the cheapest open line; the last line is yours to bring.', 'Ad not ready', 'ready after 5 min of play', 'ready after 1 min of play', 'ready after 59 s of play']);
  });

  it('the width they are counted with is not short of the preview\'s face (measured there at weight 800, in em)', () => {
    const measured: [string, number][] = [
      ['Each open gear drops up to 6 goods now', 19.91],
      ['Fills the cheapest open line; the last line is yours to bring.', 28.23],
      ['Ad not ready', 6.31],
      ['ready after 15 min of play', 12.38],
      ['ready after 59 s of play', 11.33],
      ['The customer steps away; filled lines return to the board.', 28.18],
      ['No room on the board for 12 goods', 16.83],
      ['ready again in 5 min', 9.88],
    ];
    for (const [text, em] of measured) {
      const g = textWidth(text, 100, true) / 100;
      // The guess is within 2 % under and 4 % over the preview's face; the fifth added on top is for a phone's own face.
      expect(g, text).toBeGreaterThanOrEqual(em * 0.98);
      expect(g, text).toBeLessThanOrEqual(em * 1.04);
      expect(wide(100)(text) / 100, text).toBeGreaterThanOrEqual(em * 1.17);
    }
  });

  for (const [name, button, subs] of [
    ['the stall', stallButton, STALL_SUBS],
    ['the ticket', ticketButton, TICKET_SUBS],
  ] as const)
    it(`${name}'s ad button: three lines at most from 360 pt up, counted a fifth wide; never more than the kit gives`, () => {
      expect(SUB_LINES).toBe(4);
      for (const w of WIDTHS)
        for (const fs of SCALES)
          for (const sub of subs) {
            const size = subFont(barScale(fs));
            const lines = wrapLines(sub, subRoom(button(w), 'md'), wide(size));
            expect(lines, `${sub} at ${w} pt, font scale ${fs}`).toBeLessThanOrEqual(SUB_LINES);
            if (w >= 360) expect(lines, `${sub} at ${w} pt, font scale ${fs}`).toBeLessThanOrEqual(SUB_LINES - 1);
          }
    });

  it('the lines the pictures show (360, 375 and 390 pt)', () => {
    const lines = (sub: string, button: (w: number) => number, fs: number) => [360, 375, 390].map((w) => wrapLines(sub, subRoom(button(w), 'md'), guess(subFont(barScale(fs)))));
    expect(lines(STALL_SUBS[0], stallButton, 1)).toEqual([2, 2, 2]);
    expect(lines(STALL_SUBS[0], stallButton, 1.3)).toEqual([2, 2, 2]);
    expect(lines(TICKET_SUBS[0], ticketButton, 1)).toEqual([2, 2, 2]);
    // The one that needs its third line: the ticket's at 360 pt and font scale 1.3 (it was cut after two).
    expect(lines(TICKET_SUBS[0], ticketButton, 1.3)).toEqual([3, 2, 2]);
  });

  it('"Not tonight", the sheet\'s whole width: two lines at most from 360 pt up, counted a fifth wide', () => {
    const subs = [S.sheets.notTonightWhat, S.sheets.noRoom(12), S.sheets.noRoom(1), ...waits(600).map((t) => S.sheets.readyIn(t))];
    for (const w of FROM_360) for (const fs of SCALES) for (const sub of subs) expect(wrapLines(sub, subRoom(sheetContentWidth(w), 'md'), wide(subFont(barScale(fs)))), `${sub} at ${w} pt, font scale ${fs}`).toBeLessThanOrEqual(2);
  });
});

describe("every sheet's title is read whole (S9)", () => {
  /** Every title a sheet of this game can carry, and whether a picture stands beside it. */
  const TITLES: [string, boolean][] = [
    ...night.merge.chains.map((c): [string, boolean] => [S.sheets.stallTitle(c.name), true]),
    ...night.merge.tickets.customers.map((who): [string, boolean] => [S.sheets.ticketTitle(who), true]),
    [S.sheets.dragonTitle, true],
    [S.sheets.shutterTitle, true],
    [S.sheets.giftTitle, true],
    [S.shop.welcomeTitle, true],
    [S.hints.away.title, true],
    [S.spokes.oddsTitle, true],
    ...night.merge.seasons.table.map((s): [string, boolean] => [S.spokes.confirmTitle(s.name), true]),
    [S.sheets.settingsTitle, false],
    [S.paid.listTitle, false],
  ];
  /** The profiles a width is drawn in: a short screen (under 740 pt high) has the smaller text. */
  const compactAt = (w: number) => (w >= 390 ? [false] : [true, false]);

  it('the titles', () => {
    expect(TITLES.length).toBe(6 + 6 + 6 + 16 + 2);
    expect(TITLES.map((t) => t[0])).toContain("The hedgehog's ticket");
    expect(TITLES.map((t) => t[0])).toContain("The paper dragon's ticket");
    expect(TITLES.map((t) => t[0])).toContain('Close Summer Fireflies?');
  });

  it('fitted to the room this phone\'s header has, every title is whole, and 12 pt or more from 360 pt up', () => {
    for (const w of WIDTHS)
      for (const fs of SCALES)
        for (const compact of compactAt(w))
          for (const [title, icon] of TITLES) {
            const asked = sheetType(barScale(fs), compact).title;
            const room = titleRoom(w, icon);
            const size = fitSize(display(title, asked), room, asked, FLOOR);
            expect(display(title, size), `${title} at ${w} pt, font scale ${fs}`).toBeLessThanOrEqual(room);
            expect(size).toBeGreaterThanOrEqual(w >= 360 ? 12 : FLOOR + 2);
          }
  });

  it('it was fitted to 280 pt whatever the phone: wider than a 360 pt header, so a long title at a large font scale was cut', () => {
    const asked = sheetType(1.3, true).title;
    const title = S.sheets.ticketTitle('badger');
    // The header's real room on a 360 pt phone is the sum above and the outline's few points: far under 280.
    expect(titleRoom(360, true) + 5).toBeLessThan(280);
    const before = fitSize(display(title, asked), 280, asked, FLOOR);
    expect(before).toBe(asked);
    expect(display(title, before)).toBeGreaterThan(titleRoom(360, true) + 5);
    // Now: a size at which it is whole (measured in the preview: 19 pt for the hedgehog's at 375 pt, the room 238 pt of box).
    const now = fitSize(display(title, asked), titleRoom(360, true), asked, FLOOR);
    expect(now).toBeLessThan(asked);
    expect(display(title, now)).toBeLessThanOrEqual(titleRoom(360, true));
    const dragon = fitSize(display(S.sheets.dragonTitle, asked), titleRoom(360, true), asked, FLOOR);
    expect(dragon).toBe(15);
  });
});

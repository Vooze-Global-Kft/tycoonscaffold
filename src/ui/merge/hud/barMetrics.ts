/**
 * The bars' metrics (spec 4.1 "Text" with Decision M56, AGENTS.md fixed-height rule): every font and
 * box in the top bar, the goal line and the bottom row is sized by hand from the font scale (the
 * text itself has allowFontScaling={false}) inside the bar's own height (mergeLayout's: 40 / 20 / 48
 * on a compact phone, 46 / 26 / 58 on a roomy one), in rows whose heights add up, with no negative
 * margins; the purse and the Moonstone count (RollingNumbers) get a box height, never a lineHeight.
 *
 * Widths are measured before anything is drawn: figures and labels in the display face with the
 * font's own advances (`Measure`, passed in: PopText.tsx `displayWidth`), running text with the
 * generous per-glyph estimate `textWidth`, so a computed width never clips. What gives way when the
 * bar is narrow, in this order: the season chip shortens to its count ("2/5"), then hides; then the
 * Loyalty Card's chip shortens to its picture, then hides; the purse never does
 * (docs/design/market-round2.md 5.1: room goes to the pills, the menu, the gift bag, the card's
 * chip, and the season chip takes what is left).
 *
 * Pure: no React, no react-native. Owned by the bars package (BARS, 7a). Tested in barMetrics.test.ts.
 */

const clamp = (lo: number, hi: number, x: number) => Math.min(hi, Math.max(lo, x));

/** The font scale the bars honour: the phone's setting, clamped to 0.85 to 1.35 (1.3 is the checked size). */
export function barScale(fontScale: number): number {
  return clamp(0.85, 1.35, Number.isFinite(fontScale) && fontScale > 0 ? fontScale : 1);
}

/** A line's height for a font, in pt (the system face's line is about 1.2 em; a little room above it). */
export const LINE_EM = 1.25;
export const lineOf = (font: number) => Math.ceil(font * LINE_EM);

/**
 * The width of `text` at `font` pt in the system face, generously: digits 0.6 em, capitals 0.7,
 * lower case 0.55 (0.3 for i, l, t, f, j, r), spaces 0.3, narrow punctuation 0.32, anything else
 * (×, ·, →, …) 0.7. Bold text adds 6 %. An estimate made never to be short of the real width.
 */
export function textWidth(text: string, font: number, bold = false): number {
  let em = 0;
  for (const ch of text) {
    if (/[0-9]/.test(ch)) em += 0.6;
    else if (/[A-Z]/.test(ch)) em += ch === 'M' || ch === 'W' ? 0.85 : ch === 'I' ? 0.32 : 0.7;
    else if (/[iltfjr]/.test(ch)) em += 0.32;
    else if (/[mw]/.test(ch)) em += 0.85;
    else if (/[a-z]/.test(ch)) em += 0.56;
    else if (ch === ' ') em += 0.3;
    else if (/[.,:;'!|]/.test(ch)) em += 0.32;
    else if (/[-/()%]/.test(ch)) em += 0.42;
    else em += 0.7;
  }
  return Math.ceil(em * font * (bold ? 1.06 : 1));
}

/** The width of `text` at `font` pt in the display face. */
export type Measure = (text: string, font: number) => number;
/** A display-face width when no font metrics are at hand (tests, a game without the font): generous. */
export const guessDisplay: Measure = (text, font) => Math.ceil(textWidth(text, font, true) * 1.16);

// ----------------------------------------------------------------------------- the top bar

/** Side gutter of the bars. */
export const BAR_GUTTER = 8;
export const TOP_GAP = 6;
/** The line of the display face in a bar, as a share of the font (a box this tall holds any figure). */
export const DISPLAY_BOX = 1.2;

/** One currency pill: an icon standing over its left end, the figure in a well, a plus at its right end. */
export interface PillMetrics {
  x: number;
  w: number;
  /** The icon (a square of `icon` pt, centred on the bar's height) starts at `x`. */
  icon: number;
  /** The well behind the figure and the plus: its left edge under the icon's middle. */
  wellX: number;
  wellW: number;
  /** The figure's box. */
  textX: number;
  textW: number;
  font: number;
  box: number;
  /** The plus button (a square), inside the well's right end. */
  plusX: number;
  plus: number;
}

export interface TopBarMetrics {
  scale: number;
  h: number;
  /** A pill's well: its height and top inside the bar. */
  pillH: number;
  pillTop: number;
  purse: PillMetrics;
  stones: PillMetrics;
  /**
   * The season chip: a small lantern and the Festival's count; `form` says what fits. 'named': the
   * season's name in a small row (`name`, `nameFont`, `nameH`) over the count; 'full' and 'count':
   * one row; 'none': hidden.
   */
  chip: { x: number; w: number; form: 'named' | 'full' | 'count' | 'none'; text: string; font: number; icon: number; name: string; nameFont: number; nameH: number };
  /** Square buttons from the right: the menu, then the gift bag (only while boxes wait, M35). */
  button: number;
  menuX: number;
  bagX: number | null;
  badgeFont: number;
  /**
   * The Loyalty Card's chip, left of the gift bag and the menu (market-round2.md 5.1): 'full' is its
   * picture and its count ("34/60", in a box `textW` wide), 'short' its picture alone, 'none'
   * absent (and always while the card has not started). Its two widths come from the font scale,
   * never from the count.
   */
  loyalty: { x: number; w: number; form: 'full' | 'short' | 'none'; font: number; icon: number; textW: number };
}

/** The Loyalty Card's chip in its short form: its picture alone (its hit area is 44 pt by slop). */
export const CARD_CHIP_SHORT = 32;
/** The widest count the card's chip shows: its full form is sized for this, whatever it shows. */
export const CARD_CHIP_SHAPE = '00/00';
/** How far the two figures of the pills may shrink under the size the font scale asks for, to keep the card's short chip on the bar. */
export const CARD_CHIP_GIVE = 1.5;
/** The card chip's badge (rewards that wait): how far it hangs out past the chip's right end and over its top, in points. */
export const CARD_BADGE_OUT = 5;
/** Between the count's box and the chip's right end: the chip's padding and edge there. */
export const CARD_CHIP_END = 4.5;

/**
 * The width of the kit's Badge (pop/PopPanel.tsx) wearing `text` at `size`: round for one glyph,
 * wider for two ("9+", "12"): its text at 0.62 of the size with a 1 pt outline, 3 pt of padding
 * and a 1.5 pt edge each side.
 */
export function badgeWidth(text: string, size: number, measure: Measure = guessDisplay): number {
  return Math.max(size, measure(text, Math.round(size * 0.62)) + 2 + 6 + 3);
}

/**
 * How much of the right end of the count's box the card chip's badge stands over: the count is
 * fitted to the box less this and keeps to its left, so a badge never lies on a figure (a wide
 * badge, ten rewards and more, gives the count less room). The badge's rounded lower corner clears
 * the last figure's top by about a point and a half.
 */
export function cardBadgeRoom(badgeW: number): number {
  return Math.max(0, Math.ceil(badgeW - CARD_BADGE_OUT - CARD_CHIP_END - 1.5));
}

function pill(x: number, h: number, pillH: number, text: string, minGlyphs: number, font: number, measure: Measure): PillMetrics {
  const icon = Math.min(h - 6, pillH + 4);
  const plus = pillH - 10;
  // The figure's room: its own width, never under `minGlyphs` digits, so small changes do not move the bar.
  const textW = Math.max(measure(text, font), measure('0'.repeat(minGlyphs), font)) + 2;
  const wellX = x + Math.round(icon * 0.42);
  const textX = x + icon + 1;
  const plusX = textX + textW + 3;
  const wellW = plusX + plus + 4 - wellX;
  return { x, w: wellX + wellW - x, icon, wellX, wellW, textX, textW, font, box: Math.ceil(font * DISPLAY_BOX), plusX, plus };
}

/**
 * The top bar at width `w` and height `h`: the purse, the Moonstones, the season chip, then (only
 * while boxes wait) the gift bag, then the menu. `purseText` and `stonesText` are what the two
 * figures show now; `chipFull` ("Festival 2/5") and `chipCount` ("2/5") the chip's one-row forms,
 * `chipName` ("Autumn Moon") the season's name for its two-row form. The chip takes the richest
 * form that fits beside the pills: the name over the count, else one row, else the count alone,
 * else nothing (M35: it gives way before anything else does).
 *
 * `card`: the Loyalty Card has started, so its chip stands left of the gift bag and the menu (off by
 * default). It is full when the room between the pills and the buttons holds its full width, else
 * short when it holds 32 pt, else absent; to keep the short chip the pills' two figures may give up
 * to 1.5 pt. The season chip then takes what is left of the room.
 */
export function topBarMetrics(w: number, h: number, fontScale: number, purseText: string, stonesText: string, chipFull: string, chipCount: string, bag: boolean, measure: Measure = guessDisplay, chipName = '', card = false): TopBarMetrics {
  const scale = barScale(fontScale);
  const pillH = h >= 44 ? h - 14 : h - 12;
  const pillTop = Math.floor((h - pillH) / 2);
  // Figures: as large as the scale asks, never taller than the well.
  const font = Math.min(Math.round(16 * scale * 2) / 2, Math.floor(((pillH - 4) / DISPLAY_BOX) * 2) / 2);
  const button = h - 8;
  const menuX = w - BAR_GUTTER - button;
  const bagX = bag ? menuX - TOP_GAP - button : null;
  const right = (bagX ?? menuX) - TOP_GAP;
  let purse = pill(BAR_GUTTER, h, pillH, purseText, 4, font, measure);
  let stones = pill(purse.x + purse.w + TOP_GAP, h, pillH, stonesText, 2, font, measure);
  // A very long purse on a narrow bar: the figures shrink together until both pills fit.
  for (let f = font - 0.5; stones.x + stones.w > right && f >= 9; f -= 0.5) {
    purse = pill(BAR_GUTTER, h, pillH, purseText, 4, f, measure);
    stones = pill(purse.x + purse.w + TOP_GAP, h, pillH, stonesText, 2, f, measure);
  }
  const chipIcon = Math.min(20, pillH - 6);
  const chipFont = Math.min(Math.round(12.5 * scale * 2) / 2, Math.floor(((pillH - 6) / DISPLAY_BOX) * 2) / 2);
  // The Loyalty Card's chip: its picture, 2 pt, its widest count, 10 pt (74 pt at font scale 1); or its picture alone.
  const cardFont = Math.min(Math.round(12 * scale * 2) / 2, Math.floor(((pillH - 6) / DISPLAY_BOX) * 2) / 2);
  const cardTextW = measure(CARD_CHIP_SHAPE, cardFont);
  const cardFull = chipIcon + 2 + cardTextW + 10;
  const between = () => right - (stones.x + stones.w + TOP_GAP);
  if (card && between() < CARD_CHIP_SHORT) {
    // The short chip has no room: the two figures give up to 1.5 pt for it (and nothing when even that does not make the room).
    for (let f = purse.font - 0.5; f >= font - CARD_CHIP_GIVE && f >= 9; f -= 0.5) {
      const p = pill(BAR_GUTTER, h, pillH, purseText, 4, f, measure);
      const st = pill(p.x + p.w + TOP_GAP, h, pillH, stonesText, 2, f, measure);
      if (right - (st.x + st.w + TOP_GAP) >= CARD_CHIP_SHORT) {
        purse = p;
        stones = st;
        break;
      }
    }
  }
  const cardForm: 'full' | 'short' | 'none' = !card ? 'none' : between() >= cardFull ? 'full' : between() >= CARD_CHIP_SHORT ? 'short' : 'none';
  const cardW = cardForm === 'full' ? cardFull : cardForm === 'short' ? CARD_CHIP_SHORT : 0;
  const loyalty = { x: right - cardW, w: cardW, form: cardForm, font: cardFont, icon: chipIcon, textW: cardTextW };
  // The season chip takes what is left: the room up to the card's chip, or up to the buttons without one.
  const seasonRight = cardForm === 'none' ? right : loyalty.x - TOP_GAP;
  const room = seasonRight - (stones.x + stones.w + TOP_GAP);
  const need = (text: string) => chipIcon + 2 + measure(text, chipFont) + 10;
  // Two rows: the name (plain bold text, one line) over the count, their heights adding up inside the well.
  const nameFont = Math.min(11, Math.round(9.5 * scale * 2) / 2);
  const nameH = Math.ceil(nameFont * 1.2);
  const countFont = Math.min(chipFont, Math.floor(((pillH - nameH - 3) / DISPLAY_BOX) * 2) / 2);
  const needNamed = chipIcon + 2 + Math.max(textWidth(chipName, nameFont, true), measure(chipCount, countFont)) + 12;
  const named = chipName !== '' && countFont >= 9 && needNamed <= room;
  const form: 'named' | 'full' | 'count' | 'none' = named ? 'named' : need(chipFull) <= room ? 'full' : need(chipCount) <= room ? 'count' : 'none';
  const text = form === 'full' ? chipFull : form === 'none' ? '' : chipCount;
  const chipW = form === 'none' ? 0 : form === 'named' ? needNamed : need(text);
  // The chip sits against the buttons on the right (or the card's chip), the room between it and the pills left empty.
  const chip = { x: seasonRight - chipW, w: chipW, form, text, font: form === 'named' ? countFont : chipFont, icon: chipIcon, name: form === 'named' ? chipName : '', nameFont, nameH };
  const badgeFont = Math.min(12, Math.round(10 * scale));
  return { scale, h, pillH, pillTop, purse, stones, chip, button, menuX, bagX, badgeFont, loyalty };
}

// ----------------------------------------------------------------------------- the goal line

export interface GoalMetrics {
  font: number;
  /** The pill the goal sits in: its height and top inside the line. */
  pillH: number;
  pillTop: number;
  /** The icon before the words. */
  icon: number;
  /** The words' width (cut with an ellipsis past it), the price's and the estimate's. */
  wordsW: number;
  priceW: number;
  estW: number;
  /** Whether the estimate is shown (dropped first when the line is too narrow for words of 80 pt). */
  showEst: boolean;
  /** The whole pill's width, centred in the line. */
  w: number;
}

/** The goal line's parts at width `w` and height `h`: an icon, the words, then the price, then "about 20 s"; the words shrink first (2.10). */
export function goalMetrics(w: number, h: number, fontScale: number, words: string, price: string, est: string, chevron: number): GoalMetrics {
  const scale = barScale(fontScale);
  const pillH = h - 2;
  const pillTop = 1;
  const font = Math.min(Math.round(12 * scale * 10) / 10, Math.floor(((pillH - 2) / LINE_EM) * 10) / 10);
  const icon = Math.min(pillH - 2, Math.round(font * 1.35));
  const sep = 10;
  const priceW = price ? textWidth(price, font, true) + icon + sep + 2 : 0;
  let estW = est ? textWidth(est, font) + sep : 0;
  const pad = 10;
  const room = w - 2 * BAR_GUTTER - 2 * pad - icon - 4 - chevron;
  let showEst = !!est;
  if (showEst && room - priceW - estW < 80) {
    showEst = false;
    estW = 0;
  }
  const wordsW = Math.max(0, Math.min(textWidth(words, font, true) + 2, room - priceW - estW));
  return { font, pillH, pillTop, icon, wordsW, priceW, estW, showEst, w: Math.min(w - 2 * BAR_GUTTER, 2 * pad + icon + 4 + wordsW + priceW + estW + chevron) };
}

// ----------------------------------------------------------------------------- the bottom row

export interface ButtonMetrics {
  /** The tile: inside the button's rectangle, its lip under it. */
  tileTop: number;
  tileH: number;
  lip: number;
  iconSize: number;
  iconTop: number;
  labelFont: number;
  labelTop: number;
  labelH: number;
}

/**
 * A bottom-row button of width `w` in a row `h` tall: a tile with a lip, an icon over its label,
 * rows adding up inside the tile. `labels` is every label of the row: they share ONE font (the one
 * the longest fits), so every icon has one size and every label one baseline.
 */
export function buttonMetrics(w: number, h: number, fontScale: number, labels: string | readonly string[], measure: Measure = guessDisplay): ButtonMetrics {
  const scale = barScale(fontScale);
  const lip = h >= 56 ? 4 : 3;
  const tileTop = h >= 56 ? 4 : 2;
  const tileH = h - tileTop - lip - (h >= 56 ? 3 : 1);
  const want = Math.round((h >= 56 ? 11 : 10) * scale * 2) / 2;
  const all = typeof labels === 'string' ? [labels] : labels;
  const widest = Math.max(1, ...all.map((l) => measure(l, 100) / 100));
  const fit = Math.floor(((w - 8) / widest) * 2) / 2;
  const labelFont = Math.max(7.5, Math.min(want, fit, 13));
  // The label's box holds the display face's line and its outline's drop.
  const labelH = Math.ceil(labelFont * DISPLAY_BOX) + 3;
  const iconSize = Math.max(16, Math.min(h >= 56 ? 32 : 26, tileH - labelH - 3));
  const iconTop = Math.max(1, Math.floor((tileH - labelH - iconSize) / 2));
  const labelTop = iconTop + iconSize;
  return { tileTop, tileH, lip, iconSize, iconTop, labelFont, labelTop, labelH };
}

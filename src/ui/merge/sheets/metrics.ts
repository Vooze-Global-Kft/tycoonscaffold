/**
 * The sheets' plain numbers (sheets/parts.tsx and the stall's and the ticket's sheets draw by them),
 * kept apart from React Native so that a test can do the sums: how wide a sheet's content, a card's
 * inside and the title are on a phone `w` pt wide, and how wide an ad button stands beside its price
 * in Moonstones. A button's words are read whole (the lead's ruling S9 on the review of round two:
 * the stall's ad button stood beside the card's picture, 145 pt wide on a 360 pt phone, where its
 * label was cut at the kit's smallest size and its second line after two lines).
 *
 * Pure: no React, no react-native. Tested in metrics.test.ts.
 */
import { EDGE } from '../pop/tokens';

/** The sheet's own edge, left and right. */
export const PANEL_EDGE = EDGE + 0.5;
/** The padding beside a sheet's scrolling content and its footer. */
export const SHEET_PAD = 12;
/** The header: its side padding, the gap between its parts, the picture beside the title, the close button. */
export const HEADER_PAD = 14;
export const HEADER_GAP = 10;
export const HEAD_ICON = 46;
export const HEAD_CLOSE = 36;
/** A card: its padding inside its edge, and the gap between its picture and its body. */
export const CARD_PAD = 10;
export const CARD_GAP = 10;
/** Beside an ad button: the price in Moonstones (a fixed width) and the gap between the two. */
export const AD_STONES_W = 92;
export const AD_GAP = 8;

/** A short screen: under this many points high the sheets' text is a little smaller. */
export const COMPACT_UNDER = 740;

/** The sheets' font sizes at the kit's text scale `k` (0.85 to 1.35), in half points: `useType` of ./parts.tsx hands these out. */
export function sheetType(k: number, compact: boolean): { title: number; body: number; small: number; tiny: number; big: number } {
  const s = (n: number) => Math.round(n * k * (compact ? 0.95 : 1) * 2) / 2;
  return { title: s(18), body: s(14), small: s(12), tiny: s(11), big: s(17) };
}

/** The width of a sheet's content on a phone `w` pt wide. */
export const sheetContentWidth = (w: number): number => w - 2 * PANEL_EDGE - 2 * SHEET_PAD;

/** The width inside a card that spans the sheet: inside its edge and its padding. */
export const cardInnerWidth = (w: number): number => sheetContentWidth(w) - 2 * (EDGE + CARD_PAD);

/** The width of a card's body beside its picture `icon` pt wide: the column the card's sentences stand in. */
export const cardBodyWidth = (w: number, icon: number): number => cardInnerWidth(w) - icon - CARD_GAP;

/**
 * The room the sheet's title has: the header less its picture (when it has one) and the close
 * button. The kit's text carries its outline inside its own box (2.5 pt a side at most), so that
 * is taken off too: a title is fitted to this, never to a width a narrow phone does not have.
 */
export const titleRoom = (w: number, icon: boolean): number => Math.max(40, Math.floor(w - 2 * PANEL_EDGE - 2 * HEADER_PAD - (icon ? HEAD_ICON + HEADER_GAP : 0) - HEADER_GAP - HEAD_CLOSE - 5));

/** An ad button's width in a row `row` pt wide: all of it, or what its price in Moonstones leaves. */
export const adButtonWidth = (row: number, stones: boolean): number => row - (stones ? AD_GAP + AD_STONES_W : 0);

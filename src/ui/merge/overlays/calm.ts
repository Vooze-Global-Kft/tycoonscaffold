/**
 * The calm moment a receipt waits for (docs/design/market-round2.md 5.6): no finger down, nothing
 * armed and no chip showing on the board, no sheet open, the away report neither waiting nor up,
 * no change of season playing, and the screen left alone for 600 ms. A plate that lands under a
 * moving finger would be closed unread, and a tap is the only thing that marks a receipt as told.
 * Pure: the caller hands in what it read from the screen's state (./Receipt.tsx).
 */

/** How long the screen must have been left alone before a receipt comes up, ms. */
export const RECEIPT_CALM_MS = 600;

export interface CalmInput {
  fingerDown: boolean;
  /** The armed cell, the long-press chip's cell, the open sheet (uiState): each null when there is none. */
  armed: number | null;
  chip: number | null;
  sheet: object | null;
  /** When the player last touched anything, ms (0: not yet). */
  touchedAt: number;
  /** The away report waits to be shown or is up (the shared store's `offline`). */
  away: boolean;
  /** The change of season plays. */
  ceremony: boolean;
}

export function receiptCalm(s: CalmInput, now: number): boolean {
  if (s.fingerDown || s.armed !== null || s.chip !== null || s.sheet !== null) return false;
  if (s.away || s.ceremony) return false;
  // A clock set back since the last touch counts as time gone by (never a receipt that waits for ever).
  return now < s.touchedAt || now - s.touchedAt >= RECEIPT_CALM_MS;
}

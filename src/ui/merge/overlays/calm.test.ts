/**
 * The calm moment a receipt waits for (docs/design/market-round2.md 5.6): no finger down, no sheet
 * open, the away report closed, 600 ms since the last touch; never over the change of season.
 */
import { describe, expect, it } from 'vitest';
import { RECEIPT_CALM_MS, receiptCalm, type CalmInput } from './calm';

const NOW = 1_800_000_000_000;
const calm: CalmInput = { fingerDown: false, armed: null, chip: null, sheet: null, touchedAt: NOW - 5_000, away: false, ceremony: false };

describe('a receipt waits for a calm moment', () => {
  it('comes up on a screen left alone, also one never touched yet and over the Shop (a spoke is no sheet)', () => {
    expect(receiptCalm(calm, NOW)).toBe(true);
    expect(receiptCalm({ ...calm, touchedAt: 0 }, NOW)).toBe(true);
  });

  it('waits 600 ms after the last touch, to the millisecond', () => {
    expect(RECEIPT_CALM_MS).toBe(600);
    expect(receiptCalm({ ...calm, touchedAt: NOW }, NOW)).toBe(false);
    expect(receiptCalm({ ...calm, touchedAt: NOW - 599 }, NOW)).toBe(false);
    expect(receiptCalm({ ...calm, touchedAt: NOW - 600 }, NOW)).toBe(true);
    // A clock set back never holds it for ever.
    expect(receiptCalm({ ...calm, touchedAt: NOW + 60_000 }, NOW)).toBe(true);
  });

  it('waits while a finger is down, a good is armed, a chip shows or a sheet is open', () => {
    expect(receiptCalm({ ...calm, fingerDown: true }, NOW)).toBe(false);
    expect(receiptCalm({ ...calm, armed: 0 }, NOW)).toBe(false);
    expect(receiptCalm({ ...calm, chip: 12 }, NOW)).toBe(false);
    for (const sheet of [{ type: 'settings' }, { type: 'away' }, { type: 'welcome' }, { type: 'seasonClose' }, { type: 'purchases' }]) expect(receiptCalm({ ...calm, sheet }, NOW), sheet.type).toBe(false);
  });

  it('waits while the away report is still to come, and never shows over the change of season', () => {
    expect(receiptCalm({ ...calm, away: true }, NOW)).toBe(false);
    expect(receiptCalm({ ...calm, ceremony: true }, NOW)).toBe(false);
  });
});

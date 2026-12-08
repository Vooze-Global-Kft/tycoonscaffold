/**
 * Marks on their way to the Loyalty Card's chip (./held.ts, docs/design/market-round2.md 5.2): the
 * bars keep showing the card as it was until the mark lands, for a bounded moment, and never get
 * stuck on an old count.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cardHeld, holdCard, onCardHeld, releaseCard } from './held';

describe('the hold while a mark flies', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    releaseCard();
  });
  afterEach(() => {
    releaseCard();
    vi.useRealTimers();
  });

  it('holds from the ticket until the mark has landed, then lets go by itself', () => {
    const told = vi.fn();
    const off = onCardHeld(told);
    expect(cardHeld()).toBe(false);
    holdCard(900);
    expect(cardHeld()).toBe(true);
    expect(told).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(899);
    expect(cardHeld()).toBe(true);
    vi.advanceTimersByTime(2);
    expect(cardHeld()).toBe(false);
    expect(told).toHaveBeenCalledTimes(2);
    off();
  });

  it('a landing ends it at once; ending it twice tells nobody twice', () => {
    const told = vi.fn();
    const off = onCardHeld(told);
    holdCard(900);
    releaseCard();
    expect(cardHeld()).toBe(false);
    releaseCard();
    expect(told).toHaveBeenCalledTimes(2);
    // The clock of the hold that was ended early does nothing later.
    vi.advanceTimersByTime(2000);
    expect(told).toHaveBeenCalledTimes(2);
    off();
  });

  it('a second ticket while a mark flies keeps the hold until its own mark has landed', () => {
    holdCard(900);
    vi.advanceTimersByTime(600);
    holdCard(900);
    vi.advanceTimersByTime(600);
    expect(cardHeld()).toBe(true);
    vi.advanceTimersByTime(301);
    expect(cardHeld()).toBe(false);
    // A shorter hold never cuts a longer one short.
    holdCard(900);
    holdCard(100);
    vi.advanceTimersByTime(500);
    expect(cardHeld()).toBe(true);
  });

  it('never lags the rules for more than two seconds, whatever is asked', () => {
    holdCard(60_000);
    vi.advanceTimersByTime(2001);
    expect(cardHeld()).toBe(false);
    holdCard(-5);
    expect(cardHeld()).toBe(false);
  });
});

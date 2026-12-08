/**
 * Marks on their way to the Loyalty Card's chip (docs/design/market-round2.md 5.2): a filled ticket
 * marks the card at once in the rules, and its mark then flies from the FILLED stamp to the chip
 * (or, with the chip absent, to the Shop tile when it reached a reward). Until it lands, the chip
 * and the Shop tile's badge keep showing what they showed (`useCardHeld`), so that the count moves,
 * the chip turns jade and the badge appears when the mark arrives, not a moment before it leaves.
 * A matter of what is shown for under a second (as pop/feel.ts `holdPurse` for the purse's figure):
 * the card itself has its marks from the moment the ticket is filled.
 *
 * Kept outside React: the play canvas announces a flight, the bars listen.
 */
import { useRef, useSyncExternalStore } from 'react';

/** A view may lag the rules by this much at most, ms. */
const HOLD_MAX_MS = 2000;

let until = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** The card's chip and the Shop tile's badge keep what they show for `ms` more (a mark is on its way). */
export function holdCard(ms: number): void {
  if (!(ms > 0)) return;
  const t = Date.now() + Math.min(HOLD_MAX_MS, ms);
  if (!(t > until)) return;
  const was = until > 0;
  until = t;
  if (timer) clearTimeout(timer);
  timer = setTimeout(releaseCard, t - Date.now());
  if (!was) tell();
}

/** The mark has landed, or none flew after all: the bars show the card as it is. */
export function releaseCard(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (until === 0) return;
  until = 0;
  tell();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
const read = () => until > 0;

/** A mark is on its way right now (what `useCardHeld` reads). */
export function cardHeld(): boolean {
  return read();
}

/** Tells `listener` when a hold begins or ends (what `useCardHeld` listens to); returns its unsubscribe. */
export function onCardHeld(listener: () => void): () => void {
  return subscribe(listener);
}

/** A mark is on its way: show the card as it was until it lands. */
export function useCardHeld(): boolean {
  return useSyncExternalStore(subscribe, read, read);
}

/** `value` as it is, or, while a mark is on its way, as it was when the mark left (the last value seen before). */
export function useAsHeld<T>(value: T): T {
  const held = useCardHeld();
  const shown = useRef(value);
  if (!held) shown.current = value;
  return shown.current;
}

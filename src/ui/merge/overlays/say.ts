/**
 * A sentence the game's own screens need to say over whatever is open (docs/design/market-round2.md
 * 5: "the Shop's toast is for amounts; a sentence is said in a notice plate, which wraps and stays
 * longer for longer text"): why a Buy opened no sheet, "Could not save. Nothing was charged."
 *
 * The shared store has its own queue of notices (`celebrations`), with its own words; this is the
 * merge screens' queue beside it. A screen only says; ./Notices.tsx shows one plate at a time (the
 * store's notices first) and takes a said sentence off the queue when its plate has left.
 * Kept outside React, so a sentence said while a screen is closing is still shown.
 */
import { create } from 'zustand';

export interface Said {
  id: number;
  text: string;
  /** A MergeIcon name; the plate draws the Shop's picture without one. */
  icon?: string;
}

let seq = 0;

export const useSaid = create<{ said: Said[] }>(() => ({ said: [] }));

/** Queues a sentence (at most the last four are kept; the same sentence is not queued twice in a row). */
export function say(text: string, icon?: string): void {
  const { said } = useSaid.getState();
  if (!text || said[said.length - 1]?.text === text) return;
  useSaid.setState({ said: [...said.slice(-3), { id: ++seq, text, icon }] });
}

/** Takes a sentence off the queue once its plate has left (by its id, so a late call removes nothing else). */
export function unsay(id: number): void {
  const { said } = useSaid.getState();
  if (said.some((s) => s.id === id)) useSaid.setState({ said: said.filter((s) => s.id !== id) });
}

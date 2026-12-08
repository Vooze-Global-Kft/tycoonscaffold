/**
 * What the rules of play ask about the consumables and their quotes (docs/design/market-round2.md
 * 1.3 and 1.4) without knowing the purchase rules: what the merge block says a product is (a pack,
 * the Moon Pack, the Moon Card: nothing tells one by its kind), what a pack holds, whether a
 * purchase of a product STANDS (a quote `open` or `waiting`; `open` only while the app runs: a start
 * reads a quote saved so as a sheet that was left), and whether any quote of it is kept at all (an
 * `old` one included: nothing is deleted by time, amendment 1). And the bound of the old quotes
 * (`capOld`: three of a product in each of the two groups), which the purchase rules apply when a
 * quote turns old and the save's reader when a load makes one old.
 *
 * A leaf of the rules, as ./perks.ts: it imports types only, so ./card.ts and ./moonPack.ts (the
 * `standing` of their views; the card's and the Moon Pack's start, which a kept quote of their
 * product keeps), the save's readers (./repairKept.ts) and the purchase rules (./paid.ts: at most
 * three quotes of a product may stand) read the same small functions without a cycle; the bound
 * of the old quotes lives here for the same reason (the reader does not import the purchase rules).
 */
import type { MergeConfig, MergeGame, PaidWhat, PendingQuote } from './types';

/** What the merge block says the product `id` is: a pack of `products.packs`, the Moon Pack, the Moon Card; null for an id it does not name as a consumable. */
export function quotedKind(cfg: MergeConfig, id: string): PaidWhat['kind'] | null {
  const p = cfg.merge.products;
  if (id === p.moonPack) return 'moonPack';
  if (id === p.moonCard) return 'moonCard';
  return (p.packs ?? []).includes(id) ? 'pack' : null;
}

/** A pack's Moonstones: the listed product's `value`, a whole number above 0; null when the game does not list the product. */
export function packStones(cfg: MergeConfig, id: string): number | null {
  const v = cfg.monetization?.iap?.products?.find((p) => p.id === id)?.value;
  return typeof v === 'number' && Number.isFinite(v) && v >= 1 ? Math.floor(v) : null;
}

/** The quotes kept for `product`, in the order they were made (the list's order is what "oldest" means). */
export function quotesOf(g: Pick<MergeGame, 'merge'>, product: string): PendingQuote[] {
  const pending = g.merge.paid?.pending;
  return Array.isArray(pending) ? pending.filter((q) => q.product === product) : [];
}

/** How many quotes of `product` stand: `open` or `waiting`. An `old` quote does not stand. */
export function standingQuotes(g: Pick<MergeGame, 'merge'>, product: string): number {
  return quotesOf(g, product).filter((q) => q.state === 'open' || q.state === 'waiting').length;
}

/** A purchase of `product` stands: its sheet is open, or the store has not answered for good yet. */
export function quoteStands(g: Pick<MergeGame, 'merge'>, product: string): boolean {
  return standingQuotes(g, product) > 0;
}

/** Any quote of `product` is kept, standing or old. */
export function quoteKept(g: Pick<MergeGame, 'merge'>, product: string): boolean {
  return quotesOf(g, product).length > 0;
}

/** Old quotes kept for a product in each of the two groups (amendment 1); one more removes that group's oldest. */
export const PAID_MAX_OLD = 3;

/**
 * Keeps at most PAID_MAX_OLD old quotes of each product in each of the two groups (amendment 1):
 * those that waited (`wait` not null) and the others. Of a group that holds more, the oldest (the
 * list's order) go. The same list when none does. The purchase rules call it when a quote turns
 * old, the save's reader when a load does (a quote saved `open` is a sheet that was left).
 */
export function capOld(pending: PendingQuote[]): PendingQuote[] {
  const over = new Map<string, number>();
  const group = (q: PendingQuote) => (q.wait === null ? 'left ' : 'waited ') + q.product;
  for (const q of pending) if (q.state === 'old') over.set(group(q), (over.get(group(q)) ?? -PAID_MAX_OLD) + 1);
  if (![...over.values()].some((n) => n > 0)) return pending;
  return pending.filter((q) => {
    if (q.state !== 'old') return true;
    const n = over.get(group(q)) ?? 0;
    if (n <= 0) return true;
    over.set(group(q), n - 1);
    return false;
  });
}

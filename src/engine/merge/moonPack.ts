/**
 * The Moon Pack (docs/design/market-round2.md section 4, Decision M62): a pack of Moonstones the
 * Shop sells, which grows as the player plays. Every paid ticket adds `shop.moonPack.ticket`
 * Moonstones to it, the Parade's gold ticket `gold`, up to `cap`; from `min` it is for sale
 * (`products.moonPack`, sold by quote: ./paid.ts) at one fixed price for everything in it, and the
 * next one starts empty. The first one of a game starts with `start` in it.
 *
 * What is in it is NOT the player's: it is not in `gems` and not in the Moonstone ledger until a
 * purchase gives it (`giveMoonPack`, booked as 'moonPack'). It is an offer that grows, so nothing
 * here gives, and the one event (`moonPackAdd`) only lets its picture change in place.
 * - It starts with the Loyalty Card, after `shop.startAfterTickets` paid tickets; one that was ever
 *   bought, holds more than `start` or has a quote has started whatever the count says.
 * - It never empties by itself and never expires; full, it stops growing. A season close keeps it.
 * - A game that does not sell the product has no Moon Pack: nothing accrues and no screen shows one.
 *
 * It moves only when the player's own drop pays a ticket: never in a tick, never while away. Pure:
 * every function returns a new game, or the SAME object when nothing changes.
 */
import { giveStones, onSale } from './perks';
import { quoteKept, quoteStands } from './quotes';
import { COUNT_MAX, type MergeConfig, type MergeEvent, type MergeGame, type MoonPackState, type MoonPackView, type PaidGave, type Ticket } from './types';

const numbers = (cfg: MergeConfig) => cfg.merge.shop.moonPack;
const packOf = (cfg: MergeConfig, g: Pick<MergeGame, 'merge'>): MoonPackState => g.merge.moonPack ?? { stones: numbers(cfg).start, bought: 0 };
const sold = (cfg: MergeConfig) => onSale(cfg, cfg.merge.products.moonPack);

/** Which of its four pictures a fill shows: 0 under half of `min`, 1 under `min`, 2 for sale, 3 full. No screen derives it. */
function stepOf(cfg: MergeConfig, stones: number): number {
  const { min, cap } = numbers(cfg);
  if (stones >= cap) return 3;
  if (stones >= min) return 2;
  return stones * 2 >= min ? 1 : 0;
}

/** Started for another reason than the count of paid tickets: one was bought, it holds more than a first one's `start`, or a quote of it is kept. */
function startedOtherwise(cfg: MergeConfig, g: MergeGame): boolean {
  const p = packOf(cfg, g);
  return p.bought > 0 || p.stones > numbers(cfg).start || quoteKept(g, cfg.merge.products.moonPack);
}

/**
 * Whether the Moon Pack has started: it shows, and tickets add to it (4.1). True once the game's
 * paid tickets have reached `shop.startAfterTickets`, and for a Moon Pack that was ever bought,
 * holds more than `start` or has a quote. False in a game that does not sell it.
 */
export function moonPackStarted(cfg: MergeConfig, g: MergeGame): boolean {
  if (!sold(cfg)) return false;
  return g.merge.feats.tickets >= cfg.merge.shop.startAfterTickets || startedOtherwise(cfg, g);
}

/** What a paid ticket adds: `ticket`, `gold` for the Parade's gold ticket; 0 in a game that does not sell the Moon Pack. */
export function moonPackAddFor(cfg: MergeConfig, ticket: Pick<Ticket, 'gold'>): number {
  if (!sold(cfg)) return 0;
  const k = numbers(cfg);
  return Math.max(0, Math.floor(ticket.gold ? k.gold : k.ticket));
}

/**
 * A ticket was just paid: it adds to the Moon Pack, up to the cap. MECHANICS's `payTicket`
 * (./drop.ts) calls this right after `onTicketPaid`, as the card's: `feats.tickets` already counts
 * this ticket, so it adds when that count is ABOVE `shop.startAfterTickets` or the Moon Pack had
 * started for another reason. Appends `moonPackAdd`. The same object for a game that does not sell
 * it, before it has started, and once it is full.
 */
export function moonPackTicket(cfg: MergeConfig, g: MergeGame, ticket: Pick<Ticket, 'gold'>, events?: MergeEvent[]): MergeGame {
  if (!sold(cfg)) return g;
  if (!(g.merge.feats.tickets > cfg.merge.shop.startAfterTickets || startedOtherwise(cfg, g))) return g;
  const k = numbers(cfg);
  const p = packOf(cfg, g);
  const held = Math.min(k.cap, p.stones + moonPackAddFor(cfg, ticket));
  if (!(held > p.stones)) return g;
  const step = stepOf(cfg, held);
  events?.push({ type: 'moonPackAdd', stones: held - p.stones, held, full: held >= k.cap, step: step !== stepOf(cfg, p.stones) ? step : -1, forSale: p.stones < k.min && held >= k.min });
  return { ...g, merge: { ...g.merge, moonPack: { ...p, stones: held } } };
}

/** A figure a quote of the Moon Pack froze (`what.shown`), as a grant reads it: a whole number from 0 to `cap`; 0 when it cannot be read. One grant so never gives more than the cap. */
export function moonPackFigure(cfg: MergeConfig, shown: number): number {
  return Number.isFinite(shown) ? Math.min(numbers(cfg).cap, Math.max(0, Math.floor(shown))) : 0;
}

/** What a purchase of the Moon Pack is given now whatever its quote froze: everything it holds, and never less than `min` (the least a button can show: it is not for sale below it). */
export function moonPackHolds(cfg: MergeConfig, g: MergeGame): number {
  return Math.max(packOf(cfg, g).stones, numbers(cfg).min);
}

/**
 * A Moon Pack's transaction was granted (1.4, "Grant"; ./paid.ts calls this with the `what.shown`
 * it gives: the used-up quote's own, or for a later arrival the largest a kept quote froze): the
 * buyer receives everything it holds now and never less than `atLeast`, what a button showed (an
 * earlier arrival may have emptied it), booked as 'moonPack'; its contents go to 0 and `bought`
 * counts on. A paid transaction always gives something: never less than `min` either
 * (`moonPackHolds`), so a quote whose figure could not be read still gives a pack's worth; and
 * never more than `cap` (`moonPackFigure`). A grant has no events, so this takes no events list
 * and returns what it gave beside the new game.
 */
export function giveMoonPack(cfg: MergeConfig, g: MergeGame, atLeast: number): { g: MergeGame; gave: PaidGave } {
  const p = packOf(cfg, g);
  const stones = Math.max(moonPackHolds(cfg, g), moonPackFigure(cfg, atLeast));
  const emptied: MergeGame = { ...g, merge: { ...g.merge, moonPack: { stones: 0, bought: Math.min(COUNT_MAX, p.bought + 1) } } };
  return { g: giveStones(emptied, stones, 'moonPack'), gave: { stones, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 } };
}

/** Everything the Moon Pack's picture, card and button show (types.ts `MoonPackView`): a flat object of primitives. */
export function moonPackView(cfg: MergeConfig, g: MergeGame): MoonPackView {
  const k = numbers(cfg);
  const p = packOf(cfg, g);
  const on = sold(cfg);
  return {
    on,
    started: moonPackStarted(cfg, g),
    stones: p.stones,
    min: k.min,
    cap: k.cap,
    full: p.stones >= k.cap,
    forSale: on && p.stones >= k.min,
    toMin: Math.max(0, k.min - p.stones),
    step: stepOf(cfg, p.stones),
    ticket: Math.max(0, Math.floor(k.ticket)),
    gold: Math.max(0, Math.floor(k.gold)),
    bought: p.bought,
    first: k.start > 0 && p.bought === 0,
    standing: quoteStands(g, cfg.merge.products.moonPack),
  };
}

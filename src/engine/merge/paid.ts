/**
 * Every consumable of Lantern Row is sold by its transaction's id (docs/design/market-round2.md
 * section 1.4, Decision M59): the six packs of Moonstones, the Moon Pack and the Moon Card. This is
 * the merge mode's side of the shared quote route (src/state/store.ts `buyQuoted`): the mode saves a
 * QUOTE before the store's sheet opens, with what it froze (a pack's Moonstones, the Moon Pack's
 * contents shown on its button, the number of the card) and the transaction ids the store already
 * lists for the product (`known`); it grants each transaction ONCE, by id, to a quote; a
 * transaction with no quote belongs to another save and is not granted. The quotes, the ledger of
 * granted ids and every decision are the mode's (`merge.paid`); the shared store only carries
 * purchases and outcomes here.
 *
 * The rules follow RULING 15 of docs/design/yard-decisions.md (part 6, 15.1 to 15.13) as the fifth
 * game's do, with three amendments, each because money would otherwise be lost or given unpaid:
 * 1. Nothing is deleted by time. A quote 72 store hours without an answer becomes OLD: it no longer
 *    stands (it does not count for the three that may stand, the 24 hours, or any "Waiting"), but
 *    it keeps its place and a transaction matches it exactly like a standing one. Old quotes are
 *    kept in two groups a product, each of at most three (a fourth removes that group's oldest):
 *    those that were waiting when they turned old (`wait` not null; `told` false, so their one line
 *    shows), and the others (`wait` null: a sheet that was left or cancelled; `told` true, never
 *    shown). A cancelled sheet can so never push out a purchase still waiting for its answer.
 * 2. The store's date keeps old purchases out. A transaction whose store date is known and is more
 *    than one hour before a quote's `askedMs` (the store's own time of the listing read at its Buy)
 *    is not that quote's: after a reinstall the account's history can arrive later than a quote.
 * 3. A granted id is told to the other quotes of its product, so a lost ledger alone cannot grant
 *    it again.
 * And one step these rules add to the three (reported to the lead; `grantPaid` says why): when
 * several quotes could have taken a transaction, the one of them asked LAST takes over the `askedMs`
 * of the quote that took it, so two purchases that arrive in either order both still find a quote,
 * and how many purchases are given never depends on the order they arrive in.
 *
 * Which quote a purchase USES UP and what it is GIVEN are two questions (the lead's ruling A on the
 * review of the second round; `quoteFor`, `largerOf`):
 * - The sheet's own result uses up its own quote and is given exactly what that quote froze.
 * - A later arrival (an approval, a late confirmation, a purchase delivered at a start) uses up the
 *   NEWEST quote of its product that can take it and waits or waited for the store, and only with
 *   none of those the newest whose sheet was left. A store never tells the game that a request was
 *   declined or a deferred payment never made: such a quote waits for good, and used up oldest
 *   first it would take the delivery of every later purchase, whose own quote would go on saying
 *   "Waiting", refuse a Buy for a day and end as "has not arrived".
 * - A later arrival is GIVEN the largest amount any quote kept for its product froze (a pack's
 *   Moonstones, the Moon Pack's figure), whichever quote that is and whether or not it could take
 *   the transaction: the two quotes exchange what they froze. A store does not say which request
 *   a delivery answers either, so the purchases that were charged are given the largest figures
 *   in whatever order they arrive, and the smallest figures stay on the quotes nobody answers. One
 *   request that was never answered can so add to ONE later purchase at most the difference of
 *   the two figures (the Moon Pack: never more than `cap` in one grant). The Moon Card freezes no
 *   amount: the card the used-up quote was made on gets it.
 * A sheet that was left says nothing, ever (amendment 1; 1.4 "After a listing" and "At a load").
 * Only a quote that was WAITING when it turned old shows its one line. A quote still `open` when
 * the 72 hours pass turns old without one (`told` true), and a quote a save holds `open` is read
 * back old and told by the next start (./repairKept.ts: at a load no sheet can be up, so the app
 * was closed or died at that sheet). `open` is so a state of the RUNNING app only: a quote stands
 * as `open` from its Buy until its sheet answers, and across a start only a `waiting` quote still
 * stands. No screen then says "an earlier purchase has no answer yet" or "a Moon Card is on its
 * way" for a sheet at which nothing may have been paid, and three such sheets refuse no Buy. The
 * purchase of a sheet that was left, should one arrive, is given and told by its receipt all the
 * same: an old quote is matched exactly like a standing one.
 *
 * NO CLOCK OF THE DEVICE DECIDES A GRANT OR MAKES A QUOTE OLD (15.1, 15.12 a): the device's time
 * (`now`, a quote's `atMs`) is read only for the 24 hours a waiting quote refuses a new Buy, and to
 * name a quote as the shared store names it (product and `atMs`). The 72 hours and the date rule
 * compare the store's own times with each other.
 *
 * What a matched transaction gives, in the same returned state as the quote's removal and the
 * ledger entry (it is ALWAYS consumed and always gives something):
 * - a pack: the Moonstones frozen, booked in the Moonstone ledger under 'pack';
 * - the Moon Pack: everything it holds at that moment and never less than the figure frozen
 *   (./moonPack.ts `giveMoonPack`), booked under 'moonPack';
 * - the Moon Card: it belongs to the card it was bought on (./card.ts `giveMoonCard`: four cases).
 * A grant has no events (the shared store hands none over): each ledger entry keeps the id of the
 * quote that was used up, the `what` that was given for it (the quote's own, or the larger one a
 * later arrival was given), what it gave, whether the player has been told (`seen`: true for
 * the sheet's own result, which the Buy shows itself; false for every later arrival, which a
 * receipt tells) and who logs it (`late`: false for the sheet's own result, which its Buy logs
 * once its save is on disk; true for every later arrival, which its receipt logs when closed). A
 * Buy that could not tell or could not record its own purchase hands it to the receipt
 * (`markPaidUntold`): a purchase is told once and logged once.
 *
 * Pure: every function returns a new game, or the SAME object when nothing changes (the shared
 * store tells "granted" from "not granted" by identity). Nothing here reads a product id or a kind
 * as a literal: what a product is comes from `merge.products` (./quotes.ts `quotedKind`).
 */
import type { GameConfig } from '../../config/schema';
import type { ProductArrival, ProductListing } from '../mode';
import type { GameState } from '../types';
import { cardStarted, giveMoonCard } from './card';
import { giveMoonPack, moonPackFigure, moonPackHolds, moonPackStarted } from './moonPack';
import { isMerge } from './params';
import { giveStones, onSale } from './perks';
import { capOld, packStones, quotedKind, quotesOf, standingQuotes } from './quotes';
import type { MergeConfig, MergeGame, PaidEntry, PaidGave, PaidState, PaidWhat, PendingQuote } from './types';

// ----------------------------------------------------------------------------- the numbers of these rules (constants, not content)

const HOUR_MS = 3_600_000;
/** At most this many quotes of a product stand (`open` or `waiting`) at once; one more Buy opens no sheet (15.12 b). The same for all three things. (Across a start only the waiting ones: the save's reader reads an `open` quote as a sheet that was left.) */
export const PAID_MAX_STANDING = 3;
/** A waiting quote refuses a new Buy of its product for this long on the device's clock (15.6, 15.12 c). It decides no grant. */
export const PAID_WAIT_MS = 24 * HOUR_MS;
/** A standing quote becomes old when a fresh listing's STORE time is this long after its `askedMs` (amendment 1; 15.12 a). */
export const PAID_OLD_MS = 72 * HOUR_MS;
/** The date rule (amendment 2): a transaction the store dates more than this before a quote's `askedMs` is not that quote's. */
export const PAID_DATE_MS = HOUR_MS;
/** Old quotes kept for a product in each of the two groups (amendment 1): ./quotes.ts `PAID_MAX_OLD`, with the cap itself (`capOld`). */
export { PAID_MAX_OLD } from './quotes';
/** "Purchases on this phone" lists at most this many granted purchases, the newest (`paidList`). */
export const PAID_LIST_MAX = 100;

// ----------------------------------------------------------------------------- types of this file

/**
 * What became of a quote's sheet, as the shared store tells `settle` (src/state/store.ts
 * `QuoteOutcome`). The rules keep their own copy (a rules file may not import the store); a
 * compile-time test in src/engine/mergeMode.test.ts holds the two equal.
 */
export type QuoteOutcome = 'cancelled' | 'declined' | 'unavailable' | 'unsaved' | 'pending' | 'unconfirmed';

/**
 * Why a Buy would open no sheet (`paidRefusal`), in the order of the quote's tests: the product is
 * not on sale or is not one of the three quoted things; three quotes of it already stand; a waiting
 * quote of it is younger than 24 hours; the Moon Pack has not started or holds less than its
 * minimum; the Loyalty Card is off or has not started; the current card already has its Moon Card.
 */
export type PaidRefusal = 'notOnSale' | 'threeStand' | 'waiting' | 'moonPackBelowMin' | 'cardOff' | 'cardHasMoon';

/** `paidView`: one product's purchases as a card shows them, flat. */
export interface PaidView {
  /** How many quotes of the product stand (`open` or `waiting`). */
  standing: number;
  /** A waiting quote of it is younger than 24 hours: what a card's "Waiting" means (its button is off). */
  waiting: boolean;
  /** An old quote of it that waited for the store, whose one line the player has not closed (`markLapsedTold`). */
  lapsed: boolean;
  /** Why a Buy would open no sheet now, or null. */
  refusal: PaidRefusal | null;
}

/** One granted transaction as a receipt prints it (`paidUnseen`): the entry's frozen `gave`, with what was bought. */
export interface PaidReceipt {
  txId: string;
  product: string;
  kind: PaidWhat['kind'];
  stones: number;
  sparks: number;
  card: number | null;
  banked: boolean;
  readyStones: number;
  readySparks: number;
}

/** A purchase without its answer in "Purchases on this phone": still `waiting`, or `lapsed` (it waited 72 store hours and turned old; it is added when the store delivers it all the same). */
export interface PaidWaitingRow {
  product: string;
  /** The product's title from the game's list, or its id when it is no longer listed. */
  title: string;
  state: 'waiting' | 'lapsed';
  /** The store's time of the listing read at that Buy. */
  askedMs: number;
}

/** A granted purchase in "Purchases on this phone": a receipt's figures with the product's title and the store's date (null when the store gave none: no date is printed). */
export interface PaidDoneRow extends PaidReceipt {
  title: string;
  purchasedMs: number | null;
}

/** `paidList`: everything the list "Purchases on this phone" shows (section 5.6), each part the newest first. */
export interface PaidList {
  waiting: readonly PaidWaitingRow[];
  done: readonly PaidDoneRow[];
}

/**
 * The closures the shared store's `buyQuoted` takes for one Buy of one product (`paidClosures`):
 * `quote` is its QuoteFn and `settle` its SettleFn, exactly (no cast is needed), and `quoteId`
 * gives the id of the quote `quote` appended, so the store action can read ITS OWN ledger entry
 * afterwards (`paidEntry`; section 1.5).
 */
export interface PaidClosures {
  quote: (cfg: GameConfig, game: GameState, now: number, known: readonly string[], askedMs: number) => GameState;
  settle: (cfg: GameConfig, game: GameState, outcome: QuoteOutcome, q: { product: string; atMs: number }) => GameState;
  /** The id of the quote this Buy made; null before `quote` ran and when it refused. */
  quoteId: () => string | null;
}

// ----------------------------------------------------------------------------- small readers

/** `merge.paid` when it is two lists (every state the rules made or a load repaired), else null: nothing is quoted or granted on a state without it. */
function paidOf(g: MergeGame): PaidState | null {
  const p = (g as { merge?: { paid?: PaidState } }).merge?.paid;
  return p && Array.isArray(p.pending) && Array.isArray(p.ledger) ? p : null;
}

const withPaid = (g: MergeGame, paid: PaidState): MergeGame => ({ ...g, merge: { ...g.merge, paid } });

/** A time as a quote keeps it: a finite number from 0 on, else 0 (the load invariant; 0 is a time that has always passed and that excludes no transaction). */
const time = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 8.64e15 ? x : 0);

/** A waiting quote of the product still refuses a new Buy: younger than 24 hours of the device's clock. A clock that reads earlier than the quote's `atMs` counts as elapsed (15.12 c), so a clock that was ahead never blocks a product for long. */
function waitsNow(g: MergeGame, product: string, now: number): boolean {
  return quotesOf(g, product).some((q) => q.state === 'waiting' && now >= q.atMs && now - q.atMs < PAID_WAIT_MS);
}

/** The date rule (amendment 2): the store's date of the transaction, when it is known, is not more than an hour before the quote's `askedMs`. Both are the store's own times. */
function datedFor(q: PendingQuote, purchasedMs: number | null): boolean {
  return typeof purchasedMs !== 'number' || !Number.isFinite(purchasedMs) || q.askedMs - purchasedMs <= PAID_DATE_MS;
}

// ----------------------------------------------------------------------------- the quote (Buy)

/**
 * Why a Buy of `productId` would open no sheet now, or null when a quote would be made
 * (`quotePaid` refuses exactly when this is not null). The tests in their order:
 * 1. `notOnSale`: the game does not sell the product, or the merge block names it as none of the
 *    three quoted things (a pack of `products.packs`, the Moon Pack, the Moon Card), or it is a pack
 *    whose Moonstones cannot be read;
 * 2. `threeStand`: PAID_MAX_STANDING quotes of it already stand;
 * 3. `waiting`: a waiting quote of it is younger than 24 hours of the device's clock (`now`);
 * 4. `moonPackBelowMin`: the Moon Pack has not started or holds less than `shop.moonPack.min`;
 * 5. `cardOff`: the Loyalty Card is off or has not started; `cardHasMoon`: the current card already
 *    has its Moon Card.
 * A store never tells the game that a family purchase was declined, so nothing else ever waits for
 * an answer: not a Claim, not "Next card", not the Moon Pack's growth, not another Buy after a day.
 */
export function paidRefusal(cfg: MergeConfig, g: MergeGame, productId: string, now: number): PaidRefusal | null {
  const kind = quotedKind(cfg, productId);
  if (!paidOf(g) || kind === null || !onSale(cfg, productId) || (kind === 'pack' && packStones(cfg, productId) === null)) return 'notOnSale';
  if (standingQuotes(g, productId) >= PAID_MAX_STANDING) return 'threeStand';
  if (waitsNow(g, productId, now)) return 'waiting';
  if (kind === 'moonPack' && (!moonPackStarted(cfg, g) || !(g.merge.moonPack.stones >= cfg.merge.shop.moonPack.min))) return 'moonPackBelowMin';
  if (kind === 'moonCard') {
    if (!cardStarted(cfg, g)) return 'cardOff';
    if (g.merge.card.moon) return 'cardHasMoon';
  }
  return null;
}

/**
 * The mode's quote at Buy (the shared store's QuoteFn once bound to a product: `paidClosures`).
 * The SAME object when the Buy is refused (`paidRefusal`): no sheet opens and nothing is charged.
 * Otherwise a quote is appended to the END of `merge.paid.pending` (a new Buy never withdraws an
 * older quote, 15.12 b) with what it froze: a pack's Moonstones (the product's `value` at this
 * moment), the Moon Pack's contents as its button shows them, the number of the current card.
 * `now` is the device's clock (the store names the quote by it), `askedMs` the store's own time of
 * the listing that supplied `known` (15.12 a). The quote also knows every id the ledger holds for
 * the product (amendment 3: the listing may not show them), and those of entries whose product a
 * repair could not read (they may be this product's: the load's last step tells them to every quote
 * too). Its id is the next `q<n>`.
 */
export function quotePaid(cfg: MergeConfig, g: MergeGame, product: string, now: number, known: readonly string[], askedMs: number): MergeGame {
  if (paidRefusal(cfg, g, product, now) !== null) return g;
  const paid = g.merge.paid;
  const kind = quotedKind(cfg, product);
  const what: PaidWhat = kind === 'moonPack' ? { kind, shown: g.merge.moonPack.stones } : kind === 'moonCard' ? { kind, card: g.merge.card.n } : { kind: 'pack', stones: packStones(cfg, product) ?? 1 };
  const ids = new Set<string>();
  for (const id of known) if (typeof id === 'string' && id) ids.add(id);
  for (const e of paid.ledger) if (e.product === product || e.product === '') ids.add(e.txId);
  const n = paid.n + 1;
  const quote: PendingQuote = { id: `q${n}`, product, atMs: time(now), askedMs: time(askedMs), known: [...ids], state: 'open', wait: null, told: false, what };
  return withPaid(g, { ...paid, pending: [...paid.pending, quote], n });
}

// ----------------------------------------------------------------------------- the sheet's outcome

/** The OPEN quote the shared store names by product and `atMs` (the newest such: the one whose sheet has just answered), or -1. Only a quote of this run of the app is open (a start reads a saved one as a sheet that was left). */
function openQuote(pending: readonly PendingQuote[], product: string, atMs: number): number {
  const at = time(atMs);
  for (let i = pending.length - 1; i >= 0; i--) if (pending[i].product === product && pending[i].atMs === at && pending[i].state === 'open') return i;
  return -1;
}

/**
 * What became of a quote's sheet (the shared store's SettleFn; it names the quote by its product
 * and the `atMs` its quote was given, and tells each quote once):
 * - `unavailable`, `unsaved`: the quote is withdrawn (no sheet was shown, nothing can have been
 *   charged);
 * - `pending`, `unconfirmed`: it becomes `waiting`, and keeps which;
 * - `cancelled`, `declined`: it is NOT deleted. A store can answer an interrupted purchase (the
 *   sheet ends, the player finishes it in the phone's settings) as cancelled and deliver the paid
 *   transaction afterwards; with the quote gone that purchase would be charged and never given. The
 *   quote becomes `old` with `told` at once: it never stands, never shows, and is matched like any
 *   old quote, inside its group of three.
 * The SAME object when the named quote is not open any more (granted meanwhile, told before, or
 * read by a start as a sheet that was left: no outcome is left to tell then).
 */
export function settlePaid(cfg: MergeConfig, g: MergeGame, outcome: QuoteOutcome, q: { product: string; atMs: number }): MergeGame {
  void cfg;
  const paid = paidOf(g);
  if (!paid) return g;
  const i = openQuote(paid.pending, q.product, q.atMs);
  if (i < 0) return g;
  const set = (next: PendingQuote | null) => paid.pending.flatMap((p, k) => (k !== i ? [p] : next ? [next] : []));
  if (outcome === 'unavailable' || outcome === 'unsaved') return withPaid(g, { ...paid, pending: set(null) });
  if (outcome === 'pending' || outcome === 'unconfirmed') return withPaid(g, { ...paid, pending: set({ ...paid.pending[i], state: 'waiting', wait: outcome }) });
  if (outcome === 'cancelled' || outcome === 'declined') return withPaid(g, { ...paid, pending: capOld(set({ ...paid.pending[i], state: 'old', wait: null, told: true })) });
  return g;
}

// ----------------------------------------------------------------------------- the grant (a transaction arrived)

/** A quote can take the arriving transaction: it is of its product, its `known` lacks the id, and the store's date fits (amendment 2). */
const takes = (q: PendingQuote, a: ProductArrival) => q.product === a.productId && !q.known.includes(a.txId) && datedFor(q, a.purchasedMs);

/**
 * Which quote an arriving transaction USES UP (15.5 with the amendments; the lead's ruling A), or
 * -1. The sheet's own result (`own`): THAT quote (its product and `atMs`; the open one when two
 * share them, else the newest of them: a quote the 72 hours made old under its own sheet is still
 * its sheet's), unless its `known` holds the id or the date rule excludes it. A later arrival: of
 * the quotes of its product that can take it, the NEWEST that waits or waited for the store
 * (`waiting`, or old with its `wait` kept), and only with none of those the newest whose sheet was
 * left or cancelled (the list's order, never `atMs`, 15.12 d).
 *
 * Those that waited first: a delivery that comes late is the answer to a purchase that waited far
 * more often than to a sheet that was left. Taken the other way round, a cancelled sheet's silent
 * quote would capture the delivery of a later purchase, whose own quote would go on saying
 * "Waiting", refuse a Buy for a day and end as "has not arrived".
 *
 * The newest of them, for the same reason one step further: a request the family organiser
 * declined, or a deferred payment never made, is never answered (a store tells the game nothing),
 * so a delivery answers the latest request far more often than one that has waited longer. Used up
 * oldest first, every purchase after ONE declined request would leave its own quote behind (a
 * delivered purchase that says "Waiting" and then "has not arrived"), and a Moon Card bought on
 * card 2 would go to the request made on card 1. What the purchase is GIVEN does not hang on this
 * choice (`largerOf`). None at all: the transaction is another save's.
 */
function quoteFor(pending: readonly PendingQuote[], a: ProductArrival): number {
  if (!a.own) {
    let left = -1;
    for (let k = pending.length - 1; k >= 0; k--) {
      if (!takes(pending[k], a)) continue;
      if (pending[k].state === 'waiting' || pending[k].wait !== null) return k;
      if (left < 0) left = k;
    }
    return left;
  }
  const at = time(a.own.atMs);
  let i = openQuote(pending, a.productId, at);
  for (let k = pending.length - 1; i < 0 && k >= 0; k--) if (pending[k].product === a.productId && pending[k].atMs === at) i = k;
  return i >= 0 && takes(pending[i], a) ? i : -1;
}

/**
 * The amount a quote froze, as a later arrival's grant compares them (`largerOf`): a pack's
 * Moonstones, the Moon Pack's figure (never above the cap). 0 for one that cannot be read, and for
 * the Moon Card, which freezes no amount.
 */
function frozen(cfg: MergeConfig, w: PaidWhat): number {
  if (w.kind === 'pack') return Number.isFinite(w.stones) && w.stones >= 1 ? Math.floor(w.stones) : 0;
  return w.kind === 'moonPack' ? moonPackFigure(cfg, w.shown) : 0;
}

/**
 * What a LATER arrival is given (the lead's ruling A, point 3): the largest amount any quote kept
 * for its product froze at this moment, in every state and whether or not that quote could take
 * the transaction. The index of the quote that holds it when it is ANOTHER quote than the one used
 * up (`i`): the two then exchange what they froze (`grantPaid`). -1 when the used-up quote's own
 * is given:
 * - no other quote of the product froze more (among equal amounts the used-up quote's own is
 *   given; an amount that cannot be read counts as 0);
 * - the Moon Card, which freezes no amount;
 * - the Moon Pack, when what it holds at this moment is not less than the largest figure: the
 *   purchase is given everything it holds whatever was frozen (`giveMoonPack`), the same amount
 *   with or without the exchange, so the larger figure stays where it is, for the purchase whose
 *   button showed it. An exchange so always gives more than the purchase would have had, and
 *   always lowers the figure of the quote that gave: no quote ever comes to hold more than it
 *   froze, and a request that is never answered adds its difference once.
 * Of several quotes that hold the largest, the oldest gives (the list's order): the one most
 * likely to be a request nobody will answer.
 */
function largerOf(cfg: MergeConfig, g: MergeGame, pending: readonly PendingQuote[], i: number): number {
  const q = pending[i];
  if (q.what.kind === 'moonCard') return -1;
  let most = frozen(cfg, q.what);
  let at = -1;
  pending.forEach((o, k) => {
    if (k === i || o.product !== q.product || o.what.kind !== q.what.kind) return;
    const amount = frozen(cfg, o.what);
    if (amount > most) {
      most = amount;
      at = k;
    }
  });
  if (at >= 0 && q.what.kind === 'moonPack' && !(most > moonPackHolds(cfg, g))) return -1;
  return at;
}

/** What a transaction gives for `what` (the used-up quote's own, or the larger one a later arrival is given): a pack's frozen Moonstones (never 0, booked as 'pack'), the Moon Pack, or the Moon Card for the card it was bought on. No events: a grant has none. */
function give(cfg: MergeConfig, g: MergeGame, product: string, w: PaidWhat): { g: MergeGame; gave: PaidGave } {
  if (w.kind === 'moonPack') return giveMoonPack(cfg, g, w.shown);
  if (w.kind === 'moonCard') return giveMoonCard(cfg, g, w.card);
  const stones = Number.isFinite(w.stones) && w.stones >= 1 ? Math.floor(w.stones) : packStones(cfg, product) ?? 1;
  return { g: giveStones(g, stones, 'pack'), gave: { stones, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 } };
}

/**
 * A transaction of a quoted product arrived (EngineMode.grantProduct; the shared store calls it for
 * the sheet's own result and for every transaction of every listing, any number of times, in any
 * order). Never granted: a transaction without an id, an id in the ledger, an id no quote can take
 * (`quoteFor`): the SAME object. A transaction that matches a quote is ALWAYS consumed and always
 * gives something: in one returned state the quote is removed (used up), something is given
 * (`give`), and the ledger gains `{ txId, product, quote, what, purchasedMs, gave, seen, late }`:
 * `quote` the id of the quote that was used up, `what` what was GIVEN for it, `seen` true only
 * for the sheet's own result (its Buy shows it), `late` true for every later arrival (its receipt
 * tells it and, when closed, logs it: `markPaidSeen`, src/modes/merge/actions.ts).
 *
 * What is given: to the sheet's own result, exactly what its own quote froze. To a later arrival,
 * the largest amount a quote kept for its product froze (`largerOf`): when that is another quote's,
 * the two exchange their `what`: the larger one is given and written into the entry, and the
 * used-up quote's own stays on the quote that held the larger, in its place in the list.
 *
 * Then the other quotes of the product learn it (amendment 3): the id joins their `known`.
 *
 * And the date bound of the quote that was used up is handed on (this step is as it was before
 * ruling A: it does not ask which quote was chosen). The choice of a quote and the date rule
 * together would otherwise depend on the order of arrival: a purchase that waits (Monday) and a
 * later one whose sheet was left with the app closed (Tuesday), both paid, Tuesday's delivered
 * first (a store may list them so): it uses up Monday's quote, the one that waited, and Monday's
 * purchase, dated before Tuesday's quote was asked, would find no quote and never be given. So, of
 * the OTHER quotes that could have taken this very transaction (they did not know the id and the
 * store's date fitted them too), the one asked last takes the `askedMs` of the quote that was used
 * up, when that is earlier. The quote that was hardest to reach is so the one that is gone,
 * whichever quote the transaction used up: the quotes left are reachable by every purchase that
 * could have reached the one that is gone, and the number of purchases given is the same in every
 * order of arrival (the most the plain rule gives in its best order, never more). No date before a
 * quote of this save is ever let in: the earlier time is another quote's own.
 *
 * It reads no clock (15.1). The product's place in the game's list is the shared store's to check
 * (a transaction whose product is gone from the list never reaches the mode); what a quote froze
 * is given whatever the list says today.
 */
export function grantPaid(cfg: MergeConfig, g: MergeGame, a: ProductArrival): MergeGame {
  const paid = paidOf(g);
  if (!paid || typeof a.txId !== 'string' || !a.txId || paid.ledger.some((e) => e.txId === a.txId)) return g;
  const i = quoteFor(paid.pending, a);
  if (i < 0) return g;
  const q = paid.pending[i];
  // A later arrival is given the largest amount a kept quote of the product froze: `larger` is the quote that holds it
  // when that is another one than the quote used up (the two exchange what they froze), else -1.
  const larger = a.own ? -1 : largerOf(cfg, g, paid.pending, i);
  const what = larger < 0 ? q.what : paid.pending[larger].what;
  // What it gives first, on the ledger as it stands: the Moon Card's cases read the entries of the purchases before this one.
  const given = give(cfg, g, q.product, what);
  // Of the other quotes this transaction could have gone to, the one asked last (the newest of them, when two were asked
  // at the same store time): it takes over the date bound of the quote that is used up.
  let heir = -1;
  paid.pending.forEach((o, k) => {
    if (k !== i && takes(o, a) && (heir < 0 || o.askedMs >= paid.pending[heir].askedMs)) heir = k;
  });
  const pending = paid.pending.flatMap((o, k) => {
    if (k === i) return [];
    if (o.product !== q.product) return [o];
    const askedMs = k === heir ? Math.min(o.askedMs, q.askedMs) : o.askedMs;
    const told = { ...o, askedMs, known: o.known.includes(a.txId) ? o.known : [...o.known, a.txId] };
    return [k === larger ? { ...told, what: q.what } : told];
  });
  const purchasedMs = typeof a.purchasedMs === 'number' && Number.isFinite(a.purchasedMs) ? a.purchasedMs : null;
  const entry: PaidEntry = { txId: a.txId, product: q.product, quote: q.id, what, purchasedMs, gave: given.gave, seen: a.own != null, late: a.own == null };
  return withPaid(given.g, { ...paid, pending, ledger: [...paid.ledger, entry] });
}

// ----------------------------------------------------------------------------- after a listing (72 store hours)

/**
 * After a listing of the store account's transactions was handed over (EngineMode.afterListing):
 * only on a FRESH listing with the store's own request time, every quote that still stands and
 * whose `askedMs` is 72 hours or more before that time becomes `old` (amendment 1; it is not
 * withdrawn, and a transaction matches it as before). One that was waiting keeps why (`wait`) and
 * its line is still to be shown (`told` false); one whose sheet was left with no answer was never
 * waiting for the store and is old without a line (`told` true). Each group keeps its three.
 * (A quote that is still `open` here is one of this run of the app, its sheet up for three days or
 * its answer lost: a start has already read every earlier one as old, ./repairKept.ts.)
 * The device's `now` is never read (15.12 a); a listing that is not fresh, or has no request time,
 * changes nothing. The SAME object when no quote turns old.
 */
export function afterListingPaid(cfg: MergeConfig, g: MergeGame, listing: ProductListing, now: number): MergeGame {
  void cfg;
  void now;
  const paid = paidOf(g);
  const at = listing?.requestMs;
  if (!paid || !listing?.fresh || typeof at !== 'number' || !Number.isFinite(at)) return g;
  let turned = false;
  const aged = paid.pending.map((q): PendingQuote => {
    if (q.state === 'old' || !(at - q.askedMs >= PAID_OLD_MS)) return q;
    turned = true;
    const waited = q.state === 'waiting';
    return { ...q, state: 'old', wait: waited ? q.wait ?? 'pending' : null, told: !waited };
  });
  return turned ? withPaid(g, { ...paid, pending: capOld(aged) }) : g;
}

// ----------------------------------------------------------------------------- what the player was told

/** The receipt of the granted transaction `txId` was closed by the player: its entry is `seen`. The SAME object for an id the ledger has not, or an entry already seen. */
export function markPaidSeen(cfg: MergeConfig, g: MergeGame, txId: string): MergeGame {
  void cfg;
  const paid = paidOf(g);
  if (!paid || !paid.ledger.some((e) => e.txId === txId && !e.seen)) return g;
  return withPaid(g, { ...paid, ledger: paid.ledger.map((e) => (e.txId === txId && !e.seen ? { ...e, seen: true } : e)) });
}

/**
 * The granted transaction `txId` is still to be told by its receipt (section 5.6), although its own
 * Buy was the one that granted it: the screen that pressed Buy had gone when the store answered
 * (`late` false: the Buy has logged the purchase, the receipt only tells it), or the save after the
 * grant did not reach the disk (`late` true: nothing was logged, and the receipt logs the purchase
 * once when it is closed). The entry becomes `seen: false`, and `late: true` when `late` is true:
 * never back to false, so a purchase its receipt must log stays so. The SAME object for an id the
 * ledger has not, and when nothing would change.
 */
export function markPaidUntold(cfg: MergeConfig, g: MergeGame, txId: string, late: boolean): MergeGame {
  void cfg;
  const paid = paidOf(g);
  const changes = (e: PaidEntry) => e.txId === txId && (e.seen || (late === true && !e.late));
  if (!paid || !paid.ledger.some(changes)) return g;
  return withPaid(g, { ...paid, ledger: paid.ledger.map((e) => (changes(e) ? { ...e, seen: false, late: e.late || late === true } : e)) });
}

/** The player closed the one line "a purchase that was waiting has not arrived" of `productId`: its old quotes are `told`. They stay matchable all the same. The SAME object when no line was showing. */
export function markLapsedTold(cfg: MergeConfig, g: MergeGame, productId: string): MergeGame {
  void cfg;
  const paid = paidOf(g);
  const lapsed = (q: PendingQuote) => q.product === productId && q.state === 'old' && !q.told;
  if (!paid || !paid.pending.some(lapsed)) return g;
  return withPaid(g, { ...paid, pending: paid.pending.map((q) => (lapsed(q) ? { ...q, told: true } : q)) });
}

// ----------------------------------------------------------------------------- what the screens ask

/** One product's purchases as its card shows them (types above), every field a primitive. `now` is the device's clock, for the 24 hours of "Waiting". */
export function paidView(cfg: MergeConfig, g: MergeGame, productId: string, now: number): PaidView {
  return {
    standing: standingQuotes(g, productId),
    waiting: waitsNow(g, productId, now),
    lapsed: quotesOf(g, productId).some((q) => q.state === 'old' && !q.told),
    refusal: paidRefusal(cfg, g, productId, now),
  };
}

const receiptOf = (e: PaidEntry): PaidReceipt => ({
  txId: e.txId,
  product: e.product,
  kind: e.what.kind,
  stones: e.gave.stones,
  sparks: e.gave.sparks,
  card: e.gave.card,
  banked: e.gave.banked,
  readyStones: e.gave.readyStones,
  readySparks: e.gave.readySparks,
});

const NO_RECEIPTS: readonly PaidReceipt[] = Object.freeze([]);
/** The unseen receipts of each `merge.paid` object, made once: the list is the same object until a rule changes `merge.paid`. */
const UNSEEN = new WeakMap<PaidState, readonly PaidReceipt[]>();

/**
 * The granted transactions the player has not been told about (a later arrival's receipt, section
 * 5.6), oldest first, each as its entry's frozen `gave` with what was bought. Kept per `merge.paid`
 * object: a selector that runs ten times a second gets the SAME list back and does not walk the
 * ledger again; the one empty list is shared.
 */
export function paidUnseen(cfg: MergeConfig, g: MergeGame): readonly PaidReceipt[] {
  void cfg;
  const paid = paidOf(g);
  if (!paid) return NO_RECEIPTS;
  let out = UNSEEN.get(paid);
  if (!out) {
    const unseen = paid.ledger.filter((e) => !e.seen).map(receiptOf);
    out = unseen.length ? Object.freeze(unseen) : NO_RECEIPTS;
    UNSEEN.set(paid, out);
  }
  return out;
}

const NO_LIST: PaidList = Object.freeze({ waiting: Object.freeze([]), done: Object.freeze([]) });
/** `paidList` of each `merge.paid` object, for the product list it was made with. */
const LISTS = new WeakMap<PaidState, { products: unknown; list: PaidList }>();

/**
 * Everything the list "Purchases on this phone" shows (section 5.6). `done`: the granted purchases,
 * the newest first, at most the newest PAID_LIST_MAX, each with its product, the store's date (null
 * when the store gave none), what was bought and what it gave. `waiting`, above them: the purchases
 * without their answer, the newest first: a quote that waits for the store (`waiting`), and an old
 * one that waited (`lapsed`: not arrived; its line on the card may be closed, the list keeps it).
 * A sheet that was left or cancelled is no purchase and has no row. `title` is the product's title
 * from the game's list, or its id when it is no longer listed. The same object for the same
 * `merge.paid` and product list.
 */
export function paidList(cfg: MergeConfig, g: MergeGame): PaidList {
  const paid = paidOf(g);
  if (!paid) return NO_LIST;
  const products = cfg.monetization?.iap?.products;
  const kept = LISTS.get(paid);
  if (kept && kept.products === products) return kept.list;
  const title = (id: string) => products?.find((p) => p.id === id)?.title || id;
  const waiting = paid.pending
    .filter((q) => q.state === 'waiting' || (q.state === 'old' && q.wait !== null))
    .map((q): PaidWaitingRow => ({ product: q.product, title: title(q.product), state: q.state === 'waiting' ? 'waiting' : 'lapsed', askedMs: q.askedMs }))
    .reverse();
  const done = paid.ledger
    .slice(-PAID_LIST_MAX)
    .map((e): PaidDoneRow => ({ ...receiptOf(e), title: title(e.product), purchasedMs: e.purchasedMs }))
    .reverse();
  const list: PaidList = Object.freeze({ waiting: Object.freeze(waiting), done: Object.freeze(done) });
  LISTS.set(paid, { products, list });
  return list;
}

/** The ledger entry of the transaction that took the quote `quoteId`, or null: how a Buy reads what ITS purchase gave (section 1.5), never from the ledger's end (a held arrival of the same product may have been granted right after it). */
export function paidEntry(g: MergeGame, quoteId: string | null): PaidEntry | null {
  const paid = paidOf(g);
  if (!paid || !quoteId) return null;
  return paid.ledger.find((e) => e.quote === quoteId) ?? null;
}

// ----------------------------------------------------------------------------- the closures of one Buy

/**
 * The shared store's QuoteFn and SettleFn for one Buy of `productId` (src/state/store.ts
 * `buyQuoted(product, quote, settle)`), and the id of the quote that Buy made. Make a new one for
 * every Buy. Both functions return the very game they were given for a config that is not merge or
 * a state without `merge`, and whenever the rules refuse.
 */
export function paidClosures(productId: string): PaidClosures {
  let id: string | null = null;
  const merge = (cfg: GameConfig, game: GameState): cfg is MergeConfig => isMerge(cfg) && !!(game as Partial<MergeGame>).merge;
  return {
    quote: (cfg, game, now, known, askedMs) => {
      if (!merge(cfg, game)) return game;
      const out = quotePaid(cfg, game as MergeGame, productId, now, known, askedMs);
      if (out !== game) id = out.merge.paid.pending[out.merge.paid.pending.length - 1].id;
      return out;
    },
    settle: (cfg, game, outcome, q) => (merge(cfg, game) ? settlePaid(cfg, game as MergeGame, outcome, q) : game),
    quoteId: () => id,
  };
}

/**
 * The three blocks of docs/design/market-round2.md as a new game has them and as a save is read
 * back: the Loyalty Card (`merge.card`), the Moon Pack (`merge.moonPack`) and the quotes and
 * granted transactions of the consumables (`merge.paid`).
 *
 * Each block is read by a reader of its own, OUTSIDE the board's repair (./create.ts
 * `reconcileMerge` calls `readKept` on whatever board it ended with) and each in its own guard
 * (section 1.4, "Repair"): a save whose board cannot be used keeps all three, and a fault in one of
 * them never resets the board or the others. What a purchase paid for is never lost with the board.
 * - The card (3.3): every field by itself, and what one field cannot say the others do. A number
 *   that cannot be read is the highest card a quote or a granted Moon Card names; marks that cannot
 *   be read are those of the last reward a counter says was claimed; an unreadable `moon` is true
 *   when the Moon side was claimed from or the ledger holds this card's Moon Card; the claims stay
 *   inside the rewards reached, and one that cannot be read is all of them (a reward is not paid
 *   twice); a free counter below the Moon one is raised to it (the same reason). A counter no play
 *   could reach is unreadable, never an endless row of full cards.
 *   A block that says nothing at all (not an object) is a new card with the number and the Moon
 *   Card the saved purchases name.
 * - The Moon Pack (4.2): a save from before it gets a first one (`start` in it); an unreadable
 *   `stones` is `start` only while none was bought, else 0 (never a refill of one that was bought);
 *   always a whole number from 0 to the cap. A `bought` that cannot be read, and a block that is
 *   not an object, take the number of Moon Packs the saved ledger holds (0 when the ledger cannot
 *   be read): a first one's start contents are not handed out a second time.
 * - `merge.paid`: no cap by count of its own (the rules bound the lists). A quote is dropped only
 *   when its product or its `known` cannot be read; of a kept quote an unreadable `state` is `old`,
 *   `wait` null, `told` true (no line is shown for what cannot be read), the times 0, the id a new
 *   one; a Moon Pack quote always froze at least `shop.moonPack.min` and a card quote a card from 1
 *   to the current one (a matched purchase always gives something, to a card there is). Ids are
 *   never cut or shortened, in `known` or in the ledger; a ledger entry is kept whenever its `txId`
 *   is a non-empty string (of two entries with one id the first), and reads as seen unless it says
 *   exactly that it was not; its `late` (its receipt logs it) is what it says, and `!seen` when it
 *   says nothing readable (a save from before the field). The last step is amendment 3 again:
 *   every quote's `known` gets the ledger's ids of its product, so a transaction in the ledger can
 *   never be a quote's.
 * - At a load no sheet can be up (1.4, "At a load"), so no quote is ever read back `open`: one saved
 *   so is a sheet that was left (the app was closed or died at the store's sheet) and is read as
 *   `old`, `wait` null, `told` true. It stays matchable (a purchase paid at that sheet is given at
 *   the start's listing, with its receipt) and stands for nothing: no "Waiting", no "an earlier
 *   purchase has no answer yet", no "a Moon Card is on its way", and three such sheets refuse no
 *   Buy. The old quotes a load makes obey the rules' own bound, as one that turns old in play does
 *   (./quotes.ts `capOld`): of each product, each of the two groups keeps its newest three.
 * Never throws for any input. Pure.
 */
import { NEW_CARD } from './card';
import { capOld, packStones, quotedKind } from './quotes';
import { BANKED_MAX, COUNT_MAX, type CardState, type MergeConfig, type MergeState, type MoonPackState, type PaidEntry, type PaidGave, type PaidState, type PaidWhat, type PendingQuote } from './types';

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Raw) : null);
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const text = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
/** A whole number in [lo, hi] (a number outside is brought to the nearer end), else `def`. */
const whole = (x: unknown, def: number, lo: number, hi: number) => (fin(x) ? Math.min(hi, Math.max(lo, Math.floor(x))) : def);
/** A counter: a whole number from `lo` to COUNT_MAX, else `def` (a number outside is unreadable, not clamped). */
const count = (x: unknown, def: number, lo = 0) => (fin(x) && x >= lo && x <= COUNT_MAX ? Math.floor(x) : def);
/** A date in epoch ms (0 to the latest date there is), else null. */
const date = (x: unknown): number | null => (fin(x) && x >= 0 && x <= 8.64e15 ? x : null);
const KINDS: readonly PaidWhat['kind'][] = ['pack', 'moonPack', 'moonCard'];
const kindOf = (x: unknown): PaidWhat['kind'] | null => (KINDS as readonly unknown[]).includes(x) ? (x as PaidWhat['kind']) : null;
/** The number of a quote's id (`q7` gives 7), or 0 for anything that is not one. */
const quoteNumber = (id: unknown): number => {
  const m = typeof id === 'string' ? /^q([1-9]\d{0,9})$/.exec(id) : null;
  const n = m ? Number(m[1]) : 0;
  return n <= COUNT_MAX ? n : 0;
};

// ----------------------------------------------------------------------------- a new game's values

/**
 * A new game's first Moon Pack: `shop.moonPack.start` in it, none bought. A save from before the
 * Moon Pack gets the same. A `merge` block the schema has not parsed (the tests that boot the shared
 * store hand the game data over as it is written, and a file from before this build has no such
 * numbers) gives an empty one rather than a throw: the first state of a store is replaced before
 * anything reads it (src/modes/contract.ts `installMode`).
 */
export function freshMoonPack(cfg: MergeConfig): MoonPackState {
  const k = (cfg.merge.shop as Partial<MergeConfig['merge']['shop']> | undefined)?.moonPack;
  if (!k) return { stones: 0, bought: 0 };
  return { stones: Math.min(k.cap, Math.max(0, Math.floor(k.start))), bought: 0 };
}

/** No quote, no transaction. */
export function freshPaid(): PaidState {
  return { pending: [], ledger: [], n: 0 };
}

/** The three blocks of a new game. */
export function freshKept(cfg: MergeConfig): Pick<MergeState, 'card' | 'moonPack' | 'paid'> {
  return { card: { ...NEW_CARD }, moonPack: freshMoonPack(cfg), paid: freshPaid() };
}

// ----------------------------------------------------------------------------- the readers

/**
 * The highest card number the saved `merge.paid` names: the card a Moon Card was quoted for, or the
 * card one went to. The card's own number when its block cannot say (3.3): a purchase for card 3
 * was made on card 3 at least. 1 when nothing names a card (and for a save from before this build).
 */
function namedCard(paidRaw: unknown): number {
  let n = 1;
  try {
    const p = obj(paidRaw);
    const name = (x: unknown) => (n = Math.max(n, count(x, 0, 1)));
    for (const q of Array.isArray(p?.pending) ? (p.pending as unknown[]) : []) name(obj(obj(q)?.what)?.card);
    for (const e of Array.isArray(p?.ledger) ? (p.ledger as unknown[]) : []) {
      name(obj(obj(e)?.what)?.card);
      name(obj(obj(e)?.gave)?.card);
    }
  } catch {
    // What cannot be read names no card.
  }
  return n;
}

/** The saved ledger holds a Moon Card that went ONTO card `n`: not kept for a next card, and not paid at once for a card that was left. */
function moonCardOn(paidRaw: unknown, n: number): boolean {
  try {
    const ledger = obj(paidRaw)?.ledger;
    if (!Array.isArray(ledger)) return false;
    return (ledger as unknown[]).some((e) => {
      const g = obj(obj(e)?.gave);
      return !!g && g.card === n && g.banked !== true && !(fin(g.stones) && g.stones > 0) && !(fin(g.sparks) && g.sparks > 0);
    });
  } catch {
    return false;
  }
}

/**
 * The card of a save whose block says nothing at all (missing, null, not an object; also the value
 * of the reader's guard): a new card with what the saved purchases say of it, as for a block whose
 * fields cannot be read: the highest card number they name, and its Moon Card when the ledger holds
 * one that went onto that card (a purchase is not lost with the block). A save without `merge.paid`
 * (from before this build) names no card and no Moon Card: the plain new card.
 */
function cardUnread(paidRaw: unknown): CardState {
  const n = namedCard(paidRaw);
  return { ...NEW_CARD, n, moon: moonCardOn(paidRaw, n) };
}

/**
 * The saved Loyalty Card (3.3, "Repair"), field by field; `paidRaw` is the save's `merge.paid` as
 * it was written (what the purchases say about the card). A save without a card (from before this
 * build) gets a new one; a block that is not an object gets `cardUnread`.
 * - `n`: whole, from 1; unreadable, the highest card number a quote or a paid entry names, else 1.
 * - `marks`: whole, from 0; unreadable, the count of the last reward either saved counter says was
 *   claimed (0 with none): what was claimed was reached.
 * - `moon`: exactly true; unreadable, true when the saved `claimedMoon` is above 0 or the ledger
 *   holds a Moon Card that went onto card `n`: a purchase is not lost with one flag.
 * - `claimedFree`, `claimedMoon`: whole, from 0 to the rewards reached at the repaired marks;
 *   unreadable, the rewards reached (never 0: a reward is not paid twice). The Moon side is never
 *   ahead of the free side (one Claim takes both): where a save holds it ahead, the free counter is
 *   raised to it, never above the rewards reached, and the Moon counter is never lowered so that a
 *   Claim pays its side again. It is 0 on a card without its Moon Card.
 * - `banked`: whole, 0 to 99; anything else, 0.
 */
export function readCard(cfg: MergeConfig, raw: unknown, paidRaw?: unknown): CardState {
  const c = obj(raw);
  if (!c) return cardUnread(paidRaw);
  const named = namedCard(paidRaw);
  const tiers = cfg.merge.shop.card.tiers;
  const claimed = (x: unknown) => (fin(x) && x >= 0 ? Math.min(tiers.length, Math.floor(x)) : null);
  const savedFree = claimed(c.claimedFree);
  const savedMoon = claimed(c.claimedMoon);
  const n = count(c.n, named, 1);
  const last = Math.max(savedFree ?? 0, savedMoon ?? 0);
  const marks = count(c.marks, last > 0 ? tiers[last - 1].at : 0);
  let reached = 0;
  while (reached < tiers.length && tiers[reached].at <= marks) reached++;
  const moon = c.moon === true || (c.moon !== false && ((savedMoon ?? 0) > 0 || moonCardOn(paidRaw, n)));
  // One Claim moves both counters, so a readable free counter below the Moon one is the damaged one: it is
  // raised to the Moon counter (inside the rewards reached). Lowering the Moon counter would pay its side again.
  const claimedFree = Math.min(Math.max(savedFree ?? reached, moon ? savedMoon ?? 0 : 0), reached);
  return {
    n,
    marks,
    moon,
    banked: fin(c.banked) && c.banked >= 0 && c.banked <= BANKED_MAX ? Math.floor(c.banked) : 0,
    claimedFree,
    claimedMoon: moon ? Math.min(savedMoon ?? reached, claimedFree) : 0,
  };
}

/**
 * How many Moon Packs the saved `merge.paid` says were bought: the entries of its ledger that the
 * reader keeps (a non-empty id, of two with one id the first) and that are the Moon Pack's, told as
 * `readEntry` tells an entry's kind. Null when the ledger cannot be read (and for a save from before
 * this build, which has none): then the purchases say nothing.
 */
function moonPacksIn(cfg: MergeConfig, paidRaw: unknown): number | null {
  try {
    const ledger = obj(paidRaw)?.ledger;
    if (!Array.isArray(ledger)) return null;
    const ids = new Set<string>();
    let n = 0;
    for (const x of ledger as unknown[]) {
      const e = obj(x);
      if (!e || !text(e.txId) || ids.has(e.txId)) continue;
      ids.add(e.txId);
      if ((quotedKind(cfg, text(e.product) ? e.product : '') ?? kindOf(obj(e.what)?.kind)) === 'moonPack') n++;
    }
    return Math.min(COUNT_MAX, n);
  } catch {
    return null;
  }
}

/**
 * The Moon Pack of a save whose block says nothing at all (missing, null, not an object; also the
 * value of the reader's guard): a first one, unless the saved purchases say one was bought. Then it
 * is an empty one with that count: a first Moon Pack's start contents are never handed out a second
 * time.
 */
function moonPackUnread(cfg: MergeConfig, paidRaw: unknown): MoonPackState {
  const bought = moonPacksIn(cfg, paidRaw) ?? 0;
  return bought > 0 ? { stones: 0, bought } : freshMoonPack(cfg);
}

/**
 * The saved Moon Pack (4.2, "Repair"); `paidRaw` is the save's `merge.paid` as it was written. A
 * `bought` that cannot be read is the number of Moon Packs the saved ledger holds (0 when the
 * ledger cannot be read either); a block that is not an object gets `moonPackUnread`.
 */
export function readMoonPack(cfg: MergeConfig, raw: unknown, paidRaw?: unknown): MoonPackState {
  const p = obj(raw);
  if (!p) return moonPackUnread(cfg, paidRaw);
  const first = freshMoonPack(cfg);
  const bought = count(p.bought, moonPacksIn(cfg, paidRaw) ?? 0);
  return { stones: whole(p.stones, bought === 0 ? first.stones : 0, 0, cfg.merge.shop.moonPack.cap), bought };
}

/**
 * What a saved quote froze. Its kind is what the merge block says the product is, else what the
 * quote itself says; null when neither can tell (the quote's product cannot be read as anything
 * this game quotes). A pack's Moonstones that are not a whole number above 0 take the product's
 * listed `value` (null without one: nothing says what was quoted). A Moon Pack quote's `shown` is
 * a whole number from `shop.moonPack.min` to the cap: unreadable, or below what any button ever
 * showed, it is `min` (a matched purchase always gives something). A card quote's `card` is a
 * whole number from 1 to the card as it was just read: unreadable or above it, that card (no quote
 * names a card the player has not reached).
 */
function quoteWhat(cfg: MergeConfig, product: string, raw: unknown, card: CardState): PaidWhat | null {
  const w = obj(raw) ?? {};
  const kind = quotedKind(cfg, product) ?? kindOf(w.kind);
  if (kind === 'pack') {
    const stones = fin(w.stones) && Number.isInteger(w.stones) && w.stones > 0 && w.stones <= COUNT_MAX ? w.stones : packStones(cfg, product);
    return stones === null ? null : { kind, stones };
  }
  if (kind === 'moonPack') {
    const { min, cap } = cfg.merge.shop.moonPack;
    return { kind, shown: whole(w.shown, Math.min(min, cap), Math.min(min, cap), cap) };
  }
  if (kind === 'moonCard') return { kind, card: Math.min(card.n, count(w.card, card.n, 1)) };
  return null;
}

/** A saved quote without its id (the ids are settled together, below), or null when it is dropped. Never `open`: a load reads a sheet that was up as one that was left. */
function readQuote(cfg: MergeConfig, raw: unknown, card: CardState): (Omit<PendingQuote, 'id'> & { id: unknown }) | null {
  const q = obj(raw);
  if (!q || !text(q.product) || !Array.isArray(q.known)) return null;
  const what = quoteWhat(cfg, q.product, q.what, card);
  if (!what) return null;
  // At a load no sheet can be up, so a quote saved as `open` is a sheet that was LEFT (the app was closed or died at the
  // store's sheet; 1.4 "At a load"). It loads as `old`, in the group of the sheets that were left (`wait` null whatever
  // the save says of it: it never waited for the store) and told (no line is ever shown for it). It is matched as
  // before, so a purchase paid at that sheet is given at the start's listing; it stands for nothing on a screen.
  const left = q.state === 'open';
  return {
    id: q.id,
    product: q.product,
    // An unreadable time is 0: the date rule (amendment 2) then excludes no transaction, and a waiting quote's 24 hours have passed.
    atMs: date(q.atMs) ?? 0,
    askedMs: date(q.askedMs) ?? 0,
    known: (q.known as unknown[]).filter(text),
    // Only `waiting` is read as standing. An unreadable state is `old` too: the quote stands for nothing and is still matched.
    state: q.state === 'waiting' ? 'waiting' : 'old',
    wait: !left && (q.wait === 'pending' || q.wait === 'unconfirmed') ? q.wait : null,
    // An unreadable mark reads as told: the one line of an old quote is never shown for what cannot be read (it is matched all the same).
    told: left || q.told !== false,
    what,
  };
}

/** A saved ledger entry: kept whenever its `txId` is a non-empty string, whatever else in it is unreadable. */
function readEntry(cfg: MergeConfig, raw: unknown): PaidEntry | null {
  const e = obj(raw);
  if (!e || !text(e.txId)) return null;
  const product = text(e.product) ? e.product : '';
  const g = obj(e.gave) ?? {};
  const gave: PaidGave = {
    stones: count(g.stones, 0),
    sparks: count(g.sparks, 0),
    card: fin(g.card) && g.card >= 1 && g.card <= COUNT_MAX ? Math.floor(g.card) : null,
    banked: g.banked === true,
    readyStones: count(g.readyStones, 0),
    readySparks: count(g.readySparks, 0),
  };
  const w = obj(e.what) ?? {};
  const kind = quotedKind(cfg, product) ?? kindOf(w.kind) ?? 'pack';
  const what: PaidWhat = kind === 'pack' ? { kind, stones: count(w.stones, gave.stones) } : kind === 'moonPack' ? { kind, shown: count(w.shown, gave.stones) } : { kind, card: count(w.card, gave.card ?? 1, 1) };
  // `seen` is false only when it is exactly false: no receipt is shown for an entry whose mark cannot be read (its `gave` may be all zeros).
  const seen = e.seen !== false;
  // `late` (the receipt logs this purchase when it is closed): exactly a boolean. Missing or unreadable it is `!seen`: in a
  // save from before the field an unseen entry is a later arrival whose receipt has not logged it yet, and a seen one was logged.
  const late = typeof e.late === 'boolean' ? e.late : !seen;
  return { txId: e.txId, product, quote: text(e.quote) ? e.quote : '', what, purchasedMs: date(e.purchasedMs), gave, seen, late };
}

/**
 * The saved `merge.paid` (1.4, "Repair" and "At a load"); `card` is the card as it was just read (a
 * card quote names a card from 1 to that one). A save without the block has no quote and no
 * transaction. No quote comes back `open` (`readQuote`), and each group of old quotes keeps its
 * newest three (the oldest of a fuller group go, as in play).
 */
export function readPaid(cfg: MergeConfig, raw: unknown, card: CardState): PaidState {
  const p = obj(raw);
  if (!p) return freshPaid();
  const seen = new Set<string>();
  const ledger: PaidEntry[] = [];
  for (const x of Array.isArray(p.ledger) ? (p.ledger as unknown[]) : []) {
    const e = readEntry(cfg, x);
    if (!e || seen.has(e.txId)) continue;
    seen.add(e.txId);
    ledger.push(e);
  }
  const quotes = (Array.isArray(p.pending) ? (p.pending as unknown[]) : []).flatMap((x) => readQuote(cfg, x, card) ?? []);
  // `n` is at least the highest quote number there is (a pending quote's, or the quote a ledger entry took), so a new id is never an old one.
  let n = count(p.n, 0);
  for (const q of quotes) n = Math.max(n, quoteNumber(q.id));
  for (const e of ledger) n = Math.max(n, quoteNumber(e.quote));
  const taken = new Set(ledger.map((e) => e.quote));
  const pending: PendingQuote[] = quotes.map((q) => {
    // An id that is not `q<n>`, or that another quote or a ledger entry already has, is unreadable: a new one.
    const id = quoteNumber(q.id) > 0 && !taken.has(q.id as string) ? (q.id as string) : `q${++n}`;
    taken.add(id);
    // Amendment 3 again: the ledger's ids of this product (and of an entry whose product cannot be read) are never this quote's.
    const known = new Set(q.known);
    const told = ledger.filter((e) => (e.product === q.product || e.product === '') && !known.has(e.txId)).map((e) => e.txId);
    return { ...q, id, known: told.length ? [...q.known, ...told] : q.known };
  });
  // A load can turn quotes old (the sheets that were left): each group of old quotes keeps its three, as when one turns old in play.
  return { pending: capOld(pending), ledger, n };
}

/**
 * The three blocks of a loaded save, each read by its own reader in its own guard: a fault in one
 * gives that one its new-game value (the card and the Moon Pack with what the saved purchases still
 * say of them: `cardUnread`, `moonPackUnread`) and touches neither the others nor the board. `saved`
 * is the save's `merge` (anything at all: an old save has none of the three and gets a new card, a
 * first Moon Pack and an empty `merge.paid`).
 */
export function readKept(cfg: MergeConfig, saved: unknown): Pick<MergeState, 'card' | 'moonPack' | 'paid'> {
  const guard = <T>(read: () => T, fresh: () => T): T => {
    try {
      return read();
    } catch {
      return fresh();
    }
  };
  const s = obj(saved) ?? {};
  // The card's and the Moon Pack's readers are handed the saved purchases too: they say what a block cannot (the card's number, its
  // Moon Card, how many Moon Packs were bought), and each guard's value is what its reader gives a block that says nothing.
  const card = guard(() => readCard(cfg, s.card, s.paid), () => cardUnread(s.paid));
  const moonPack = guard(() => readMoonPack(cfg, s.moonPack, s.paid), () => moonPackUnread(cfg, s.paid));
  const paid = guard(() => readPaid(cfg, s.paid, card), freshPaid);
  return { card, moonPack, paid };
}

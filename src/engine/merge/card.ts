/**
 * The Loyalty Card and its Moon Card (docs/design/market-round2.md section 3, Decision M61).
 *
 * The rule of play, free for everyone: every paid ticket marks the card (`shop.card.marks`: 1, the
 * Parade's gold ticket 3; no purchase marks it), and at fixed counts of marks (`shop.card.tiers`)
 * the card gives a reward with two sides: the free side always, the Moon side for a card that has
 * its Moon Card. Rewards are Moonstones and Lucky Sparks only: nothing random, no coins, no clock.
 * - It starts after `shop.startAfterTickets` paid tickets (3.1): `cardStarted` is true from that
 *   count on, and the next ticket is the first to mark. Once started it never stops: a card that
 *   holds anything, or whose Moon Card has a purchase kept in `merge.paid`, has started whatever the
 *   count says (a save repaired to a fresh board keeps its card while its count begins again).
 * - A Claim gives every reward reached and not yet claimed, on the sides the player holds. Two
 *   counters that only move forward make a reward given once.
 * - A full card waits; marks keep counting beyond it. "Next card" claims what is left, then starts
 *   the next card with the marks beyond the last reward. It never waits for the store.
 * - The Moon Card is a purchase for ONE card (`products.moonCard`, sold by quote: ./paid.ts).
 *   `giveMoonCard` is what its granted transaction does; it is never refused and never lost.
 * An empty `shop.card.tiers` turns the whole card off; a game that does not sell the Moon Card
 * still has the free card.
 *
 * The card moves only in the player's own actions (a paid ticket, a Claim, "Next card"): never in a
 * tick, never while away. Pure: every function returns a new game, or the SAME object when it is
 * refused. Every figure a screen shows comes from `cardView` and `cardRows`, which read the same
 * sums the Claim pays (shown = given). No bot claims anything, so the pacing guards measure the
 * game without it.
 */
import { giveStones, onSale } from './perks';
import { quoteKept, quotesOf } from './quotes';
import { BANKED_MAX, COUNT_MAX, type CardRow, type CardState, type CardView, type MergeConfig, type MergeEvent, type MergeGame, type PaidGave, type Ticket } from './types';

type Tier = MergeConfig['merge']['shop']['card']['tiers'][number];

/** A new game's card: number 1, nothing on it. Frozen: a state takes a copy of it. */
export const NEW_CARD: Readonly<CardState> = Object.freeze({ n: 1, marks: 0, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 });

const tiersOf = (cfg: MergeConfig): readonly Tier[] => cfg.merge.shop.card.tiers;
const cardOf = (g: Pick<MergeGame, 'merge'>): CardState => g.merge.card ?? NEW_CARD;
/** The card holds something: it has started whatever the count of paid tickets says (3.1). */
const holds = (c: CardState) => c.marks > 0 || c.n > 1 || c.moon || c.banked > 0 || c.claimedFree > 0 || c.claimedMoon > 0;
/**
 * Started for another reason than the count of paid tickets: the card holds something, or a quote of
 * its Moon Card is kept, standing or old (as the Moon Pack's start reads its own product's quotes:
 * a Moon Card is only ever quoted for a card that had started, so a card whose purchase is on its
 * way still shows after a save was repaired to a fresh board).
 */
const startedOtherwise = (cfg: MergeConfig, g: Pick<MergeGame, 'merge'>) => holds(cardOf(g)) || quoteKept(g, cfg.merge.products.moonCard);
const gives = (side: { stones: number; sparks: number }) => side.stones > 0 || side.sparks > 0;
/**
 * The card a Moon Card quoted on card `quotedCard` belongs to while the current card is `n`: the
 * quoted one, or the current card for a number that cannot be (below 1, not whole, or above the
 * current card, which only a repaired save can hold). One reading for the grant (`giveMoonCard`)
 * and for what the card's screen says is on its way (`cardView`).
 */
const cardQuoted = (quotedCard: number, n: number): number => (Number.isInteger(quotedCard) && quotedCard >= 1 && quotedCard <= n ? quotedCard : n);

/** How many rewards `marks` have reached: the rewards from the first on whose count is at or below the marks. */
function reachedAt(tiers: readonly Tier[], marks: number): number {
  let n = 0;
  while (n < tiers.length && tiers[n].at <= marks) n++;
  return n;
}

/** One side of the rewards `from` (included) to `to` (excluded), in all. */
function sideSum(tiers: readonly Tier[], side: 'free' | 'moon', from: number, to: number): { stones: number; sparks: number } {
  let stones = 0;
  let sparks = 0;
  for (let i = Math.max(0, from); i < Math.min(tiers.length, to); i++) {
    stones += tiers[i][side].stones;
    sparks += tiers[i][side].sparks;
  }
  return { stones, sparks };
}

/**
 * What a Claim would do now: the steps it takes on each side (the free side always, the Moon side
 * when the card has its Moon Card), what each side gives, and how many steps pay something. A
 * Claim that would give nothing takes no step (it is refused), so `free` and `moon` are then 0.
 */
function claimNow(cfg: MergeConfig, card: CardState) {
  const tiers = tiersOf(cfg);
  const reached = reachedAt(tiers, card.marks);
  // A counter above the rewards reached (a repaired save whose marks were lost) takes nothing and gives nothing twice.
  const fromFree = Math.min(card.claimedFree, reached);
  const fromMoon = card.moon ? Math.min(card.claimedMoon, reached) : reached;
  const free = sideSum(tiers, 'free', fromFree, reached);
  const moon = sideSum(tiers, 'moon', fromMoon, reached);
  let waiting = 0;
  for (let i = Math.min(fromFree, fromMoon); i < reached; i++) {
    if ((i >= fromFree && gives(tiers[i].free)) || (i >= fromMoon && gives(tiers[i].moon))) waiting++;
  }
  const pays = gives(free) || gives(moon);
  return { reached, waiting, free: pays ? reached - fromFree : 0, moon: pays ? reached - fromMoon : 0, freeStones: free.stones, moonStones: moon.stones, sparks: free.sparks + moon.sparks };
}

// ----------------------------------------------------------------------------- the rule of play

/**
 * Whether the Loyalty Card has started: it shows, and tickets mark it (3.1). True once the game's
 * paid tickets (`feats.tickets`, a lifetime count) have reached `shop.startAfterTickets`, for a
 * card that already holds anything (marks, a number above 1, its Moon Card, a banked one, a claim),
 * and while any quote of the Moon Card is kept. False for a game whose card is off. The purchase
 * rules read it: no Moon Card is quoted for a card that is off or has not started.
 */
export function cardStarted(cfg: MergeConfig, g: MergeGame): boolean {
  if (!tiersOf(cfg).length) return false;
  return g.merge.feats.tickets >= cfg.merge.shop.startAfterTickets || startedOtherwise(cfg, g);
}

/** The marks a paid ticket is worth: `marks.ticket`, `marks.gold` for the Parade's gold ticket; 0 while the card is off. */
export function cardMarksFor(cfg: MergeConfig, ticket: Pick<Ticket, 'gold'>): number {
  const c = cfg.merge.shop.card;
  if (!c.tiers.length) return 0;
  return Math.max(0, Math.floor(ticket.gold ? c.marks.gold : c.marks.ticket));
}

/**
 * A ticket was just paid: it marks the card. MECHANICS's `payTicket` (./drop.ts) calls this right
 * after `onTicketPaid`, so `feats.tickets` already counts this ticket: it marks when that count is
 * ABOVE `shop.startAfterTickets` (ticket 30 brings the empty card to the screens, ticket 31 is the
 * first to mark it) or the card had started for another reason. Appends `cardMark`.
 *
 * The ticket that makes the card start (the count has just reached `shop.startAfterTickets`, and
 * nothing else had started the card) marks nothing and appends `cardBegan`, once: the screens' one
 * line of introduction (5.2). The same object while the card is off or has not started, and on that
 * ticket.
 */
export function cardTicket(cfg: MergeConfig, g: MergeGame, ticket: Pick<Ticket, 'gold'>, events?: MergeEvent[]): MergeGame {
  const tiers = tiersOf(cfg);
  if (!tiers.length) return g;
  const card = cardOf(g);
  const paid = g.merge.feats.tickets;
  const startAfter = cfg.merge.shop.startAfterTickets;
  if (!(paid > startAfter || startedOtherwise(cfg, g))) {
    if (paid === startAfter) events?.push({ type: 'cardBegan' });
    return g;
  }
  const marks = Math.min(COUNT_MAX, card.marks + cardMarksFor(cfg, ticket));
  if (!(marks > card.marks)) return g;
  const before = reachedAt(tiers, card.marks);
  const after = reachedAt(tiers, marks);
  events?.push({ type: 'cardMark', marks: marks - card.marks, total: marks, reward: after > before ? after : 0 });
  return { ...g, merge: { ...g.merge, card: { ...card, marks } } };
}

/**
 * Claim: one action gives every reward reached and not yet claimed, the free side always (booked as
 * 'card') and the Moon side when this card has its Moon Card ('moon'); Lucky Sparks as the daily
 * gift gives them. The counters move with the reward in one returned state, so a second Claim finds
 * nothing. Refused (the same object) when there is nothing to claim.
 */
export function claimCard(cfg: MergeConfig, g: MergeGame, events?: MergeEvent[]): MergeGame {
  const card = cardOf(g);
  const c = claimNow(cfg, card);
  if (c.free === 0 && c.moon === 0) return g;
  const next: CardState = { ...card, claimedFree: Math.max(card.claimedFree, c.reached), claimedMoon: card.moon ? Math.max(card.claimedMoon, c.reached) : card.claimedMoon };
  let x: MergeGame = { ...g, merge: { ...g.merge, card: next, luckySparks: g.merge.luckySparks + c.sparks } };
  events?.push({ type: 'cardClaimed', free: c.free, moon: c.moon, stones: c.freeStones + c.moonStones, sparks: c.sparks });
  x = giveStones(x, c.freeStones, 'card', events);
  x = giveStones(x, c.moonStones, 'moon', events);
  return x;
}

/**
 * "Next card": first claims what is left to claim, then starts card n + 1 with the marks beyond the
 * last reward, both counters at 0, and a Moon Card only if one was banked. Refused (the same
 * object) only while the card is not full; it never waits for the store (a Moon Card still on its
 * way is paid whole when it arrives: `giveMoonCard`). A card started with a full card's marks or
 * more is full at once, and "Next card" may be pressed again.
 */
export function nextCard(cfg: MergeConfig, g: MergeGame, events?: MergeEvent[]): MergeGame {
  const tiers = tiersOf(cfg);
  const last = tiers[tiers.length - 1];
  if (!last || cardOf(g).marks < last.at) return g;
  const x = claimCard(cfg, g, events);
  const card = cardOf(x);
  const next: CardState = { n: Math.min(COUNT_MAX, card.n + 1), marks: card.marks - last.at, moon: card.banked > 0, banked: Math.max(0, card.banked - 1), claimedFree: 0, claimedMoon: 0 };
  events?.push({ type: 'cardNext', n: next.n });
  return { ...x, merge: { ...x.merge, card: next } };
}

// ----------------------------------------------------------------------------- the Moon Card (what a granted transaction does)

/**
 * A Moon Card's transaction was granted (1.4, "Grant"; ./paid.ts calls this with the quote's
 * `what.card`, BEFORE it writes this transaction's own ledger entry). It belongs to the card it was
 * bought on. It NEVER returns the game unchanged (the shared store would record "paid but not
 * granted"): it is never refused and never lost. Four cases:
 * 1. the quoted card is the current one (or a number that cannot be: below 1, not whole, or above
 *    the current card, which only a repaired save can hold) and the current card has no Moon Card:
 *    it gets it. Nothing is added to the purse here; the rewards already reached can be claimed at
 *    once, and `readyStones`, `readySparks` say what that is;
 * 2. the same, and the current card already has its Moon Card (a second payment), or the game's
 *    card is off: the purchase is kept for the next card (`banked + 1`);
 * 3. the player has moved on (a card can only be left when full) and the paid ledger holds no Moon
 *    Card entry for that card that was not banked: the whole Moon side of that finished card is
 *    paid at once, exactly what its button promised (Moonstones booked as 'moon');
 * 4. the player has moved on and the ledger already holds one for that card (a second payment for
 *    a card already left): as 1 or 2 on the current card.
 * "An entry for that card" is one whose Moon Card WENT to it (`gave.card`): the card it was put on,
 * or the finished card it paid whole. A grant has no events, so this takes no events list and
 * returns what it gave beside the new game (types.ts `PaidGave`): `stones` and `sparks` are what was
 * ADDED to the purse now (case 3 only), `card` the card it went to (null when it was kept),
 * `banked` whether it was kept.
 */
export function giveMoonCard(cfg: MergeConfig, g: MergeGame, quotedCard: number): { g: MergeGame; gave: PaidGave } {
  const tiers = tiersOf(cfg);
  const card = cardOf(g);
  const quoted = cardQuoted(quotedCard, card.n);
  const all = sideSum(tiers, 'moon', 0, tiers.length);
  const ledger = g.merge.paid?.ledger;
  const hadOne = Array.isArray(ledger) && ledger.some((e) => e.what?.kind === 'moonCard' && e.gave?.card === quoted && !e.gave.banked);
  if (quoted < card.n && !hadOne && gives(all)) {
    const x = giveStones({ ...g, merge: { ...g.merge, luckySparks: g.merge.luckySparks + all.sparks } }, all.stones, 'moon');
    return { g: x, gave: { stones: all.stones, sparks: all.sparks, card: quoted, banked: false, readyStones: 0, readySparks: 0 } };
  }
  if (tiers.length && !card.moon) {
    // What the Moon Card makes ready at once: the Moon side of the rewards reached and not yet taken on that side (`cardView`'s moonNow).
    const reached = reachedAt(tiers, card.marks);
    const ready = sideSum(tiers, 'moon', Math.min(card.claimedMoon, reached), reached);
    return { g: { ...g, merge: { ...g.merge, card: { ...card, moon: true } } }, gave: { stones: 0, sparks: 0, card: card.n, banked: false, readyStones: ready.stones, readySparks: ready.sparks } };
  }
  return { g: { ...g, merge: { ...g.merge, card: { ...card, banked: Math.min(BANKED_MAX, card.banked + 1) } } }, gave: { stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 } };
}

// ----------------------------------------------------------------------------- what the screens show

/** Everything the chip, the Shop's line and the card's screen show (types.ts `CardView`): a flat object of primitives, every figure from the sums a Claim and the Moon Card pay. */
export function cardView(cfg: MergeConfig, g: MergeGame): CardView {
  const tiers = tiersOf(cfg);
  const card = cardOf(g);
  const on = tiers.length > 0;
  const size = tiers.length;
  const c = claimNow(cfg, card);
  const reached = c.reached;
  const full = on && reached >= size;
  const last = on ? tiers[size - 1].at : 0;
  // The step the chip shows: from the last reward reached to the next one; a full card shows its last step, done.
  const stepTo = on ? tiers[Math.min(reached, size - 1)].at : 0;
  const stepFrom = on ? (full ? (size > 1 ? tiers[size - 2].at : 0) : reached > 0 ? tiers[reached - 1].at : 0) : 0;
  const moonSold = on && onSale(cfg, cfg.merge.products.moonCard);
  const all = sideSum(tiers, 'moon', 0, size);
  const now = sideSum(tiers, 'moon', Math.min(card.claimedMoon, reached), reached);
  const later = sideSum(tiers, 'moon', reached, size);
  // A Moon Card belongs to the card it was bought on (`giveMoonCard`): a purchase that stands is on its way to THIS card
  // only when its quote was made on this card; one made on an earlier card pays that card's whole Moon side when it arrives.
  let standing = 0;
  let standingEarlier = 0;
  for (const q of quotesOf(g, cfg.merge.products.moonCard)) {
    if ((q.state !== 'open' && q.state !== 'waiting') || q.what.kind !== 'moonCard') continue;
    if (cardQuoted(q.what.card, card.n) < card.n) standingEarlier++;
    else standing++;
  }
  return {
    on,
    started: cardStarted(cfg, g),
    n: card.n,
    marks: card.marks,
    full,
    reached,
    size,
    stepDone: full ? stepTo - stepFrom : Math.max(0, card.marks - stepFrom),
    stepSize: stepTo - stepFrom,
    toNext: full ? 0 : Math.max(0, stepTo - card.marks),
    toLast: Math.max(0, last - card.marks),
    waiting: c.waiting,
    claimFree: c.free,
    claimMoon: c.moon,
    claimStones: c.freeStones + c.moonStones,
    claimSparks: c.sparks,
    moon: card.moon,
    banked: card.banked,
    moonSold,
    moonAllStones: all.stones,
    moonAllSparks: all.sparks,
    moonNowStones: now.stones,
    moonNowSparks: now.sparks,
    moonLaterStones: later.stones,
    moonLaterSparks: later.sparks,
    standing,
    standingEarlier,
    nextLeavesMoon: full && !card.moon && moonSold,
    // The counters start again with every card, so "never claimed" is card 1 with both at 0 ("Next card" claims before it leaves a card).
    first: card.n === 1 && card.claimedFree === 0 && card.claimedMoon === 0 && c.waiting > 0,
  };
}

/**
 * The card's rewards as rows, the first reward first (none while the card is off). A row changes
 * only when the rewards reached or a counter changes (`i`, `at` and the amounts are the table's),
 * so a screen rebuilds them only when the card's number, the rewards reached, a counter or `moon`
 * changes (`moon` is `cardView`'s: without it the Moon side is locked whatever `moonTaken` says).
 */
export function cardRows(cfg: MergeConfig, g: MergeGame): CardRow[] {
  const tiers = tiersOf(cfg);
  const card = cardOf(g);
  const reached = reachedAt(tiers, card.marks);
  return tiers.map((t, k) => ({
    i: k + 1,
    at: t.at,
    freeStones: t.free.stones,
    freeSparks: t.free.sparks,
    moonStones: t.moon.stones,
    moonSparks: t.moon.sparks,
    reached: k < reached,
    freeTaken: k < card.claimedFree,
    moonTaken: k < card.claimedMoon,
  }));
}

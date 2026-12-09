/**
 * The Loyalty Card and its Moon Card (docs/design/market-round2.md section 3, Decision M61;
 * src/engine/merge/card.ts): every rule with its refusals.
 * - the table: thirty rewards, the last at 1,650 marks; 100 Moonstones and 6 Lucky Sparks on the
 *   free side, 1,200 and 15 on the Moon side, in the frozen test content and in the shipped one;
 * - the start: the first 30 paid tickets mark nothing, ticket 30 brings the empty card (and the one
 *   event `cardBegan`) and ticket 31 is the first to mark it; a card that holds something, or whose
 *   Moon Card has a purchase kept, has started whatever the count;
 * - a paid ticket marks once, the gold ticket three times, after every other event of the ticket;
 * - Claim: every reward reached, once, on the sides the player holds; "Next card": only a full
 *   card, the marks beyond it carried, a banked Moon Card used;
 * - shown = given: every figure of `cardView` and `cardRows` against the rule that pays it;
 * - the Moon Card bought at reward 0, in the middle and on the full card ends with the same
 *   Moonstones and Lucky Sparks; granted after its card was left it pays the whole Moon side at
 *   once; a second one for one card is kept for the next;
 * - a game without a card, and one that does not sell the Moon Card; a season close, ticks and time
 *   away never move it; the content lint of 3.3.
 * Every rule is the real one, on the frozen test content with the second round's numbers
 * (`mergeSellingConfig`); saves are in repairKept.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { MERGE_STARTING_CONTENT } from '../../config/merge.content';
import { MergeSchema, lintMerge, lintMergeProducts } from '../../config/schema.merge';
import { FIXTURE_NOW, MERGE_TEST_PRODUCTS, MERGE_TEST_ROUND2, type MergeDesc, baseGameState, fixtureProblems, mergeFixtures, mergeSellingConfig, mergeState, mergeTestConfig, playOnce, testPrng } from '../fixtures/merge';
import * as R from '../merge';
import { mergeEngineMode } from '../mergeMode';

const cfg = mergeSellingConfig();
const plain = mergeTestConfig();
const P = cfg.merge.products;
const tiers = cfg.merge.shop.card.tiers;
const LAST = tiers[tiers.length - 1].at;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

/** A state with `paid` tickets paid so far and two one-line tickets waiting with their goods on the board (the second one the Parade's gold ticket when `gold`). */
function ready(c: R.MergeConfig, paid: number, extra: Partial<MergeDesc> = {}): R.MergeGame {
  return mergeState(c, { clock: 100, chains: [{ c: 0, gear: 1, best: 5 }], goods: [[14, 0, 3], [15, 0, 2]], counters: [[[0, 3]], [[0, 2]]], lanterns: [1, 2], feats: { tickets: paid }, ...extra });
}
/** The player's drop that pays the ticket of counter 0 or 1 of `ready`. */
const pay = (c: R.MergeConfig, g: R.MergeGame, counter: 0 | 1, ev?: R.MergeEvent[]) => R.dropAt(c, g, counter === 0 ? 14 : 15, { kind: 'counter', counter }, ev).game;
/** A started game with a card as described (100 tickets paid, so the count is past the start). */
const withCard = (card: Partial<R.CardState>, extra: Partial<MergeDesc> = {}, c: R.MergeConfig = cfg) => mergeState(c, { clock: 100, feats: { tickets: 100 }, card, ...extra });
/** `n` plain tickets' marks, through the rule a paid ticket calls. */
function mark(c: R.MergeConfig, g: R.MergeGame, n: number, ev?: R.MergeEvent[]): R.MergeGame {
  for (let i = 0; i < n; i++) g = R.cardTicket(c, g, { gold: false }, ev);
  return g;
}

describe('the table of 3.1', () => {
  const shipped = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_STARTING_CONTENT)));

  it('thirty rewards at 10, 30, 60, 100, 150 and then every 60 marks up to 1,650', () => {
    for (const [name, t] of [['frozen', tiers], ['shipped', shipped.shop.card.tiers]] as const) {
      expect(t, name).toHaveLength(30);
      expect(t.slice(0, 5).map((x) => x.at), name).toEqual([10, 30, 60, 100, 150]);
      for (let i = 5; i < 30; i++) expect(t[i].at, `${name} reward ${i + 1}`).toBe(210 + (i - 5) * 60);
      expect(t[29].at, name).toBe(1650);
    }
  });

  it('a whole card: 100 Moonstones and 6 Lucky Sparks free; 1,200 Moonstones and 15 Lucky Sparks on the Moon side', () => {
    for (const [name, t] of [['frozen', tiers], ['shipped', shipped.shop.card.tiers]] as const) {
      const total = (side: 'free' | 'moon', what: 'stones' | 'sparks') => t.reduce((a, x) => a + x[side][what], 0);
      expect([total('free', 'stones'), total('free', 'sparks')], name).toEqual([100, 6]);
      expect([total('moon', 'stones'), total('moon', 'sparks')], name).toEqual([1200, 15]);
      // Rewards 5, 10, 15, 20 and 25 give a Lucky Spark free and 45 Moonstones with 2 Lucky Sparks on the Moon side; the last 10 and 1, 135 and 5.
      for (const i of [5, 10, 15, 20, 25]) expect(t[i - 1], `${name} reward ${i}`).toMatchObject({ free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } });
      expect(t[29], name).toMatchObject({ free: { stones: 10, sparks: 1 }, moon: { stones: 135, sparks: 5 } });
      expect(t.filter((x) => x.moon.stones === 35 && x.moon.sparks === 0), name).toHaveLength(24);
    }
    // The shipped numbers are the frozen ones (promises once shipped: no step is removed and no side lowered).
    expect(shipped.shop.card).toEqual(cfg.merge.shop.card);
    expect(shipped.shop.startAfterTickets).toBe(30);
    expect(shipped.shop.card.marks).toEqual({ ticket: 1, gold: 3 });
    expect(shipped.products.moonCard).toBe(P.moonCard);
  });

  it("the schema's defaults turn the card off: no reward, a ticket marks 1 and the gold ticket 3, the start after 30 tickets", () => {
    expect(plain.merge.shop.card).toEqual({ marks: { ticket: 1, gold: 3 }, tiers: [] });
    expect(plain.merge.shop.startAfterTickets).toBe(30);
    expect(plain.merge.products.moonCard).toBe('night_moon_card');
  });
});

describe('the start (3.1, 3.3): after 30 paid tickets', () => {
  it('a new game has a new card, and no card shows before the 30th ticket', () => {
    const g = mergeState(cfg, {});
    expect(g.merge.card).toEqual({ n: 1, marks: 0, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 });
    expect(g.merge.card).toEqual(R.NEW_CARD);
    expect(R.cardStarted(cfg, g)).toBe(false);
    expect(R.cardView(cfg, g)).toMatchObject({ on: true, started: false, n: 1, marks: 0, reached: 0, size: 30, waiting: 0 });
    for (const paid of [0, 1, 12, 29]) expect(R.cardStarted(cfg, ready(cfg, paid)), `${paid} tickets`).toBe(false);
    for (const paid of [30, 31, 500]) expect(R.cardStarted(cfg, ready(cfg, paid)), `${paid} tickets`).toBe(true);
  });

  it('tickets 1 to 30 mark nothing; ticket 30 brings the empty card; ticket 31 is the first to mark it', () => {
    // Ticket 29 of the game.
    const early = ready(cfg, 28);
    const ev29: R.MergeEvent[] = [];
    const t29 = pay(cfg, early, 0, ev29);
    expect(t29.merge.feats.tickets).toBe(29);
    expect(t29.merge.card).toEqual(R.NEW_CARD);
    expect(R.cardStarted(cfg, t29)).toBe(false);
    expect(ev29.some((e) => e.type === 'cardMark' || e.type === 'cardBegan')).toBe(false);
    // Ticket 30: the card has started, and it is empty. The ticket says so once (`cardBegan`), after everything else it did.
    const ev30: R.MergeEvent[] = [];
    const t30 = pay(cfg, t29, 1, ev30);
    expect(t30.merge.feats.tickets).toBe(30);
    expect(R.cardStarted(cfg, t30)).toBe(true);
    expect(t30.merge.card).toEqual(R.NEW_CARD);
    expect(ev30.some((e) => e.type === 'cardMark')).toBe(false);
    expect(ev30.filter((e) => e.type === 'cardBegan')).toEqual([{ type: 'cardBegan' }]);
    expect(ev30.at(-1)).toEqual({ type: 'cardBegan' });
    // Ticket 31 marks it, and nothing begins a second time.
    const g = ready(cfg, 30);
    const ev31: R.MergeEvent[] = [];
    const t31 = pay(cfg, g, 0, ev31);
    expect(t31.merge.feats.tickets).toBe(31);
    expect(t31.merge.card.marks).toBe(1);
    expect(ev31.filter((e) => e.type === 'cardMark')).toEqual([{ type: 'cardMark', marks: 1, total: 1, reward: 0 }]);
    expect(ev31.some((e) => e.type === 'cardBegan')).toBe(false);
    expect(fixtureProblems(cfg, t31, { afterPlay: true })).toEqual([]);
  });

  it('`cardBegan` (3.3): pushed once, by the ticket that makes the card start, before any mark; tickets 29 and 31 push none; a card that started for another reason pushes none', () => {
    // The rule itself, as `payTicket` calls it (the count already holds the ticket being paid).
    const at = (tickets: number, extra: Partial<MergeDesc> = {}, c: R.MergeConfig = cfg) => {
      const g = mergeState(c, { clock: 100, feats: { tickets }, ...extra });
      const ev: R.MergeEvent[] = [];
      const x = R.cardTicket(c, g, { gold: false }, ev);
      return { same: x === g, marks: x.merge.card.marks, ev };
    };
    expect(at(29)).toEqual({ same: true, marks: 0, ev: [] });
    // The 30th: the event and no mark; the game object is the one it was given (nothing of the state moved).
    expect(at(30)).toEqual({ same: true, marks: 0, ev: [{ type: 'cardBegan' }] });
    expect(at(31)).toEqual({ same: false, marks: 1, ev: [{ type: 'cardMark', marks: 1, total: 1, reward: 0 }] });
    expect(at(500).ev.map((e) => e.type)).toEqual(['cardMark']);
    // Started for another reason before the count came to 30: that ticket marks like any other and nothing "begins".
    expect(at(30, { card: { marks: 5 } }).ev).toEqual([{ type: 'cardMark', marks: 1, total: 6, reward: 0 }]);
    expect(at(30, { card: { n: 2 } }).ev.map((e) => e.type)).toEqual(['cardMark']);
    const quoted: R.PendingQuote = { id: 'q1', product: P.moonCard, atMs: FIXTURE_NOW, askedMs: FIXTURE_NOW, known: [], state: 'old', wait: null, told: true, what: { kind: 'moonCard', card: 1 } };
    expect(at(30, { paid: { pending: [quoted] } }).ev.map((e) => e.type)).toEqual(['cardMark']);
    // A game whose card starts with the game (start after 0 tickets): no ticket makes it start.
    const atOnce = mergeSellingConfig({ shop: { ...MERGE_TEST_ROUND2.shop, startAfterTickets: 0 } });
    expect(R.cardStarted(atOnce, mergeState(atOnce, {}))).toBe(true);
    expect(at(1, {}, atOnce).ev.map((e) => e.type)).toEqual(['cardMark']);
    // A game without a card has no such event.
    expect(at(30, {}, plain)).toEqual({ same: true, marks: 0, ev: [] });
    // Through a paid ticket, with a gift box and a lantern on the same ticket: the event comes after all of them, and
    // the Moon Pack's line (here one that was bought before, so it adds) after the card's.
    const g = ready(cfg, 29, { ticketsToBox: 1, till: 7, moonPack: { stones: 40, bought: 1 } });
    const ev: R.MergeEvent[] = [];
    const t30 = pay(cfg, g, 0, ev);
    expect(t30.merge.feats.tickets).toBe(30);
    const types = ev.map((e) => e.type);
    expect(types.slice(0, 3)).toEqual(['lineFill', 'tillRoll', 'ticketPaid']);
    expect(types).toContain('giftEarned');
    expect(types.slice(-2)).toEqual(['cardBegan', 'moonPackAdd']);
    expect(types.filter((x) => x === 'cardBegan')).toHaveLength(1);
    // Over a whole run of tickets from a new game: once, on the 30th.
    let x = mergeState(cfg, {});
    const seen: number[] = [];
    for (let n = 1; n <= 80; n++) {
      const one: R.MergeEvent[] = [];
      x = R.cardTicket(cfg, { ...x, merge: { ...x.merge, feats: { ...x.merge.feats, tickets: n } } }, { gold: n % 7 === 0 }, one);
      if (one.some((e) => e.type === 'cardBegan')) seen.push(n);
      // Never both on one ticket, and the event before any mark of the game.
      expect(one.filter((e) => e.type === 'cardBegan' || e.type === 'cardMark').length, `ticket ${n}`).toBe(n < 30 ? 0 : 1);
    }
    expect(seen).toEqual([30]);
  });

  it('a card that already holds anything has started whatever the count says, and tickets mark it', () => {
    const holds: Partial<R.CardState>[] = [{ marks: 1 }, { n: 2 }, { moon: true }, { banked: 1 }, { claimedFree: 1, marks: 0 }, { claimedMoon: 1 }];
    for (const card of holds) {
      // A save repaired to a fresh board: the count has begun again, the card is kept.
      const g = ready(cfg, 0, { card });
      expect(R.cardStarted(cfg, g), JSON.stringify(card)).toBe(true);
      const ev: R.MergeEvent[] = [];
      const x = pay(cfg, g, 0, ev);
      expect(x.merge.feats.tickets).toBe(1);
      expect(x.merge.card.marks, JSON.stringify(card)).toBe((card.marks ?? 0) + 1);
      expect(ev.filter((e) => e.type === 'cardMark')).toHaveLength(1);
    }
    // With nothing on it, the first tickets of the new count mark nothing.
    const empty = ready(cfg, 0);
    expect(pay(cfg, empty, 0).merge.card).toEqual(R.NEW_CARD);
  });

  it('a card whose Moon Card has a purchase kept (a quote open, waiting or old) has started too: it shows after a save was repaired to a fresh board', () => {
    const quote = (state: R.PendingQuote['state'], product: string = P.moonCard): R.PendingQuote => ({ id: 'q1', product, atMs: FIXTURE_NOW, askedMs: FIXTURE_NOW, known: [], state, wait: state === 'open' ? null : 'pending', told: false, what: { kind: 'moonCard', card: 1 } });
    for (const state of ['open', 'waiting', 'old'] as const) {
      // The count has begun again (a fresh board), the card holds nothing, its purchase is on its way.
      const g = ready(cfg, 0, { paid: { pending: [quote(state)] } });
      expect(g.merge.card).toEqual(R.NEW_CARD);
      expect(R.cardStarted(cfg, g), state).toBe(true);
      expect(R.cardView(cfg, g), state).toMatchObject({ on: true, started: true, marks: 0, standing: state === 'old' ? 0 : 1 });
      // Tickets mark it from the first one, and nothing "begins".
      const ev: R.MergeEvent[] = [];
      const x = pay(cfg, g, 0, ev);
      expect(x.merge.card.marks, state).toBe(1);
      expect(ev.filter((e) => e.type === 'cardMark' || e.type === 'cardBegan').map((e) => e.type), state).toEqual(['cardMark']);
      // The Moon Card can be bought for it (the card is not "off").
      expect(R.paidRefusal(cfg, { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: [{ ...quote(state), state: 'old', wait: null }] } } }, P.moonCard, FIXTURE_NOW + 1)).toBeNull();
    }
    // Another product's quote says nothing about the card; neither does a quote in a game whose card is off.
    expect(R.cardStarted(cfg, ready(cfg, 0, { paid: { pending: [quote('waiting', P.moonPack)] } }))).toBe(false);
    expect(R.cardStarted(cfg, ready(cfg, 0, { paid: { pending: [quote('waiting', P.packs[0])] } }))).toBe(false);
    expect(R.cardStarted(plain, ready(plain, 0, { paid: { pending: [quote('waiting')] } }))).toBe(false);
    // The fresh-start fallback itself: a save whose board cannot be used, the card empty, the purchase waiting.
    const saved = ready(cfg, 30, { paid: { pending: [quote('waiting')] } });
    const raw = JSON.parse(JSON.stringify(saved));
    raw.merge.board = 'gone';
    const back = mergeEngineMode.reconcile(cfg, { ...baseGameState(FIXTURE_NOW), gems: saved.gems }, raw) as R.MergeGame;
    expect(back.merge.feats.tickets).toBe(0);
    expect(back.merge.card).toEqual(R.NEW_CARD);
    expect(R.cardStarted(cfg, back)).toBe(true);
    expect(R.cardView(cfg, back)).toMatchObject({ started: true, standing: 1 });
    // When the purchase arrives the card gets its Moon Card.
    const paid = R.grantPaid(cfg, back, { productId: P.moonCard, txId: 'tx-1', purchasedMs: null, own: null });
    expect(paid.merge.card).toEqual({ ...R.NEW_CARD, moon: true });
    expect(fixtureProblems(cfg, paid)).toEqual([]);
  });
});

describe('a paid ticket marks the card (3.1)', () => {
  it('1 mark, 3 for the gold ticket; no purchase and no other action marks it', () => {
    expect(R.cardMarksFor(cfg, { gold: false })).toBe(1);
    expect(R.cardMarksFor(cfg, { gold: true })).toBe(3);
    const g = ready(cfg, 40, { gold: 1 });
    const ev: R.MergeEvent[] = [];
    const plainTicket = pay(cfg, g, 0, ev);
    expect(plainTicket.merge.card.marks).toBe(1);
    const gold = pay(cfg, plainTicket, 1, ev);
    expect(gold.merge.card.marks).toBe(4);
    expect(ev.filter((e) => e.type === 'cardMark')).toEqual([
      { type: 'cardMark', marks: 1, total: 1, reward: 0 },
      { type: 'cardMark', marks: 3, total: 4, reward: 0 },
    ]);
    // A purchase, a pouch, a Basket sale, "Not tonight", an ad, a gift box, the daily gift: none marks.
    const rich = { ...g, cash: 1e9, gems: 1000 };
    const others: R.MergeGame[] = [R.levelGear(cfg, rich, 0), R.buyPouch(cfg, rich, 0), R.buySparks(cfg, rich, 0), R.dropAt(cfg, rich, 14, { kind: 'basket' }).game, R.notTonight(cfg, rich, 0), R.grantAd(cfg, rich, 'stones'), R.claimDaily(cfg, rich, FIXTURE_NOW, false)];
    for (const x of others) {
      expect(x).not.toBe(rich);
      expect(x.merge.card).toEqual(rich.merge.card);
    }
    // A filled line that does not pay the ticket marks nothing either.
    const two = mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 1, best: 5 }], goods: [[14, 0, 3]], counters: [[[0, 3], [0, 4]], null], feats: { tickets: 40 } });
    const line = R.dropAt(cfg, two, 14, { kind: 'counter', counter: 0 });
    expect(line.result).toMatchObject({ kind: 'lineFill', paid: null });
    expect(line.game.merge.card.marks).toBe(0);
  });

  it("the card's and the Moon Pack's events come after every other event of the paid ticket", () => {
    // Ticket 100 lights lantern 4 and earns a gift box: all of it comes first.
    const g = ready(cfg, 99, { ticketsToBox: 1, till: 7 });
    const ev: R.MergeEvent[] = [];
    pay(cfg, g, 0, ev);
    const types = ev.map((e) => e.type);
    expect(types.slice(0, 3)).toEqual(['lineFill', 'tillRoll', 'ticketPaid']);
    expect(types).toContain('giftEarned');
    expect(types).toContain('lanternLit');
    expect(types.slice(-2)).toEqual(['cardMark', 'moonPackAdd']);
    expect(types.indexOf('cardMark')).toBeGreaterThan(types.lastIndexOf('stones'));
  });

  it('the event names the reward the marks reached, and marks keep counting beyond the last reward', () => {
    let g = withCard({ marks: 9 });
    const ev: R.MergeEvent[] = [];
    g = R.cardTicket(cfg, g, { gold: false }, ev);
    expect(ev).toEqual([{ type: 'cardMark', marks: 1, total: 10, reward: 1 }]);
    // The gold ticket's three marks reach reward 2 from 28.
    const ev2: R.MergeEvent[] = [];
    const x = R.cardTicket(cfg, withCard({ marks: 28 }), { gold: true }, ev2);
    expect(ev2).toEqual([{ type: 'cardMark', marks: 3, total: 31, reward: 2 }]);
    expect(R.cardView(cfg, x).reached).toBe(2);
    // The last reward, and beyond: nothing is lost.
    const ev3: R.MergeEvent[] = [];
    let full = R.cardTicket(cfg, withCard({ marks: LAST - 1 }), { gold: false }, ev3);
    expect(ev3).toEqual([{ type: 'cardMark', marks: 1, total: 1650, reward: 30 }]);
    full = mark(cfg, full, 25, ev3);
    expect(full.merge.card.marks).toBe(1675);
    expect(ev3.at(-1)).toEqual({ type: 'cardMark', marks: 1, total: 1675, reward: 0 });
    expect(R.cardView(cfg, full)).toMatchObject({ full: true, reached: 30, marks: 1675, toNext: 0, toLast: 0 });
    // Marks that pass two rewards at once name the HIGHEST one they reached (a table whose rewards stand closer than a gold ticket's three marks).
    const close = mergeSellingConfig({
      shop: { ...MERGE_TEST_ROUND2.shop, card: { marks: { ticket: 1, gold: 3 }, tiers: [1, 2, 3, 9].map((n) => ({ at: n, free: { stones: 1, sparks: 0 }, moon: { stones: 5, sparks: 0 } })) } },
    });
    const ev4: R.MergeEvent[] = [];
    const three = R.cardTicket(close, withCard({}, {}, close), { gold: true }, ev4);
    expect(ev4).toEqual([{ type: 'cardMark', marks: 3, total: 3, reward: 3 }]);
    R.cardTicket(close, withCard({ marks: 1 }, {}, close), { gold: true }, ev4);
    expect(ev4.at(-1)).toEqual({ type: 'cardMark', marks: 3, total: 4, reward: 3 });
    R.cardTicket(close, three, { gold: true }, ev4);
    expect(ev4.at(-1)).toEqual({ type: 'cardMark', marks: 3, total: 6, reward: 0 });
  });

  it('a mark changes nothing but the card', () => {
    const g = withCard({ marks: 9 });
    const x = R.cardTicket(cfg, g, { gold: true });
    expect({ ...x, merge: { ...x.merge, card: g.merge.card } }).toEqual(g);
    expect(x.gems).toBe(g.gems);
    expect(x.merge.luckySparks).toBe(g.merge.luckySparks);
  });
});

describe('Claim (3.1): every reward reached and not yet claimed, once', () => {
  it('the free side, booked as "card", with its Lucky Sparks; a second Claim finds nothing', () => {
    const g = withCard({ marks: 155 });
    expect(R.cardView(cfg, g)).toMatchObject({ reached: 5, waiting: 5, claimFree: 5, claimMoon: 0, claimStones: 10, claimSparks: 1 });
    const ev: R.MergeEvent[] = [];
    const x = R.claimCard(cfg, g, ev);
    expect(x.gems).toBe(g.gems + 10);
    expect(x.merge.luckySparks).toBe(g.merge.luckySparks + 1);
    expect(x.merge.mstats.stones.card).toBe(10);
    expect(x.merge.mstats.stones.moon).toBe(0);
    expect(x.merge.card).toEqual({ n: 1, marks: 155, moon: false, banked: 0, claimedFree: 5, claimedMoon: 0 });
    expect(ev).toEqual([
      { type: 'cardClaimed', free: 5, moon: 0, stones: 10, sparks: 1 },
      { type: 'stones', amount: 10, from: 'card' },
    ]);
    // Once: the same object, no event.
    const again: R.MergeEvent[] = [];
    expect(R.claimCard(cfg, x, again)).toBe(x);
    expect(again).toEqual([]);
    expect(R.cardView(cfg, x)).toMatchObject({ waiting: 0, claimFree: 0, claimMoon: 0, claimStones: 0, claimSparks: 0 });
    // Nothing else moved.
    expect({ ...x, gems: g.gems, merge: { ...x.merge, card: g.merge.card, luckySparks: g.merge.luckySparks, mstats: g.merge.mstats } }).toEqual(g);
  });

  it('with the Moon Card both sides, the Moon side booked as "moon"; without it the Moon side is never counted', () => {
    const g = withCard({ marks: 155, moon: true });
    expect(R.cardView(cfg, g)).toMatchObject({ waiting: 5, claimFree: 5, claimMoon: 5, claimStones: 10 + 185, claimSparks: 1 + 2 });
    const ev: R.MergeEvent[] = [];
    const x = R.claimCard(cfg, g, ev);
    expect(x.gems).toBe(g.gems + 195);
    expect(x.merge.luckySparks).toBe(g.merge.luckySparks + 3);
    expect(x.merge.mstats.stones).toMatchObject({ card: 10, moon: 185 });
    expect(x.merge.card).toMatchObject({ claimedFree: 5, claimedMoon: 5 });
    expect(ev).toEqual([
      { type: 'cardClaimed', free: 5, moon: 5, stones: 195, sparks: 3 },
      { type: 'stones', amount: 10, from: 'card' },
      { type: 'stones', amount: 185, from: 'moon' },
    ]);
    // The free side already taken, the Moon Card bought afterwards: only the Moon side waits.
    const late = withCard({ marks: 155, moon: true, claimedFree: 5 });
    expect(R.cardView(cfg, late)).toMatchObject({ waiting: 5, claimFree: 0, claimMoon: 5, claimStones: 185, claimSparks: 2 });
    expect(R.claimCard(cfg, late).merge.mstats.stones).toMatchObject({ card: 0, moon: 185 });
    // Without the Moon Card a Moon side never counts, whatever was reached.
    const free = withCard({ marks: 155, claimedFree: 5 });
    expect(R.cardView(cfg, free)).toMatchObject({ waiting: 0, claimMoon: 0, moonNowStones: 185, moonNowSparks: 2 });
    expect(R.claimCard(cfg, free)).toBe(free);
  });

  it('is refused (the same object) with nothing reached, on a card that has not started, and in a game without a card', () => {
    for (const g of [withCard({ marks: 0 }), withCard({ marks: 9 }), ready(cfg, 5), withCard({ marks: 155, claimedFree: 5 })]) {
      const ev: R.MergeEvent[] = [];
      expect(R.claimCard(cfg, g, ev)).toBe(g);
      expect(ev).toEqual([]);
    }
    const off = withCard({}, {}, plain);
    expect(R.claimCard(plain, off)).toBe(off);
  });

  it('a counter above the rewards reached (marks lost to a broken save) pays nothing twice and never moves back', () => {
    const g = withCard({ marks: 35, claimedFree: 7 });
    expect(R.cardView(cfg, g)).toMatchObject({ reached: 2, waiting: 0, claimStones: 0 });
    expect(R.claimCard(cfg, g)).toBe(g);
    // Marks earned again reach reward 8 before anything is paid.
    const on = withCard({ marks: 330, claimedFree: 7 });
    expect(R.cardView(cfg, on)).toMatchObject({ reached: 8, waiting: 1, claimFree: 1, claimStones: 4 });
    expect(R.claimCard(cfg, on).merge.card.claimedFree).toBe(8);
  });
});

describe('shown = given: every figure of the two views against the rule that pays it', () => {
  it('at every count of marks of a card, with and without the Moon Card, claimed or not', () => {
    for (let marks = 0; marks <= LAST + 70; marks += marks < 220 ? 1 : 7) {
      const reached = tiers.filter((t) => t.at <= marks).length;
      for (const moon of [false, true]) {
        for (const [f, m] of [[0, 0], [Math.floor(reached / 2), 0], [reached, Math.floor(reached / 3)], [reached, reached]] as const) {
          const g = withCard({ marks, moon, claimedFree: f, claimedMoon: moon ? m : 0 });
          const v = R.cardView(cfg, g);
          const rows = R.cardRows(cfg, g);
          const name = `${marks} marks, moon ${moon}, claimed ${f}/${m}`;
          // The Claim button's figures are what the Claim gives.
          const ev: R.MergeEvent[] = [];
          const x = R.claimCard(cfg, g, ev);
          expect(x.gems - g.gems, name).toBe(v.claimStones);
          expect(x.merge.luckySparks - g.merge.luckySparks, name).toBe(v.claimSparks);
          expect(sum(x.merge.mstats.stones) - sum(g.merge.mstats.stones), name).toBe(v.claimStones);
          expect(x === g, name).toBe(v.claimStones === 0 && v.claimSparks === 0);
          expect(v.waiting > 0, name).toBe(x !== g);
          if (x !== g) expect(ev[0], name).toEqual({ type: 'cardClaimed', free: v.claimFree, moon: v.claimMoon, stones: v.claimStones, sparks: v.claimSparks });
          else expect([v.claimFree, v.claimMoon], name).toEqual([0, 0]);
          // The steps a Claim pays are the rows that are reached and not taken on a side the player holds.
          const waiting = rows.filter((r) => r.reached && (!r.freeTaken || (moon && !r.moonTaken)));
          expect(v.waiting, name).toBe(waiting.length);
          expect(v.claimStones, name).toBe(rows.reduce((a, r) => a + (r.reached && !r.freeTaken ? r.freeStones : 0) + (moon && r.reached && !r.moonTaken ? r.moonStones : 0), 0));
          expect(v.claimSparks, name).toBe(rows.reduce((a, r) => a + (r.reached && !r.freeTaken ? r.freeSparks : 0) + (moon && r.reached && !r.moonTaken ? r.moonSparks : 0), 0));
          // The rows are the table, and what is reached is counted once.
          expect(rows.map((r) => r.i), name).toEqual(tiers.map((_, i) => i + 1));
          expect(rows.filter((r) => r.reached).length, name).toBe(v.reached);
          expect(v.reached, name).toBe(reached);
          // The chip: the marks since the last reward and the step to the next; what is missing.
          expect(v.full, name).toBe(marks >= LAST);
          if (!v.full) {
            expect(v.stepSize, name).toBe(tiers[reached].at - (reached ? tiers[reached - 1].at : 0));
            expect(v.stepDone, name).toBe(marks - (reached ? tiers[reached - 1].at : 0));
            expect(v.stepDone + v.toNext, name).toBe(v.stepSize);
            expect(v.toLast, name).toBe(LAST - marks);
          } else expect([v.stepDone, v.stepSize, v.toNext, v.toLast], name).toEqual([60, 60, 0, 0]);
          // The Moon side: all of it is what was taken, what is ready and what comes later.
          const taken = rows.reduce((a, r) => a + (r.moonTaken ? r.moonStones : 0), 0);
          expect(taken + v.moonNowStones + v.moonLaterStones, name).toBe(v.moonAllStones);
          expect(v.moonAllStones, name).toBe(1200);
          expect(v.moonAllSparks, name).toBe(15);
        }
      }
    }
  });

  it('the Moon Card\'s sentence: what it makes ready at once is what the next Claim then adds, and the rest comes as the card fills', () => {
    for (const marks of [0, 9, 10, 155, 510, 700, 1649, 1650, 1700]) {
      for (const claimedFree of [0, tiers.filter((t) => t.at <= marks).length]) {
        const g = withCard({ marks, claimedFree });
        const v = R.cardView(cfg, g);
        const given = R.giveMoonCard(cfg, g, 1);
        // Nothing enters the purse; what became ready is the sentence's "now" (the receipt prints it, frozen at the grant).
        expect(given.gave, `${marks}`).toEqual({ stones: 0, sparks: 0, card: 1, banked: false, readyStones: v.moonNowStones, readySparks: v.moonNowSparks });
        expect(given.g.gems, `${marks}`).toBe(g.gems);
        const after = R.cardView(cfg, given.g);
        // Ready at once: exactly what the card's own Claim gives more than before.
        expect(after.claimStones - v.claimStones, `${marks} marks`).toBe(v.moonNowStones);
        expect(after.claimSparks - v.claimSparks, `${marks} marks`).toBe(v.moonNowSparks);
        const claimed = R.claimCard(cfg, given.g);
        expect(claimed.merge.mstats.stones.moon, `${marks} marks`).toBe(v.moonNowStones);
        // The rest: what the Moon side still pays as the card fills.
        const full = R.claimCard(cfg, { ...claimed, merge: { ...claimed.merge, card: { ...claimed.merge.card, marks: Math.max(marks, LAST) } } });
        expect(full.merge.mstats.stones.moon, `${marks} marks`).toBe(v.moonNowStones + v.moonLaterStones);
        expect(v.moonNowStones + v.moonLaterStones).toBe(1200);
        expect(v.moonNowSparks + v.moonLaterSparks).toBe(15);
      }
    }
    // The document's own example: at reward 11 (510 marks) 405 Moonstones and 4 Lucky Sparks now, 795 and 11 more, 1,140 marks to go.
    expect(R.cardView(cfg, withCard({ marks: 510 }))).toMatchObject({ reached: 11, moonNowStones: 405, moonNowSparks: 4, moonLaterStones: 795, moonLaterSparks: 11, toLast: 1140 });
    // On a full card: all of it now.
    expect(R.cardView(cfg, withCard({ marks: LAST }))).toMatchObject({ moonNowStones: 1200, moonNowSparks: 15, moonLaterStones: 0, moonLaterSparks: 0 });
    // Bought before reward 14 it gives less at once than the pack at the same listed price (480); from reward 14 on, more.
    expect(R.cardView(cfg, withCard({ marks: tiers[12].at })).moonNowStones).toBe(475);
    expect(R.cardView(cfg, withCard({ marks: tiers[13].at })).moonNowStones).toBe(510);
  });

  it('the views are flat: primitives only, and the rows change only with the rewards reached, a counter or the card', () => {
    const g = withCard({ marks: 40, claimedFree: 1 });
    for (const v of Object.values(R.cardView(cfg, g))) expect(['number', 'boolean']).toContain(typeof v);
    for (const row of R.cardRows(cfg, g)) for (const v of Object.values(row)) expect(['number', 'boolean']).toContain(typeof v);
    expect(Object.keys(R.cardView(cfg, g)).sort()).toEqual(
      ['on', 'started', 'n', 'marks', 'full', 'reached', 'size', 'stepDone', 'stepSize', 'toNext', 'toLast', 'waiting', 'claimFree', 'claimMoon', 'claimStones', 'claimSparks', 'moon', 'banked', 'moonSold', 'moonAllStones', 'moonAllSparks', 'moonNowStones', 'moonNowSparks', 'moonLaterStones', 'moonLaterSparks', 'standing', 'standingEarlier', 'nextLeavesMoon', 'first'].sort(),
    );
    expect(Object.keys(R.cardRows(cfg, g)[0])).toEqual(['i', 'at', 'freeStones', 'freeSparks', 'moonStones', 'moonSparks', 'reached', 'freeTaken', 'moonTaken']);
    // Marks inside a step leave the rows as they are.
    expect(R.cardRows(cfg, withCard({ marks: 59, claimedFree: 1 }))).toEqual(R.cardRows(cfg, g));
    expect(R.cardRows(cfg, withCard({ marks: 60, claimedFree: 1 }))).not.toEqual(R.cardRows(cfg, g));
    expect(R.cardRows(cfg, g)[0]).toEqual({ i: 1, at: 10, freeStones: 2, freeSparks: 0, moonStones: 35, moonSparks: 0, reached: true, freeTaken: true, moonTaken: false });
  });

  it('`first` (what the firefly reads, 5.2): card 1 has a reward to claim and none was ever claimed; false for good after the first Claim', () => {
    const first = (card: Partial<R.CardState>, extra: Partial<MergeDesc> = {}, c: R.MergeConfig = cfg) => R.cardView(c, withCard(card, extra, c)).first;
    // Nothing reached yet: nothing to point at.
    expect(first({})).toBe(false);
    expect(first({ marks: 9 })).toBe(false);
    // The first reward is reached and waits: the firefly points, however many wait and with or without the Moon Card.
    expect(first({ marks: 10 })).toBe(true);
    expect(first({ marks: 700 })).toBe(true);
    expect(first({ marks: LAST + 5 })).toBe(true);
    expect(first({ marks: 10, moon: true })).toBe(true);
    // It reads the state, so a save from before this build, and one repaired to a fresh board, get it the same way.
    expect(first({ marks: 10 }, { feats: { tickets: 0 } })).toBe(true);
    // The first Claim ends it for good: on this card (also while later rewards wait) ...
    const claimed = R.claimCard(cfg, withCard({ marks: 10 }));
    expect(R.cardView(cfg, claimed).first).toBe(false);
    expect(R.cardView(cfg, mark(cfg, claimed, 500))).toMatchObject({ reached: 11, waiting: 10, first: false });
    expect(first({ marks: 700, claimedFree: 1 })).toBe(false);
    // ... and on every later card ("Next card" claims what is left before it leaves a card).
    const second = mark(cfg, R.nextCard(cfg, withCard({ marks: LAST })), 40);
    expect(R.cardView(cfg, second)).toMatchObject({ n: 2, waiting: 2, first: false });
    expect(first({ n: 2, marks: 700 })).toBe(false);
    // A game without a card has no firefly for it.
    expect(first({ marks: 700 }, {}, plain)).toBe(false);
  });
});

describe('"Next card" (3.1)', () => {
  it('is refused only while the card is not full', () => {
    for (const marks of [0, 10, LAST - 1]) {
      const g = withCard({ marks, moon: true, banked: 2 });
      const ev: R.MergeEvent[] = [];
      expect(R.nextCard(cfg, g, ev), `${marks}`).toBe(g);
      expect(ev).toEqual([]);
    }
    const off = withCard({ marks: 5000 }, {}, plain);
    expect(R.nextCard(plain, off)).toBe(off);
    // It never waits for the store: a purchase of the Moon Card on its way does not hold it.
    const waiting = withCard({ marks: LAST }, { paid: { pending: [{ id: 'q1', product: P.moonCard, atMs: FIXTURE_NOW, askedMs: FIXTURE_NOW, known: [], state: 'waiting', wait: 'pending', told: false, what: { kind: 'moonCard', card: 1 } }] } });
    expect(R.cardView(cfg, waiting).standing).toBe(1);
    expect(R.nextCard(cfg, waiting).merge.card.n).toBe(2);
  });

  it('first claims what is left, then starts card n + 1 with the marks beyond 1,650 and both counters at 0', () => {
    const g = withCard({ marks: LAST + 37, claimedFree: 20 });
    const ev: R.MergeEvent[] = [];
    const x = R.nextCard(cfg, g, ev);
    // Rewards 21 to 30 of the free side: 4 × 8 + a Lucky Spark at 25 + 10 and a Lucky Spark at 30.
    expect(x.gems).toBe(g.gems + 42);
    expect(x.merge.luckySparks).toBe(g.merge.luckySparks + 2);
    expect(x.merge.card).toEqual({ n: 2, marks: 37, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 });
    expect(ev).toEqual([
      { type: 'cardClaimed', free: 10, moon: 0, stones: 42, sparks: 2 },
      { type: 'stones', amount: 42, from: 'card' },
      { type: 'cardNext', n: 2 },
    ]);
    // The new card pays its own rewards from the first: the carried 37 marks have reached two.
    expect(R.cardView(cfg, x)).toMatchObject({ n: 2, reached: 2, waiting: 2, claimStones: 4 });
    // With everything claimed already: only the next card.
    const claimed = R.claimCard(cfg, g);
    const ev2: R.MergeEvent[] = [];
    expect(R.nextCard(cfg, claimed, ev2)).toEqual(x);
    expect(ev2).toEqual([{ type: 'cardNext', n: 2 }]);
  });

  it('a card started with a full card\'s marks or more is full at once: Claim gives all of it and "Next card" may be pressed again', () => {
    const g = withCard({ marks: 2 * LAST + 120 });
    const second = R.nextCard(cfg, g);
    expect(second.merge.card).toMatchObject({ n: 2, marks: LAST + 120 });
    expect(R.cardView(cfg, second)).toMatchObject({ full: true, waiting: 30, claimStones: 100, claimSparks: 6 });
    const claimed = R.claimCard(cfg, second);
    expect(claimed.gems - second.gems).toBe(100);
    const third = R.nextCard(cfg, claimed);
    expect(third.merge.card).toEqual({ n: 3, marks: 120, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 });
    expect(R.nextCard(cfg, third)).toBe(third);
    // Three cards' free side in all: nothing lost, nothing paid twice.
    expect(third.merge.mstats.stones.card).toBe(200);
    expect(R.claimCard(cfg, third).merge.mstats.stones.card).toBe(210);
  });

  it('without the Moon Card it closes this card\'s Moon side; a banked one goes onto the next card', () => {
    const g = withCard({ marks: LAST });
    expect(R.cardView(cfg, g).nextLeavesMoon).toBe(true);
    expect(R.cardView(cfg, withCard({ marks: LAST - 1 })).nextLeavesMoon).toBe(false);
    expect(R.cardView(cfg, withCard({ marks: LAST, moon: true })).nextLeavesMoon).toBe(false);
    const x = R.nextCard(cfg, g);
    expect(x.merge.mstats.stones.moon).toBe(0);
    expect(x.merge.card.moon).toBe(false);
    // Banked: the next card has its Moon Card from its first mark, and one fewer is kept.
    const banked = R.nextCard(cfg, withCard({ marks: LAST + 15, moon: true, banked: 2 }));
    expect(banked.merge.card).toEqual({ n: 2, marks: 15, moon: true, banked: 1, claimedFree: 0, claimedMoon: 0 });
    expect(banked.merge.mstats.stones).toMatchObject({ card: 100, moon: 1200 });
    expect(R.cardView(cfg, banked)).toMatchObject({ moon: true, banked: 1, waiting: 1, claimStones: 37 });
  });
});

describe('the Moon Card (3.2): what its granted transaction does', () => {
  /** A whole card played from nothing: the Moon Card granted when `at` marks are on it, Claims now and then, a last Claim on the full card. */
  function wholeCard(at: number): R.MergeGame {
    let g = withCard({});
    const r = testPrng(at + 1);
    for (let marks = 0; marks <= LAST; marks++) {
      if (marks === at) g = R.giveMoonCard(cfg, g, 1).g;
      if (r() < 0.02) g = R.claimCard(cfg, g);
      if (marks < LAST) g = R.cardTicket(cfg, g, { gold: false });
    }
    return R.claimCard(cfg, g);
  }

  it('bought at reward 0, in the middle and on the full card it ends with the same Moonstones and Lucky Sparks', () => {
    const start = withCard({});
    const runs = [0, 5, 700, 1234, LAST].map(wholeCard);
    for (const g of runs) {
      expect(g.merge.card).toEqual({ n: 1, marks: LAST, moon: true, banked: 0, claimedFree: 30, claimedMoon: 30 });
      expect(g.gems).toBe(start.gems + 100 + 1200);
      expect(g.merge.luckySparks).toBe(start.merge.luckySparks + 6 + 15);
      expect(g.merge.mstats.stones).toMatchObject({ card: 100, moon: 1200 });
      expect(g).toEqual(runs[0]);
      expect(fixtureProblems(cfg, g, { afterPlay: true })).toEqual([]);
    }
    // Without it: the free side only.
    let free = withCard({});
    free = R.claimCard(cfg, mark(cfg, free, LAST));
    expect(free.gems).toBe(start.gems + 100);
    expect(free.merge.luckySparks).toBe(start.merge.luckySparks + 6);
  });

  it('on the current card: the card gets it, nothing is added to the purse, and the rewards already reached can be claimed at once', () => {
    const g = withCard({ marks: 510, claimedFree: 11 });
    const { g: x, gave } = R.giveMoonCard(cfg, g, 1);
    expect(gave).toEqual({ stones: 0, sparks: 0, card: 1, banked: false, readyStones: 405, readySparks: 4 });
    expect(x.merge.card).toEqual({ ...g.merge.card, moon: true });
    expect({ ...x, merge: { ...x.merge, card: g.merge.card } }).toEqual(g);
    expect(R.cardView(cfg, x)).toMatchObject({ moon: true, waiting: 11, claimFree: 0, claimMoon: 11, claimStones: 405, claimSparks: 4 });
    const claimed = R.claimCard(cfg, x);
    expect(claimed.gems - g.gems).toBe(405);
    expect(claimed.merge.luckySparks - g.merge.luckySparks).toBe(4);
  });

  it('a card left without its Moon Card and then granted pays the whole Moon side at once', () => {
    const left = R.nextCard(cfg, withCard({ marks: LAST + 20 }));
    expect(left.merge.card).toMatchObject({ n: 2, marks: 20, moon: false });
    const { g: x, gave } = R.giveMoonCard(cfg, left, 1);
    expect(gave).toEqual({ stones: 1200, sparks: 15, card: 1, banked: false, readyStones: 0, readySparks: 0 });
    expect(x.gems).toBe(left.gems + 1200);
    expect(x.merge.luckySparks).toBe(left.merge.luckySparks + 15);
    expect(x.merge.mstats.stones.moon).toBe(1200);
    // The card the player is on now is as it was: it has its own Moon Card to buy.
    expect(x.merge.card).toEqual(left.merge.card);
    expect({ ...x, gems: left.gems, merge: { ...x.merge, luckySparks: left.merge.luckySparks, mstats: left.merge.mstats } }).toEqual(left);
    // Exactly what its button promised before the player moved on.
    const before = R.cardView(cfg, withCard({ marks: LAST + 20 }));
    expect([gave.stones, gave.sparks]).toEqual([before.moonAllStones, before.moonAllSparks]);
    // Two cards on: still that card's whole Moon side.
    const far = R.nextCard(cfg, { ...left, merge: { ...left.merge, card: { ...left.merge.card, marks: LAST } } });
    expect(far.merge.card.n).toBe(3);
    expect(R.giveMoonCard(cfg, far, 1).gave).toEqual({ stones: 1200, sparks: 15, card: 1, banked: false, readyStones: 0, readySparks: 0 });
    expect(R.giveMoonCard(cfg, far, 2).gave).toEqual({ stones: 1200, sparks: 15, card: 2, banked: false, readyStones: 0, readySparks: 0 });
  });

  it('a second grant for one card is kept for the next card, and the next card uses it', () => {
    const g = withCard({ marks: 300 });
    const first = R.giveMoonCard(cfg, g, 1);
    const second = R.giveMoonCard(cfg, first.g, 1);
    // A kept one went to no card yet: `card` is null (the receipt says "kept for your next card").
    expect(second.gave).toEqual({ stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 });
    expect(second.g.merge.card).toMatchObject({ n: 1, moon: true, banked: 1 });
    expect(second.g.gems).toBe(g.gems);
    expect(R.cardView(cfg, second.g)).toMatchObject({ moon: true, banked: 1 });
    // The next card starts with it; nothing is kept any more.
    const full = { ...second.g, merge: { ...second.g.merge, card: { ...second.g.merge.card, marks: LAST } } };
    const next = R.nextCard(cfg, full);
    expect(next.merge.card).toEqual({ n: 2, marks: 0, moon: true, banked: 0, claimedFree: 0, claimedMoon: 0 });
    // Two payments, two Moon sides: 2,400 Moonstones in all once the second card is full.
    const done = R.claimCard(cfg, { ...next, merge: { ...next.merge, card: { ...next.merge.card, marks: LAST } } });
    expect(done.merge.mstats.stones.moon).toBe(2400);
  });

  it('the four cases of 1.4: a card that was left pays its Moon side whole ONCE; a second payment for it goes to the current card, or is kept', () => {
    // What ./paid.ts writes after each grant: the entry of the Moon Card that went to `gave.card`.
    const entered = (g: R.MergeGame, txId: string, quoted: number, gave: R.PaidGave): R.MergeGame => ({
      ...g,
      merge: { ...g.merge, paid: { ...g.merge.paid, ledger: [...g.merge.paid.ledger, { txId, product: P.moonCard, quote: `q${g.merge.paid.ledger.length + 1}`, what: { kind: 'moonCard', card: quoted }, purchasedMs: null, gave, seen: true, late: false }] } },
    });
    const grant = (g: R.MergeGame, txId: string, quoted: number) => {
      const r = R.giveMoonCard(cfg, g, quoted);
      return { g: entered(r.g, txId, quoted, r.gave), gave: r.gave };
    };
    // Card 1 was left without its Moon Card; the player is on card 2 with 150 marks (five rewards reached, none claimed on the Moon side).
    const left = R.nextCard(cfg, withCard({ marks: LAST }));
    const on2 = { ...left, merge: { ...left.merge, card: { ...left.merge.card, marks: 150 } } };
    // Case 3: the first payment for card 1 pays its whole Moon side at once.
    const first = grant(on2, 'tx-1', 1);
    expect(first.gave).toEqual({ stones: 1200, sparks: 15, card: 1, banked: false, readyStones: 0, readySparks: 0 });
    expect(first.g.merge.card).toEqual(on2.merge.card);
    // Case 4, as case 1: a second payment for card 1 finds that entry and goes to the current card, which has none.
    const second = grant(first.g, 'tx-2', 1);
    expect(second.gave).toEqual({ stones: 0, sparks: 0, card: 2, banked: false, readyStones: 185, readySparks: 2 });
    expect(second.g.merge.card).toEqual({ ...on2.merge.card, moon: true });
    expect(second.g.gems).toBe(first.g.gems);
    // Case 4, as case 2: a third payment for card 1 finds the current card with its Moon Card: kept for the next card.
    const third = grant(second.g, 'tx-3', 1);
    expect(third.gave).toEqual({ stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 });
    expect(third.g.merge.card).toEqual({ ...on2.merge.card, moon: true, banked: 1 });
    // Three payments, three Moon sides in the end and never one more: 1,200 at once, card 2's as it fills, one kept.
    expect(third.g.merge.mstats.stones.moon).toBe(1200);
    // "An entry for that card" is the card a Moon Card WENT to: the second payment was quoted for card 1 and went to card 2,
    // so once card 2 is left a payment quoted for card 2 is a second one for it (case 4), not card 2's whole side again.
    const on3 = R.nextCard(cfg, { ...third.g, merge: { ...third.g.merge, card: { ...third.g.merge.card, marks: LAST } } });
    expect(on3.merge.card).toMatchObject({ n: 3, moon: true, banked: 0 });
    const late = grant(on3, 'tx-4', 2);
    expect(late.gave).toEqual({ stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 });
    // A kept one is no entry "for that card": with only a banked entry, the card that was left is still paid whole.
    const onlyKept = entered(on2, 'tx-k', 1, { stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 });
    expect(R.giveMoonCard(cfg, onlyKept, 1).gave).toMatchObject({ stones: 1200, sparks: 15, card: 1 });
    // Another product's entry, or a Moon Card that went to another card, says nothing about card 1.
    const other = entered(on2, 'tx-o', 2, { stones: 0, sparks: 0, card: 2, banked: false, readyStones: 0, readySparks: 0 });
    expect(R.giveMoonCard(cfg, other, 1).gave).toMatchObject({ stones: 1200, card: 1 });
    // Case 1 and case 2 on the current card never read the ledger: an entry for the current card changes neither.
    expect(R.giveMoonCard(cfg, other, 2).gave).toMatchObject({ stones: 0, card: 2, banked: false, readyStones: 185, readySparks: 2 });
  });

  it('is never refused and never lost: a number that cannot be reads as the current card; a game without a card keeps it', () => {
    const g = withCard({ n: 3, marks: 40 });
    for (const bad of [0, -1, 4, 99, 1.5, NaN, Infinity]) {
      const r = R.giveMoonCard(cfg, g, bad);
      // Card 3 with 40 marks has reached two rewards: 70 Moonstones of its Moon side became claimable.
      expect(r.gave, String(bad)).toEqual({ stones: 0, sparks: 0, card: 3, banked: false, readyStones: 70, readySparks: 0 });
      expect(r.g.merge.card.moon).toBe(true);
    }
    const off = withCard({}, {}, plain);
    const kept = R.giveMoonCard(plain, off, 1);
    expect(kept.gave).toEqual({ stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 });
    expect(kept.g.merge.card.banked).toBe(1);
    // Every grant returns a new game: a paid transaction always changes something.
    for (const [state, card] of [[g, 3], [g, 1], [R.giveMoonCard(cfg, g, 3).g, 3], [off, 1]] as const) expect(R.giveMoonCard(state === off ? plain : cfg, state, card).g).not.toBe(state);
    // The count of kept Moon Cards stops at the most a save is read back with (99; no play comes near it), so a reload
    // never loses what play counted: 98 becomes 99 and is read back as 99, and 99 stays.
    expect(R.BANKED_MAX).toBe(99);
    const many = R.giveMoonCard(cfg, withCard({ marks: 40, moon: true, banked: 98 }), 1).g;
    expect(many.merge.card.banked).toBe(99);
    expect(R.readCard(cfg, JSON.parse(JSON.stringify(many.merge.card))).banked).toBe(99);
    const most = R.giveMoonCard(cfg, many, 1);
    expect(most.g.merge.card.banked).toBe(99);
    expect(most.g).not.toBe(many);
    expect(fixtureProblems(cfg, most.g, { afterPlay: true })).toEqual([]);
  });

  it('"standing" COUNTS the standing quotes of the Moon Card made ON THIS CARD in merge.paid: open and waiting stand, an old one does not', () => {
    const quote = (state: R.PendingQuote['state'], product: string = P.moonCard, id = 'q1'): R.PendingQuote => ({ id, product, atMs: FIXTURE_NOW, askedMs: FIXTURE_NOW, known: [], state, wait: null, told: false, what: { kind: 'moonCard', card: 1 } });
    const withQuote = (...qs: R.PendingQuote[]) => withCard({ marks: 40 }, { paid: { pending: qs } });
    expect(R.cardView(cfg, withCard({ marks: 40 }))).toMatchObject({ standing: 0, standingEarlier: 0 });
    expect(R.cardView(cfg, withQuote(quote('open')))).toMatchObject({ standing: 1, standingEarlier: 0 });
    expect(R.cardView(cfg, withQuote(quote('waiting')))).toMatchObject({ standing: 1, standingEarlier: 0 });
    expect(R.cardView(cfg, withQuote(quote('old')))).toMatchObject({ standing: 0, standingEarlier: 0 });
    // A count, not a flag: every purchase on its way, and no old one.
    expect(R.cardView(cfg, withQuote(quote('waiting'), quote('old', P.moonCard, 'q2'), quote('open', P.moonCard, 'q3'), quote('waiting', P.moonCard, 'q4')))).toMatchObject({ standing: 3, standingEarlier: 0 });
    // Another product's quote is not the card's.
    expect(R.cardView(cfg, withQuote(quote('waiting', P.moonPack)))).toMatchObject({ standing: 0, standingEarlier: 0 });
    const g = withQuote(quote('waiting'));
    expect(R.quoteStands(g, P.moonCard)).toBe(true);
    expect(R.standingQuotes(g, P.moonCard)).toBe(1);
    expect(R.cardView(cfg, g).standing).toBe(R.paidView(cfg, g, P.moonCard, FIXTURE_NOW).standing);
    expect(R.quoteKept(withQuote(quote('old')), P.moonCard)).toBe(true);
    expect(R.quotesOf(g, P.moonPack)).toEqual([]);
    // The line above "Next card" (5.3) reads it: a Moon Card bought for this card is on its way.
    const full = withCard({ marks: LAST }, { paid: { pending: [quote('waiting')] } });
    expect(R.cardView(cfg, full)).toMatchObject({ full: true, standing: 1, standingEarlier: 0, nextLeavesMoon: true });
  });

  it('a Moon Card "on its way" is one bought for THIS card: a purchase that stands for an earlier card is counted apart (`standingEarlier`)', () => {
    const T0 = FIXTURE_NOW;
    // Card 1 waited full with 3,400 marks; its Moon Card is asked for and the store has not answered (a request for approval).
    let g = withCard({ marks: 2 * LAST + 100 });
    g = R.quotePaid(cfg, g, P.moonCard, T0, [], T0);
    g = R.settlePaid(cfg, g, 'pending', { product: P.moonCard, atMs: T0 });
    expect(g.merge.paid.pending.map((q) => [q.id, q.state, q.what])).toEqual([['q1', 'waiting', { kind: 'moonCard', card: 1 }]]);
    expect(R.cardView(cfg, g)).toMatchObject({ n: 1, full: true, standing: 1, standingEarlier: 0 });
    // "Next card": card 2 starts with the 1,750 marks beyond the last reward, so it is full at once, with no Moon Card of its
    // own on its way. The purchase that stands is card 1's: "Next card" WOULD close card 2's Moon side, and the view says so.
    g = R.nextCard(cfg, g);
    const second = R.cardView(cfg, g);
    expect(second).toMatchObject({ n: 2, marks: LAST + 100, full: true, moon: false, standing: 0, standingEarlier: 1, nextLeavesMoon: true });
    // The refusal of a Buy stays per product: one purchase of the Moon Card waits, whichever card it was made on.
    expect(R.paidView(cfg, g, P.moonCard, T0 + 3_600_000)).toEqual({ standing: 1, waiting: true, lapsed: false, refusal: 'waiting' });
    expect(R.standingQuotes(g, P.moonCard)).toBe(1);
    // A day later the Buy is free again: a Moon Card asked for ON card 2 is card 2's, and each is counted where it belongs.
    const T1 = T0 + 25 * 3_600_000;
    expect(R.paidRefusal(cfg, g, P.moonCard, T1)).toBe(null);
    let both = R.quotePaid(cfg, g, P.moonCard, T1, [], T1);
    expect(R.cardView(cfg, both)).toMatchObject({ n: 2, standing: 1, standingEarlier: 1 });
    both = R.settlePaid(cfg, both, 'pending', { product: P.moonCard, atMs: T1 });
    expect(both.merge.paid.pending.map((q) => [q.id, q.state, q.what])).toEqual([['q1', 'waiting', { kind: 'moonCard', card: 1 }], ['q2', 'waiting', { kind: 'moonCard', card: 2 }]]);
    expect(R.cardView(cfg, both)).toMatchObject({ n: 2, standing: 1, standingEarlier: 1 });
    expect(R.paidView(cfg, both, P.moonCard, T1).standing).toBe(2);
    // A quote made on card 2 alone: 1 and 0.
    let alone = withCard({ n: 2, marks: 40 });
    alone = R.settlePaid(cfg, R.quotePaid(cfg, alone, P.moonCard, T0, [], T0), 'unconfirmed', { product: P.moonCard, atMs: T0 });
    expect(R.cardView(cfg, alone)).toMatchObject({ n: 2, standing: 1, standingEarlier: 0 });
    // On card 3 both are earlier cards' purchases.
    const third = R.nextCard(cfg, both);
    expect(R.cardView(cfg, third)).toMatchObject({ n: 3, standing: 0, standingEarlier: 2 });
    // A quote the 72 hours made old stands for neither count, on its own card or after it.
    const old = R.afterListingPaid(cfg, both, { txs: [], fresh: true, requestMs: T1 + 73 * 3_600_000 }, T1 + 73 * 3_600_000);
    expect(old.merge.paid.pending.map((q) => q.state)).toEqual(['old', 'old']);
    expect(R.cardView(cfg, old)).toMatchObject({ standing: 0, standingEarlier: 0 });
    // What each count says is what the grant does: card 1's purchase pays card 1's whole Moon side at once, card 2's goes onto card 2.
    const first = R.grantPaid(cfg, g, { productId: P.moonCard, txId: 'tx-card-1', purchasedMs: T0 + 60_000, own: null });
    expect(first.merge.paid.ledger.at(-1)!.gave).toMatchObject({ stones: 1200, sparks: 15, card: 1 });
    expect(R.cardView(cfg, first)).toMatchObject({ n: 2, moon: false, standing: 0, standingEarlier: 0, nextLeavesMoon: true });
    const own = R.grantPaid(cfg, alone, { productId: P.moonCard, txId: 'tx-card-2', purchasedMs: T0 + 60_000, own: null });
    expect(own.merge.paid.ledger.at(-1)!.gave).toMatchObject({ stones: 0, sparks: 0, card: 2 });
    expect(R.cardView(cfg, own)).toMatchObject({ n: 2, moon: true, standing: 0, standingEarlier: 0 });
  });

  it('a quote that names a card that cannot be counts as this card\'s, exactly as the grant reads it', () => {
    const quote = (card: number, id: string): R.PendingQuote => ({ id, product: P.moonCard, atMs: FIXTURE_NOW, askedMs: FIXTURE_NOW, known: [], state: 'waiting', wait: 'pending', told: false, what: { kind: 'moonCard', card } });
    for (const [card, on] of [[2, 'this'], [1, 'earlier'], [3, 'this'], [7, 'this'], [0, 'this'], [-1, 'this'], [1.5, 'this'], [Number.NaN, 'this']] as const) {
      const g = withCard({ n: 2, marks: 40 }, { paid: { pending: [quote(card, 'q1')] } });
      expect(R.cardView(cfg, g), String(card)).toMatchObject(on === 'this' ? { standing: 1, standingEarlier: 0 } : { standing: 0, standingEarlier: 1 });
      // The grant puts it where the view said it was going: onto this card, or as the earlier card's whole Moon side.
      const gave = R.grantPaid(cfg, g, { productId: P.moonCard, txId: 'tx-1', purchasedMs: null, own: null }).merge.paid.ledger.at(-1)!.gave;
      expect(gave, String(card)).toMatchObject(on === 'this' ? { stones: 0, card: 2, banked: false } : { stones: 1200, sparks: 15, card: 1 });
    }
    // Both counts together are every standing purchase of the Moon Card (what the per-product rules count).
    const mixed = withCard({ n: 3, marks: 40 }, { paid: { pending: [quote(1, 'q1'), quote(2, 'q2'), quote(3, 'q3'), { ...quote(3, 'q4'), state: 'old' }] } });
    const v = R.cardView(cfg, mixed);
    expect(v).toMatchObject({ standing: 1, standingEarlier: 2 });
    expect(v.standing + v.standingEarlier).toBe(R.standingQuotes(mixed, P.moonCard));
  });
});

describe('a game without a card, and one that does not sell the Moon Card', () => {
  it('with no reward in the content the whole card is off: nothing shows, nothing marks, nothing is claimed', () => {
    const g = ready(plain, 500);
    expect(R.cardView(plain, g)).toEqual({
      on: false, started: false, n: 1, marks: 0, full: false, reached: 0, size: 0, stepDone: 0, stepSize: 0, toNext: 0, toLast: 0, waiting: 0,
      claimFree: 0, claimMoon: 0, claimStones: 0, claimSparks: 0, moon: false, banked: 0, moonSold: false, moonAllStones: 0, moonAllSparks: 0,
      moonNowStones: 0, moonNowSparks: 0, moonLaterStones: 0, moonLaterSparks: 0, standing: 0, standingEarlier: 0, nextLeavesMoon: false, first: false,
    });
    expect(R.cardRows(plain, g)).toEqual([]);
    expect(R.cardStarted(plain, g)).toBe(false);
    expect(R.cardMarksFor(plain, { gold: true })).toBe(0);
    // A paid ticket's events are what they were before the card existed.
    const ev: R.MergeEvent[] = [];
    const x = pay(plain, ready(plain, 40), 0, ev);
    expect(x.merge.card).toEqual(R.NEW_CARD);
    expect(ev.map((e) => e.type)).toEqual(['lineFill', 'ticketPaid']);
    expect(R.cardTicket(plain, g, { gold: true })).toBe(g);
    expect(R.claimCard(plain, g)).toBe(g);
    expect(R.nextCard(plain, g)).toBe(g);
  });

  it('a game that does not sell the Moon Card still has the free Loyalty Card', () => {
    const free: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== P.moonCard) } } };
    expect(R.onSale(free, P.moonCard)).toBe(false);
    const g = mark(free, withCard({}, {}, free), LAST);
    const v = R.cardView(free, g);
    expect(v).toMatchObject({ on: true, started: true, full: true, moonSold: false, nextLeavesMoon: false, waiting: 30, claimStones: 100, claimSparks: 6 });
    expect(R.claimCard(free, g).merge.mstats.stones).toMatchObject({ card: 100, moon: 0 });
    expect(R.nextCard(free, g).merge.card.n).toBe(2);
    expect(R.cardView(cfg, g).moonSold).toBe(true);
  });
});

describe('what never moves the card', () => {
  it('ticks and time away: tick(a + b) = tick(a) then tick(b) with a card part filled, and the card as it was', () => {
    const g = { ...mergeFixtures(cfg).festivalNear };
    expect(g.merge.card).toMatchObject({ marks: 408, claimedFree: 7 });
    const one = R.advanceMerge(cfg, g, 96, 0);
    const two = R.advanceMerge(cfg, R.advanceMerge(cfg, g, 32, 0), 64, 0);
    expect(two).toEqual(one);
    expect(one.merge.card).toEqual(g.merge.card);
    let x = g;
    for (let i = 0; i < 300; i++) x = R.advanceMerge(cfg, x, 1.5, 0);
    expect(x.merge.card).toEqual(g.merge.card);
    const away = R.mergeOffline(cfg, g, FIXTURE_NOW + 5 * 3600_000);
    expect(away.game.merge.card).toEqual(g.merge.card);
    expect(away.game.merge.paid).toEqual(g.merge.paid);
  });

  it('a season close keeps all of it, and the lists say so', () => {
    const near = mergeFixtures(cfg).festivalNear;
    const full: R.MergeGame = { ...near, merge: { ...near.merge, card: { ...near.merge.card, moon: true, banked: 1 }, festival: { lines: near.merge.festival.lines.map((l) => ({ ...l, filled: true })), filledAt: 9000 } } };
    const ev: R.MergeEvent[] = [];
    const after = R.closeSeason(cfg, full, 0, ev);
    expect(after.merge.season).toBe(1);
    expect(after.merge.card).toEqual(full.merge.card);
    expect(after.merge.moonPack).toEqual(full.merge.moonPack);
    expect(after.merge.paid).toEqual(full.merge.paid);
    expect(ev.some((e) => e.type === 'cardMark' || e.type === 'cardClaimed' || e.type === 'cardNext' || e.type === 'moonPackAdd')).toBe(false);
    expect(R.SEASON_STAYS.find((x) => x.id === 'loyaltyCard')).toEqual({ id: 'loyaltyCard', fields: ['merge.card'] });
    expect(fixtureProblems(cfg, after, { afterPlay: true })).toEqual([]);
  });

  it('a player who uses none of it plays exactly as before: the same game with and without the card, the three blocks apart', () => {
    for (const seed of [3, 2026]) {
      const rnd = testPrng(seed);
      let a = mergeState(plain, { seed });
      let b = mergeState(cfg, { seed });
      let marks = 0;
      for (let step = 0; step < 4000; step++) {
        const r = rnd();
        if (r < 0.4) {
          const dt = 0.25 + rnd() * 3;
          a = R.advanceMerge(plain, a, dt, 0);
          b = R.advanceMerge(cfg, b, dt, 0);
        } else {
          // Every action of the simple player but the card's own two (the last band of its mix).
          const pick = rnd() * 0.996;
          const ev: R.MergeEvent[] = [];
          a = playOnce(plain, a, pick);
          b = playOnce(cfg, b, pick, ev);
          marks += ev.filter((e) => e.type === 'cardMark').length;
        }
        if (step % 500 === 0) expect({ ...b, merge: { ...b.merge, card: a.merge.card, moonPack: a.merge.moonPack } }, `seed ${seed} step ${step}`).toEqual(a);
      }
      expect({ ...b, merge: { ...b.merge, card: a.merge.card, moonPack: a.merge.moonPack } }).toEqual(a);
      // It was a real game: the card was marked in one and not in the other.
      expect(marks).toBeGreaterThan(20);
      expect(b.merge.card.marks).toBeGreaterThan(20);
      expect(a.merge.card).toEqual(R.NEW_CARD);
      expect(b.merge.mstats.stones.card + b.merge.mstats.stones.moon).toBe(0);
    }
  }, 120_000);
});

describe('saves: the card is not the board\'s (the whole of it: repairKept.test.ts)', () => {
  const base = (g: R.MergeGame) => ({ ...baseGameState(FIXTURE_NOW), gems: g.gems, stats: { ...baseGameState(FIXTURE_NOW).stats, playSeconds: g.stats.playSeconds } });
  const load = (g: R.MergeGame, change: (raw: { merge: Record<string, unknown> }) => void = () => {}) => {
    const raw = JSON.parse(JSON.stringify(g)) as { merge: Record<string, unknown> };
    change(raw);
    return mergeEngineMode.reconcile(cfg, base(g), raw) as R.MergeGame;
  };
  const g = withCard({ n: 2, marks: 333, moon: true, banked: 1, claimedFree: 8, claimedMoon: 5 });

  it('a save from before the card gets a new one; a reload keeps every field exactly; a broken number is repaired by itself', () => {
    expect(load(g, (raw) => delete raw.merge.card).merge.card).toEqual(R.NEW_CARD);
    expect(load(g).merge.card).toEqual(g.merge.card);
    expect(load(load(g)).merge.card).toEqual(g.merge.card);
    // Marks that cannot be read are those of the last reward a counter says was claimed (reward 8 stands at 330): what was claimed was reached.
    const broken = load(g, (raw) => Object.assign(raw.merge.card as object, { marks: 'many', banked: -3 }));
    expect(broken.merge.card).toEqual({ n: 2, marks: 330, moon: true, banked: 0, claimedFree: 8, claimedMoon: 5 });
    // A counter beyond the table stays inside it, and the marks follow it (never a reward paid twice).
    expect(load(g, (raw) => Object.assign(raw.merge.card as object, { marks: 'many', claimedFree: 99 })).merge.card).toEqual({ n: 2, marks: LAST, moon: true, banked: 1, claimedFree: 30, claimedMoon: 5 });
    // With readable marks the claims stay inside the rewards they have reached (333 marks: eight).
    expect(load(g, (raw) => Object.assign(raw.merge.card as object, { claimedFree: 99 })).merge.card).toEqual({ ...g.merge.card, claimedFree: 8 });
    expect(broken.merge.board).toEqual(load(g).merge.board);
    expect(fixtureProblems(cfg, broken, { afterPlay: true })).toEqual([]);
  });

  it('a save whose board cannot be used keeps the card: it has started whatever the new count says', () => {
    const back = load(g, (raw) => (raw.merge.board = 'gone'));
    expect(back.merge.feats.tickets).toBe(0);
    expect(back.merge.card).toEqual(g.merge.card);
    expect(R.cardStarted(cfg, back)).toBe(true);
    expect(R.cardView(cfg, back)).toMatchObject({ n: 2, marks: 333, moon: true, banked: 1, waiting: 3 });
    expect(fixtureProblems(cfg, back)).toEqual([]);
  });
});

describe('the content lint of 3.3', () => {
  const parsed = MergeSchema.parse(JSON.parse(JSON.stringify({ ...MERGE_STARTING_CONTENT })));
  const sold = MERGE_TEST_PRODUCTS.map((p) => ({ ...p }));
  const withShop = (shop: Partial<typeof parsed.shop>) => ({ ...parsed, shop: { ...parsed.shop, ...shop } });
  const withCardBlock = (card: Partial<typeof parsed.shop.card>) => withShop({ card: { ...parsed.shop.card, ...card } });
  const tier = (i: number, patch: Partial<(typeof parsed.shop.card.tiers)[number]>) => withCardBlock({ tiers: parsed.shop.card.tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)) });

  it('the shipped numbers lint clean, alone and against the fourteen products', () => {
    expect(lintMerge(parsed)).toEqual([]);
    expect(lintMergeProducts(parsed, sold)).toEqual([]);
    // The test content with the frozen round, too.
    const frozen = MergeSchema.parse(JSON.parse(JSON.stringify({ ...MERGE_STARTING_CONTENT, ...MERGE_TEST_ROUND2 })));
    expect(lintMerge(frozen)).toEqual([]);
    expect(lintMergeProducts(frozen, sold)).toEqual([]);
  });

  it('the start comes after the starter offer; a ticket marks at least 1 and the gold ticket no less', () => {
    expect(lintMerge(withShop({ startAfterTickets: 12 })).join('\n')).toMatch(/shop\.startAfterTickets = 12 must be above shop\.welcomeAfterTickets = 12/);
    expect(lintMerge(withShop({ startAfterTickets: 13 }))).toEqual([]);
    expect(lintMerge(withCardBlock({ marks: { ticket: 0, gold: 3 } })).join('\n')).toMatch(/1 <= ticket <= gold/);
    expect(lintMerge(withCardBlock({ marks: { ticket: 4, gold: 3 } })).join('\n')).toMatch(/shop\.card\.marks: a ticket marks 4 and the gold ticket 3/);
    expect(lintMerge(withCardBlock({ marks: { ticket: 2, gold: 2 } }))).toEqual([]);
  });

  it('the counts of marks rise strictly; at most 60 rewards; the free side gives something somewhere', () => {
    expect(lintMerge(tier(3, { at: 60 })).join('\n')).toMatch(/shop\.card\.tiers\[3\]\.at = 60 is not above the reward before it \(60\)/);
    const many = withCardBlock({ tiers: Array.from({ length: 61 }, (_, i) => ({ at: 10 * (i + 1), free: { stones: 1, sparks: 0 }, moon: { stones: 30, sparks: 0 } })) });
    expect(lintMerge(many).join('\n')).toMatch(/61 rewards: a card holds at most 60/);
    const none = withCardBlock({ tiers: parsed.shop.card.tiers.map((t) => ({ ...t, free: { stones: 0, sparks: 0 } })) });
    expect(lintMerge(none).join('\n')).toMatch(/the free side gives nothing on any reward/);
    // A card that is off needs no free side.
    expect(lintMerge(withCardBlock({ tiers: [] }))).toEqual([]);
  });

  it('a side is a fixed whole number of Moonstones and of Lucky Sparks and nothing else: a clock, a stock or odds do not parse', () => {
    const raw = () => JSON.parse(JSON.stringify(MERGE_STARTING_CONTENT)) as { shop: { card: { tiers: Record<string, unknown>[]; [k: string]: unknown } } };
    const bad: ((c: ReturnType<typeof raw>['shop']['card']) => void)[] = [
      (c) => (c.tiers[0].free = { stones: 2, sparks: 0, coins: 50 }),
      (c) => (c.tiers[0].moon = { stones: 35, sparks: 0, odds: 0.5 }),
      (c) => (c.tiers[0].until = '2027-01-01'),
      (c) => (c.tiers[0].stock = 100),
      (c) => (c.endsAt = 1_800_000_000_000),
      (c) => (c.tiers[0].free = { stones: 2.5, sparks: 0 }),
      (c) => (c.tiers[0].free = { stones: -1, sparks: 0 }),
      (c) => (c.tiers[0].at = 0),
    ];
    for (const breakIt of bad) {
      const content = raw();
      breakIt(content.shop.card);
      expect(MergeSchema.safeParse(content).success, breakIt.toString()).toBe(false);
    }
    expect(MergeSchema.safeParse(raw()).success).toBe(true);
  });

  it('with the Moon Card on sale: there is a card, every reward has a Moon side, and the Moon side is worth at least the pack at its price', () => {
    const problems = (m: typeof parsed) => lintMergeProducts(m, sold).join('\n');
    expect(problems(withCardBlock({ tiers: [] }))).toMatch(/\(the Moon Card\) is sold but shop\.card\.tiers is empty/);
    expect(problems(tier(6, { moon: { stones: 0, sparks: 0 } }))).toMatch(/shop\.card\.tiers\[6\]: the Moon side gives nothing/);
    // $4.99 buys 480 Moonstones as a pack (the Jar): a Moon side of 479 in all is refused, 480 is not.
    const thin = (stones: number) => withCardBlock({ tiers: parsed.shop.card.tiers.map((t, i) => ({ ...t, moon: { stones: i === 0 ? stones : 0, sparks: 1 } })) });
    expect(problems(thin(479))).toMatch(/the Moon side gives 479 Moonstones in all, fewer than the 480\.0 the Moon Card's listed price buys as a pack/);
    expect(problems(thin(480))).not.toMatch(/fewer than the/);
    // Not sold: none of it applies, and the free card alone lints clean.
    const unsold = sold.filter((p) => p.id !== P.moonCard);
    expect(lintMergeProducts(tier(6, { moon: { stones: 0, sparks: 0 } }), unsold)).toEqual([]);
    expect(lintMergeProducts(withCardBlock({ tiers: [] }), unsold)).toEqual([]);
  });

  it('Moonstones cannot buy Moonstones: a called dragon and a bought line are worth less in marks than they cost', () => {
    // Today: V = 1,300 / 1,650 = 0.788 a mark; a gold ticket 3 × V + 3 in the Moon Pack = 5.36 < 10; a ticket V + 1 = 1.79 < 4.
    expect(lintMergeProducts(parsed, sold)).toEqual([]);
    const cheapDragon = withShop({ adStones: { ...parsed.shop.adStones, callDragon: 5 } });
    expect(lintMergeProducts(cheapDragon, sold).join('\n')).toMatch(/"Call the dragon" costs 5 Moonstones \(shop\.adStones\.callDragon\) and its gold ticket is worth 5\.4 in marks and in the Moon Pack: Moonstones must not buy Moonstones/);
    // Without the Moon Card and the Moon Pack on sale the same ticket is worth 3 × 100 / 1,650 = 0.18.
    const freeOnly = sold.filter((p) => p.id !== P.moonCard && p.id !== P.moonPack);
    expect(lintMergeProducts(cheapDragon, freeOnly)).toEqual([]);
    expect(lintMergeProducts(withShop({ adStones: { ...parsed.shop.adStones, fillLine: 1 } }), sold).join('\n')).toMatch(/"Fill one line" costs 1 Moonstones \(shop\.adStones\.fillLine\) and the ticket it finishes is worth 1\.8/);
    // A gold ticket that marks ten times is worth 10 × 0.788 + 3 = 10.9 Moonstones: more than the dragon costs.
    expect(lintMergeProducts(withCardBlock({ marks: { ticket: 1, gold: 10 } }), sold).join('\n')).toMatch(/its gold ticket is worth 10\.9/);
  });
});

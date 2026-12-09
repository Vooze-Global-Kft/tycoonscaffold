/**
 * The Moon Pack (docs/design/market-round2.md section 4, Decision M62; src/engine/merge/moonPack.ts):
 * every rule with its refusals.
 * - its numbers: a ticket adds 1, the gold ticket 3; the first one starts with 200; for sale from
 *   300; it holds at most 600;
 * - the start: the first 30 paid tickets add nothing, ticket 31 is the first; one that was bought,
 *   holds more than a first one's 200 or has a quote has started whatever the count;
 * - growth: only by a paid ticket, up to the cap, where it stops; the one event with its picture's
 *   step and the ticket that first makes it for sale;
 * - shown = given: every figure of `moonPackView` at 0, at the start, at `min` and at the cap, and
 *   what a granted transaction gives against what the button showed;
 * - what is in it is not the player's: it is in no figure of what they hold until it is bought;
 * - a game that does not sell it has none; a season close, ticks and time away never move it; the
 *   content lint of 4.2.
 * Every rule is the real one, on the frozen test content with the second round's numbers
 * (`mergeSellingConfig`); saves are in repairKept.test.ts.
 */
import { describe, expect, it } from 'vitest';
import { MERGE_STARTING_CONTENT } from '../../config/merge.content';
import { MergeSchema, lintMerge, lintMergeProducts } from '../../config/schema.merge';
import { FIXTURE_NOW, MERGE_TEST_PRODUCTS, type MergeDesc, baseGameState, fixtureProblems, mergeFixtures, mergeSellingConfig, mergeState, mergeTestConfig } from '../fixtures/merge';
import * as R from '../merge';
import { mergeEngineMode } from '../mergeMode';

const cfg = mergeSellingConfig();
const plain = mergeTestConfig();
const P = cfg.merge.products;
const K = cfg.merge.shop.moonPack;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

/** A state with `paid` tickets paid so far and two one-line tickets waiting with their goods on the board (the second one the Parade's gold ticket when `gold`). */
function ready(c: R.MergeConfig, paid: number, extra: Partial<MergeDesc> = {}): R.MergeGame {
  return mergeState(c, { clock: 100, chains: [{ c: 0, gear: 1, best: 5 }], goods: [[14, 0, 3], [15, 0, 2]], counters: [[[0, 3]], [[0, 2]]], lanterns: [1, 2], feats: { tickets: paid }, ...extra });
}
const pay = (c: R.MergeConfig, g: R.MergeGame, counter: 0 | 1, ev?: R.MergeEvent[]) => R.dropAt(c, g, counter === 0 ? 14 : 15, { kind: 'counter', counter }, ev).game;
/** A started game (100 tickets paid) whose Moon Pack is as described. */
const holding = (stones: number, bought = 0, extra: Partial<MergeDesc> = {}) => mergeState(cfg, { clock: 100, feats: { tickets: 100 }, moonPack: { stones, bought }, ...extra });
const quoteOf = (state: R.PendingQuote['state'], product: string, shown = 300): R.PendingQuote => ({ id: 'q1', product, atMs: FIXTURE_NOW, askedMs: FIXTURE_NOW, known: [], state, wait: null, told: false, what: { kind: 'moonPack', shown } });

describe('its numbers (4.1)', () => {
  it('a ticket adds 1 and the gold ticket 3; the first one starts with 200; for sale from 300; it holds 600', () => {
    expect(K).toEqual({ ticket: 1, gold: 3, start: 200, min: 300, cap: 600 });
    // The schema's defaults (a game.json without the block) and the shipped content are the same five numbers.
    expect(plain.merge.shop.moonPack).toEqual(K);
    expect(MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_STARTING_CONTENT))).shop.moonPack).toEqual(K);
    expect(plain.merge.products.moonPack).toBe('night_moon_pack');
    expect(R.moonPackAddFor(cfg, { gold: false })).toBe(1);
    expect(R.moonPackAddFor(cfg, { gold: true })).toBe(3);
  });

  it('a new game has a first Moon Pack with 200 in it, none bought, and nothing of it is in what the player holds', () => {
    const g = mergeState(cfg, {});
    expect(g.merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(g.gems).toBe(cfg.merge.shop.startStones);
    expect(R.stonesOf(g)).toBe(10);
    expect(sum(g.merge.mstats.stones)).toBe(10);
    expect(g.merge.mstats.stones.moonPack).toBe(0);
    expect(R.freshMoonPack(cfg)).toEqual({ stones: 200, bought: 0 });
  });
});

describe('the start (4.1, 4.2): after 30 paid tickets', () => {
  it('tickets 1 to 30 add nothing; from the 30th it shows; ticket 31 is the first to add', () => {
    for (const paid of [0, 12, 29]) expect(R.moonPackStarted(cfg, ready(cfg, paid)), `${paid} tickets`).toBe(false);
    for (const paid of [30, 31, 900]) expect(R.moonPackStarted(cfg, ready(cfg, paid)), `${paid} tickets`).toBe(true);
    const ev: R.MergeEvent[] = [];
    const t29 = pay(cfg, ready(cfg, 28), 0, ev);
    const t30 = pay(cfg, t29, 1, ev);
    expect(t30.merge.feats.tickets).toBe(30);
    expect(t30.merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(R.moonPackStarted(cfg, t29)).toBe(false);
    expect(R.moonPackStarted(cfg, t30)).toBe(true);
    expect(ev.some((e) => e.type === 'moonPackAdd')).toBe(false);
    const ev31: R.MergeEvent[] = [];
    const t31 = pay(cfg, ready(cfg, 30), 0, ev31);
    expect(t31.merge.feats.tickets).toBe(31);
    expect(t31.merge.moonPack).toEqual({ stones: 201, bought: 0 });
    expect(ev31.filter((e) => e.type === 'moonPackAdd')).toEqual([{ type: 'moonPackAdd', stones: 1, held: 201, full: false, step: -1, forSale: false }]);
    expect(fixtureProblems(cfg, t31, { afterPlay: true })).toEqual([]);
  });

  it('the gold ticket adds 3', () => {
    const g = ready(cfg, 40, { gold: 1 });
    const ev: R.MergeEvent[] = [];
    const x = pay(cfg, pay(cfg, g, 0, ev), 1, ev);
    expect(x.merge.moonPack.stones).toBe(204);
    expect(ev.filter((e) => e.type === 'moonPackAdd').map((e) => (e.type === 'moonPackAdd' ? [e.stones, e.held] : []))).toEqual([[1, 201], [3, 204]]);
  });

  it('one that was bought, holds more than a first one\'s start or has a quote has started whatever the count', () => {
    // A save repaired to a fresh board: the count of paid tickets has begun again.
    const cases: [string, R.MergeGame][] = [
      ['bought once', ready(cfg, 0, { moonPack: { stones: 0, bought: 1 } })],
      ['more than the start in it', ready(cfg, 0, { moonPack: { stones: 201, bought: 0 } })],
      ['a quote that stands', ready(cfg, 0, { paid: { pending: [quoteOf('waiting', P.moonPack)] } })],
      ['an old quote', ready(cfg, 0, { paid: { pending: [quoteOf('old', P.moonPack)] } })],
    ];
    for (const [name, g] of cases) {
      expect(R.moonPackStarted(cfg, g), name).toBe(true);
      const ev: R.MergeEvent[] = [];
      const x = pay(cfg, g, 0, ev);
      expect(x.merge.feats.tickets).toBe(1);
      expect(x.merge.moonPack.stones, name).toBe(g.merge.moonPack.stones + 1);
      expect(ev.filter((e) => e.type === 'moonPackAdd'), name).toHaveLength(1);
    }
    // A first one at its start, with no quote, or with another product's: not yet.
    for (const g of [ready(cfg, 0), ready(cfg, 0, { moonPack: { stones: 150, bought: 0 } }), ready(cfg, 0, { paid: { pending: [quoteOf('waiting', P.moonCard)] } })]) {
      expect(R.moonPackStarted(cfg, g)).toBe(false);
      expect(pay(cfg, g, 0).merge.moonPack).toEqual(g.merge.moonPack);
    }
  });
});

describe('growth: only by a paid ticket, up to the cap', () => {
  it('its picture has four steps, and the event names a step only on the ticket that changes it', () => {
    const steps: number[] = [];
    let g = holding(0, 1);
    const changes: [number, number][] = [];
    const forSale: number[] = [];
    for (let i = 0; i < 650; i++) {
      const ev: R.MergeEvent[] = [];
      const before = g.merge.moonPack.stones;
      g = R.moonPackTicket(cfg, g, { gold: false }, ev);
      steps.push(R.moonPackView(cfg, g).step);
      if (before >= K.cap) {
        // Full: it stops growing; the same object and no event.
        expect(ev).toEqual([]);
        expect(g.merge.moonPack.stones).toBe(K.cap);
        continue;
      }
      expect(ev).toHaveLength(1);
      const e = ev[0];
      if (e.type !== 'moonPackAdd') throw new Error('not the Moon Pack event');
      expect(e).toMatchObject({ stones: 1, held: before + 1, full: before + 1 === K.cap });
      expect(e.step === -1 ? R.moonPackView(cfg, g).step : e.step).toBe(R.moonPackView(cfg, g).step);
      if (e.step !== -1) changes.push([e.held, e.step]);
      if (e.forSale) forSale.push(e.held);
    }
    // 0 under half of `min`, 1 under `min`, 2 for sale, 3 full.
    expect(changes).toEqual([[150, 1], [300, 2], [600, 3]]);
    expect(forSale).toEqual([300]);
    expect(steps[148]).toBe(0);
    expect(steps[149]).toBe(1);
    expect(steps[298]).toBe(1);
    expect(steps[299]).toBe(2);
    expect(steps[598]).toBe(2);
    expect(steps[599]).toBe(3);
    expect(g.merge.moonPack).toEqual({ stones: 600, bought: 1 });
    // Nothing was given: the purse and its ledger never moved.
    expect(g.gems).toBe(holding(0, 1).gems);
    expect(g.merge.mstats.stones).toEqual(holding(0, 1).merge.mstats.stones);
  });

  it('full, it stops: the same object, and a gold ticket just under the cap adds only what fits', () => {
    const full = holding(600);
    const ev: R.MergeEvent[] = [];
    expect(R.moonPackTicket(cfg, full, { gold: true }, ev)).toBe(full);
    expect(ev).toEqual([]);
    const near = holding(599);
    const x = R.moonPackTicket(cfg, near, { gold: true }, ev);
    expect(x.merge.moonPack.stones).toBe(600);
    expect(ev).toEqual([{ type: 'moonPackAdd', stones: 1, held: 600, full: true, step: 3, forSale: false }]);
    // The gold ticket that crosses `min`: for sale, and its picture changes.
    const ev2: R.MergeEvent[] = [];
    R.moonPackTicket(cfg, holding(298), { gold: true }, ev2);
    expect(ev2).toEqual([{ type: 'moonPackAdd', stones: 3, held: 301, full: false, step: 2, forSale: true }]);
  });

  it('an addition changes nothing but the Moon Pack', () => {
    const g = holding(250);
    const x = R.moonPackTicket(cfg, g, { gold: false });
    expect({ ...x, merge: { ...x.merge, moonPack: g.merge.moonPack } }).toEqual(g);
    expect(R.stonesOf(x)).toBe(R.stonesOf(g));
  });
});

describe('moonPackView: every figure its picture, its card and its button show', () => {
  it('at 0, at the start, just under and at `min`, and at the cap', () => {
    const view = (stones: number, bought: number) => R.moonPackView(cfg, holding(stones, bought));
    const base = { on: true, started: true, min: 300, cap: 600, ticket: 1, gold: 3, standing: false };
    expect(view(0, 1)).toEqual({ ...base, stones: 0, full: false, forSale: false, toMin: 300, step: 0, bought: 1, first: false });
    expect(view(200, 0)).toEqual({ ...base, stones: 200, full: false, forSale: false, toMin: 100, step: 1, bought: 0, first: true });
    expect(view(212, 0)).toMatchObject({ forSale: false, toMin: 88 });
    expect(view(299, 0)).toEqual({ ...base, stones: 299, full: false, forSale: false, toMin: 1, step: 1, bought: 0, first: true });
    expect(view(300, 0)).toEqual({ ...base, stones: 300, full: false, forSale: true, toMin: 0, step: 2, bought: 0, first: true });
    expect(view(412, 2)).toEqual({ ...base, stones: 412, full: false, forSale: true, toMin: 0, step: 2, bought: 2, first: false });
    expect(view(600, 0)).toEqual({ ...base, stones: 600, full: true, forSale: true, toMin: 0, step: 3, bought: 0, first: true });
    for (const v of Object.values(view(300, 0))) expect(['number', 'boolean']).toContain(typeof v);
    expect(Object.keys(view(300, 0)).sort()).toEqual(['on', 'started', 'stones', 'min', 'cap', 'full', 'forSale', 'toMin', 'step', 'ticket', 'gold', 'bought', 'first', 'standing'].sort());
  });

  it('"standing" reads the quotes of merge.paid: open and waiting stand, an old one does not', () => {
    const withQuote = (q: R.PendingQuote) => holding(350, 0, { paid: { pending: [q] } });
    expect(R.moonPackView(cfg, withQuote(quoteOf('open', P.moonPack))).standing).toBe(true);
    expect(R.moonPackView(cfg, withQuote(quoteOf('waiting', P.moonPack))).standing).toBe(true);
    expect(R.moonPackView(cfg, withQuote(quoteOf('old', P.moonPack))).standing).toBe(false);
    expect(R.moonPackView(cfg, withQuote(quoteOf('waiting', P.moonCard))).standing).toBe(false);
    // It keeps growing while a purchase waits: nothing in the game waits for the store's answer.
    const g = withQuote(quoteOf('waiting', P.moonPack));
    expect(R.moonPackTicket(cfg, g, { gold: false }).merge.moonPack.stones).toBe(351);
  });

  it('before the start it is there and does not show', () => {
    const g = ready(cfg, 5);
    expect(R.moonPackView(cfg, g)).toMatchObject({ on: true, started: false, stones: 200, forSale: false, first: true });
  });
});

describe('a granted transaction (1.4, "Grant"): what the buyer receives', () => {
  it('everything in it, booked as "moonPack"; its contents to 0; the next one starts empty and grows again', () => {
    for (const stones of [300, 412, 600]) {
      const g = holding(stones);
      const shown = R.moonPackView(cfg, g).stones;
      const { g: x, gave } = R.giveMoonPack(cfg, g, shown);
      // Shown = given.
      expect(gave).toEqual({ stones, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 });
      expect(x.gems).toBe(g.gems + shown);
      expect(x.merge.mstats.stones.moonPack).toBe(shown);
      expect(sum(x.merge.mstats.stones) - sum(g.merge.mstats.stones)).toBe(shown);
      expect(x.merge.moonPack).toEqual({ stones: 0, bought: 1 });
      expect(R.moonPackView(cfg, x)).toMatchObject({ stones: 0, bought: 1, first: false, forSale: false, toMin: 300, step: 0, started: true });
      // Nothing else moved.
      expect({ ...x, gems: g.gems, merge: { ...x.merge, moonPack: g.merge.moonPack, mstats: g.merge.mstats } }).toEqual(g);
      // The next one grows from 0, whatever the count of tickets says.
      const fresh = { ...x, merge: { ...x.merge, feats: { ...x.merge.feats, tickets: 0 } } };
      expect(R.moonPackTicket(cfg, fresh, { gold: false }).merge.moonPack).toEqual({ stones: 1, bought: 1 });
      expect(fixtureProblems(cfg, x, { afterPlay: true })).toEqual([]);
    }
  });

  it('never less than what the button showed: an earlier arrival may have emptied it', () => {
    // Two sheets were paid for one Moon Pack shown at 412: the second arrival finds it empty.
    const g = holding(412);
    const first = R.giveMoonPack(cfg, g, 412);
    const second = R.giveMoonPack(cfg, first.g, 412);
    expect(second.gave).toEqual({ stones: 412, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 });
    expect(second.g.gems).toBe(g.gems + 824);
    expect(second.g.merge.moonPack).toEqual({ stones: 0, bought: 2 });
    expect(second.g.merge.mstats.stones.moonPack).toBe(824);
    // It grew while the purchase waited: the buyer receives what is in it now.
    const grown = R.giveMoonPack(cfg, holding(455), 412);
    expect(grown.gave.stones).toBe(455);
    // Some of it regrown after an earlier arrival: still what the button showed.
    expect(R.giveMoonPack(cfg, holding(37, 1), 412).gave.stones).toBe(412);
  });

  it('a paid transaction always gives something: never less than `min`, the least a button can show', () => {
    // A quote whose figure could not be read (the repair's 0) on an emptied Moon Pack.
    for (const atLeast of [0, -5, NaN, Infinity, 12.9]) {
      const r = R.giveMoonPack(cfg, holding(0, 1), atLeast);
      expect(r.gave.stones, String(atLeast)).toBe(300);
      expect(r.g.merge.moonPack).toEqual({ stones: 0, bought: 2 });
    }
    // A figure above the cap was never on a button: the cap.
    expect(R.giveMoonPack(cfg, holding(0, 1), 1e308).gave.stones).toBe(600);
    expect(R.giveMoonPack(cfg, holding(0, 1), 601).gave.stones).toBe(600);
    // Every grant returns a new game, also in a game whose list no longer sells it.
    const g = mergeState(plain, { moonPack: { stones: 350, bought: 0 } });
    const r = R.giveMoonPack(plain, g, 350);
    expect(r.g).not.toBe(g);
    expect(r.gave.stones).toBe(350);
  });
});

describe('a game that does not sell it has no Moon Pack', () => {
  it('nothing accrues, nothing shows, and a paid ticket\'s events are what they were', () => {
    const g = ready(plain, 40);
    expect(R.onSale(plain, plain.merge.products.moonPack)).toBe(false);
    expect(R.moonPackView(plain, g)).toMatchObject({ on: false, started: false, forSale: false, stones: 200 });
    expect(R.moonPackStarted(plain, ready(plain, 5000))).toBe(false);
    expect(R.moonPackAddFor(plain, { gold: true })).toBe(0);
    const ev: R.MergeEvent[] = [];
    const x = pay(plain, g, 0, ev);
    expect(x.merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(ev.map((e) => e.type)).toEqual(['lineFill', 'ticketPaid']);
    expect(R.moonPackTicket(plain, g, { gold: true })).toBe(g);
    // A game with the card and without the Moon Pack's product: the card marks, the pack does not grow.
    const noPack: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== P.moonPack) } } };
    const ev2: R.MergeEvent[] = [];
    const y = pay(noPack, ready(noPack, 40), 0, ev2);
    expect(y.merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(ev2.map((e) => e.type)).toEqual(['lineFill', 'ticketPaid', 'cardMark']);
  });
});

describe('what never moves the Moon Pack', () => {
  it('ticks and time away', () => {
    const g = mergeFixtures(cfg).festivalNear;
    expect(g.merge.moonPack).toEqual({ stones: 196, bought: 1 });
    const one = R.advanceMerge(cfg, g, 96, 0);
    expect(R.advanceMerge(cfg, R.advanceMerge(cfg, g, 32, 0), 64, 0)).toEqual(one);
    expect(one.merge.moonPack).toEqual(g.merge.moonPack);
    let x = g;
    const ev: R.MergeEvent[] = [];
    for (let i = 0; i < 300; i++) x = R.advanceMerge(cfg, x, 1.5, 0, ev);
    expect(x.merge.moonPack).toEqual(g.merge.moonPack);
    expect(ev.some((e) => e.type === 'moonPackAdd' || e.type === 'cardMark')).toBe(false);
    expect(R.mergeOffline(cfg, g, FIXTURE_NOW + 8 * 3600_000).game.merge.moonPack).toEqual(g.merge.moonPack);
  });

  it('a season close keeps it: it never empties by itself, and it is not listed among what the player keeps', () => {
    const near = mergeFixtures(cfg).festivalNear;
    const filled: R.MergeGame = { ...near, merge: { ...near.merge, moonPack: { stones: 433, bought: 1 }, festival: { lines: near.merge.festival.lines.map((l) => ({ ...l, filled: true })), filledAt: 9000 } } };
    const after = R.closeSeason(cfg, filled, 0);
    expect(after.merge.season).toBe(1);
    expect(after.merge.moonPack).toEqual({ stones: 433, bought: 1 });
    expect(R.SEASON_BOOKKEEPING['merge.moonPack']).toBe('kept');
    expect(R.SEASON_STAYS.some((x) => x.fields.includes('merge.moonPack'))).toBe(false);
    // The Festival's lines are no tickets: filling them adds nothing.
    const g = mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 1, best: 8 }], goods: [[14, 0, 8]], feats: { tickets: 100 }, festivalFilled: [] });
    const fest = g.merge.festival.lines.findIndex((l) => l.c === 0 && l.k === 8);
    expect(fest).toBeGreaterThanOrEqual(0);
    const ev: R.MergeEvent[] = [];
    const line = R.dropAt(cfg, g, 14, { kind: 'festival' }, ev);
    expect(line.result.kind).toBe('festivalFill');
    expect(line.game.merge.moonPack).toEqual(g.merge.moonPack);
    expect(line.game.merge.card).toEqual(g.merge.card);
  });
});

describe('saves (4.2, "Repair"; the whole of it: repairKept.test.ts)', () => {
  const base = (g: R.MergeGame) => ({ ...baseGameState(FIXTURE_NOW), gems: g.gems, stats: { ...baseGameState(FIXTURE_NOW).stats, playSeconds: g.stats.playSeconds } });
  const load = (g: R.MergeGame, change: (raw: { merge: Record<string, unknown> }) => void = () => {}) => {
    const raw = JSON.parse(JSON.stringify(g)) as { merge: Record<string, unknown> };
    change(raw);
    return mergeEngineMode.reconcile(cfg, base(g), raw) as R.MergeGame;
  };

  it('a save from before the Moon Pack gets a first one with 200 in it; a reload keeps it exactly', () => {
    const g = holding(433, 2);
    expect(load(g, (raw) => delete raw.merge.moonPack).merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(load(g).merge.moonPack).toEqual({ stones: 433, bought: 2 });
    expect(load(load(g)).merge.moonPack).toEqual({ stones: 433, bought: 2 });
  });

  it('an unreadable `bought` is 0 while the saved ledger holds no Moon Pack; an unreadable `stones` is the start only while none was bought; always 0 to the cap', () => {
    const g = holding(433, 2);
    expect(g.merge.paid.ledger).toEqual([]);
    expect(load(g, (raw) => ((raw.merge.moonPack as Record<string, unknown>).bought = 'two')).merge.moonPack).toEqual({ stones: 433, bought: 0 });
    // Never a refill of one that was bought.
    expect(load(g, (raw) => ((raw.merge.moonPack as Record<string, unknown>).stones = null)).merge.moonPack).toEqual({ stones: 0, bought: 2 });
    expect(load(holding(250), (raw) => ((raw.merge.moonPack as Record<string, unknown>).stones = null)).merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(load(g, (raw) => ((raw.merge.moonPack as Record<string, unknown>).stones = 9000)).merge.moonPack).toEqual({ stones: 600, bought: 2 });
    expect(load(g, (raw) => ((raw.merge.moonPack as Record<string, unknown>).stones = -40)).merge.moonPack).toEqual({ stones: 0, bought: 2 });
    expect(load(g, (raw) => ((raw.merge.moonPack as Record<string, unknown>).stones = 433.7)).merge.moonPack).toEqual({ stones: 433, bought: 2 });
    const broken = load(g, (raw) => (raw.merge.moonPack = 'x'));
    expect(broken.merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(broken.merge.board).toEqual(load(g).merge.board);
    expect(fixtureProblems(cfg, broken, { afterPlay: true })).toEqual([]);
  });

  it('with a Moon Pack in the saved ledger an unreadable `bought` is their number, and a block that says nothing is an empty one that was bought: never a first one again', () => {
    // The first Moon Pack, grown to 300, is bought: 300 given, an empty one, one bought, one entry in the ledger.
    let g = holding(300);
    g = R.quotePaid(cfg, g, cfg.merge.products.moonPack, FIXTURE_NOW, [], FIXTURE_NOW);
    g = R.grantPaid(cfg, g, { productId: cfg.merge.products.moonPack, txId: 'tx-first', purchasedMs: FIXTURE_NOW + 1000, own: { atMs: FIXTURE_NOW } });
    expect([g.merge.moonPack, g.merge.paid.ledger.map((e) => e.txId)]).toEqual([{ stones: 0, bought: 1 }, ['tx-first']]);
    for (let i = 0; i < 40; i++) g = R.moonPackTicket(cfg, g, { gold: false });
    expect(g.merge.moonPack).toEqual({ stones: 40, bought: 1 });
    expect(load(g, (raw) => ((raw.merge.moonPack as Record<string, unknown>).bought = 'one')).merge.moonPack).toEqual({ stones: 40, bought: 1 });
    expect(load(g, (raw) => (raw.merge.moonPack = { stones: null, bought: null })).merge.moonPack).toEqual({ stones: 0, bought: 1 });
    for (const lost of ['x', null, 7, [200]]) {
      const back = load(g, (raw) => (raw.merge.moonPack = lost));
      expect(back.merge.moonPack, JSON.stringify(lost)).toEqual({ stones: 0, bought: 1 });
      expect(R.moonPackView(cfg, back), JSON.stringify(lost)).toMatchObject({ stones: 0, first: false, forSale: false });
      expect(fixtureProblems(cfg, back, { afterPlay: true })).toEqual([]);
    }
    expect(load(g, (raw) => delete raw.merge.moonPack).merge.moonPack).toEqual({ stones: 0, bought: 1 });
  });

  it('a save whose board cannot be used keeps it: it has started whatever the new count says', () => {
    const g = holding(433, 2);
    const back = load(g, (raw) => (raw.merge.chains = 'gone'));
    expect(back.merge.feats.tickets).toBe(0);
    expect(back.merge.moonPack).toEqual({ stones: 433, bought: 2 });
    expect(R.moonPackStarted(cfg, back)).toBe(true);
    expect(fixtureProblems(cfg, back)).toEqual([]);
  });
});

describe('the content lint of 4.2', () => {
  const parsed = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_STARTING_CONTENT)));
  const sold = MERGE_TEST_PRODUCTS.map((p) => ({ ...p }));
  const withPack = (moonPack: Partial<typeof parsed.shop.moonPack>) => ({ ...parsed, shop: { ...parsed.shop, moonPack: { ...parsed.shop.moonPack, ...moonPack } } });

  it('1 <= ticket <= gold and 0 <= start < min <= cap: a Moon Pack is never for sale before it has started', () => {
    expect(lintMerge(parsed)).toEqual([]);
    expect(lintMerge(withPack({ ticket: 0 })).join('\n')).toMatch(/shop\.moonPack: a ticket adds 0 and the gold ticket 3; it must be 1 <= ticket <= gold/);
    expect(lintMerge(withPack({ ticket: 4 })).join('\n')).toMatch(/1 <= ticket <= gold/);
    expect(lintMerge(withPack({ start: 301 })).join('\n')).toMatch(/shop\.moonPack: start 301, min 300, cap 600; it must be 0 <= start < min <= cap/);
    // A first Moon Pack that begins AT its minimum would be for sale the moment it shows: refused; one below it is not.
    expect(lintMerge(withPack({ start: 300 })).join('\n')).toMatch(/shop\.moonPack: start 300, min 300, cap 600; it must be 0 <= start < min <= cap \(a Moon Pack is never for sale before it has started\)/);
    expect(lintMerge(withPack({ start: 299 }))).toEqual([]);
    expect(lintMerge(withPack({ start: -1 })).join('\n')).toMatch(/0 <= start < min <= cap/);
    expect(lintMerge(withPack({ min: 601 })).join('\n')).toMatch(/0 <= start < min <= cap/);
    expect(lintMerge(withPack({ start: 0, min: 600 }))).toEqual([]);
    // A clock on it, or anything else, does not parse; neither does a pack for sale from nothing.
    const raw = (patch: Record<string, unknown>) => {
      const c = JSON.parse(JSON.stringify(MERGE_STARTING_CONTENT)) as { shop: { moonPack: Record<string, unknown> } };
      Object.assign(c.shop.moonPack, patch);
      return MergeSchema.safeParse(c).success;
    };
    expect(raw({})).toBe(true);
    for (const patch of [{ emptiesAfterHours: 48 }, { odds: 0.1 }, { min: 0 }, { cap: 0 }, { start: -1 }, { ticket: 0.5 }]) expect(raw(patch), JSON.stringify(patch)).toBe(false);
  });

  it('when it is sold, `min` is more than its listed price buys as a pack (260 at $2.99)', () => {
    expect(lintMergeProducts(parsed, sold)).toEqual([]);
    expect(lintMergeProducts(withPack({ start: 200, min: 260 }), sold).join('\n')).toMatch(/shop\.moonPack\.min = 260 is not more than the 260\.0 Moonstones its listed price buys as a pack/);
    expect(lintMergeProducts(withPack({ start: 200, min: 261 }), sold)).toEqual([]);
    // Not sold: the rule does not apply.
    expect(lintMergeProducts(withPack({ start: 100, min: 150 }), sold.filter((p) => p.id !== P.moonPack))).toEqual([]);
    // A dearer Moon Pack is measured against the best pack that costs no more: at $9.99 the Lantern's 1,050.
    const dear = sold.map((p) => (p.id === P.moonPack ? { ...p, fallbackPrice: '$9.99' } : p));
    expect(lintMergeProducts(parsed, dear).join('\n')).toMatch(/shop\.moonPack\.min = 300 is not more than the 1050\.0 Moonstones/);
  });

  it('the order that is meant: the largest pack < the full Moon Pack < a whole card\'s Moon side, in Moonstones a dollar', () => {
    // Today: 130.0 < 200.7 < 240.5.
    expect(lintMergeProducts(parsed, sold)).toEqual([]);
    expect(lintMergeProducts(withPack({ cap: 388 }), sold).join('\n')).toMatch(/the full Moon Pack \(shop\.moonPack\.cap\) is 129\.8 Moonstones a dollar at the listed prices, not more than the largest pack \("night_stones_6500"\) at 130\.0/);
    expect(lintMergeProducts(withPack({ cap: 720 }), sold).join('\n')).toMatch(/a whole card's Moon side \(shop\.card\.tiers\) is 240\.5 Moonstones a dollar at the listed prices, not more than the full Moon Pack \(shop\.moonPack\.cap\) at 240\.8/);
    // A Wagonload that outdoes the Moon Pack is refused (6,500 for $24.99 is 260.1 a dollar).
    const huge = sold.map((p) => (p.id === 'night_stones_6500' ? { ...p, fallbackPrice: '$24.99' } : p));
    expect(lintMergeProducts(parsed, huge).join('\n')).toMatch(/the full Moon Pack \(shop\.moonPack\.cap\) is 200\.7 Moonstones a dollar at the listed prices, not more than the largest pack \("night_stones_6500"\) at 260\.1/);
    // The order is held only when the Moon Pack and the Moon Card are both sold beside a pack (section 6's list): with
    // one of the three missing there is no ladder to hold, whatever the numbers.
    for (const m of [parsed, withPack({ cap: 388 })]) {
      expect(lintMergeProducts(m, sold.filter((p) => p.id !== P.moonPack))).toEqual([]);
      expect(lintMergeProducts(m, sold.filter((p) => p.id !== P.moonCard)).join('\n')).not.toMatch(/the order that is meant/);
      expect(lintMergeProducts(m, sold.filter((p) => p.id !== P.moonPack && p.id !== P.moonCard))).toEqual([]);
    }
    expect(lintMergeProducts(parsed, huge.filter((p) => p.id !== P.moonPack)).join('\n')).not.toMatch(/the order that is meant/);
    expect(lintMergeProducts(withPack({ cap: 388 }), sold.filter((p) => !cfg.merge.products.packs.includes(p.id))).join('\n')).not.toMatch(/the order that is meant/);
  });

  it('Moonstones cannot buy Moonstones: the Moon Pack\'s share of a gold ticket counts only while it is sold', () => {
    // A gold ticket adding 8 to the Moon Pack: 3 × 0.788 + 8 = 10.4, more than the 10 a called dragon costs.
    const greedy = withPack({ gold: 8 });
    expect(lintMergeProducts(greedy, sold).join('\n')).toMatch(/"Call the dragon" costs 10 Moonstones \(shop\.adStones\.callDragon\) and its gold ticket is worth 10\.4/);
    expect(lintMergeProducts(greedy, sold.filter((p) => p.id !== P.moonPack))).toEqual([]);
    // A ticket adding 4: 0.788 + 4 = 4.8, more than the 4 a bought line costs.
    expect(lintMergeProducts(withPack({ ticket: 4, gold: 4 }), sold).join('\n')).toMatch(/"Fill one line" costs 4 Moonstones \(shop\.adStones\.fillLine\) and the ticket it finishes is worth 4\.8/);
  });
});

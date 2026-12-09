/**
 * The purchase rules on the REAL merge mode (docs/design/market-round2.md 1.4, Decision M59; RULING
 * 15 of docs/design/yard-decisions.md with this game's three amendments; src/engine/merge/paid.ts):
 * the quote and each of its refusals in their order, the sheet's outcome, the grant's choice (own,
 * newest, `known`, the store's date), what a matched transaction gives (a later arrival: the largest
 * amount a kept quote of its product froze), old at 72 store hours and
 * never by the device's clock, the two groups of old quotes, the 24 hours, what the screens ask,
 * and what a start makes of a quote whose sheet was up when the app was closed (at a load no sheet
 * can be up: it is a sheet that was left, old and silent, and still matched).
 *
 * The shared store's own tests hold a stand-in for a mode (src/state/store.grant.test.ts). Here the
 * same stories run on the merge mode itself, each one as the shared store makes its calls and in
 * its order (src/state/store.ts `buyQuoted`, `grantTransaction`, `applyListing`): the quote, the
 * settle, the sheet's own result handed to the mode with `own`, every later arrival with `own`
 * null, and `afterListing` after every listing. The helpers below call the shared engine's seam
 * (`meta.grantPurchase`, `meta.afterListing`) with the merge engine installed, so the mode's hooks
 * are reached exactly as in the app. No store, no clock: every time is an argument.
 *
 * Frozen test content with the second round's fourteen products (`mergeSellingConfig`); every
 * figure a purchase gives is compared with the rule or the view that shows it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameConfig } from '../../config/schema';
import * as E from '../economy';
import { FIXTURE_NOW, MERGE_TEST_ROUND2, type MergeDesc, baseGameState, fixtureProblems, mergeFixtures, mergeSellingConfig, mergeState, mergeTestConfig, paidAsLoaded, testPrng } from '../fixtures/merge';
import * as R from '../merge';
import { mergeEngineMode } from '../mergeMode';
import * as M from '../meta';
import { installEngineMode } from '../mode';
import type { GameState } from '../types';

const cfg = mergeSellingConfig();
const plain = mergeTestConfig();
const P = cfg.merge.products;
const [PACK80, PACK260, PACK480, PACK1050, PACK2300, PACK6500] = P.packs;
const T0 = FIXTURE_NOW;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const tiers = cfg.merge.shop.card.tiers;
const LAST = tiers[tiers.length - 1].at;
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

/** A started game (100 tickets paid: the Loyalty Card and the Moon Pack show), a new game's ten Moonstones in the purse. */
const game = (extra: Partial<MergeDesc> = {}, c: R.MergeConfig = cfg): R.MergeGame => mergeState(c, { clock: 100, feats: { tickets: 100 }, ...extra });

type Tx = { productId: string; txId: string; purchasedMs: number | null };
const tx = (productId: string, txId: string, purchasedMs: number | null = null): Tx => ({ productId, txId, purchasedMs });

// ---- the shared store's calls, as src/state/store.ts makes them

/** Buy (buyQuoted): the mode's quote with the device's clock, the ids the listing read at Buy shows for the product, and that listing's own time. */
const quote = (g: R.MergeGame, product: string, now: number, known: string[] = [], askedMs = now, c: R.MergeConfig = cfg) => R.quotePaid(c, g, product, now, known, askedMs);
/** The outcome of the sheet of the quote made at `atMs`. */
const settle = (g: R.MergeGame, outcome: R.QuoteOutcome, product: string, atMs: number) => R.settlePaid(cfg, g, outcome, { product, atMs });
/**
 * One transaction (store.ts `grantTransaction`): dropped unless the game lists its product as one
 * the mode grants and the store gave an id; else the shared engine hands it to the mode's
 * grantProduct. `own`: the `atMs` of the quote whose sheet has just answered; null for a later arrival.
 */
function arrive(g: R.MergeGame, t: Tx, own: number | null = null, c: R.MergeConfig = cfg): R.MergeGame {
  const p = c.monetization.iap.products.find((x) => x.id === t.productId);
  if (!p || !M.isModeGranted(p) || !t.txId) return g;
  return M.grantPurchase(c, g, p, { txId: t.txId, purchasedMs: t.purchasedMs, own: own === null ? null : { atMs: own } }, T0).state as R.MergeGame;
}
/** One listing (store.ts `applyListing`): each transaction as a later arrival, in the listing's order, then the mode's afterListing. `now` is the device's clock. */
function listing(g: R.MergeGame, txs: Tx[], fresh: boolean, requestMs: number | null, c: R.MergeConfig = cfg, now = T0): R.MergeGame {
  let out = g;
  for (const t of txs) out = arrive(out, t, null, c);
  return M.afterListing(c, out, { txs, fresh, requestMs }, now) as R.MergeGame;
}
/**
 * The save written and read back as the app loads it (a kill keeps what was on disk): the next START. No sheet can be up
 * at a start, so a quote the save holds `open` comes back as a sheet that was left: old, told, still matched (1.4, "At a load").
 */
const reload = (g: R.MergeGame, c: R.MergeConfig = cfg) => E.reconcileState(c, JSON.parse(JSON.stringify(g)), T0) as R.MergeGame;

/**
 * Every load invariant, and the Moonstones' books (the step invariants of 1.4): the purse is the
 * Moonstone ledger's sum, what the paid entries gave is what was booked under `pack` and under
 * `moonPack`, at most three quotes of a product stand and at most three old ones in each group.
 */
function sound(g: R.MergeGame, c: R.MergeConfig = cfg): R.MergeGame {
  expect(fixtureProblems(c, g, { afterPlay: true })).toEqual([]);
  const book = g.merge.mstats.stones;
  expect(g.gems).toBe(sum(book));
  const gave = (kind: R.PaidWhat['kind']) => g.merge.paid.ledger.filter((e) => e.what.kind === kind).reduce((a, e) => a + e.gave.stones, 0);
  expect(book.pack).toBe(gave('pack'));
  expect(book.moonPack).toBe(gave('moonPack'));
  for (const product of new Set(g.merge.paid.pending.map((q) => q.product))) {
    const qs = R.quotesOf(g, product);
    expect(qs.filter((q) => q.state !== 'old').length, `${product}: standing`).toBeLessThanOrEqual(R.PAID_MAX_STANDING);
    expect(qs.filter((q) => q.state === 'old' && q.wait !== null).length, `${product}: old, waited`).toBeLessThanOrEqual(R.PAID_MAX_OLD);
    expect(qs.filter((q) => q.state === 'old' && q.wait === null).length, `${product}: old, left`).toBeLessThanOrEqual(R.PAID_MAX_OLD);
  }
  return g;
}

const pending = (g: R.MergeGame) => g.merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told]);
const granted = (g: R.MergeGame) => g.merge.paid.ledger.map((e) => [e.txId, e.quote]);
const NOTHING = { stones: 0, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 };
/** `n` plain tickets' worth of play on the card and in the Moon Pack, through the rules a paid ticket calls. */
function play(g: R.MergeGame, n: number): R.MergeGame {
  for (let i = 0; i < n; i++) g = R.moonPackTicket(cfg, R.cardTicket(cfg, g, { gold: false }), { gold: false });
  return g;
}

beforeAll(() => installEngineMode(mergeEngineMode));
afterAll(() => installEngineMode(null));

describe('the numbers of these rules are constants, not content', () => {
  it('3 standing quotes a product, 24 hours, 72 store hours, the one hour of the date rule, 3 old quotes of each kind, 100 rows', () => {
    expect([R.PAID_MAX_STANDING, R.PAID_WAIT_MS, R.PAID_OLD_MS, R.PAID_DATE_MS, R.PAID_MAX_OLD, R.PAID_LIST_MAX]).toEqual([3, 24 * HOUR, 72 * HOUR, HOUR, 3, 100]);
  });
});

describe('the quote (1.4 "Quote"; RULING 15.3, 15.12)', () => {
  it('appends { id q<n>, product, atMs, askedMs, known, state open, wait null, told false, what } to the end of merge.paid.pending and changes nothing else', () => {
    const g0 = game({ card: { n: 3, marks: 510 }, moonPack: { stones: 412, bought: 2 } });
    let g = quote(g0, PACK480, T0, ['store-1', 'store-2'], T0 - 5000);
    g = quote(g, P.moonPack, T0 + 1, [], T0 - 4000);
    g = quote(g, P.moonCard, T0 + 2, ['store-9'], T0 - 3000);
    expect(g.merge.paid).toEqual({
      pending: [
        { id: 'q1', product: PACK480, atMs: T0, askedMs: T0 - 5000, known: ['store-1', 'store-2'], state: 'open', wait: null, told: false, what: { kind: 'pack', stones: 480 } },
        { id: 'q2', product: P.moonPack, atMs: T0 + 1, askedMs: T0 - 4000, known: [], state: 'open', wait: null, told: false, what: { kind: 'moonPack', shown: 412 } },
        { id: 'q3', product: P.moonCard, atMs: T0 + 2, askedMs: T0 - 3000, known: ['store-9'], state: 'open', wait: null, told: false, what: { kind: 'moonCard', card: 3 } },
      ],
      ledger: [],
      n: 3,
    });
    // Nothing a player holds moves at Buy: not the purse, not the card, not the Moon Pack.
    expect({ ...g, merge: { ...g.merge, paid: g0.merge.paid } }).toEqual(g0);
    sound(g);
  });

  it('freezes what the buttons show: each pack\'s Moonstones (its listed value at that moment), the Moon Pack\'s contents, the number of the card', () => {
    const values = [80, 260, 480, 1050, 2300, 6500];
    P.packs.forEach((id, i) => {
      const g = quote(game(), id, T0);
      expect(g.merge.paid.pending[0].what, id).toEqual({ kind: 'pack', stones: values[i] });
      expect(R.packStones(cfg, id)).toBe(values[i]);
    });
    for (const stones of [300, 301, 599, 600]) {
      const g = game({ moonPack: { stones } });
      expect(quote(g, P.moonPack, T0).merge.paid.pending[0].what).toEqual({ kind: 'moonPack', shown: R.moonPackView(cfg, g).stones });
    }
    for (const n of [1, 2, 7]) {
      const g = game({ card: { n, marks: 40 } });
      expect(quote(g, P.moonCard, T0).merge.paid.pending[0].what).toEqual({ kind: 'moonCard', card: R.cardView(cfg, g).n });
    }
    // A value that changes in a later build never changes a quote already made: the grant gives what was frozen.
    const quoted = quote(game(), PACK260, T0);
    const dearer: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.map((p) => (p.id === PACK260 ? { ...p, value: 999 } : p)) } } };
    expect(arrive(quoted, tx(PACK260, 'tx-1'), T0, dearer).gems).toBe(quoted.gems + 260);
    expect(quote(game(), PACK260, T0, [], T0, dearer).merge.paid.pending[0].what).toEqual({ kind: 'pack', stones: 999 });
  });

  it('the quote knows what the listing showed and every id the ledger holds for its product (amendment 3), each once, as a list of its own', () => {
    let g = arrive(quote(game(), PACK480, T0), tx(PACK480, 'tx-480'), T0);
    g = arrive(quote(g, PACK80, T0 + 1), tx(PACK80, 'tx-80'), T0 + 1);
    const shown = ['store-1', 'tx-480', 'store-1', ''];
    const next = quote(g, PACK480, T0 + 2, shown);
    expect(next.merge.paid.pending[0].known).toEqual(['store-1', 'tx-480']);
    // The listing did not show the granted purchase (a store that lags): the quote knows it all the same.
    expect(quote(g, PACK480, T0 + 2, ['store-1']).merge.paid.pending[0].known).toEqual(['store-1', 'tx-480']);
    expect(quote(g, PACK260, T0 + 2, []).merge.paid.pending[0].known).toEqual([]);
    shown.push('later');
    expect(next.merge.paid.pending[0].known).toEqual(['store-1', 'tx-480']);
    expect(next.merge.paid.n).toBe(3);
    sound(next);
    // A granted transaction whose product a repair could not read may be this product's: every new quote knows it, as
    // the load's last step tells it to every quote there is.
    const unread: R.MergeGame = { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, ledger: g.merge.paid.ledger.map((e) => (e.txId === 'tx-80' ? { ...e, product: '' } : e)) } } };
    expect(quote(unread, PACK480, T0 + 2, ['store-1']).merge.paid.pending[0].known).toEqual(['store-1', 'tx-480', 'tx-80']);
    expect(quote(unread, PACK260, T0 + 2).merge.paid.pending[0].known).toEqual(['tx-80']);
    expect(reload(quote(unread, PACK260, T0 + 2)).merge.paid.pending[0].known).toEqual(['tx-80']);
  });

  it('a time that is no time is kept as 0 (a time that has always passed and excludes no transaction), and the store still names the quote by it', () => {
    const g = quote(game(), PACK80, Number.NaN, [], Number.POSITIVE_INFINITY);
    expect(g.merge.paid.pending[0]).toMatchObject({ atMs: 0, askedMs: 0, state: 'open' });
    sound(g);
    expect(pending(settle(g, 'pending', PACK80, Number.NaN))).toEqual([['q1', 'waiting', 'pending', false]]);
    expect(arrive(g, tx(PACK80, 'tx-1', 5), Number.NaN).gems).toBe(g.gems + 80);
  });

  describe('each refusal, in the order of the tests: the SAME object, no sheet, nothing charged', () => {
    const refused = (g: R.MergeGame, product: string, now: number, why: R.PaidRefusal, c: R.MergeConfig = cfg) => {
      expect(R.paidRefusal(c, g, product, now), `${product}: ${why}`).toBe(why);
      expect(quote(g, product, now, [], now, c), `${product}: ${why}`).toBe(g);
    };
    const without = (...ids: string[]): R.MergeConfig => ({ ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => !ids.includes(p.id)) } } });

    it('notOnSale: a product the game does not sell, one the merge block names as none of the three quoted things, a pack whose Moonstones cannot be read', () => {
      const g = game({ moonPack: { stones: 400 } });
      for (const id of ['night_unknown', '', P.awnings, P.welcome, P.bundle, P.seal]) refused(g, id, T0, 'notOnSale');
      // Named by the block, taken off the game's list.
      for (const id of [PACK80, P.moonPack, P.moonCard]) refused(g, id, T0, 'notOnSale', without(id));
      // Listed, of the quoted kind, but named by no field of merge.products (the lint refuses such a game).
      const unnamed: R.MergeConfig = { ...cfg, merge: { ...cfg.merge, products: { ...P, packs: P.packs.slice(1) } } };
      refused(g, PACK80, T0, 'notOnSale', unnamed);
      expect(R.paidRefusal(unnamed, g, PACK260, T0)).toBeNull();
      // A pack that would give nothing.
      const empty: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.map((p) => (p.id === PACK80 ? { ...p, value: 0 } : p)) } } };
      refused(g, PACK80, T0, 'notOnSale', empty);
      // The plain test config sells none of it and names no pack.
      for (const id of [PACK80, P.moonPack, P.moonCard]) refused(game({}, plain), id, T0, 'notOnSale', plain);
      // A state the rules cannot keep a quote in (no merge.paid) sells nothing.
      const bare = { ...g, merge: { ...g.merge, paid: undefined as never } };
      expect(R.paidRefusal(cfg, bare, PACK80, T0)).toBe('notOnSale');
      expect(R.quotePaid(cfg, bare, PACK80, T0, [], T0)).toBe(bare);
    });

    it('threeStand: three quotes of the product already stand, open or waiting, the same for all three things; an old one does not count; another product still sells', () => {
      for (const product of [PACK2300, P.moonPack, P.moonCard]) {
        let g = game({ moonPack: { stones: 500 }, card: { marks: 100 } });
        // Three Buys of one run of the app whose sheets have not answered (a quote stands from Buy on): three open quotes.
        // (An app closed at a sheet is another matter: the next start reads that quote as a sheet that was left, and it
        // stands no more. "At a load no sheet can be up", below.)
        for (const at of [T0, T0 + 1, T0 + 2]) g = quote(g, product, at);
        expect(R.standingQuotes(g, product), product).toBe(3);
        refused(g, product, T0 + 10, 'threeStand');
        expect(R.paidRefusal(cfg, g, PACK80, T0 + 10)).toBeNull();
        // Waiting ones count as well; a year later the three still stand until the store's clock makes them old.
        const waiting = settle(g, 'pending', product, T0 + 1);
        refused(waiting, product, T0 + 365 * DAY, 'threeStand');
        const old = listing(waiting, [], true, T0 + 73 * HOUR);
        expect(R.standingQuotes(old, product), product).toBe(0);
        expect(R.paidRefusal(cfg, old, product, T0 + 10)).toBeNull();
        expect(quote(old, product, T0 + 10).merge.paid.pending).toHaveLength(4);
        sound(quote(old, product, T0 + 10));
      }
    });

    it('waiting: a waiting quote younger than 24 hours of the device\'s clock; a clock earlier than its atMs counts as elapsed; the old quote keeps standing', () => {
      for (const wait of ['pending', 'unconfirmed'] as const) {
        const g = settle(quote(game(), PACK480, T0), wait, PACK480, T0);
        expect(pending(g)).toEqual([['q1', 'waiting', wait, false]]);
        refused(g, PACK480, T0, 'waiting');
        refused(g, PACK480, T0 + R.PAID_WAIT_MS - 1, 'waiting');
        const after = quote(g, PACK480, T0 + R.PAID_WAIT_MS);
        expect(pending(after)).toEqual([['q1', 'waiting', wait, false], ['q2', 'open', null, false]]);
        // The device's clock set back behind the quote: the 24 hours count as over (15.12 c), so a clock that was ahead never blocks a product.
        expect(R.paidRefusal(cfg, g, PACK480, T0 - 1)).toBeNull();
        expect(R.paidRefusal(cfg, g, PACK480, T0 - 365 * DAY)).toBeNull();
        expect(R.paidRefusal(cfg, g, PACK480, Number.NaN)).toBeNull();
        // Another product is not held by it; an open quote of the product refuses nothing.
        expect(R.paidRefusal(cfg, g, PACK80, T0)).toBeNull();
      }
      const open = quote(game(), PACK480, T0);
      expect(R.paidRefusal(cfg, open, PACK480, T0 + 1)).toBeNull();
    });

    it('moonPackBelowMin: the Moon Pack has not started or holds less than its minimum', () => {
      refused(game({ moonPack: { stones: 299 } }), P.moonPack, T0, 'moonPackBelowMin');
      refused(game(), P.moonPack, T0, 'moonPackBelowMin'); // a first one: 200 in it
      refused(game({ moonPack: { stones: 0, bought: 3 } }), P.moonPack, T0, 'moonPackBelowMin');
      expect(R.paidRefusal(cfg, game({ moonPack: { stones: 300 } }), P.moonPack, T0)).toBeNull();
      expect(R.paidRefusal(cfg, game({ moonPack: { stones: 600 } }), P.moonPack, T0)).toBeNull();
      // Not started: a content whose first Moon Pack begins at its minimum is still not for sale in a game's first 30 tickets.
      const early = mergeSellingConfig({ shop: { ...MERGE_TEST_ROUND2.shop, moonPack: { ...MERGE_TEST_ROUND2.shop.moonPack, start: 300 } } });
      const young = mergeState(early, { clock: 100, feats: { tickets: 29 } });
      expect(young.merge.moonPack.stones).toBe(300);
      expect(R.moonPackStarted(early, young)).toBe(false);
      refused(young, P.moonPack, T0, 'moonPackBelowMin', early);
      expect(R.paidRefusal(early, mergeState(early, { clock: 100, feats: { tickets: 30 } }), P.moonPack, T0)).toBeNull();
      // What the refusal reads is what the card shows.
      for (const stones of [0, 150, 299, 300, 450, 600]) {
        const g = game({ moonPack: { stones } });
        const v = R.moonPackView(cfg, g);
        expect(R.paidRefusal(cfg, g, P.moonPack, T0) === null, String(stones)).toBe(v.started && v.forSale);
      }
    });

    it('cardOff: the Loyalty Card is off or has not started; cardHasMoon: the current card already has its Moon Card', () => {
      refused(game({ feats: { tickets: 29 } }), P.moonCard, T0, 'cardOff');
      expect(R.paidRefusal(cfg, game({ feats: { tickets: 30 } }), P.moonCard, T0)).toBeNull();
      // A card that holds something has started whatever the count says.
      expect(R.paidRefusal(cfg, game({ feats: { tickets: 0 }, card: { marks: 5 } }), P.moonCard, T0)).toBeNull();
      // A game that sells the Moon Card with the card turned off (the lint refuses it): never a sheet for nothing.
      const off = mergeSellingConfig({ shop: { ...MERGE_TEST_ROUND2.shop, card: { marks: { ticket: 1, gold: 3 }, tiers: [] } } });
      refused(mergeState(off, { clock: 100, feats: { tickets: 500 }, card: { moon: true } }), P.moonCard, T0, 'cardOff', off);
      refused(game({ card: { marks: 40, moon: true } }), P.moonCard, T0, 'cardHasMoon');
      refused(game({ card: { n: 4, marks: LAST, moon: true, banked: 1 } }), P.moonCard, T0, 'cardHasMoon');
      // On a full card without it the Moon Card is still for sale (all of its Moon side at once).
      expect(R.paidRefusal(cfg, game({ card: { marks: LAST + 50 } }), P.moonCard, T0)).toBeNull();
      // What the refusal reads is what the card's screen shows.
      for (const d of [{ feats: { tickets: 3 } }, { card: { marks: 10 } }, { card: { marks: 10, moon: true } }] as Partial<MergeDesc>[]) {
        const g = game(d);
        const v = R.cardView(cfg, g);
        expect(R.paidRefusal(cfg, g, P.moonCard, T0)).toBe(!v.started ? 'cardOff' : v.moon ? 'cardHasMoon' : null);
      }
    });

    it('the order: not on sale before three stand, three stand before waiting, waiting before the Moon Pack\'s minimum and the card\'s tests, the card off before its Moon Card', () => {
      // Three stand and one of them waits since a minute: threeStand.
      let g = game({ moonPack: { stones: 500 }, card: { marks: 100 } });
      for (const at of [T0, T0 + 1, T0 + 2]) g = quote(g, P.moonPack, at);
      g = settle(g, 'pending', P.moonPack, T0 + 2);
      expect(R.paidRefusal(cfg, g, P.moonPack, T0 + 60_000)).toBe('threeStand');
      // The same quotes for a product taken off the list: notOnSale.
      expect(R.paidRefusal(without(P.moonPack), g, P.moonPack, T0 + 60_000)).toBe('notOnSale');
      // One waits, and meanwhile another purchase emptied the Moon Pack: waiting, then (a day later) below its minimum.
      let m = settle(quote(game({ moonPack: { stones: 500 } }), P.moonPack, T0), 'pending', P.moonPack, T0);
      m = { ...m, merge: { ...m.merge, moonPack: { stones: 0, bought: 1 } } };
      expect(R.paidRefusal(cfg, m, P.moonPack, T0 + HOUR)).toBe('waiting');
      expect(R.paidRefusal(cfg, m, P.moonPack, T0 + DAY)).toBe('moonPackBelowMin');
      // The Moon Card: one waits, and the card got its Moon Card through another payment: waiting, then cardHasMoon.
      let c = settle(quote(game({ card: { marks: 100 } }), P.moonCard, T0), 'unconfirmed', P.moonCard, T0);
      c = { ...c, merge: { ...c.merge, card: { ...c.merge.card, moon: true } } };
      expect(R.paidRefusal(cfg, c, P.moonCard, T0 + HOUR)).toBe('waiting');
      expect(R.paidRefusal(cfg, c, P.moonCard, T0 + DAY)).toBe('cardHasMoon');
    });

    it('the quote refuses exactly when paidRefusal is not null, over every product in many states', () => {
      const states: R.MergeGame[] = [game(), game({ feats: { tickets: 3 } }), game({ moonPack: { stones: 600 }, card: { marks: 700, moon: true } }), game({ moonPack: { stones: 320 }, card: { n: 2, marks: LAST } })];
      for (const f of Object.values(mergeFixtures(cfg))) states.push(f);
      const ids = [...P.packs, P.moonPack, P.moonCard, P.awnings, 'night_unknown'];
      let made = 0;
      let refusedCount = 0;
      for (let g of states) {
        for (let round = 0; round < 5; round++) {
          for (const id of ids) {
            const now = T0 + round * 13 * HOUR;
            const why = R.paidRefusal(cfg, g, id, now);
            const next = quote(g, id, now);
            expect(next === g, `${id} round ${round}: ${why}`).toBe(why !== null);
            if (next !== g) made++;
            else refusedCount++;
            g = round % 2 ? settle(next, 'pending', id, now) : next;
            sound(g);
          }
        }
      }
      expect(made).toBeGreaterThan(50);
      expect(refusedCount).toBeGreaterThan(50);
    });
  });
});

describe('the sheet\'s outcome (1.4 "Settle"; RULING 15.4)', () => {
  const two = () => quote(quote(game(), PACK480, T0), PACK480, T0 + 1);

  it('unavailable and unsaved withdraw THAT quote: no sheet was shown, nothing can have been charged; the other quotes stand', () => {
    for (const o of ['unavailable', 'unsaved'] as const) {
      const g = settle(two(), o, PACK480, T0);
      expect(pending(g)).toEqual([['q2', 'open', null, false]]);
      // The count of quotes made never goes back: an id is never used twice.
      expect(g.merge.paid.n).toBe(2);
      expect(quote(g, PACK480, T0 + 2).merge.paid.pending.map((q) => q.id)).toEqual(['q2', 'q3']);
      sound(g);
    }
  });

  it('pending and unconfirmed make it waiting, and it keeps which', () => {
    expect(pending(settle(two(), 'pending', PACK480, T0 + 1))).toEqual([['q1', 'open', null, false], ['q2', 'waiting', 'pending', false]]);
    expect(pending(settle(two(), 'unconfirmed', PACK480, T0))).toEqual([['q1', 'waiting', 'unconfirmed', false], ['q2', 'open', null, false]]);
  });

  it('cancelled and declined do NOT delete it: it is old and told at once, never stands, never shows, and a purchase finished afterwards is still given, unseen', () => {
    for (const o of ['cancelled', 'declined'] as const) {
      const g = sound(settle(quote(game(), PACK1050, T0, ['store-1']), o, PACK1050, T0));
      expect(g.merge.paid.pending).toEqual([{ id: 'q1', product: PACK1050, atMs: T0, askedMs: T0, known: ['store-1'], state: 'old', wait: null, told: true, what: { kind: 'pack', stones: 1050 } }]);
      // It never stands and never shows: the Buy button is as before the sheet.
      expect(R.paidView(cfg, g, PACK1050, T0 + 1)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
      expect(R.paidList(cfg, g)).toEqual({ waiting: [], done: [] });
      // An interrupted purchase (the sheet ended, the player finished it in the phone's settings): the store answered
      // "cancelled" and delivers the paid transaction afterwards. It is given, and a receipt tells it.
      const paid = sound(listing(g, [tx(PACK1050, 'store-1'), tx(PACK1050, 'tx-late', T0 + 20 * 60_000)], false, T0 + HOUR));
      expect(paid.gems).toBe(g.gems + 1050);
      expect(paid.merge.paid.pending).toEqual([]);
      expect(paid.merge.paid.ledger[0]).toMatchObject({ txId: 'tx-late', quote: 'q1', seen: false });
      expect(R.paidUnseen(cfg, paid).map((r) => r.txId)).toEqual(['tx-late']);
      // Also days later, and after a reload.
      expect(listing(reload(g), [tx(PACK1050, 'tx-late', T0 + 20 * 60_000)], true, T0 + 30 * DAY).gems).toBe(g.gems + 1050);
    }
  });

  it('names its quote by product and atMs and tells it once: another product, another time, a quote that is not open any more: the same object', () => {
    const g = quote(two(), PACK80, T0);
    expect(settle(g, 'cancelled', PACK260, T0)).toBe(g);
    expect(settle(g, 'cancelled', PACK480, T0 + 99)).toBe(g);
    // Only the pack named: the other product's quote made in the same millisecond is untouched.
    expect(pending(settle(g, 'unsaved', PACK80, T0))).toEqual([['q1', 'open', null, false], ['q2', 'open', null, false]]);
    for (const first of ['pending', 'unconfirmed', 'cancelled', 'declined', 'unavailable', 'unsaved'] as const) {
      const told = settle(g, first, PACK480, T0);
      for (const again of ['pending', 'unconfirmed', 'cancelled', 'declined', 'unavailable', 'unsaved'] as const) expect(settle(told, again, PACK480, T0), `${first} then ${again}`).toBe(told);
    }
    // Granted meanwhile: nothing to tell.
    const done = arrive(g, tx(PACK480, 'tx-1'), T0 + 1);
    expect(settle(done, 'unconfirmed', PACK480, T0 + 1)).toBe(done);
    // An outcome the rules do not know changes nothing.
    expect(R.settlePaid(cfg, g, 'paid' as never, { product: PACK480, atMs: T0 })).toBe(g);
  });

  it('two quotes of one product made in the same millisecond: the sheet that has just answered is the newest open one', () => {
    // Two Buys whose sheets have both not answered (the rules do not ask how two sheets came to be up), made in the very
    // same millisecond of the device's clock.
    const g = quote(quote(game(), PACK480, T0), PACK480, T0);
    expect(g.merge.paid.pending.map((q) => [q.id, q.state, q.atMs])).toEqual([['q1', 'open', T0], ['q2', 'open', T0]]);
    expect(pending(settle(g, 'unsaved', PACK480, T0))).toEqual([['q1', 'open', null, false]]);
    expect(pending(settle(g, 'pending', PACK480, T0))).toEqual([['q1', 'open', null, false], ['q2', 'waiting', 'pending', false]]);
    expect(granted(arrive(g, tx(PACK480, 'tx-1'), T0))).toEqual([['tx-1', 'q2']]);
    // With the newer one not open any more (told before), the name is the open one that is left.
    const told = settle(g, 'pending', PACK480, T0);
    expect(pending(settle(told, 'cancelled', PACK480, T0))).toEqual([['q1', 'old', null, true], ['q2', 'waiting', 'pending', false]]);
    expect(granted(arrive(told, tx(PACK480, 'tx-1'), T0))).toEqual([['tx-1', 'q1']]);
    // As a phone brings it about: the first Buy's app was killed at the sheet and started again (that quote is a sheet that
    // was left), the device's clock was set back, and the second Buy fell on the same millisecond. The sheet that answers is
    // the second one's: its outcome and its own result are that quote's, and the first is as the start read it.
    const again = quote(reload(quote(game(), PACK480, T0)), PACK480, T0);
    expect(again.merge.paid.pending.map((q) => [q.id, q.state, q.atMs])).toEqual([['q1', 'old', T0], ['q2', 'open', T0]]);
    expect(pending(settle(again, 'unsaved', PACK480, T0))).toEqual([['q1', 'old', null, true]]);
    expect(pending(settle(again, 'pending', PACK480, T0))).toEqual([['q1', 'old', null, true], ['q2', 'waiting', 'pending', false]]);
    expect(granted(arrive(again, tx(PACK480, 'tx-1'), T0))).toEqual([['tx-1', 'q2']]);
  });

  it('the fourth old quote of each group removes that group\'s oldest, and a cancelled sheet never pushes out a purchase that waits for its answer', () => {
    // Three purchases wait for their answers and turn old (the group that waited: their line shows).
    let g = game();
    for (const at of [T0, T0 + DAY, T0 + 2 * DAY]) g = settle(quote(g, PACK480, at), 'pending', PACK480, at);
    g = sound(listing(g, [], true, T0 + 5 * DAY));
    expect(pending(g)).toEqual([['q1', 'old', 'pending', false], ['q2', 'old', 'pending', false], ['q3', 'old', 'pending', false]]);
    // Then five sheets are opened and cancelled, one after the other.
    for (let i = 0; i < 5; i++) {
      const at = T0 + 6 * DAY + i;
      g = sound(settle(quote(g, PACK480, at), 'cancelled', PACK480, at));
    }
    // The cancelled group holds its newest three; the three that waited are all still there.
    expect(pending(g)).toEqual([
      ['q1', 'old', 'pending', false],
      ['q2', 'old', 'pending', false],
      ['q3', 'old', 'pending', false],
      ['q6', 'old', null, true],
      ['q7', 'old', null, true],
      ['q8', 'old', null, true],
    ]);
    // Each of the three approvals, however late, still finds a quote that waited (the newest first), and no cancelled one.
    const late = sound(listing(g, [tx(PACK480, 'a', T0 + 9 * DAY), tx(PACK480, 'b', T0 + 9 * DAY), tx(PACK480, 'c', T0 + 9 * DAY)], false, T0 + 10 * DAY));
    expect(granted(late)).toEqual([['a', 'q3'], ['b', 'q2'], ['c', 'q1']]);
    // A fourth quote that waited and turned old removes the oldest of ITS group, and no cancelled one.
    let w = g;
    for (const at of [T0 + 10 * DAY, T0 + 11 * DAY]) w = settle(quote(w, PACK480, at), 'unconfirmed', PACK480, at);
    w = sound(listing(w, [], true, T0 + 15 * DAY));
    expect(pending(w)).toEqual([
      ['q3', 'old', 'pending', false],
      ['q6', 'old', null, true],
      ['q7', 'old', null, true],
      ['q8', 'old', null, true],
      ['q9', 'old', 'unconfirmed', false],
      ['q10', 'old', 'unconfirmed', false],
    ]);
    // Another product's old quotes are counted by themselves.
    let other = w;
    for (let i = 0; i < 4; i++) other = settle(quote(other, PACK80, T0 + 20 * DAY + i), 'declined', PACK80, T0 + 20 * DAY + i);
    expect(R.quotesOf(other, PACK480)).toHaveLength(6);
    expect(R.quotesOf(other, PACK80).map((q) => q.id)).toEqual(['q12', 'q13', 'q14']);
    sound(other);
  });
});

describe('the grant (1.4 "Grant"; RULING 15.5 with the amendments): who gets an arriving purchase', () => {
  it('the sheet\'s own result goes to its own quote: the Moonstones the quote froze, booked as a pack, the quote removed and the ledger entry written in one returned state', () => {
    const g = quote(game(), PACK6500, T0, ['store-1'], T0 - 900);
    const out = sound(arrive(g, tx(PACK6500, 'tx-1', T0 + 4000), T0));
    expect(out.gems).toBe(g.gems + 6500);
    expect(out.merge.mstats.stones).toEqual({ ...g.merge.mstats.stones, pack: 6500 });
    expect(out.merge.paid).toEqual({
      pending: [],
      ledger: [{ txId: 'tx-1', product: PACK6500, quote: 'q1', what: { kind: 'pack', stones: 6500 }, purchasedMs: T0 + 4000, gave: { ...NOTHING, stones: 6500 }, seen: true, late: false }],
      n: 1,
    });
    // Nothing else moved: no coins, no Lucky Sparks, no mark on the card, nothing in the Moon Pack.
    expect({ ...out, gems: g.gems, merge: { ...out.merge, paid: g.merge.paid, mstats: g.merge.mstats } }).toEqual(g);
  });

  it('a later arrival uses up the NEWEST quote of its product whose known lacks it that waits or waited (the list\'s order, never atMs), and only with none the newest whose sheet was left; with none at all it is another save\'s', () => {
    // Two waiting quotes whose atMs are out of order (the device's clock was set back two days before the second Buy):
    // the newest is the last of the list, whatever its atMs says.
    let g = settle(quote(game(), PACK480, T0), 'pending', PACK480, T0);
    g = settle(quote(g, PACK480, T0 - 2 * DAY, [], T0 + DAY), 'pending', PACK480, T0 - 2 * DAY);
    expect(g.merge.paid.pending.map((q) => q.atMs)).toEqual([T0, T0 - 2 * DAY]);
    expect(granted(arrive(g, tx(PACK480, 'tx-a')))).toEqual([['tx-a', 'q2']]);
    // The same two with their atMs the other way round: still the last of the list.
    let h = settle(quote(game(), PACK480, T0 - 2 * DAY, [], T0), 'pending', PACK480, T0 - 2 * DAY);
    h = settle(quote(h, PACK480, T0, [], T0 + DAY), 'pending', PACK480, T0);
    expect(granted(arrive(h, tx(PACK480, 'tx-a')))).toEqual([['tx-a', 'q2']]);
    // A cancelled sheet, a waiting purchase, an open sheet: the one that waits for the store comes first, then the
    // sheets that were left, the newest of the list first.
    let mix = settle(quote(game(), PACK80, T0), 'cancelled', PACK80, T0); // q1 old, silent
    mix = settle(quote(mix, PACK80, T0 + 1), 'pending', PACK80, T0 + 1); // q2 waiting
    mix = quote(mix, PACK80, T0 + DAY + 1); // q3 open
    const three = listing(mix, [tx(PACK80, 'a'), tx(PACK80, 'b'), tx(PACK80, 'c'), tx(PACK80, 'd')], false, null);
    expect(granted(three)).toEqual([['a', 'q2'], ['b', 'q3'], ['c', 'q1']]);
    expect(three.gems).toBe(mix.gems + 240);
    sound(three);
    // One that waited and has turned old comes before a sheet that was left after it, and after a newer one that still waits.
    let aged = settle(quote(game(), PACK80, T0, [], T0), 'unconfirmed', PACK80, T0); // q1: waits
    aged = listing(aged, [], true, T0 + 4 * DAY); // ... and turns old, its wait kept
    aged = settle(quote(aged, PACK80, T0 + 4 * DAY, [], T0 + 4 * DAY), 'pending', PACK80, T0 + 4 * DAY); // q2: waits
    aged = settle(quote(aged, PACK80, T0 + 5 * DAY, [], T0 + 5 * DAY), 'cancelled', PACK80, T0 + 5 * DAY); // q3: left
    expect(pending(aged)).toEqual([['q1', 'old', 'unconfirmed', false], ['q2', 'waiting', 'pending', false], ['q3', 'old', null, true]]);
    expect(granted(listing(aged, [tx(PACK80, 'a'), tx(PACK80, 'b'), tx(PACK80, 'c')], false, null))).toEqual([['a', 'q2'], ['b', 'q1'], ['c', 'q3']]);
    // The newest whose known LACKS the id.
    const k = quote(quote(game(), PACK80, T0, []), PACK80, T0 + 1, ['seen-before']);
    expect(granted(arrive(k, tx(PACK80, 'seen-before')))).toEqual([['seen-before', 'q1']]);
    expect(granted(arrive(quote(quote(game(), PACK80, T0, ['seen-before']), PACK80, T0 + 1, []), tx(PACK80, 'seen-before')))).toEqual([['seen-before', 'q2']]);
    // No quote of that product: another save's purchase. Another product's quote does not take it.
    const none = game();
    expect(arrive(none, tx(PACK480, 'tx-elsewhere'))).toBe(none);
    expect(arrive(mix, tx(PACK480, 'tx-elsewhere'))).toBe(mix);
  });

  it('never twice by id, own or later; never an id its quote knew; never without an id; the own result only to THAT quote', () => {
    const g = arrive(quote(game(), PACK480, T0), tx(PACK480, 'tx-1'), T0);
    const again = quote(g, PACK480, T0 + 1);
    expect(arrive(again, tx(PACK480, 'tx-1'))).toBe(again);
    expect(arrive(again, tx(PACK480, 'tx-1'), T0 + 1)).toBe(again);
    // The ledger's id under another product's name is not granted either.
    expect(arrive(quote(again, PACK80, T0 + 2), tx(PACK80, 'tx-1'), T0 + 2).gems).toBe(again.gems);
    const k = quote(game(), PACK480, T0, ['tx-before']);
    expect(arrive(k, tx(PACK480, 'tx-before'))).toBe(k);
    expect(arrive(k, tx(PACK480, 'tx-before'), T0)).toBe(k);
    expect(arrive(k, tx(PACK480, ''), T0)).toBe(k);
    expect(R.grantPaid(cfg, k, { productId: PACK480, txId: '', purchasedMs: null, own: { atMs: T0 } })).toBe(k);
    expect(R.grantPaid(cfg, k, { productId: PACK480, txId: undefined as never, purchasedMs: null, own: null })).toBe(k);
    // The own result names its quote; when no quote was made at that time it goes to no other.
    expect(arrive(k, tx(PACK480, 'tx-new'), T0 + 77)).toBe(k);
    expect(arrive(k, tx(PACK260, 'tx-new'), T0)).toBe(k);
    // With two quotes, the own result takes ITS quote; a later arrival the one that waits for the store.
    const two = quote(settle(quote(game(), PACK480, T0), 'pending', PACK480, T0), PACK480, T0 + DAY);
    expect(granted(arrive(two, tx(PACK480, 'tx-mine'), T0 + DAY))).toEqual([['tx-mine', 'q2']]);
    expect(granted(arrive(two, tx(PACK480, 'tx-late')))).toEqual([['tx-late', 'q1']]);
  });

  it('the date rule (amendment 2): a transaction the store dates more than an hour before the quote\'s askedMs is not that quote\'s; at the hour and with no date it is', () => {
    const asked = T0 + 5 * DAY;
    const g = quote(game(), PACK480, T0, [], asked); // the device's clock (T0) is days behind the store's: it decides nothing
    const at = (purchasedMs: number | null, own: number | null = null) => arrive(g, tx(PACK480, 'tx-1', purchasedMs), own);
    expect(at(asked - HOUR - 1)).toBe(g);
    expect(at(asked - 30 * DAY)).toBe(g);
    expect(at(0)).toBe(g);
    for (const ok of [asked - HOUR, asked - 1, asked, asked + 1, asked + 400 * DAY, null]) expect(at(ok).gems, String(ok)).toBe(g.gems + 480);
    // A date that is no number reads as unknown: the store's date could not be read, and no clock stands in for it.
    for (const none of [Number.NaN, Number.POSITIVE_INFINITY, undefined as never, 'yesterday' as never]) expect(at(none).gems).toBe(g.gems + 480);
    // The sheet's own result is under the same rule (it is "not that quote's"), and the entry keeps the store's date.
    expect(at(asked - HOUR - 1, T0)).toBe(g);
    expect(at(asked - HOUR, T0).merge.paid.ledger[0]).toMatchObject({ purchasedMs: asked - HOUR, seen: true });
    expect(at(Number.NaN).merge.paid.ledger[0].purchasedMs).toBeNull();
    // Skipped for a quote like an id in its known: the next quote that fits takes it.
    const older = quote(quote(game(), PACK480, T0, [], asked), PACK480, T0 + 1, [], asked - 10 * DAY);
    expect(granted(arrive(older, tx(PACK480, 'tx-1', asked - 2 * DAY)))).toEqual([['tx-1', 'q2']]);
    // A quote whose askedMs could not be read (0 after a repair) is excluded from nothing.
    const unread = { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: g.merge.paid.pending.map((q) => ({ ...q, askedMs: 0 })) } } };
    expect(arrive(unread, tx(PACK480, 'tx-1', 1)).gems).toBe(g.gems + 480);
  });

  it('a granted id is told to the other quotes of its product (amendment 3): with the ledger emptied it still cannot be granted again', () => {
    let g = settle(quote(game(), PACK480, T0), 'pending', PACK480, T0);
    g = quote(g, PACK480, T0 + DAY);
    g = quote(g, PACK80, T0 + DAY + 1);
    const out = sound(arrive(g, tx(PACK480, 'tx-1', T0 + DAY + 60_000)));
    expect(granted(out)).toEqual([['tx-1', 'q1']]);
    expect(out.merge.paid.pending.map((q) => [q.id, q.known])).toEqual([['q2', ['tx-1']], ['q3', []]]);
    // The ledger is lost (a damaged save, whatever kept the quotes): the id arrives again with every listing and is nobody's.
    const lost = { ...out, merge: { ...out.merge, paid: { ...out.merge.paid, ledger: [] } } };
    expect(arrive(lost, tx(PACK480, 'tx-1', T0 + DAY + 60_000))).toBe(lost);
    expect(listing(lost, [tx(PACK480, 'tx-1', T0 + DAY + 60_000)], true, T0 + 2 * DAY)).toBe(lost);
    // Without the amendment's step the same arrival would be granted a second time.
    const naive = { ...lost, merge: { ...lost.merge, paid: { ...lost.merge.paid, pending: lost.merge.paid.pending.map((q) => ({ ...q, known: [] })) } } };
    expect(arrive(naive, tx(PACK480, 'tx-1', T0 + DAY + 60_000)).gems).toBe(lost.gems + 480);
    // An id already known is not added twice.
    const knew = arrive(quote(quote(game(), PACK80, T0), PACK80, T0 + 1, ['x']), tx(PACK80, 'x'));
    expect(knew.merge.paid.pending.map((q) => [q.id, q.known])).toEqual([['q2', ['x']]]);
    const both = arrive(quote(quote(quote(game(), PACK80, T0, ['x']), PACK80, T0 + 1), PACK80, T0 + 2, ['x']), tx(PACK80, 'x'));
    expect(both.merge.paid.pending.map((q) => [q.id, q.known])).toEqual([['q1', ['x']], ['q3', ['x']]]);
  });

  it('two late purchases both find a quote in either order of arrival: the quote that stays takes over the askedMs of the one that was used up', () => {
    // Monday: a Buy that ends "not confirmed" (charged; the transaction shows only later). Tuesday: a second Buy, paid, its
    // sheet still without an answer.
    const mon = T0;
    const tue = T0 + 25 * HOUR;
    let g = settle(quote(game(), PACK480, mon, [], mon), 'unconfirmed', PACK480, mon);
    g = quote(g, PACK480, tue, [], tue);
    const first = tx(PACK480, 'tx-monday', mon + 60_000);
    const second = tx(PACK480, 'tx-tuesday', tue + 60_000);
    // The app killed at Tuesday's sheet and started again: that quote is a sheet that was left, and every order of
    // arrival gives both purchases all the same, each quote once.
    const killed = reload(g);
    expect(pending(killed)).toEqual([['q1', 'waiting', 'unconfirmed', false], ['q2', 'old', null, true]]);
    expect(granted(sound(listing(killed, [first, second], true, tue + HOUR)))).toEqual([['tx-monday', 'q1'], ['tx-tuesday', 'q2']]);
    expect(granted(sound(listing(killed, [second, first], true, tue + HOUR)))).toEqual([['tx-tuesday', 'q1'], ['tx-monday', 'q2']]);
    expect(listing(listing(killed, [second], false, tue + HOUR), [second, first], false, tue + 2 * HOUR).gems).toBe(g.gems + 960);
    // Oldest first (the order a store lists them in): each quote once.
    expect(granted(sound(listing(g, [first, second], true, tue + HOUR)))).toEqual([['tx-monday', 'q1'], ['tx-tuesday', 'q2']]);
    // Newest first, in one listing or in two: Tuesday's uses up the quote that waits for the store (Monday's: its own
    // sheet has not answered), and Monday's, dated a day before the second quote was asked, still finds that one.
    const reversed = sound(listing(g, [second, first], true, tue + HOUR));
    expect(granted(reversed)).toEqual([['tx-tuesday', 'q1'], ['tx-monday', 'q2']]);
    expect(reversed.gems).toBe(g.gems + 960);
    const one = sound(listing(g, [second], false, tue + HOUR));
    expect(one.merge.paid.pending.map((q) => [q.id, q.askedMs, q.known])).toEqual([['q2', mon, ['tx-tuesday']]]);
    expect(listing(one, [second, first], false, tue + 2 * HOUR).gems).toBe(g.gems + 960);
    // It lets in nothing dated before a quote of this save: the account's older history stays out of both.
    const history = tx(PACK480, 'tx-last-month', mon - 30 * DAY);
    expect(listing(one, [history], false, tue + 2 * HOUR)).toBe(one);
    expect(listing(g, [history, second, history, first, history], true, tue + HOUR).gems).toBe(g.gems + 960);
    // A quote the transaction could never have been for keeps its own time: one that knew the id, and one the date rule excluded.
    let k = settle(quote(game(), PACK480, mon, [], mon), 'pending', PACK480, mon);
    k = quote(k, PACK480, tue, ['tx-x'], tue);
    k = quote(k, PACK480, tue + 1, [], tue + 30 * DAY);
    const after = arrive(k, tx(PACK480, 'tx-x', tue));
    expect(after.merge.paid.pending.map((q) => [q.id, q.askedMs])).toEqual([['q2', tue], ['q3', tue + 30 * DAY]]);
    // Of several quotes the transaction could have gone to, only the one asked LAST takes the bound over: the others keep
    // their own times, so nothing more is let in than the plain rule lets in when purchases arrive oldest first.
    const wed = T0 + 49 * HOUR;
    let three = settle(quote(game(), PACK480, mon, [], mon), 'pending', PACK480, mon);
    three = settle(quote(three, PACK480, tue, [], tue), 'unconfirmed', PACK480, tue);
    three = quote(three, PACK480, wed, [], wed);
    const newest = arrive(three, tx(PACK480, 'tx-wednesday', wed + 60_000));
    // It uses up the newest quote that waits (Tuesday's); Wednesday's own, asked last, takes Tuesday's time; Monday's keeps its own.
    expect(granted(newest)).toEqual([['tx-wednesday', 'q2']]);
    expect(newest.merge.paid.pending.map((q) => [q.id, q.askedMs])).toEqual([['q1', mon], ['q3', tue]]);
    // The three purchases in any order: three grants, each quote once.
    const all = [tx(PACK480, 'tx-monday', mon + 60_000), tx(PACK480, 'tx-tuesday', tue + 60_000), tx(PACK480, 'tx-wednesday', wed + 60_000)];
    for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
      const out = sound(listing(three, order.map((n) => all[n]), true, wed + HOUR));
      expect(out.gems, order.join()).toBe(three.gems + 3 * 480);
      expect(out.merge.paid.ledger.map((e) => e.quote).sort(), order.join()).toEqual(['q1', 'q2', 'q3']);
    }
    // Another device's purchases, made on Monday after this game's first Buy: this game's own late purchase of Wednesday
    // arriving first does not open more quotes to them than one (the bound of the quote it used up, Tuesday's, went to
    // ONE quote; Monday's own is the only time they fit).
    const theirs = [tx(PACK480, 'their-1', mon + 2 * HOUR), tx(PACK480, 'their-2', mon + 3 * HOUR)];
    const mixed = listing(three, [all[2], ...theirs], true, wed + HOUR);
    expect(granted(mixed)).toEqual([['tx-wednesday', 'q2'], ['their-1', 'q1']]);
    expect(mixed.merge.paid.pending.map((q) => [q.id, q.askedMs])).toEqual([['q3', tue]]);
    // The same three in the store's usual order (oldest first) give the same number: two.
    expect(granted(listing(three, [...theirs, all[2]], true, wed + HOUR)).length).toBe(2);
  });

  it('how many purchases are given never depends on the order they arrive in: always as many as the quotes and the store\'s dates allow', () => {
    const r = testPrng(20261208);
    const permutations = <T,>(xs: T[]): T[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest])));
    for (let round = 0; round < 150; round++) {
      // Up to six quotes of one pack, asked at store times that rise by up to three days (three that waited, three that
      // were left: the most the rules keep), and up to five purchases dated around them, one in five with no date.
      const quotes = 1 + Math.floor(r() * 6);
      let asked = T0;
      const pendingQuotes: R.PendingQuote[] = [];
      for (let k = 0; k < quotes; k++) {
        asked += Math.floor(r() * 3 * DAY);
        pendingQuotes.push({ id: `q${k + 1}`, product: PACK480, atMs: T0 + k, askedMs: asked, known: [], state: 'old', wait: k % 2 ? 'pending' : null, told: true, what: { kind: 'pack', stones: 480 } });
      }
      const start = game();
      const g = sound({ ...start, merge: { ...start.merge, paid: { pending: pendingQuotes, ledger: [], n: quotes } } });
      const txs = Array.from({ length: 1 + Math.floor(r() * 5) }, (_, k) => tx(PACK480, `tx-${k}`, r() < 0.2 ? null : T0 - 2 * DAY + Math.floor(r() * (asked - T0 + 4 * DAY))));
      // The most that can be given: each purchase needs a quote asked no more than an hour after its date (a purchase with
      // no date fits any), so the quotes that fit a purchase are the `fits` asked earliest. Taking the purchases with the
      // fewest quotes first, one more is given whenever a purchase fits more quotes than are used up so far.
      const fits = (t: Tx) => pendingQuotes.filter((q) => t.purchasedMs === null || q.askedMs - t.purchasedMs <= HOUR).length;
      let most = 0;
      for (const t of [...txs].sort((x, y) => fits(x) - fits(y))) if (fits(t) > most) most++;
      const counts = new Set<number>();
      for (const order of permutations(txs)) {
        const out = sound(listing(g, order, false, null));
        counts.add(out.merge.paid.ledger.length);
        expect(out.gems, `round ${round}`).toBe(g.gems + 480 * out.merge.paid.ledger.length);
      }
      expect([...counts], `round ${round}: ${quotes} quotes, purchases dated ${txs.map((t) => t.purchasedMs).join()}`).toEqual([most]);
    }
  });

  it('a transaction that matches is always consumed and always gives something, whatever the quote froze', () => {
    const g = quote(game(), PACK480, T0);
    for (const stones of [0, -5, Number.NaN, 0.4]) {
      const broken = { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: g.merge.paid.pending.map((q) => ({ ...q, what: { kind: 'pack' as const, stones } })) } } };
      const out = arrive(broken, tx(PACK480, 'tx-1'), T0);
      // The product's listed value stands in for a figure that cannot be.
      expect(out.gems, String(stones)).toBe(g.gems + 480);
      expect(out.merge.paid.pending).toEqual([]);
    }
    // A quote of a product the game no longer lists reaches the mode only if the store hands it over; what it froze is given.
    const direct = R.grantPaid(cfg, { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: g.merge.paid.pending.map((q) => ({ ...q, product: 'night_stones_gone' })) } } }, { productId: 'night_stones_gone', txId: 'tx-1', purchasedMs: null, own: null });
    expect(direct.gems).toBe(g.gems + 480);
  });

  it('the Moon Pack: everything it holds at that moment and never less than the button showed; it starts again at 0 (shown = given)', () => {
    for (const held of [300, 412, 600]) {
      const g = game({ moonPack: { stones: held, bought: 1 } });
      const v = R.moonPackView(cfg, g);
      const out = sound(arrive(quote(g, P.moonPack, T0), tx(P.moonPack, 'tx-1'), T0));
      expect(out.gems, String(held)).toBe(g.gems + v.stones);
      expect(out.merge.moonPack).toEqual({ stones: 0, bought: 2 });
      expect(out.merge.mstats.stones.moonPack).toBe(held);
      expect(out.merge.paid.ledger[0]).toMatchObject({ what: { kind: 'moonPack', shown: held }, gave: { ...NOTHING, stones: held }, seen: true });
      expect(R.moonPackView(cfg, out)).toMatchObject({ stones: 0, forSale: false, first: false, standing: false });
      expect(R.paidRefusal(cfg, out, P.moonPack, T0 + 1)).toBe('moonPackBelowMin');
    }
  });

  it('the Moon Card: the four cases through the ledger the grants write', () => {
    // Case 1: bought on the current card: the card gets it; the receipt keeps what became ready (the sentence's "now").
    const on3 = game({ card: { n: 3, marks: 510, claimedFree: 11 } });
    const before = R.cardView(cfg, on3);
    expect([before.moonNowStones, before.moonNowSparks]).toEqual([405, 4]);
    const one = sound(arrive(quote(on3, P.moonCard, T0), tx(P.moonCard, 'tx-1'), T0));
    expect(one.gems).toBe(on3.gems);
    expect(one.merge.card).toEqual({ ...on3.merge.card, moon: true });
    expect(one.merge.paid.ledger[0]).toMatchObject({ what: { kind: 'moonCard', card: 3 }, gave: { ...NOTHING, card: 3, readyStones: 405, readySparks: 4 }, seen: true });
    // ... and the Claim then gives exactly that.
    const claimed = R.claimCard(cfg, one);
    expect([claimed.gems - one.gems, claimed.merge.luckySparks - one.merge.luckySparks]).toEqual([405, 4]);
    // Case 2: a second payment for the current card (two sheets, both paid): kept for the next card.
    let twice = settle(quote(on3, P.moonCard, T0), 'pending', P.moonCard, T0);
    twice = quote(twice, P.moonCard, T0 + DAY);
    twice = arrive(twice, tx(P.moonCard, 'tx-b'), T0 + DAY);
    twice = sound(arrive(twice, tx(P.moonCard, 'tx-a')));
    expect(twice.merge.card).toEqual({ ...on3.merge.card, moon: true, banked: 1 });
    expect(twice.merge.paid.ledger.map((e) => e.gave)).toEqual([{ ...NOTHING, card: 3, readyStones: 405, readySparks: 4 }, { ...NOTHING, banked: true }]);
    // Case 3: the player moved on before it arrived: that card's whole Moon side at once.
    let moved = settle(quote(on3, P.moonCard, T0), 'pending', P.moonCard, T0);
    moved = R.nextCard(cfg, play(moved, LAST - 510));
    expect(moved.merge.card).toMatchObject({ n: 4, moon: false });
    const whole = sound(arrive(moved, tx(P.moonCard, 'tx-1')));
    expect([whole.gems - moved.gems, whole.merge.luckySparks - moved.merge.luckySparks]).toEqual([1200, 15]);
    expect(whole.merge.card).toEqual(moved.merge.card);
    expect(whole.merge.paid.ledger[0].gave).toEqual({ ...NOTHING, stones: 1200, sparks: 15, card: 3 });
    // Case 4: three payments for card 3, all on their way when the player moves on. The first pays card 3's Moon side whole;
    // the second finds that entry and goes to the current card (as case 1); the third finds card 4 with its own and is kept (as case 2).
    let late = on3;
    for (const at of [T0, T0 + DAY, T0 + 2 * DAY]) late = settle(quote(late, P.moonCard, at), 'pending', P.moonCard, at);
    expect(late.merge.paid.pending.map((q) => q.what)).toEqual([1, 2, 3].map(() => ({ kind: 'moonCard', card: 3 })));
    late = R.nextCard(cfg, play(late, LAST - 510));
    late = play(late, 30); // two rewards reached on card 4
    late = sound(listing(late, [tx(P.moonCard, 'tx-a'), tx(P.moonCard, 'tx-b'), tx(P.moonCard, 'tx-c')], false, null));
    expect(late.merge.paid.ledger.map((e) => e.gave)).toEqual([{ ...NOTHING, stones: 1200, sparks: 15, card: 3 }, { ...NOTHING, card: 4, readyStones: 70 }, { ...NOTHING, banked: true }]);
    expect(late.merge.card).toMatchObject({ n: 4, moon: true, banked: 1 });
    // Three payments, never one Moon side more than three: 1,200 at once, card 4's as it fills, one kept.
    expect(late.merge.mstats.stones.moon).toBe(1200);
    // No quote of the Moon Card is left: a fourth transaction is another save's.
    expect(arrive(late, tx(P.moonCard, 'tx-d'))).toBe(late);
  });

  it('bought at reward 0, in the middle and on the last reward, a whole card ends with the same Moonstones and Lucky Sparks', () => {
    const whole = (at: number) => {
      let g = game();
      for (let marks = 0; marks <= LAST; marks++) {
        if (marks === at) g = arrive(quote(g, P.moonCard, T0), tx(P.moonCard, `tx-${at}`), T0);
        if (marks % 97 === 0) g = R.claimCard(cfg, g);
        if (marks < LAST) g = R.cardTicket(cfg, g, { gold: false });
      }
      return sound(R.claimCard(cfg, g));
    };
    const start = game();
    for (const at of [0, 9, 700, LAST]) {
      const g = whole(at);
      expect(g.merge.card, String(at)).toEqual({ n: 1, marks: LAST, moon: true, banked: 0, claimedFree: 30, claimedMoon: 30 });
      expect([g.gems - start.gems, g.merge.luckySparks - start.merge.luckySparks], String(at)).toEqual([100 + 1200, 6 + 15]);
      expect(g.merge.mstats.stones, String(at)).toMatchObject({ card: 100, moon: 1200 });
    }
  });
});

describe('a later arrival uses up the NEWEST quote that waits or waited and is given the largest amount a kept quote of its product froze (1.4 "Grant")', () => {
  const MP = P.moonPack;
  /** The Moon Pack grows by plain tickets until it holds `to` (it only grows; a grant empties it). */
  function fill(g: R.MergeGame, to: number): R.MergeGame {
    for (let n = 0; g.merge.moonPack.stones < to && n < 5000; n++) g = R.moonPackTicket(cfg, g, { gold: false });
    expect(g.merge.moonPack.stones, 'the Moon Pack holds').toBe(to);
    return g;
  }
  /** A Buy at the store's time `at` (the fresh listing every Buy reads first; one clock for the store and the device) whose sheet answers `outcome`. */
  function ask(g: R.MergeGame, product: string, at: number, outcome: R.QuoteOutcome = 'pending'): R.MergeGame {
    const listed = listing(g, [], true, at, cfg, at);
    expect(R.paidRefusal(cfg, listed, product, at), 'the Buy is not refused').toBeNull();
    return settle(quote(listed, product, at, [], at), outcome, product, at);
  }
  /** The same Buy paid at its sheet: the sheet's own result, given to its own quote. */
  function paysAtSheet(g: R.MergeGame, product: string, at: number, txId: string): R.MergeGame {
    const listed = listing(g, [], true, at, cfg, at);
    expect(R.paidRefusal(cfg, listed, product, at), 'the Buy is not refused').toBeNull();
    return sound(arrive(quote(listed, product, at, [], at), tx(product, txId, at + 1000), at));
  }
  /** A purchase delivered after its Buy had ended (an approval, a late confirmation): a later arrival. It is always given. */
  function delivered(g: R.MergeGame, product: string, txId: string, purchasedMs: number | null): R.MergeGame {
    const out = sound(arrive(g, tx(product, txId, purchasedMs)));
    expect(out, `${txId} was given`).not.toBe(g);
    return out;
  }
  /** The quotes kept for a product: id, state and the figure each froze. */
  const kept = (g: R.MergeGame, product: string) => R.quotesOf(g, product).map((q) => [q.id, q.state, q.what.kind === 'moonPack' ? q.what.shown : q.what.kind === 'pack' ? q.what.stones : q.what.card]);
  const given = (g: R.MergeGame) => g.merge.paid.ledger.filter((e) => !e.seen).map((e) => [e.txId, e.quote, e.gave.stones]);

  it('a Buy at 300 that failed and was never charged, a Buy at 600 that waits and is charged, the same contents bought at the sheet in between: the late delivery is given the 600 its button showed', () => {
    const before = game({ moonPack: { stones: 300 } });
    let g = ask(before, MP, T0, 'unconfirmed'); // q1 at 300: a network error at the sheet, nothing was charged
    g = ask(fill(g, 600), MP, T0 + 25 * HOUR); // q2 at 600: waits for an approval and will be paid
    g = paysAtSheet(g, MP, T0 + 50 * HOUR, 'tx-3'); // q3 at 600, paid at once: the Moon Pack is emptied
    expect(g.gems).toBe(before.gems + 600);
    expect(kept(g, MP)).toEqual([['q1', 'waiting', 300], ['q2', 'waiting', 600]]);
    const out = delivered(g, MP, 'tx-2', T0 + 25 * HOUR + 60_000);
    expect(R.paidUnseen(cfg, out).map((r) => [r.txId, r.stones])).toEqual([['tx-2', 600]]);
    expect(out.gems).toBe(before.gems + 1200);
    // The newest quote that waited is the one used up (its own 600); the request that was never charged keeps its own figure.
    expect(out.merge.paid.ledger[1]).toMatchObject({ txId: 'tx-2', quote: 'q2', what: { kind: 'moonPack', shown: 600 }, gave: { ...NOTHING, stones: 600 }, seen: false });
    expect(kept(out, MP)).toEqual([['q1', 'waiting', 300]]);
  });

  it('approvals only: two requests never approved (300, 350) and two approved (600, 600) bring 1,200, whichever approval arrives first', () => {
    const before = game({ moonPack: { stones: 300 } });
    let g = ask(before, MP, T0); // q1 at 300: never approved
    g = ask(fill(g, 350), MP, T0 + 25 * HOUR); // q2 at 350: never approved
    g = ask(fill(g, 600), MP, T0 + 50 * HOUR); // q3 at 600: approved below
    // The app is started again four days after the first request (that quote is 72 store hours old) and the full Moon Pack is asked for once more.
    g = ask(reload(g), MP, T0 + 80 * HOUR); // q4 at 600: approved below
    expect(kept(g, MP)).toEqual([['q1', 'old', 300], ['q2', 'waiting', 350], ['q3', 'waiting', 600], ['q4', 'waiting', 600]]);
    const third = tx(MP, 'tx-3', T0 + 50 * HOUR + 60_000);
    const fourth = tx(MP, 'tx-4', T0 + 80 * HOUR + 60_000);
    for (const order of [[third, fourth], [fourth, third]]) {
      const out = sound(listing(g, order, false, null));
      expect(out.gems, order.map((t) => t.txId).join()).toBe(before.gems + 1200);
      expect(out.merge.paid.ledger.map((e) => e.gave.stones)).toEqual([600, 600]);
      // The two requests nobody approved are what is left, each with the figure its own button showed.
      expect(kept(out, MP).map((q) => [q[0], q[2]])).toEqual([['q1', 300], ['q2', 350]]);
    }
  });

  it('a Moon Card bought on card 2 and approved after card 2 was left pays card 2\'s whole Moon side, also with an older request of card 1 that was never charged', () => {
    const before = game({ card: { marks: LAST, claimedFree: 30 } });
    let g = ask(before, P.moonCard, T0, 'unconfirmed'); // q1 on card 1: a store error, nothing was charged
    g = paysAtSheet(g, P.moonCard, T0 + 25 * HOUR, 'tx-b'); // card 1 gets its Moon Card at the sheet
    g = play(R.nextCard(cfg, R.claimCard(cfg, g)), LAST); // card 2, filled
    g = ask(g, P.moonCard, T0 + 50 * HOUR); // q3 on card 2: waits for its approval
    expect(kept(g, P.moonCard)).toEqual([['q1', 'waiting', 1], ['q3', 'waiting', 2]]);
    g = R.nextCard(cfg, g); // the free side of card 2 is claimed and card 3 starts
    const out = delivered(g, P.moonCard, 'tx-c', T0 + 50 * HOUR + 60_000);
    expect(R.paidUnseen(cfg, out)).toEqual([{ txId: 'tx-c', product: P.moonCard, kind: 'moonCard', ...NOTHING, stones: 1200, sparks: 15, card: 2 }]);
    expect([out.gems - g.gems, out.merge.luckySparks - g.merge.luckySparks]).toEqual([1200, 15]);
    expect(out.merge.paid.ledger[1]).toMatchObject({ quote: 'q3', what: { kind: 'moonCard', card: 2 } });
    expect(kept(out, P.moonCard)).toEqual([['q1', 'waiting', 1]]);
  });

  it('a Moon Card bought on card 2 and delivered late goes onto card 2, not to the older request of card 1 that was never answered', () => {
    let g = ask(game({ card: { marks: LAST, claimedFree: 30 } }), P.moonCard, T0); // q1 on card 1: never answered
    g = play(R.nextCard(cfg, g), 150);
    g = ask(g, P.moonCard, T0 + 25 * HOUR); // q2 on card 2
    expect(kept(g, P.moonCard)).toEqual([['q1', 'waiting', 1], ['q2', 'waiting', 2]]);
    const ready = R.cardView(cfg, g);
    const out = delivered(g, P.moonCard, 'tx-card2', T0 + 25 * HOUR + 60_000);
    expect(out.merge.card).toEqual({ ...g.merge.card, moon: true });
    expect(out.merge.paid.ledger[0]).toMatchObject({ quote: 'q2', what: { kind: 'moonCard', card: 2 }, gave: { ...NOTHING, card: 2, readyStones: ready.moonNowStones, readySparks: ready.moonNowSparks } });
    expect(out.gems).toBe(g.gems);
    // The card says so at once: nothing of the Moon Card waits on this card, and the request of card 1 is all that is kept.
    expect(R.paidView(cfg, out, P.moonCard, T0 + 27 * HOUR)).toMatchObject({ standing: 1, refusal: 'cardHasMoon' });
    expect(kept(out, P.moonCard)).toEqual([['q1', 'waiting', 1]]);
  });

  it('one request declined at a full Moon Pack, then six purchases each approved: every one is given what its button showed, and ONE of them the declined request\'s larger figure (300 more, once)', () => {
    let g = ask(game({ moonPack: { stones: 600 } }), MP, T0); // q1 at 600: the family organiser declines; the store tells the game nothing
    const rows: [number, number, string][] = [];
    let at = T0;
    for (const [k, want] of [600, 300, 600, 300, 450, 300].entries()) {
      at += 4 * DAY;
      g = fill(g, want);
      const shown = R.moonPackView(cfg, g).stones;
      const before = ask(g, MP, at);
      g = delivered(before, MP, `tx-g${k}`, at + 2 * HOUR);
      rows.push([shown, g.gems - before.gems, g.merge.paid.ledger[k].quote]);
    }
    // Each approval uses up the request it answers (the newest that waits), never the declined one.
    expect(rows.map((row) => row[2])).toEqual(['q2', 'q3', 'q4', 'q5', 'q6', 'q7']);
    expect(rows.map(([shown, got]) => got - shown), 'given minus shown, purchase by purchase').toEqual([0, 300, 0, 0, 0, 0]);
    // The second purchase (300 shown, 300 in the Moon Pack) was given the 600 the declined request froze, and that request
    // keeps the 300 in its place: it can add nothing a second time.
    expect(g.merge.paid.ledger[1]).toMatchObject({ quote: 'q3', what: { kind: 'moonPack', shown: 600 }, gave: { ...NOTHING, stones: 600 } });
    expect(kept(g, MP)).toEqual([['q1', 'old', 300]]);
    expect(Math.max(...g.merge.paid.ledger.map((e) => e.gave.stones))).toBeLessThanOrEqual(cfg.merge.shop.moonPack.cap);
  });

  it('two requests declined at 300 and 320, two requests at the full Moon Pack both approved: each payment is given the 600 its button showed', () => {
    let g = ask(game({ moonPack: { stones: 300 } }), MP, T0); // q1 at 300: declined
    g = ask(fill(g, 320), MP, T0 + 4 * DAY); // q2 at 320: declined
    g = fill(g, 600);
    const t3 = T0 + 8 * DAY;
    const t4 = t3 + 25 * HOUR;
    g = ask(ask(g, MP, t3), MP, t4); // q3 and q4 at 600, a day apart: the organiser approves both
    expect(kept(g, MP)).toEqual([['q1', 'old', 300], ['q2', 'old', 320], ['q3', 'waiting', 600], ['q4', 'waiting', 600]]);
    const before = g.gems;
    g = delivered(delivered(g, MP, 'tx-l3', t3 + 2 * HOUR), MP, 'tx-l4', t4 + 2 * HOUR);
    expect(given(g)).toEqual([['tx-l3', 'q3', 600], ['tx-l4', 'q4', 600]]);
    expect(g.gems).toBe(before + 1200);
    expect(kept(g, MP)).toEqual([['q1', 'old', 300], ['q2', 'old', 320]]);
  });

  it('paid for at 600 and delivered late, after the same contents were bought at the sheet and an older request at 300 was never answered: 600 is given', () => {
    let g = ask(game({ moonPack: { stones: 300 } }), MP, T0); // q1 at 300: never answered
    g = ask(fill(g, 600), MP, T0 + 25 * HOUR); // q2 at 600: it WILL be paid
    g = paysAtSheet(g, MP, T0 + 50 * HOUR, 'tx-sheet'); // q3: the same full Moon Pack bought at the sheet
    expect(g.merge.moonPack).toEqual({ stones: 0, bought: 1 });
    g = fill(g, 50);
    const before = g.gems;
    g = delivered(g, MP, 'tx-second', T0 + 25 * HOUR + 60_000);
    expect(g.gems - before, 'the buyer receives what the button showed').toBe(600);
    expect(given(g)).toEqual([['tx-second', 'q2', 600]]);
    expect(kept(g, MP)).toEqual([['q1', 'waiting', 300]]);
  });

  for (const [name, product, start, refusal] of [
    ['a pack of Moonstones', PACK80, {}, null],
    ['the Moon Pack', P.moonPack, { moonPack: { stones: 450 } }, 'moonPackBelowMin'],
    ['the Moon Card', P.moonCard, { card: { marks: 200 } }, 'cardHasMoon'],
  ] as const) {
    it(`${name}: after a request that was never answered, a new request is approved and delivered: nothing of the product waits any more and nothing "has not arrived" later`, () => {
      // The request that is declined: never answered. Four days later the game has said so and the player has closed that line.
      const t1 = T0 + 4 * DAY;
      let g = listing(ask(game(start), product, T0), [], true, t1, cfg, t1);
      expect(R.paidView(cfg, g, product, t1)).toMatchObject({ standing: 0, lapsed: true });
      g = R.markLapsedTold(cfg, g, product);
      // A new request; it is approved two hours later and its transaction is delivered.
      g = delivered(ask(g, product, t1), product, 'tx-approved', t1 + 2 * HOUR);
      expect(g.merge.paid.ledger[0]).toMatchObject({ txId: 'tx-approved', quote: 'q2' });
      // Its own quote is the one used up: no "Waiting", no day without a Buy (the product refuses only for its own reason, if it has one) ...
      expect(R.paidView(cfg, g, product, t1 + 3 * HOUR)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal });
      expect(pending(g)).toEqual([['q1', 'old', 'pending', true]]);
      // ... and 100 store hours after the request nothing says a purchase "has not arrived".
      const later = sound(listing(g, [], true, t1 + 100 * HOUR, cfg, t1 + 100 * HOUR));
      expect(R.paidView(cfg, later, product, t1 + 100 * HOUR)).toMatchObject({ standing: 0, waiting: false, lapsed: false });
    });
  }

  it('the largest figure of EVERY kept quote counts, not only of those that can take the transaction: Buys at 600 and 450 that are charged and one at 300 that is not bring 1,050 in either order, never 900', () => {
    // q1 at 600, charged, its transaction dated at once; the same contents then bought at the sheet (q2).
    let g = ask(game({ moonPack: { stones: 600 } }), MP, T0);
    g = paysAtSheet(g, MP, T0 + 25 * HOUR, 'tx-sheet-1');
    // q3 at 450, charged, its transaction without a date (a store may give none); bought at the sheet again (q4).
    g = ask(fill(g, 450), MP, T0 + 50 * HOUR);
    g = paysAtSheet(g, MP, T0 + 75 * HOUR, 'tx-sheet-2');
    // q5 at 300: never charged.
    g = ask(fill(g, 300), MP, T0 + 100 * HOUR);
    expect(kept(g, MP)).toEqual([['q1', 'old', 600], ['q3', 'waiting', 450], ['q5', 'waiting', 300]]);
    const early = tx(MP, 'tx-600', T0 + 60_000); // only q1 was asked by then: no other quote can take it
    const undated = tx(MP, 'tx-450', null);
    const before = g.gems;
    // The 450's delivery first: it uses up the newest request (300) and is given the 600; the 600's delivery, which only
    // q1 can take, is then given the 450 that q3 still froze.
    const one = sound(listing(g, [undated, early], false, null));
    expect(given(one).slice(-2)).toEqual([['tx-450', 'q5', 600], ['tx-600', 'q1', 450]]);
    expect(one.gems).toBe(before + 1050);
    expect(kept(one, MP)).toEqual([['q3', 'waiting', 300]]);
    // The other order: the same 1,050.
    const two = sound(listing(g, [early, undated], false, null));
    expect(given(two).slice(-2)).toEqual([['tx-600', 'q1', 600], ['tx-450', 'q5', 450]]);
    expect(two.gems).toBe(before + 1050);
    expect(kept(two, MP)).toEqual([['q3', 'waiting', 300]]);
  });

  it('the sheet\'s own result is given its own quote\'s figure exactly, whatever larger figure another quote of the product froze', () => {
    let g = ask(game({ moonPack: { stones: 600 } }), MP, T0); // q1 at 600: never answered
    g = paysAtSheet(g, MP, T0 + 25 * HOUR, 'tx-1'); // q2 at 600: paid at the sheet
    const before = fill(g, 320);
    g = paysAtSheet(before, MP, T0 + 50 * HOUR, 'tx-2'); // q3 at 320: paid at the sheet
    expect(g.gems).toBe(before.gems + 320);
    expect(g.merge.paid.ledger[1]).toMatchObject({ quote: 'q3', what: { kind: 'moonPack', shown: 320 }, gave: { ...NOTHING, stones: 320 }, seen: true });
    expect(kept(g, MP)).toEqual([['q1', 'waiting', 600]]);
  });

  it('a larger figure is exchanged only when it gives more than the Moon Pack holds anyway; an unreadable figure counts as 0; equal figures are not exchanged; packs exchange theirs the same way', () => {
    // The Moon Pack grew to 600 while the purchase waited: everything it holds is given, and the request at 450 keeps its figure.
    let g = ask(game({ moonPack: { stones: 450 } }), MP, T0); // q1 at 450: never answered
    g = paysAtSheet(g, MP, T0 + 25 * HOUR, 'tx-1');
    g = ask(fill(g, 300), MP, T0 + 50 * HOUR); // q3 at 300: charged
    g = delivered(fill(g, 600), MP, 'tx-3', T0 + 50 * HOUR + 60_000);
    expect(g.merge.paid.ledger[1]).toMatchObject({ quote: 'q3', what: { kind: 'moonPack', shown: 300 }, gave: { ...NOTHING, stones: 600 } });
    expect(kept(g, MP)).toEqual([['q1', 'waiting', 450]]);
    // A figure that cannot be read counts as 0: the readable one is given, and the quote that held it is left with the unreadable one.
    const two = ask(ask(game({ moonPack: { stones: 412 } }), MP, T0), MP, T0 + 25 * HOUR);
    const broken = { ...two, merge: { ...two.merge, paid: { ...two.merge.paid, pending: two.merge.paid.pending.map((q) => (q.id === 'q2' ? { ...q, what: { kind: 'moonPack' as const, shown: Number.NaN } } : q)) }, moonPack: { stones: 0, bought: 1 } } };
    const mended = arrive(broken, tx(MP, 'tx-x', T0 + 25 * HOUR + 60_000));
    expect(mended.gems).toBe(two.gems + 412);
    expect(mended.merge.paid.ledger[0]).toMatchObject({ quote: 'q2', what: { kind: 'moonPack', shown: 412 } });
    expect(mended.merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q1', { kind: 'moonPack', shown: Number.NaN }]]);
    // Equal figures: the used-up quote's own is given, nothing is exchanged.
    const same = arrive({ ...two, merge: { ...two.merge, moonPack: { stones: 0, bought: 1 } } }, tx(MP, 'tx-y', T0 + 25 * HOUR + 60_000));
    expect(same.merge.paid.ledger[0]).toMatchObject({ quote: 'q2', what: { kind: 'moonPack', shown: 412 }, gave: { ...NOTHING, stones: 412 } });
    expect(same.merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q1', { kind: 'moonPack', shown: 412 }]]);
    // A pack whose listed Moonstones rose between two Buys (a new version of the game): a late purchase is given the larger figure.
    const packs = ask(ask(game(), PACK480, T0), PACK480, T0 + 25 * HOUR);
    const raised = { ...packs, merge: { ...packs.merge, paid: { ...packs.merge.paid, pending: packs.merge.paid.pending.map((q) => (q.id === 'q1' ? { ...q, what: { kind: 'pack' as const, stones: 500 } } : q)) } } };
    const first = sound(arrive(raised, tx(PACK480, 'tx-p', T0 + 25 * HOUR + 60_000)));
    expect(first.gems).toBe(packs.gems + 500);
    expect(first.merge.paid.ledger[0]).toMatchObject({ quote: 'q2', what: { kind: 'pack', stones: 500 }, gave: { ...NOTHING, stones: 500 } });
    expect(first.merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q1', { kind: 'pack', stones: 480 }]]);
  });

  it('over random runs (Buys with every outcome, charged or not; deliveries in any order; starts; the 72 hours): how many purchases are given never depends on the order of arrival, the late Moon Packs give at least what the delivered Buys showed, and no Moon Pack gives more than the cap', () => {
    const r = testPrng(20261209);
    const permutations = <T,>(xs: T[]): T[][] => (xs.length <= 1 ? [xs] : xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((rest) => [x, ...rest])));
    const CAP = cfg.merge.shop.moonPack.cap;
    const PRODUCTS = [MP, PACK260] as const;
    /** A Buy that was charged and whose purchase has not been delivered yet: its transaction and the figure its button showed. */
    type Owed = { t: Tx; shown: number };
    /** What the runs reached: late Moon Packs of the runs themselves, orders of arrival tried at their ends, late Moon Packs whose entry holds another figure than their own Buy showed. */
    const totals = { runs: 0, withinToTheEnd: 0, late: 0, orders: 0, otherFigure: 0 };
    for (let run = 0; run < 300; run++) {
      let g = game({ moonPack: { stones: 300 + Math.floor(r() * 301) } });
      let at = T0; // one clock for the store and the device: no rule under test reads their difference
      let n = 0;
      let owed: Owed[] = [];
      /** The quotes each product should hold: one more for a Buy, one less for a grant or a withdrawn sheet. Fewer are kept once the bound of three old quotes has removed one. */
      const expected = new Map<string, number>(PRODUCTS.map((p) => [p, 0]));
      const within = new Map<string, boolean>(PRODUCTS.map((p) => [p, true]));
      const count = (product: string, by: number) => expected.set(product, (expected.get(product) ?? 0) + by);
      /** Late deliveries of the Moon Pack so far: the Moonstones they gave, and the figures the Buys they answer showed. */
      let lateGave = 0;
      let lateShown = 0;
      /** One later arrival on `state`: what it gave, or null when no quote could take it. Property (iii) is checked here. */
      const deliver = (state: R.MergeGame, o: Owed): { state: R.MergeGame; gave: number | null } => {
        const out = arrive(state, o.t);
        if (out === state) return { state, gave: null };
        const gave = out.gems - state.gems;
        const entry = out.merge.paid.ledger[out.merge.paid.ledger.length - 1];
        expect(entry.gave.stones, `run ${run}: the entry says what was given`).toBe(gave);
        if (o.t.productId === MP) {
          expect(gave, `run ${run}: a Moon Pack above the cap`).toBeLessThanOrEqual(CAP);
          if (entry.what.kind === 'moonPack' && entry.what.shown !== o.shown) totals.otherFigure++;
        } else expect(gave, `run ${run}: a pack gives its Moonstones`).toBe(260);
        return { state: out, gave };
      };
      for (let step = 0; step < 20; step++) {
        at += Math.floor(r() * 30 * HOUR);
        const roll = r();
        if (roll < 0.5) {
          // A Buy: the store's list is read first (a fresh listing), then the quote, then the sheet's answer.
          const product = r() < 0.75 ? MP : PACK260;
          g = listing(g, [], true, at, cfg, at);
          if (R.paidRefusal(cfg, g, product, at) === null) {
            const shown = product === MP ? R.moonPackView(cfg, g).stones : 260;
            g = quote(g, product, at, g.merge.paid.ledger.filter((e) => e.product === product).map((e) => e.txId), at);
            count(product, 1);
            const t = tx(product, `tx-${run}-${++n}`, r() < 0.15 ? null : at + Math.floor(r() * (r() < 0.7 ? 2 * HOUR : 5 * DAY)));
            const charge = () => {
              if (owed.length < 5) owed.push({ t, shown });
            };
            const how = r();
            if (how < 0.2) {
              // Paid at the sheet: the sheet's own result, given to its own quote, its own figure exactly.
              const before = g.gems;
              g = arrive(g, tx(product, t.txId, at + 1000), at);
              expect(g.gems - before, `run ${run}: the sheet's own result`).toBe(shown);
              count(product, -1);
            } else if (how < 0.27) {
              g = settle(g, r() < 0.5 ? 'unavailable' : 'unsaved', product, at); // no sheet was shown: the quote is withdrawn
              count(product, -1);
            } else if (how < 0.36) {
              g = reload(g); // the app was closed at the sheet: charged or not, the next start reads a sheet that was left
              if (r() < 0.5) charge();
            } else {
              const outcome = (['pending', 'pending', 'pending', 'unconfirmed', 'unconfirmed', 'cancelled', 'declined'] as const)[Math.floor(r() * 7)];
              g = settle(g, outcome, product, at);
              // A request that waits is paid more often than not; a sheet the store called cancelled now and then (an interrupted purchase).
              if (outcome !== 'declined' && r() < (outcome === 'cancelled' ? 0.3 : 0.7)) charge();
            }
          }
        } else if (roll < 0.65) {
          // Play: the Moon Pack grows by up to 400 tickets.
          for (let k = Math.floor(r() * 400); k > 0; k--) g = R.moonPackTicket(cfg, g, { gold: false });
        } else if (roll < 0.79 && owed.length) {
          // One purchase that was charged is delivered, whichever (a store lists them in any order).
          const [o] = owed.splice(Math.floor(r() * owed.length), 1);
          const out = deliver(g, o);
          g = out.state;
          if (out.gave !== null) count(o.t.productId, -1);
          if (within.get(o.t.productId)) expect(out.gave, `run ${run}: ${o.t.txId} found no quote though none was removed`).not.toBeNull();
          if (o.t.productId === MP && out.gave !== null) {
            totals.late++;
            lateGave += out.gave;
            lateShown += o.shown;
          }
        } else if (roll < 0.91) {
          // Days pass and the store is listed again: the 72 hours.
          at += Math.floor(r() * 4 * DAY);
          g = listing(g, [], true, at, cfg, at);
        } else {
          g = reload(g); // a start
        }
        g = sound(g);
        for (const p of PRODUCTS) if (R.quotesOf(g, p).length !== expected.get(p)) within.set(p, false);
        // (ii) after every step, while every quote of the Moon Pack is still kept.
        if (within.get(MP)) expect(lateGave, `run ${run}, step ${step}: late Moon Packs gave ${lateGave}, their Buys showed ${lateShown}`).toBeGreaterThanOrEqual(lateShown);
      }
      // (i) every order the purchases still owed can arrive in: the same number is given; and (ii), (iii) along each order.
      const counts = new Set<number>();
      for (const order of permutations(owed)) {
        totals.orders++;
        let s = g;
        let gave = lateGave;
        let shown = lateShown;
        let grants = 0;
        const missed = new Set<string>();
        for (const o of order) {
          const out = deliver(s, o);
          s = out.state;
          if (out.gave === null) {
            missed.add(o.t.productId);
            continue;
          }
          grants++;
          if (o.t.productId !== MP) continue;
          gave += out.gave;
          shown += o.shown;
          if (within.get(MP)) expect(gave, `run ${run}, order ${order.map((x) => x.t.txId).join()}`).toBeGreaterThanOrEqual(shown);
        }
        for (const p of PRODUCTS) if (within.get(p)) expect(missed.has(p), `run ${run}: a purchase of ${p} found no quote though none was removed`).toBe(false);
        counts.add(grants);
        expect(fixtureProblems(cfg, s, { afterPlay: true })).toEqual([]);
      }
      expect(counts.size, `run ${run}: ${[...counts].join()} purchases given, by the order of arrival`).toBe(1);
      totals.runs++;
      if (within.get(MP)) totals.withinToTheEnd++;
    }
    // The runs did reach what they are for: late Moon Packs, many orders of arrival, purchases given another quote's figure,
    // and most runs with every quote kept to the end (the others ran into the bound of three old quotes, section 8's limit).
    expect(totals.late).toBeGreaterThan(150);
    expect(totals.orders).toBeGreaterThan(1000);
    expect(totals.otherFigure).toBeGreaterThan(100);
    expect(totals.withinToTheEnd).toBeGreaterThan(totals.runs * 0.8);
  });
});

describe('after a listing: old at 72 store hours, never by the device\'s clock (1.4 "After a listing"; amendment 1)', () => {
  const asked = T0;
  const waiting = () => settle(quote(game(), PACK480, T0 + 50 * 365 * DAY, [], asked), 'pending', PACK480, T0 + 50 * 365 * DAY);

  it('only a FRESH listing with the store\'s own request time makes a quote old, at 72 hours after its askedMs and not a millisecond before', () => {
    const g = waiting();
    expect(listing(g, [], true, asked + R.PAID_OLD_MS - 1)).toBe(g);
    expect(listing(g, [], false, asked + 400 * DAY)).toBe(g);
    expect(listing(g, [], true, null)).toBe(g);
    expect(M.afterListing(cfg, g, { txs: [], fresh: true }, T0)).toBe(g);
    expect(M.afterListing(cfg, g, { txs: [], fresh: true, requestMs: Number.NaN }, T0)).toBe(g);
    const old = sound(listing(g, [], true, asked + R.PAID_OLD_MS));
    expect(old.merge.paid.pending).toEqual([{ ...g.merge.paid.pending[0], state: 'old', told: false }]);
    // Once old it is old: a second listing changes nothing.
    expect(listing(old, [], true, asked + 100 * DAY)).toBe(old);
  });

  it('no device clock decides it: the quote\'s atMs and the `now` of the listing may read anything', () => {
    const g = waiting(); // made with the device's clock fifty years ahead
    for (const now of [0, T0 - 50 * 365 * DAY, T0, T0 + 200 * 365 * DAY, Number.NaN]) {
      expect(listing(g, [], true, asked + R.PAID_OLD_MS - 1, cfg, now)).toBe(g);
      expect(pending(listing(g, [], true, asked + R.PAID_OLD_MS, cfg, now))).toEqual([['q1', 'old', 'pending', false]]);
    }
  });

  it('one that waited keeps why and its line is still to be shown; one whose sheet was left with no answer is old without a line; both stay matchable', () => {
    let g = settle(quote(game(), PACK80, T0), 'unconfirmed', PACK80, T0); // q1: waiting
    g = quote(g, PACK260, T0 + 1); // q2: its sheet got no answer in this run of the app (a start would have read it as left already)
    g = quote(g, PACK480, T0 + 80 * HOUR, [], T0 + 80 * HOUR); // q3: asked later, still standing
    const old = sound(listing(g, [], true, T0 + 73 * HOUR));
    expect(pending(old)).toEqual([['q1', 'old', 'unconfirmed', false], ['q2', 'old', null, true], ['q3', 'open', null, false]]);
    expect([R.paidView(cfg, old, PACK80, T0).lapsed, R.paidView(cfg, old, PACK260, T0).lapsed]).toEqual([true, false]);
    const paid = sound(listing(old, [tx(PACK80, 'a', T0 + 60_000), tx(PACK260, 'b', T0 + 60_000)], false, T0 + 5 * DAY));
    expect(granted(paid)).toEqual([['a', 'q1'], ['b', 'q2']]);
    expect(paid.gems).toBe(g.gems + 340);
  });

  it('the listing\'s own arrivals are handed over first: a quote whose purchase is in the listing is granted, not made old', () => {
    const g = waiting();
    const out = listing(g, [tx(PACK480, 'tx-1', asked + 60_000)], true, asked + 30 * DAY);
    expect(out.merge.paid.pending).toEqual([]);
    expect(out.gems).toBe(g.gems + 480);
  });
});

describe('at a load no sheet can be up: a quote saved `open` is a sheet that was left (1.4 "At a load")', () => {
  /** Buy; the save is written; the sheet is up; the app is closed or killed at it; the next start. */
  const abandon = (g: R.MergeGame, product: string, at: number, known: string[] = []) => reload(quote(g, product, at, known, at));
  const OUTCOMES = ['pending', 'unconfirmed', 'cancelled', 'declined', 'unavailable', 'unsaved'] as const;

  it('the start reads it old and told, of the group that was left; every other field of it, every other quote and every entry exactly as saved; a second start changes nothing more', () => {
    const g0 = game({ moonPack: { stones: 412 }, card: { n: 3, marks: 510, claimedFree: 11 } });
    let g = settle(quote(g0, PACK480, T0, ['h-1'], T0 - 5000), 'pending', PACK480, T0); // q1 waits for an approval
    g = settle(quote(g, PACK80, T0 + 1), 'cancelled', PACK80, T0 + 1); // q2: a sheet that was cancelled
    g = arrive(quote(g, PACK260, T0 + 2), tx(PACK260, 'tx-1', T0 + 3000), T0 + 2); // q3: bought
    // A quote of each of the three things with its sheet up (the rules do not ask how many sheets a phone can show).
    g = quote(g, PACK260, T0 + 3, ['store-1'], T0 - 4000); // q4
    g = quote(g, P.moonPack, T0 + 4, [], T0 - 3000); // q5
    g = sound(quote(g, P.moonCard, T0 + 5, ['store-9'], T0 - 2000)); // q6
    expect(pending(g)).toEqual([['q1', 'waiting', 'pending', false], ['q2', 'old', null, true], ['q4', 'open', null, false], ['q5', 'open', null, false], ['q6', 'open', null, false]]);
    const back = sound(reload(g));
    expect(pending(back)).toEqual([['q1', 'waiting', 'pending', false], ['q2', 'old', null, true], ['q4', 'old', null, true], ['q5', 'old', null, true], ['q6', 'old', null, true]]);
    expect(back.merge.paid.pending.slice(0, 2)).toEqual(g.merge.paid.pending.slice(0, 2));
    expect(back.merge.paid.pending.slice(2)).toEqual([
      { id: 'q4', product: PACK260, atMs: T0 + 3, askedMs: T0 - 4000, known: ['store-1', 'tx-1'], state: 'old', wait: null, told: true, what: { kind: 'pack', stones: 260 } },
      { id: 'q5', product: P.moonPack, atMs: T0 + 4, askedMs: T0 - 3000, known: [], state: 'old', wait: null, told: true, what: { kind: 'moonPack', shown: 412 } },
      { id: 'q6', product: P.moonCard, atMs: T0 + 5, askedMs: T0 - 2000, known: ['store-9'], state: 'old', wait: null, told: true, what: { kind: 'moonCard', card: 3 } },
    ]);
    expect([back.merge.paid.ledger, back.merge.paid.n]).toEqual([g.merge.paid.ledger, 6]);
    expect(back.merge.paid).toEqual(paidAsLoaded(g.merge.paid));
    expect([back.merge.card, back.merge.moonPack, back.gems, back.merge.mstats.stones]).toEqual([g.merge.card, g.merge.moonPack, g.gems, g.merge.mstats.stones]);
    const again = reload(back);
    expect(again.merge.paid).toEqual(back.merge.paid);
    expect(reload(again).merge.paid).toEqual(back.merge.paid);
  });

  it('nothing stands for it after the start: no "Waiting", no "an earlier purchase has no answer yet", no line, no row, no Moon Card "on its way"; while its sheet was up it stood', () => {
    for (const product of [PACK2300, P.moonPack, P.moonCard]) {
      const g0 = game({ moonPack: { stones: 500 }, card: { marks: LAST } });
      const atSheet = quote(g0, product, T0);
      // In the running app, with the sheet up, the purchase stands (5.5; on a full card 5.3 says a Moon Card is on its way).
      expect(R.paidView(cfg, atSheet, product, T0 + 1), product).toEqual({ standing: 1, waiting: false, lapsed: false, refusal: null });
      expect([R.cardView(cfg, atSheet).standing, R.moonPackView(cfg, atSheet).standing], product).toEqual([product === P.moonCard ? 1 : 0, product === P.moonPack]);
      const back = reload(atSheet);
      expect(pending(back), product).toEqual([['q1', 'old', null, true]]);
      expect([R.standingQuotes(back, product), R.quoteStands(back, product), R.quoteKept(back, product)], product).toEqual([0, false, true]);
      // Whatever the device's clock reads.
      for (const now of [T0 - DAY, T0 + 1, T0 + HOUR, T0 + DAY, T0 + 30 * DAY]) expect(R.paidView(cfg, back, product, now), product).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
      expect(R.paidList(cfg, back), product).toEqual({ waiting: [], done: [] });
      expect(R.markLapsedTold(cfg, back, product), product).toBe(back);
      expect([R.cardView(cfg, back).standing, R.moonPackView(cfg, back).standing], product).toEqual([0, false]);
      // The card and the Moon Pack show exactly what they showed before that Buy, and the next Buy opens a sheet.
      expect([R.cardView(cfg, back), R.moonPackView(cfg, back)], product).toEqual([R.cardView(cfg, g0), R.moonPackView(cfg, g0)]);
      expect(pending(quote(back, product, T0 + 60_000)), product).toEqual([['q1', 'old', null, true], ['q2', 'open', null, false]]);
      // The store's clock has nothing left to make old.
      expect(listing(back, [], true, T0 + 400 * DAY), product).toBe(back);
    }
  });

  it('it is still matched: the Moon Pack and the Moon Card paid at a sheet that was left are given when the store lists them, with their receipts', () => {
    // The Moon Pack at 412: paid, the app killed at the sheet. The start; 20 more filled tickets; then the store lists the purchase.
    let g = abandon(game({ moonPack: { stones: 412 } }), P.moonPack, T0);
    expect(R.moonPackView(cfg, g)).toMatchObject({ started: true, stones: 412, forSale: true, standing: false });
    g = play(g, 20);
    const pack = sound(listing(g, [tx(P.moonPack, 'tx-pack', T0 + 30_000)], true, T0 + 10 * 60_000));
    expect(pack.gems).toBe(g.gems + 432);
    expect(pack.merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect(pack.merge.paid.ledger[0]).toMatchObject({ quote: 'q1', what: { kind: 'moonPack', shown: 412 }, seen: false });
    expect(R.paidUnseen(cfg, pack)).toEqual([{ txId: 'tx-pack', product: P.moonPack, kind: 'moonPack', ...NOTHING, stones: 432 }]);
    expect(listing(reload(pack), [tx(P.moonPack, 'tx-pack', T0 + 30_000)], true, T0 + DAY).gems).toBe(pack.gems);
    // The Moon Card of card 3, bought on the full card: paid, the app killed at the sheet.
    const full = game({ card: { n: 3, marks: LAST, claimedFree: 30 } });
    const atSheet = quote(full, P.moonCard, T0);
    expect(R.cardView(cfg, atSheet)).toMatchObject({ full: true, moon: false, standing: 1, nextLeavesMoon: true });
    // Had the player stayed on card 3, the card gets it at the start's listing (case 1) ...
    const stayed = sound(listing(reload(atSheet), [tx(P.moonCard, 'tx-card', T0 + 30_000)], true, T0 + 10 * 60_000));
    expect(stayed.merge.card).toEqual({ ...full.merge.card, moon: true });
    expect(R.paidUnseen(cfg, stayed)).toEqual([{ txId: 'tx-card', product: P.moonCard, kind: 'moonCard', ...NOTHING, card: 3, readyStones: 1200, readySparks: 15 }]);
    // ... and when the store is slow: after the start no line says a Moon Card is on its way (5.3 reads `standing`), the
    // player takes "Next card", and the purchase, listed at a later start, pays card 3's whole Moon side at once (case 3).
    let c = reload(atSheet);
    expect(R.cardView(cfg, c)).toMatchObject({ full: true, moon: false, standing: 0, nextLeavesMoon: true });
    c = R.nextCard(cfg, c);
    expect(c.merge.card).toMatchObject({ n: 4, moon: false });
    const left = sound(listing(reload(c), [tx(P.moonCard, 'tx-card', T0 + 30_000)], true, T0 + DAY));
    expect([left.gems - c.gems, left.merge.luckySparks - c.merge.luckySparks]).toEqual([1200, 15]);
    expect(left.merge.card).toEqual(c.merge.card);
    expect(R.paidUnseen(cfg, left)).toEqual([{ txId: 'tx-card', product: P.moonCard, kind: 'moonCard', ...NOTHING, stones: 1200, sparks: 15, card: 3 }]);
    expect(left.merge.paid.pending).toEqual([]);
  });

  it('three sheets that were left no longer refuse the product; a fourth leaves three old quotes: the oldest goes, as when a fourth sheet is cancelled in play', () => {
    const three = [['q1', 'old', null, true], ['q2', 'old', null, true], ['q3', 'old', null, true]];
    for (const product of [PACK480, P.moonPack, P.moonCard]) {
      const g0 = game({ moonPack: { stones: 500 }, card: { marks: 100 } });
      // In ONE run of the app three quotes whose sheets have not answered stand, and refuse a fourth Buy ...
      let run = g0;
      for (const at of [T0, T0 + 1, T0 + 2]) run = quote(run, product, at);
      expect(R.paidRefusal(cfg, run, product, T0 + 10), product).toBe('threeStand');
      // ... and the start after it reads all three as sheets that were left: nothing stands, the product is for sale.
      const started = sound(reload(run));
      expect(pending(started), product).toEqual(three);
      expect(R.paidView(cfg, started, product, T0 + 10), product).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
      // The app closed at the sheet three times, a start after each: the Buy is never refused.
      let g = g0;
      for (const at of [T0, T0 + DAY, T0 + 2 * DAY]) {
        expect(R.paidRefusal(cfg, g, product, at), product).toBeNull();
        g = sound(abandon(g, product, at));
      }
      expect(pending(g), product).toEqual(three);
      expect(R.paidRefusal(cfg, g, product, T0 + 2 * DAY + 1), product).toBeNull();
      // A fourth time: the group of the sheets that were left keeps its newest three.
      const four = sound(abandon(g, product, T0 + 3 * DAY));
      expect(pending(four), product).toEqual([['q2', 'old', null, true], ['q3', 'old', null, true], ['q4', 'old', null, true]]);
      expect(four.merge.paid.n).toBe(4);
      // The same three as when that fourth sheet is cancelled in the running app.
      expect(settle(quote(g, product, T0 + 3 * DAY), 'cancelled', product, T0 + 3 * DAY).merge.paid, product).toEqual(four.merge.paid);
      // Purchases paid at the three sheets that are kept are each given (the newest sheet's quote first), with a receipt; one more finds no quote (section 8's limit).
      const paid = sound(listing(four, ['a', 'b', 'c', 'd'].map((id) => tx(product, `tx-${id}`, T0 + 3 * DAY + 60_000)), true, T0 + 4 * DAY));
      expect(granted(paid), product).toEqual([['tx-a', 'q4'], ['tx-b', 'q3'], ['tx-c', 'q2']]);
      expect(paid.merge.paid.pending, product).toEqual([]);
      expect(R.paidUnseen(cfg, paid).map((r) => r.txId), product).toEqual(['tx-a', 'tx-b', 'tx-c']);
    }
  });

  it('the quotes a start makes old are of the group that was left: they never push out a purchase that waited for its answer, and one that waited never pushes them out', () => {
    // Three purchases wait for their answers and turn old (the group that waited: their line shows).
    let g = game();
    for (const at of [T0, T0 + DAY, T0 + 2 * DAY]) g = settle(quote(g, PACK480, at), 'pending', PACK480, at);
    g = sound(listing(g, [], true, T0 + 5 * DAY));
    // Then the app is closed at the Jar's sheet five times, a start after each.
    for (let i = 0; i < 5; i++) g = sound(abandon(g, PACK480, T0 + 6 * DAY + i));
    expect(pending(g)).toEqual([
      ['q1', 'old', 'pending', false],
      ['q2', 'old', 'pending', false],
      ['q3', 'old', 'pending', false],
      ['q6', 'old', null, true],
      ['q7', 'old', null, true],
      ['q8', 'old', null, true],
    ]);
    // The Jar's one line is the line of the three that waited; each of their approvals, however late, still finds one of them (the newest first).
    expect(R.paidView(cfg, g, PACK480, T0 + 7 * DAY)).toEqual({ standing: 0, waiting: false, lapsed: true, refusal: null });
    expect(R.paidList(cfg, g).waiting.map((r) => r.state)).toEqual(['lapsed', 'lapsed', 'lapsed']);
    const late = sound(listing(g, [tx(PACK480, 'a', T0 + 9 * DAY), tx(PACK480, 'b', T0 + 9 * DAY), tx(PACK480, 'c', T0 + 9 * DAY)], false, T0 + 10 * DAY));
    expect(granted(late)).toEqual([['a', 'q3'], ['b', 'q2'], ['c', 'q1']]);
    // One save with all of it: the three that waited, the three sheets left before, a purchase that still waits and a sheet that is up.
    let all = settle(quote(g, PACK480, T0 + 20 * DAY), 'unconfirmed', PACK480, T0 + 20 * DAY); // q9 waits
    all = sound(quote(all, PACK480, T0 + 22 * DAY)); // q10: its sheet is up
    expect(R.paidView(cfg, all, PACK480, T0 + 22 * DAY)).toMatchObject({ standing: 2, waiting: false });
    const back = sound(reload(all));
    expect(pending(back)).toEqual([
      ['q1', 'old', 'pending', false],
      ['q2', 'old', 'pending', false],
      ['q3', 'old', 'pending', false],
      ['q7', 'old', null, true],
      ['q8', 'old', null, true],
      ['q9', 'waiting', 'unconfirmed', false],
      ['q10', 'old', null, true],
    ]);
    expect(back.merge.paid).toEqual(paidAsLoaded(all.merge.paid));
    // The purchase that waits still stands and still refuses a new Buy inside its 24 hours; the sheet that was up does neither.
    expect(R.paidView(cfg, back, PACK480, T0 + 20 * DAY + HOUR)).toEqual({ standing: 1, waiting: true, lapsed: true, refusal: 'waiting' });
    expect(R.paidView(cfg, back, PACK480, T0 + 22 * DAY)).toEqual({ standing: 1, waiting: false, lapsed: true, refusal: null });
  });

  it('should the sheet of a quote a start has read as left still answer, its own result goes to THAT quote, and an outcome has nothing left to tell', () => {
    // Two sheets of one pack, each left at a kill; the second is the one that answers.
    const g = abandon(abandon(game(), PACK480, T0), PACK480, T0 + DAY);
    expect(pending(g)).toEqual([['q1', 'old', null, true], ['q2', 'old', null, true]]);
    for (const outcome of OUTCOMES) for (const at of [T0, T0 + DAY]) expect(settle(g, outcome, PACK480, at), outcome).toBe(g);
    const own = sound(arrive(g, tx(PACK480, 'tx-mine', T0 + DAY + 1000), T0 + DAY));
    expect(own.merge.paid.ledger).toMatchObject([{ txId: 'tx-mine', quote: 'q2', seen: true }]);
    expect(pending(own)).toEqual([['q1', 'old', null, true]]);
    // The FIRST sheet's answer, as late as that: its own result still goes to ITS quote ...
    expect(arrive(g, tx(PACK480, 'tx-mine', T0 + DAY + 1000), T0).merge.paid.ledger).toMatchObject([{ txId: 'tx-mine', quote: 'q1', seen: true }]);
    // ... while as a later arrival the same transaction uses up the newest quote that can take it.
    expect(granted(arrive(g, tx(PACK480, 'tx-mine', T0 + DAY + 1000)))).toEqual([['tx-mine', 'q2']]);
  });
});

describe('what the screens ask (1.4 "What the screens ask", "Receipts")', () => {
  it('paidView: how many quotes stand, a waiting one younger than 24 hours, a lapsed line, why a Buy would open no sheet: primitives only', () => {
    const g0 = game();
    expect(R.paidView(cfg, g0, PACK480, T0)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    const open = quote(g0, PACK480, T0);
    expect(R.paidView(cfg, open, PACK480, T0 + 1)).toEqual({ standing: 1, waiting: false, lapsed: false, refusal: null });
    const wait = settle(open, 'pending', PACK480, T0);
    expect(R.paidView(cfg, wait, PACK480, T0 + 1)).toEqual({ standing: 1, waiting: true, lapsed: false, refusal: 'waiting' });
    // After a day the button works again while the purchase still stands: "An earlier purchase has no answer yet."
    expect(R.paidView(cfg, wait, PACK480, T0 + DAY)).toEqual({ standing: 1, waiting: false, lapsed: false, refusal: null });
    const old = listing(wait, [], true, T0 + 73 * HOUR);
    expect(R.paidView(cfg, old, PACK480, T0 + 4 * DAY)).toEqual({ standing: 0, waiting: false, lapsed: true, refusal: null });
    expect(R.paidView(cfg, old, PACK80, T0 + 4 * DAY)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(R.paidView(cfg, g0, P.moonPack, T0)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: 'moonPackBelowMin' });
    for (const v of Object.values(R.paidView(cfg, old, PACK480, T0))) expect(['number', 'boolean', 'string', 'object']).toContain(typeof v);
    // One source of truth with the views of the card and of the Moon Pack.
    const both = quote(quote(game({ moonPack: { stones: 400 }, card: { marks: 30 } }), P.moonPack, T0), P.moonCard, T0);
    expect([R.paidView(cfg, both, P.moonPack, T0).standing, R.moonPackView(cfg, both).standing]).toEqual([1, true]);
    expect([R.paidView(cfg, both, P.moonCard, T0).standing, R.cardView(cfg, both).standing]).toEqual([1, 1]);
    expect(R.paidView(cfg, both, P.moonCard, T0).standing).toBe(R.standingQuotes(both, P.moonCard));
  });

  it('markLapsedTold closes the one line of a product; its quotes stay matchable all the same; nothing to close: the same object', () => {
    let g = settle(quote(game(), PACK480, T0), 'pending', PACK480, T0);
    g = settle(quote(g, PACK80, T0 + 1), 'pending', PACK80, T0 + 1);
    expect(R.markLapsedTold(cfg, g, PACK480)).toBe(g); // still waiting: no line
    const old = listing(g, [], true, T0 + 73 * HOUR);
    const told = sound(R.markLapsedTold(cfg, old, PACK480));
    expect(pending(told)).toEqual([['q1', 'old', 'pending', true], ['q2', 'old', 'pending', false]]);
    expect([R.paidView(cfg, told, PACK480, T0).lapsed, R.paidView(cfg, told, PACK80, T0).lapsed]).toEqual([false, true]);
    expect(R.markLapsedTold(cfg, told, PACK480)).toBe(told);
    expect(R.markLapsedTold(cfg, told, 'night_unknown')).toBe(told);
    expect(listing(told, [tx(PACK480, 'tx-1', T0 + 4 * DAY)], false, T0 + 5 * DAY).gems).toBe(g.gems + 480);
    // A cancelled quote has no line to close.
    const cancelled = settle(quote(game(), PACK480, T0), 'cancelled', PACK480, T0);
    expect(R.markLapsedTold(cfg, cancelled, PACK480)).toBe(cancelled);
  });

  it('paidUnseen: the later arrivals the player was not told about, oldest first, as their frozen gave; the SAME list for the same merge.paid; markPaidSeen', () => {
    const g0 = game({ moonPack: { stones: 412 }, card: { n: 3, marks: 510 } });
    expect(R.paidUnseen(cfg, g0)).toEqual([]);
    expect(R.paidUnseen(cfg, g0)).toBe(R.paidUnseen(cfg, game()));
    let g = quote(quote(quote(g0, PACK6500, T0), P.moonPack, T0 + 1), P.moonCard, T0 + 2);
    // The sheet's own result is seen (the Buy shows it itself) ...
    g = arrive(g, tx(PACK6500, 'tx-own'), T0);
    expect(R.paidUnseen(cfg, g)).toEqual([]);
    // ... every later arrival is not.
    g = sound(listing(g, [tx(P.moonPack, 'tx-pack'), tx(P.moonCard, 'tx-card')], false, null));
    const unseen = R.paidUnseen(cfg, g);
    expect(unseen).toEqual([
      { txId: 'tx-pack', product: P.moonPack, kind: 'moonPack', ...NOTHING, stones: 412 },
      { txId: 'tx-card', product: P.moonCard, kind: 'moonCard', ...NOTHING, card: 3, readyStones: 405, readySparks: 4 },
    ]);
    // Kept per merge.paid object: a selector that runs ten times a second gets the same list, also on another game object around it.
    expect(R.paidUnseen(cfg, g)).toBe(unseen);
    expect(R.paidUnseen(cfg, { ...g, cash: 99, merge: { ...g.merge, till: 5 } })).toBe(unseen);
    expect(R.paidUnseen(cfg, R.advanceMerge(cfg, g, 3, 0))).toBe(unseen);
    expect(Object.isFrozen(unseen)).toBe(true);
    // The receipt is closed by its tap only.
    const seen = sound(R.markPaidSeen(cfg, g, 'tx-pack'));
    expect(R.paidUnseen(cfg, seen).map((r) => r.txId)).toEqual(['tx-card']);
    expect(R.paidUnseen(cfg, g)).toBe(unseen);
    expect(R.markPaidSeen(cfg, seen, 'tx-pack')).toBe(seen);
    expect(R.markPaidSeen(cfg, seen, 'tx-own')).toBe(seen);
    expect(R.markPaidSeen(cfg, seen, 'tx-unknown')).toBe(seen);
    expect(R.paidUnseen(cfg, R.markPaidSeen(cfg, seen, 'tx-card'))).toEqual([]);
    // A state without merge.paid has nothing to tell.
    expect(R.paidUnseen(cfg, { ...g, merge: { ...g.merge, paid: undefined as never } })).toEqual([]);
  });

  it('`late` says who logs a purchase: false for the sheet\'s own result (its Buy logs it), true for every later arrival (its receipt does); closing a receipt never changes it', () => {
    let g = quote(quote(game({ moonPack: { stones: 412 } }), PACK6500, T0), P.moonPack, T0 + 1);
    g = arrive(g, tx(PACK6500, 'tx-own'), T0);
    g = sound(listing(g, [tx(P.moonPack, 'tx-pack')], false, null));
    const marks = (x: R.MergeGame) => x.merge.paid.ledger.map((e) => [e.txId, e.seen, e.late]);
    expect(marks(g)).toEqual([['tx-own', true, false], ['tx-pack', false, true]]);
    expect(marks(R.markPaidSeen(cfg, g, 'tx-pack'))).toEqual([['tx-own', true, false], ['tx-pack', true, true]]);
  });

  it('markPaidUntold: a Buy hands its own purchase to its receipt: unseen again, and `late` only when the Buy could not record it; never back', () => {
    let g = quote(quote(game({ moonPack: { stones: 412 } }), PACK6500, T0), P.moonPack, T0 + 1);
    g = arrive(g, tx(PACK6500, 'tx-own'), T0);
    g = sound(listing(g, [tx(P.moonPack, 'tx-pack')], false, null));
    const mark = (x: R.MergeGame, txId: string) => {
      const e = x.merge.paid.ledger.find((y) => y.txId === txId)!;
      return [e.seen, e.late];
    };
    // The screen that pressed Buy had gone: the receipt tells the purchase; the Buy has logged it, so the receipt will not.
    const gone = sound(R.markPaidUntold(cfg, g, 'tx-own', false));
    expect(mark(gone, 'tx-own')).toEqual([false, false]);
    expect(R.paidUnseen(cfg, gone).map((r) => r.txId)).toEqual(['tx-own', 'tx-pack']);
    expect(R.paidUnseen(cfg, gone)[0]).toEqual({ txId: 'tx-own', product: PACK6500, kind: 'pack', ...NOTHING, stones: 6500 });
    // Nothing else of the game or of the entry moved.
    expect(gone.gems).toBe(g.gems);
    expect(gone.merge.paid.pending).toBe(g.merge.paid.pending);
    expect(gone.merge.paid.ledger[0]).toEqual({ ...g.merge.paid.ledger[0], seen: false });
    expect(gone.merge.paid.ledger[1]).toBe(g.merge.paid.ledger[1]);
    // Again: nothing would change, the same object.
    expect(R.markPaidUntold(cfg, gone, 'tx-own', false)).toBe(gone);
    // The save after the grant did not reach the disk: unseen AND late (the receipt logs it once, when it is closed).
    const unsaved = sound(R.markPaidUntold(cfg, g, 'tx-own', true));
    expect(mark(unsaved, 'tx-own')).toEqual([false, true]);
    expect(R.markPaidUntold(cfg, unsaved, 'tx-own', true)).toBe(unsaved);
    // Never back to false: a purchase its receipt must log stays so, whoever asks afterwards.
    expect(R.markPaidUntold(cfg, unsaved, 'tx-own', false)).toBe(unsaved);
    // Untold first and found unsaved after: `late` joins.
    expect(mark(R.markPaidUntold(cfg, gone, 'tx-own', true), 'tx-own')).toEqual([false, true]);
    // A later arrival is unseen and late already: the same object, with either flag.
    expect(R.markPaidUntold(cfg, g, 'tx-pack', false)).toBe(g);
    expect(R.markPaidUntold(cfg, g, 'tx-pack', true)).toBe(g);
    // A receipt that was closed can be handed over again (the entry keeps `late`).
    const closed = R.markPaidSeen(cfg, g, 'tx-pack');
    expect(mark(R.markPaidUntold(cfg, closed, 'tx-pack', false), 'tx-pack')).toEqual([false, true]);
    // An id the ledger has not, and a state without merge.paid: the same object.
    expect(R.markPaidUntold(cfg, g, 'tx-unknown', true)).toBe(g);
    expect(R.markPaidUntold(cfg, g, '', true)).toBe(g);
    const none = { ...g, merge: { ...g.merge, paid: undefined as never } };
    expect(R.markPaidUntold(cfg, none, 'tx-own', true)).toBe(none);
    // Closing the receipt ends it as it ends every receipt, and keeps who logs it.
    const told = sound(R.markPaidSeen(cfg, unsaved, 'tx-own'));
    expect(mark(told, 'tx-own')).toEqual([true, true]);
    expect(R.paidUnseen(cfg, told).map((r) => r.txId)).toEqual(['tx-pack']);
  });

  it('paidList: every granted purchase, the newest first, with its title, the store\'s date and what it gave; above them the purchases still waiting and those that have not arrived', () => {
    let g = game({ moonPack: { stones: 350 }, card: { n: 2, marks: 100 } });
    expect(R.paidList(cfg, g)).toEqual({ waiting: [], done: [] });
    g = arrive(quote(g, PACK80, T0), tx(PACK80, 'tx-1', T0 + 1000), T0);
    g = arrive(quote(g, P.moonPack, T0 + 1), tx(P.moonPack, 'tx-2'), T0 + 1);
    g = arrive(quote(g, P.moonCard, T0 + 2), tx(P.moonCard, 'tx-3', T0 + 3000), T0 + 2);
    g = settle(quote(g, PACK480, T0 + 3, [], T0 + 3), 'pending', PACK480, T0 + 3); // will turn old: "not arrived"
    g = settle(quote(g, PACK260, T0 + 4, [], T0 + 4), 'cancelled', PACK260, T0 + 4); // a cancelled sheet is no purchase
    g = listing(g, [], true, T0 + 4 * DAY);
    g = settle(quote(g, PACK6500, T0 + 5 * DAY, [], T0 + 5 * DAY), 'unconfirmed', PACK6500, T0 + 5 * DAY); // still waiting
    g = quote(g, PACK1050, T0 + 6 * DAY, [], T0 + 6 * DAY); // a sheet that is up is no purchase either, nor is it one after a start (a sheet that was left)
    const list = R.paidList(cfg, sound(g));
    expect(R.paidList(cfg, reload(g))).toEqual(list);
    expect(list.waiting).toEqual([
      { product: PACK6500, title: 'Wagonload of Moonstones', state: 'waiting', askedMs: T0 + 5 * DAY },
      { product: PACK480, title: 'Jar of Moonstones', state: 'lapsed', askedMs: T0 + 3 },
    ]);
    expect(list.done).toEqual([
      { txId: 'tx-3', product: P.moonCard, title: 'Moon Card', purchasedMs: T0 + 3000, kind: 'moonCard', ...NOTHING, card: 2, readyStones: 140, readySparks: 0 },
      { txId: 'tx-2', product: P.moonPack, title: 'Moon Pack', purchasedMs: null, kind: 'moonPack', ...NOTHING, stones: 350 },
      { txId: 'tx-1', product: PACK80, title: 'Handful of Moonstones', purchasedMs: T0 + 1000, kind: 'pack', ...NOTHING, stones: 80 },
    ]);
    // A line that was closed stays in the list: the list is the record.
    expect(R.paidList(cfg, R.markLapsedTold(cfg, g, PACK480)).waiting[1]).toMatchObject({ product: PACK480, state: 'lapsed' });
    // The same object for the same merge.paid and product list; a product no longer listed shows its id.
    expect(R.paidList(cfg, g)).toBe(list);
    expect(R.paidList(cfg, { ...g, cash: 5 })).toBe(list);
    const gone: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== PACK80 && p.id !== PACK480) } } };
    const there = R.paidList(gone, g);
    expect(there.done[2]).toMatchObject({ product: PACK80, title: PACK80 });
    expect(there.waiting[1]).toMatchObject({ product: PACK480, title: PACK480 });
    expect(R.paidList(cfg, g)).toEqual(list);
  });

  it('paidList shows at most the newest 100 granted purchases; the ledger itself is never cut', () => {
    let g = game();
    for (let i = 0; i < 130; i++) g = arrive(quote(g, PACK80, T0 + i), tx(PACK80, `tx-${i}`, T0 + i), T0 + i);
    expect(g.merge.paid.ledger).toHaveLength(130);
    const list = R.paidList(cfg, g);
    expect(list.done).toHaveLength(R.PAID_LIST_MAX);
    expect([list.done[0].txId, list.done[99].txId]).toEqual(['tx-129', 'tx-30']);
    expect(g.gems).toBe(game().gems + 130 * 80);
    // The 131st quote knows all 130 ids: none can be granted to it.
    const next = quote(g, PACK80, T0 + 999);
    expect(next.merge.paid.pending[0].known).toHaveLength(130);
    expect(listing(next, g.merge.paid.ledger.map((e) => tx(PACK80, e.txId)), true, T0 + 1000)).toBe(next);
    sound(next);
  });

  it('paidClosures: the shared store\'s quote and settle for one Buy, with the id of the quote it made; paidEntry reads that Buy\'s own ledger entry', () => {
    const c = R.paidClosures(PACK480);
    expect(c.quoteId()).toBeNull();
    const g0 = game();
    const quoted = c.quote(cfg, g0, T0, ['store-1'], T0 - 10) as R.MergeGame;
    expect(quoted).toEqual(quote(g0, PACK480, T0, ['store-1'], T0 - 10));
    expect(c.quoteId()).toBe('q1');
    expect(R.paidEntry(quoted, c.quoteId())).toBeNull();
    expect(c.settle(cfg, quoted, 'pending', { product: PACK480, atMs: T0 })).toEqual(settle(quoted, 'pending', PACK480, T0));
    const paid = arrive(quoted, tx(PACK480, 'tx-1'), T0);
    expect(R.paidEntry(paid, c.quoteId())).toBe(paid.merge.paid.ledger[0]);
    expect(R.paidEntry(paid, 'q9')).toBeNull();
    expect(R.paidEntry(paid, null)).toBeNull();
    // A refused Buy keeps no id; each Buy has closures of its own.
    const moon = R.paidClosures(P.moonPack);
    expect(moon.quote(cfg, g0, T0, [], T0)).toBe(g0);
    expect(moon.quoteId()).toBeNull();
    const second = R.paidClosures(PACK480);
    second.quote(cfg, quoted, T0 + 1, [], T0 + 1);
    expect([c.quoteId(), second.quoteId()]).toEqual(['q1', 'q2']);
    // Not merge, or a state without merge: the very object, and no id.
    const other = R.paidClosures(PACK480);
    const pizza = { ...cfg, mode: 'sim' } as unknown as GameConfig;
    const bare = baseGameState(T0);
    expect(other.quote(pizza, g0, T0, [], T0)).toBe(g0);
    expect(other.quote(cfg, bare, T0, [], T0)).toBe(bare);
    expect(other.settle(pizza, quoted, 'cancelled', { product: PACK480, atMs: T0 })).toBe(quoted);
    expect(other.settle(cfg, bare, 'cancelled', { product: PACK480, atMs: T0 })).toBe(bare);
    expect(other.quoteId()).toBeNull();
  });
});

describe('the stories, each as the shared store makes its calls (section 7)', () => {
  it('1. a pack, the sheet\'s own result; replayed by the listing that came with it, by the listener and at the next start: once', () => {
    let g = quote(game(), PACK480, T0, ['old-1'], T0 - 2000);
    // The save is on disk before the sheet; the sheet answers "paid"; the id new against `known` is this quote's.
    g = reload(g);
    g = sound(arrive(g, tx(PACK480, 'tx-1', T0 + 5000), T0));
    expect(g.gems).toBe(game().gems + 480);
    expect(g.merge.paid.ledger).toEqual([{ txId: 'tx-1', product: PACK480, quote: 'q1', what: { kind: 'pack', stones: 480 }, purchasedMs: T0 + 5000, gave: { ...NOTHING, stones: 480 }, seen: true, late: false }]);
    const all = [tx(PACK480, 'old-1', T0 - 40 * DAY), tx(PACK480, 'tx-1', T0 + 5000)];
    // The rest of the purchase's own listing, held while the sheet was open and replayed after it.
    expect(listing(g, all, false, T0 + 5000)).toBe(g);
    // The listener's report of the same purchase; a fresh listing at the next Buy; the next start after a reload.
    expect(listing(g, all, false, T0 + 6000)).toBe(g);
    expect(listing(g, all, true, T0 + 7000)).toBe(g);
    const next = reload(g);
    expect(next.merge.paid).toEqual(g.merge.paid);
    expect(listing(next, all, true, T0 + DAY)).toBe(next);
    expect(listing(next, all, true, T0 + 90 * DAY).gems).toBe(g.gems);
    expect(R.paidUnseen(cfg, next)).toEqual([]);
  });

  it('2. killed at the sheet (the quote open on disk), paid: the next start reads the quote as a sheet that was left, its listing grants the purchase once, and a receipt tells it', () => {
    const before = game();
    // Buy; the save is written; the sheet opens; the player pays; the app is killed before the store answers.
    const atSheet = quote(before, PACK260, T0, [], T0);
    expect(pending(atSheet)).toEqual([['q1', 'open', null, false]]);
    // The next start. No sheet can be up at a load: the quote is a sheet that was left, old and told, and nothing else of it moved.
    const onDisk = sound(reload(atSheet));
    expect(pending(onDisk)).toEqual([['q1', 'old', null, true]]);
    expect(onDisk.merge.paid).toEqual({ pending: [{ ...atSheet.merge.paid.pending[0], state: 'old', told: true }], ledger: [], n: 1 });
    // Nothing stands for it: no "Waiting", no "an earlier purchase has no answer yet", no line, no row in the list.
    expect(R.paidView(cfg, onDisk, PACK260, T0 + 60_000)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(R.paidList(cfg, onDisk)).toEqual({ waiting: [], done: [] });
    // That start's fresh listing shows the purchase, as a later arrival: the quote takes it all the same.
    const started = sound(listing(onDisk, [tx(PACK260, 'tx-9', T0 + 30_000)], true, T0 + 10 * 60_000));
    expect(started.gems).toBe(before.gems + 260);
    expect(started.merge.paid.pending).toEqual([]);
    expect(started.merge.paid.ledger[0]).toMatchObject({ txId: 'tx-9', quote: 'q1', seen: false });
    expect(R.paidUnseen(cfg, started)).toEqual([{ txId: 'tx-9', product: PACK260, kind: 'pack', ...NOTHING, stones: 260 }]);
    // The listener after it, and every later start: nothing more.
    expect(listing(started, [tx(PACK260, 'tx-9', T0 + 30_000)], false, T0 + 11 * 60_000)).toBe(started);
    expect(listing(reload(started), [tx(PACK260, 'tx-9', T0 + 30_000)], true, T0 + DAY).gems).toBe(started.gems);
    // Killed at the sheet with NOTHING paid: the quote is kept, old and silent, and an older purchase it knew is not given to it (A2).
    const knew = reload(quote(before, PACK260, T0, ['rc-earlier'], T0));
    const idle = listing(knew, [tx(PACK260, 'rc-earlier', T0 - 9 * DAY)], true, T0 + HOUR);
    expect(idle).toBe(knew);
    expect(idle.gems).toBe(before.gems);
    expect(pending(idle)).toEqual([['q1', 'old', null, true]]);
    // It is old from that start on: the store's clock has nothing left to do with it, it never shows, and the Buy button
    // is as it was before that sheet.
    expect(listing(idle, [], true, T0 + 80 * HOUR)).toBe(idle);
    for (const now of [T0 + 1, T0 + HOUR, T0 + 2 * DAY, T0 + 80 * HOUR]) expect(R.paidView(cfg, idle, PACK260, now)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(pending(quote(idle, PACK260, T0 + 2 * HOUR))).toEqual([['q1', 'old', null, true], ['q2', 'open', null, false]]);
    // Should the store deliver a purchase of that sheet after all (it was finished in the phone's settings), it is given, weeks later too.
    const late = sound(listing(idle, [tx(PACK260, 'rc-earlier', T0 - 9 * DAY), tx(PACK260, 'tx-after-all', T0 + 20 * 60_000)], true, T0 + 30 * DAY));
    expect(late.gems).toBe(before.gems + 260);
    expect(granted(late)).toEqual([['tx-after-all', 'q1']]);
    expect(R.paidUnseen(cfg, late).map((r) => r.txId)).toEqual(['tx-after-all']);
  });

  it('3. pending (a parent has to approve), approved two days later through the listener: granted at what was quoted, with a receipt', () => {
    const before = game();
    let g = settle(quote(before, PACK1050, T0, [], T0), 'pending', PACK1050, T0);
    g = reload(g);
    expect(pending(g)).toEqual([['q1', 'waiting', 'pending', false]]);
    expect(R.paidView(cfg, g, PACK1050, T0 + HOUR)).toEqual({ standing: 1, waiting: true, lapsed: false, refusal: 'waiting' });
    // Nothing is added until the store confirms; starts and listings meanwhile change nothing.
    expect(g.gems).toBe(before.gems);
    expect(listing(g, [], true, T0 + 12 * HOUR)).toBe(g);
    expect(listing(g, [], true, T0 + 47 * HOUR)).toBe(g);
    expect(R.paidView(cfg, g, PACK1050, T0 + 47 * HOUR)).toEqual({ standing: 1, waiting: false, lapsed: false, refusal: null });
    const approved = sound(listing(g, [tx(PACK1050, 'tx-approved', T0 + 48 * HOUR)], false, T0 + 48 * HOUR));
    expect(approved.gems).toBe(before.gems + 1050);
    expect(approved.merge.paid.pending).toEqual([]);
    expect(R.paidUnseen(cfg, approved)).toEqual([{ txId: 'tx-approved', product: PACK1050, kind: 'pack', ...NOTHING, stones: 1050 }]);
    // Approved while the game was closed: the same through the next start's listing.
    expect(listing(reload(g), [tx(PACK1050, 'tx-approved', T0 + 48 * HOUR)], true, T0 + 49 * HOUR).gems).toBe(before.gems + 1050);
  });

  it('4. pending, a fresh listing after 73 hours makes the quote old; approved on day 5: GRANTED (amendment 1); its line shows until markLapsedTold', () => {
    const before = game();
    let g = settle(quote(before, PACK2300, T0, [], T0), 'pending', PACK2300, T0);
    g = sound(listing(reload(g), [], true, T0 + 73 * HOUR));
    expect(pending(g)).toEqual([['q1', 'old', 'pending', false]]);
    // It no longer stands: no "Waiting", the Buy opens a sheet again, and its product's card says so once.
    expect(R.paidView(cfg, g, PACK2300, T0 + 73 * HOUR)).toEqual({ standing: 0, waiting: false, lapsed: true, refusal: null });
    expect(R.paidList(cfg, g).waiting).toEqual([{ product: PACK2300, title: 'Cartful of Moonstones', state: 'lapsed', askedMs: T0 }]);
    // The line stays over reloads and listings, until the player closes it.
    const later = listing(reload(g), [], true, T0 + 100 * HOUR);
    expect(R.paidView(cfg, later, PACK2300, T0 + 100 * HOUR).lapsed).toBe(true);
    const told = R.markLapsedTold(cfg, later, PACK2300);
    expect(R.paidView(cfg, told, PACK2300, T0 + 100 * HOUR).lapsed).toBe(false);
    // Day 5: the parent approves. The purchase is given, told or not, and the line goes with the quote.
    for (const state of [later, told, reload(told)]) {
      const day5 = sound(listing(state, [tx(PACK2300, 'tx-day5', T0 + 5 * DAY)], false, T0 + 5 * DAY));
      expect(day5.gems).toBe(before.gems + 2300);
      expect(day5.merge.paid.pending).toEqual([]);
      expect(R.paidView(cfg, day5, PACK2300, T0 + 5 * DAY)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
      expect(R.paidUnseen(cfg, day5).map((r) => [r.txId, r.stones])).toEqual([['tx-day5', 2300]]);
    }
    // Declined after 72 hours instead: nothing given, nothing stuck (a new Buy of that product opens the sheet).
    expect(quote(told, PACK2300, T0 + 6 * DAY)).not.toBe(told);
  });

  it('5. two packs of one product, the first unconfirmed; the 24 hours; both arrive in one listing: each quote once', () => {
    const before = game();
    let g = settle(quote(before, PACK480, T0, [], T0), 'unconfirmed', PACK480, T0);
    // Within a day a second Buy opens no sheet.
    expect(quote(g, PACK480, T0 + 23 * HOUR)).toBe(g);
    expect(R.paidRefusal(cfg, g, PACK480, T0 + 23 * HOUR)).toBe('waiting');
    // After it, a second purchase is a second quote; the first keeps standing.
    g = quote(g, PACK480, T0 + 24 * HOUR, [], T0 + 24 * HOUR);
    g = reload(settle(g, 'pending', PACK480, T0 + 24 * HOUR));
    expect(pending(g)).toEqual([['q1', 'waiting', 'unconfirmed', false], ['q2', 'waiting', 'pending', false]]);
    const a = tx(PACK480, 'tx-a', T0 + 90_000);
    const b = tx(PACK480, 'tx-b', T0 + 24 * HOUR + 90_000);
    for (const order of [[a, b], [b, a]]) {
      const out = sound(listing(g, order, true, T0 + 26 * HOUR));
      expect(out.gems, order.map((t) => t.txId).join()).toBe(before.gems + 960);
      expect(out.merge.paid.pending).toEqual([]);
      expect(out.merge.paid.ledger.map((e) => e.quote).sort()).toEqual(['q1', 'q2']);
      // The same listing again, and each transaction again by itself: nothing more.
      expect(listing(out, order, true, T0 + 27 * HOUR)).toBe(out);
      expect(arrive(arrive(out, a), b)).toBe(out);
    }
    // One of them only: one quote is left, and it does not take the same transaction.
    const one = listing(g, [a], false, T0 + 26 * HOUR);
    expect(one.gems).toBe(before.gems + 480);
    expect(listing(one, [a], false, T0 + 27 * HOUR)).toBe(one);
  });

  it('6. the Moon Pack bought at 320, pending, played to 600, approved: 600; and after an earlier arrival emptied it: never less than 320', () => {
    const before = game({ moonPack: { stones: 320 } });
    expect(R.moonPackView(cfg, before)).toMatchObject({ stones: 320, forSale: true });
    let g = settle(quote(before, P.moonPack, T0, [], T0), 'pending', P.moonPack, T0);
    expect(g.merge.paid.pending[0].what).toEqual({ kind: 'moonPack', shown: 320 });
    // The Moon Pack's growth never waits for an answer: 280 more filled tickets.
    g = reload(play(g, 280));
    expect(R.moonPackView(cfg, g)).toMatchObject({ stones: 600, full: true, standing: true });
    const approved = sound(listing(g, [tx(P.moonPack, 'tx-pack', T0 + 40 * HOUR)], false, T0 + 40 * HOUR));
    expect(approved.gems).toBe(before.gems + 600);
    expect(approved.merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect(approved.merge.mstats.stones.moonPack).toBe(600);
    expect(R.paidUnseen(cfg, approved)).toEqual([{ txId: 'tx-pack', product: P.moonPack, kind: 'moonPack', ...NOTHING, stones: 600 }]);
    // Two sheets, both paid. The first waits; a day later, at 350, the player buys again and that sheet answers at once ...
    let two = settle(quote(before, P.moonPack, T0, [], T0), 'pending', P.moonPack, T0);
    two = play(two, 30);
    two = quote(two, P.moonPack, T0 + DAY, [], T0 + DAY);
    expect(two.merge.paid.pending.map((q) => q.what)).toEqual([{ kind: 'moonPack', shown: 320 }, { kind: 'moonPack', shown: 350 }]);
    two = sound(arrive(two, tx(P.moonPack, 'tx-second', T0 + DAY + 5000), T0 + DAY));
    expect(two.gems).toBe(before.gems + 350);
    expect(two.merge.moonPack).toEqual({ stones: 0, bought: 1 });
    // ... then the first is approved with 12 in the new Moon Pack: the buyer still receives what that button showed.
    two = play(two, 12);
    const first = sound(listing(two, [tx(P.moonPack, 'tx-first', T0 + 2 * DAY)], false, T0 + 2 * DAY));
    expect(first.gems).toBe(two.gems + 320);
    expect(first.merge.moonPack).toEqual({ stones: 0, bought: 2 });
    expect(first.merge.paid.ledger.map((e) => [e.quote, e.gave.stones, e.seen])).toEqual([['q2', 350, true], ['q1', 320, false]]);
    expect(first.merge.mstats.stones.moonPack).toBe(670);
  });

  it('a cancelled sheet never takes a later purchase\'s delivery: the purchase that waited is given to its own quote', () => {
    const before = game();
    // A sheet that was cancelled leaves a silent quote (1.4, Settle) ...
    let g = settle(quote(before, PACK480, T0, [], T0), 'cancelled', PACK480, T0);
    // ... and a day later the pack is bought, its confirmation a moment late.
    g = settle(quote(g, PACK480, T0 + DAY, [], T0 + DAY), 'unconfirmed', PACK480, T0 + DAY);
    expect(pending(g)).toEqual([['q1', 'old', null, true], ['q2', 'waiting', 'unconfirmed', false]]);
    expect(R.paidView(cfg, g, PACK480, T0 + DAY + 1000)).toMatchObject({ standing: 1, waiting: true });
    const out = sound(arrive(g, tx(PACK480, 'tx-late', T0 + DAY + 5000)));
    expect(granted(out)).toEqual([['tx-late', 'q2']]);
    expect(out.gems).toBe(before.gems + 480);
    // Its own quote is gone: the button no longer says "Waiting", a Buy is not refused, and nothing will ever say "has not arrived".
    expect(pending(out)).toEqual([['q1', 'old', null, true]]);
    expect(R.paidView(cfg, out, PACK480, T0 + DAY + 6000)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(R.paidView(cfg, listing(out, [], true, T0 + 5 * DAY), PACK480, T0 + 5 * DAY).lapsed).toBe(false);
    // The cancelled sheet's quote is still there for a purchase the store called cancelled and delivers later.
    const both = sound(arrive(out, tx(PACK480, 'tx-interrupted', T0 + 2000)));
    expect(granted(both)).toEqual([['tx-late', 'q2'], ['tx-interrupted', 'q1']]);
    expect(both.gems).toBe(before.gems + 960);
  });

  it('the Moon Pack: a sheet that was left never lowers what a later purchase is given (never less than its own button showed)', () => {
    const before = game({ moonPack: { stones: 320 } });
    // A sheet left at 320, then a purchase at 320 that waits, 280 more filled tickets, and two days later a purchase at 600 that waits.
    let g = settle(quote(before, P.moonPack, T0, [], T0), 'cancelled', P.moonPack, T0);
    g = settle(quote(g, P.moonPack, T0 + HOUR, [], T0 + HOUR), 'pending', P.moonPack, T0 + HOUR);
    g = play(g, 280);
    g = settle(quote(g, P.moonPack, T0 + 2 * DAY, [], T0 + 2 * DAY), 'pending', P.moonPack, T0 + 2 * DAY);
    expect(g.merge.paid.pending.map((q) => [q.id, q.state, q.what])).toEqual([
      ['q1', 'old', { kind: 'moonPack', shown: 320 }],
      ['q2', 'waiting', { kind: 'moonPack', shown: 320 }],
      ['q3', 'waiting', { kind: 'moonPack', shown: 600 }],
    ]);
    // Both are approved. Each uses up a quote that waited (the first was bought two days before the second was asked, so
    // each its own): the first is given what the Moon Pack holds, and no figure is exchanged for it (the 600 the second
    // froze gives no more than that); the second is given what its own button showed. (Used up the left sheet's quote
    // first, or handed the first one's 320 in exchange, the second would have been paid 320 for a button that showed 600.)
    const out = sound(listing(g, [tx(P.moonPack, 'tx-a', T0 + HOUR + 5000), tx(P.moonPack, 'tx-b', T0 + 2 * DAY + 5000)], false, T0 + 3 * DAY));
    expect(out.merge.paid.ledger.map((e) => [e.quote, e.gave.stones])).toEqual([['q2', 600], ['q3', 600]]);
    expect(out.gems).toBe(before.gems + 1200);
    expect(out.merge.paid.pending.map((q) => q.id)).toEqual(['q1']);
  });

  it('7. the Moon Card on card 3, pending, card 3 filled and left, approved: the whole Moon side of card 3 at once; bought twice for one card: the second kept and used by the next card', () => {
    const before = game({ card: { n: 3, marks: 510, claimedFree: 11 } });
    let g = settle(quote(before, P.moonCard, T0, [], T0), 'pending', P.moonCard, T0);
    expect(g.merge.paid.pending[0].what).toEqual({ kind: 'moonCard', card: 3 });
    // Claiming and "Next card" never wait for the store: the card is filled and left with the purchase on its way.
    g = play(g, LAST - 510);
    expect(R.cardView(cfg, g)).toMatchObject({ full: true, moon: false, standing: 1, nextLeavesMoon: true });
    g = reload(R.nextCard(cfg, g));
    expect(g.merge.card).toEqual({ n: 4, marks: 0, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 });
    const approved = sound(listing(g, [tx(P.moonCard, 'tx-card', T0 + 3 * DAY)], false, T0 + 3 * DAY));
    expect([approved.gems - g.gems, approved.merge.luckySparks - g.merge.luckySparks]).toEqual([1200, 15]);
    expect(approved.merge.card).toEqual(g.merge.card);
    expect(approved.merge.mstats.stones.moon).toBe(1200);
    expect(R.paidUnseen(cfg, approved)).toEqual([{ txId: 'tx-card', product: P.moonCard, kind: 'moonCard', ...NOTHING, stones: 1200, sparks: 15, card: 3 }]);
    // Bought twice for one card: the first waits, a day later the second sheet answers at once, then the first is approved.
    let twice = settle(quote(before, P.moonCard, T0, [], T0), 'pending', P.moonCard, T0);
    twice = quote(twice, P.moonCard, T0 + DAY, [], T0 + DAY);
    twice = arrive(twice, tx(P.moonCard, 'tx-2', T0 + DAY + 5000), T0 + DAY);
    expect(twice.merge.card).toMatchObject({ n: 3, moon: true, banked: 0 });
    twice = sound(listing(twice, [tx(P.moonCard, 'tx-1', T0 + 2 * DAY)], false, T0 + 2 * DAY));
    expect(twice.merge.card).toMatchObject({ n: 3, moon: true, banked: 1 });
    expect(R.paidUnseen(cfg, twice)).toEqual([{ txId: 'tx-1', product: P.moonCard, kind: 'moonCard', ...NOTHING, banked: true }]);
    // The next card uses the kept one: it has its Moon Card from its first mark.
    const next = R.nextCard(cfg, play(twice, LAST - 510));
    expect(next.merge.card).toEqual({ n: 4, marks: 0, moon: true, banked: 0, claimedFree: 0, claimedMoon: 0 });
    expect(R.paidRefusal(cfg, next, P.moonCard, T0 + 9 * DAY)).toBe('cardHasMoon');
    // Two payments, two Moon sides: card 3's with "Next card", card 4's as it fills.
    const full = R.claimCard(cfg, play(next, LAST));
    expect(full.merge.mstats.stones.moon).toBe(2400);
    sound(full);
  });

  it('8. a reinstall: listed old transactions and no quote give nothing; then a new quote, and the old history arriving later gives nothing (amendment 2) while the new purchase is granted', () => {
    // The account bought three packs on the game that was deleted; the new game starts blank.
    const history = [tx(PACK480, 'old-1', T0 - 40 * DAY), tx(PACK480, 'old-2', T0 - 9 * DAY), tx(P.moonPack, 'old-3', T0 - 5 * DAY), tx(P.moonCard, 'old-4', T0 - 5 * DAY)];
    const fresh = game({ moonPack: { stones: 400 }, card: { marks: 100 } });
    // No quote: every listed transaction is another save's.
    expect(listing(fresh, history, true, T0)).toBe(fresh);
    expect(listing(fresh, history, false, T0)).toBe(fresh);
    // Buy is pressed; the listing read at Buy did not show the history yet (`known` is empty); the app is killed at the sheet.
    let g = quote(fresh, PACK480, T0 + HOUR, [], T0 + HOUR);
    g = quote(g, P.moonPack, T0 + HOUR + 1, [], T0 + HOUR);
    g = reload(quote(g, P.moonCard, T0 + HOUR + 2, [], T0 + HOUR));
    // (The start after the kill: the three quotes are sheets that were left. They are matched as before.)
    expect(pending(g)).toEqual([['q1', 'old', null, true], ['q2', 'old', null, true], ['q3', 'old', null, true]]);
    // Restore: the history arrives through the listener and through a fresh listing. Nothing of it is this game's.
    expect(listing(g, history, false, T0 + 2 * HOUR)).toBe(g);
    expect(listing(g, history, true, T0 + 2 * HOUR)).toBe(g);
    expect(g.gems).toBe(fresh.gems);
    // The new purchase, made after the Buy, is granted among the old ones.
    const bought = sound(listing(g, [...history, tx(PACK480, 'new-1', T0 + HOUR + 20_000)], true, T0 + 3 * HOUR));
    expect(bought.gems).toBe(fresh.gems + 480);
    expect(granted(bought)).toEqual([['new-1', 'q1']]);
    // Without the store's dates the rule cannot tell them apart (the one case it does not cover): the first one listed is taken.
    const undated = listing(g, history.map((t) => ({ ...t, purchasedMs: null })), false, T0 + 2 * HOUR);
    expect(granted(undated)).toEqual([['old-1', 'q1'], ['old-3', 'q2'], ['old-4', 'q3']]);
    // With `known` (the listing at Buy showed the history) no date is needed.
    const knew = quote(fresh, PACK480, T0 + HOUR, ['old-1', 'old-2'], T0 + HOUR);
    expect(listing(knew, history.map((t) => ({ ...t, purchasedMs: null })), false, T0 + 2 * HOUR)).toBe(knew);
  });

  it('9. a second quote of the product learns a granted id (amendment 3)', () => {
    // The first Buy's sheet got no answer: the app was killed at it and started again (the quote is a sheet that was left:
    // old, silent), or, in one run of the app, the purchase service failed outright and the quote is still open.
    const killed = reload(quote(game(), PACK260, T0, [], T0));
    const stuck = quote(game(), PACK260, T0, [], T0);
    expect([pending(killed), pending(stuck)]).toEqual([[['q1', 'old', null, true]], [['q1', 'open', null, false]]]);
    for (const first of [killed, stuck]) {
      let g = quote(first, PACK260, T0 + HOUR, [], T0 + HOUR); // bought again: this sheet answers
      g = arrive(g, tx(PACK260, 'tx-1', T0 + HOUR + 5000), T0 + HOUR);
      expect(granted(g)).toEqual([['tx-1', 'q2']]);
      expect(g.merge.paid.pending.map((q) => [q.id, q.known])).toEqual([['q1', ['tx-1']]]);
      // The purchase's own listing is replayed; a reload; the listener: the first quote never takes that purchase.
      expect(listing(g, [tx(PACK260, 'tx-1', T0 + HOUR + 5000)], false, T0 + 2 * HOUR)).toBe(g);
      const again = listing(reload(g), [tx(PACK260, 'tx-1', T0 + HOUR + 5000)], false, T0 + 2 * HOUR);
      expect(again.gems).toBe(g.gems);
      // After that reload it is a sheet that was left in either case, and it still knows the id.
      expect(again.merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told, q.known])).toEqual([['q1', 'old', null, true, ['tx-1']]]);
      // With the ledger lost as well it is nobody's: the quote's own `known` keeps it out.
      const lost = { ...again, merge: { ...again.merge, paid: { ...again.merge.paid, ledger: [] } } };
      expect(arrive(lost, tx(PACK260, 'tx-1', T0 + HOUR + 5000))).toBe(lost);
      // A third quote made now knows it from the ledger.
      expect(quote(g, PACK260, T0 + 2 * HOUR).merge.paid.pending[1].known).toEqual(['tx-1']);
    }
  });

  it('10. Restore gives nothing for a consumable: its listing is every transaction the account has, and each is in the ledger, known, or another save\'s', () => {
    let g = arrive(quote(game(), PACK480, T0, ['old-1']), tx(PACK480, 'tx-1', T0 + 1000), T0);
    g = settle(quote(g, PACK80, T0 + 1, ['old-2']), 'cancelled', PACK80, T0 + 1);
    const all = [tx(PACK480, 'old-1', T0 - DAY), tx(PACK80, 'old-2', T0 - DAY), tx(PACK480, 'tx-1', T0 + 1000), tx(PACK6500, 'old-3', T0 - DAY), tx(P.awnings, 'own-1', T0 - DAY)];
    expect(listing(g, all, false, T0 + HOUR)).toBe(g);
    expect(listing(g, all, true, T0 + HOUR)).toBe(g);
    expect(listing(reload(g), all, true, T0 + HOUR).gems).toBe(g.gems);
  });

  it('11. a product gone from the list: its transaction never reaches the mode, its quote is kept, and it is granted once the product is listed again', () => {
    const before = game();
    const g = settle(quote(before, PACK480, T0, [], T0), 'pending', PACK480, T0);
    const gone: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== PACK480) } } };
    const t = tx(PACK480, 'tx-1', T0 + HOUR);
    // The shared store drops a transaction whose product is not in the game's list before the mode sees it.
    const out = listing(g, [t], true, T0 + 2 * HOUR, gone);
    expect(out).toBe(g);
    expect(R.paidView(gone, g, PACK480, T0 + 2 * DAY)).toEqual({ standing: 1, waiting: false, lapsed: false, refusal: 'notOnSale' });
    expect(R.paidList(gone, g).waiting).toEqual([{ product: PACK480, title: PACK480, state: 'waiting', askedMs: T0 }]);
    // The quote is kept over reloads with that list (a readable product is a non-empty string, listed today or not) and turns old like any other.
    const kept = reload(g, gone);
    expect(kept.merge.paid).toEqual(g.merge.paid);
    expect(pending(listing(kept, [t], true, T0 + 80 * HOUR, gone))).toEqual([['q1', 'old', 'pending', false]]);
    // Listed again (a product is taken off sale in the consoles, never removed from the list): granted.
    expect(listing(listing(kept, [t], true, T0 + 80 * HOUR, gone), [t], true, T0 + 90 * HOUR).gems).toBe(before.gems + 480);
  });

  it('12. junk in merge.paid is repaired as 1.4 says, and a ledger id is never lost', () => {
    const before = game({ moonPack: { stones: 0, bought: 1 }, card: { n: 3, marks: 40 } });
    let g = arrive(quote(before, PACK480, T0), tx(PACK480, 'tx-1', T0 + 1000), T0);
    g = settle(quote(g, PACK480, T0 + DAY, [], T0 + DAY), 'pending', PACK480, T0 + DAY); // q2
    g = settle(quote(g, P.moonCard, T0 + DAY + 1, [], T0 + DAY), 'pending', P.moonCard, T0 + DAY + 1); // q3
    const packQuote: R.PendingQuote = { id: 'q4', product: P.moonPack, atMs: T0 + DAY + 2, askedMs: T0 + DAY, known: [], state: 'waiting', wait: 'pending', told: false, what: { kind: 'moonPack', shown: 320 } };
    g = sound({ ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: [...g.merge.paid.pending, packQuote], n: 4 } } });
    const raw = JSON.parse(JSON.stringify(g));
    // Everything that can be broken without losing a product or a list of ids.
    Object.assign(raw.merge.paid.pending[0], { id: 7, state: 'lost', wait: [], told: 'x', atMs: 'then', askedMs: null, known: [] });
    Object.assign(raw.merge.paid.pending[1], { state: null, what: { kind: 'moonCard', card: 99 } });
    Object.assign(raw.merge.paid.pending[2], { state: {}, what: 'gone' });
    Object.assign(raw.merge.paid.ledger[0], { product: 5, quote: null, what: null, purchasedMs: 'x', gave: 'x', seen: 'x', late: 'x' });
    raw.merge.paid.n = 'many';
    const back = E.reconcileState(cfg, raw, T0) as R.MergeGame;
    expect(fixtureProblems(cfg, back, { afterPlay: true })).toEqual([]);
    // The ledger entry is kept by its id alone: seen (no receipt for what cannot be read, so none logs it either: `late` false), what it gave all zeros.
    expect(back.merge.paid.ledger).toEqual([{ txId: 'tx-1', product: '', quote: '', what: { kind: 'pack', stones: 0 }, purchasedMs: null, gave: NOTHING, seen: true, late: false }]);
    // Every quote is kept: old, silent, with a new id, the times 0, and each knows the id the ledger holds.
    expect(back.merge.paid.pending).toEqual([
      { id: 'q5', product: PACK480, atMs: 0, askedMs: 0, known: ['tx-1'], state: 'old', wait: null, told: true, what: { kind: 'pack', stones: 480 } },
      { id: 'q3', product: P.moonCard, atMs: T0 + DAY + 1, askedMs: T0 + DAY, known: ['tx-1'], state: 'old', wait: 'pending', told: false, what: { kind: 'moonCard', card: 3 } },
      { id: 'q4', product: P.moonPack, atMs: T0 + DAY + 2, askedMs: T0 + DAY, known: ['tx-1'], state: 'old', wait: 'pending', told: false, what: { kind: 'moonPack', shown: 300 } },
    ]);
    expect(back.merge.paid.n).toBe(5);
    // The granted id can never be granted again, to any quote, by any listing.
    const again = [tx(PACK480, 'tx-1', T0 + 1000), tx(P.moonCard, 'tx-1'), tx(P.moonPack, 'tx-1')];
    expect(listing(back, again, true, T0 + 2 * DAY)).toBe(back);
    // And each repaired quote still takes its purchase and gives something: the pack its listed value, the Moon Pack at
    // least its minimum though it holds nothing, the Moon Card on the card there is.
    const paid = listing(back, [tx(PACK480, 'p', T0 + 2 * DAY), tx(P.moonPack, 'm', T0 + 2 * DAY), tx(P.moonCard, 'c', T0 + 2 * DAY)], false, T0 + 2 * DAY);
    expect(fixtureProblems(cfg, paid, { afterPlay: true })).toEqual([]);
    expect(paid.gems).toBe(back.gems + 480 + 300);
    expect(paid.merge.card).toMatchObject({ n: 3, moon: true });
    expect(paid.merge.paid.pending).toEqual([]);
    expect(paid.merge.paid.ledger.map((e) => e.txId)).toEqual(['tx-1', 'p', 'm', 'c']);
    // The whole board unusable: all of merge.paid is kept as it was.
    const boardless = JSON.parse(JSON.stringify(g));
    boardless.merge.board = 'gone';
    expect((E.reconcileState(cfg, boardless, T0) as R.MergeGame).merge.paid).toEqual(g.merge.paid);
  });

  it('13. the hooks return the very object for an unknown id, a known id, a repeated id, a non-merge config and a state without merge', () => {
    const g = quote(game(), PACK480, T0, ['known-1']);
    const grant = (c: GameConfig, s: GameState, productId: string, txId: string, own: { atMs: number } | null = null) => mergeEngineMode.grantProduct!(c, s, { productId, txId, purchasedMs: null, own });
    const fresh = (c: GameConfig, s: GameState, requestMs: number | null = T0 + 400 * DAY) => mergeEngineMode.afterListing!(c, s, { txs: [], fresh: true, requestMs }, T0);
    // Nothing to grant.
    expect(grant(cfg, g, 'night_unknown', 'tx-1')).toBe(g);
    expect(grant(cfg, g, PACK260, 'tx-1')).toBe(g);
    expect(grant(cfg, g, PACK480, 'known-1')).toBe(g);
    expect(grant(cfg, g, PACK480, 'known-1', { atMs: T0 })).toBe(g);
    expect(grant(cfg, g, PACK480, '')).toBe(g);
    const done = grant(cfg, g, PACK480, 'tx-1', { atMs: T0 });
    expect(done).not.toBe(g);
    expect(grant(cfg, done, PACK480, 'tx-1')).toBe(done);
    expect(grant(cfg, done, PACK480, 'tx-1', { atMs: T0 })).toBe(done);
    // Nothing to make old.
    expect(fresh(cfg, done)).toBe(done);
    expect(fresh(cfg, g, null)).toBe(g);
    expect(mergeEngineMode.afterListing!(cfg, g, { txs: [], fresh: false, requestMs: T0 + 400 * DAY }, T0)).toBe(g);
    expect(fresh(cfg, g)).not.toBe(g);
    // A config that is not merge: the same state, whatever it holds.
    const sim = { ...cfg, mode: 'sim' } as unknown as GameConfig;
    expect(grant(sim, g, PACK480, 'tx-1', { atMs: T0 })).toBe(g);
    expect(fresh(sim, g)).toBe(g);
    // A state without `merge`: never a fresh merge state built around it (that would be a new object, and a new game's Moonstones).
    const bare = baseGameState(T0);
    expect(grant(cfg, bare, PACK480, 'tx-1', { atMs: T0 })).toBe(bare);
    expect(fresh(cfg, bare)).toBe(bare);
    expect((bare as Partial<R.MergeGame>).merge).toBeUndefined();
    // A state whose merge.paid is not two lists: nothing is granted, nothing throws.
    const noPaid = { ...g, merge: { ...g.merge, paid: { pending: 'x', ledger: null, n: 0 } as never } };
    expect(grant(cfg, noPaid, PACK480, 'tx-1', { atMs: T0 })).toBe(noPaid);
    expect(fresh(cfg, noPaid)).toBe(noPaid);
  });

  it('14. no clock decides a grant: the same arrivals with wildly different device clocks give the same state', () => {
    /** One week of purchases, the device's clock reading `device` at the first Buy and jumping by `jump` before each later one. */
    const week = (device: number, jump: number) => {
      const before = game({ moonPack: { stones: 380 }, card: { n: 2, marks: 150 } });
      let now = device;
      let g = settle(quote(before, PACK480, now, ['h-1'], T0), 'pending', PACK480, now); // q1 waits
      now += jump;
      g = quote(g, P.moonPack, now, [], T0 + HOUR); // q2: paid, and its sheet gave no answer
      now += jump;
      g = settle(quote(g, P.moonCard, now, [], T0 + 2 * HOUR), 'unconfirmed', P.moonCard, now); // q3 waits
      now += jump;
      g = settle(quote(g, PACK80, now, [], T0 + 3 * HOUR), 'cancelled', PACK80, now); // q4: cancelled, finished later
      g = listing(g, [tx(PACK480, 'h-1', T0 - 30 * DAY)], true, T0 + 4 * HOUR, cfg, now + jump);
      g = listing(g, [tx(P.moonPack, 'tx-m', T0 + HOUR + 9000)], true, T0 + 73 * HOUR, cfg, now - 3 * jump); // q1 turns old here
      g = listing(g, [tx(PACK480, 'tx-p', T0 + 4 * DAY), tx(PACK80, 'tx-s', T0 + 4 * DAY)], false, T0 + 4 * DAY, cfg, now * 2);
      g = listing(g, [tx(P.moonCard, 'tx-c', T0 + 5 * DAY)], true, T0 + 5 * DAY, cfg, 0);
      return g;
    };
    const base = week(T0, 1000);
    expect(granted(base)).toEqual([['tx-m', 'q2'], ['tx-p', 'q1'], ['tx-s', 'q4'], ['tx-c', 'q3']]);
    expect(base.merge.paid.pending).toEqual([]);
    for (const [device, jump] of [[T0 - 30 * 365 * DAY, 1], [T0 + 30 * 365 * DAY, 5 * DAY], [1, 1], [T0 + 30 * 365 * DAY, -400 * DAY], [8.6e15, 1]] as const) {
      expect(week(device, jump), `device ${device}, jump ${jump}`).toEqual(base);
    }
    sound(base);
  });

  it('15. the closure\'s quote id finds the Buy\'s own ledger entry when a held arrival of the same product is granted right after it', () => {
    const before = game({ moonPack: { stones: 320 } });
    // An earlier purchase of the Moon Pack waits for its approval.
    let g = settle(quote(before, P.moonPack, T0, [], T0), 'pending', P.moonPack, T0);
    g = play(g, 180);
    // A day later the player buys again at 500, through the closures the store action hands to buyQuoted.
    const buy = R.paidClosures(P.moonPack);
    const approval = tx(P.moonPack, 'tx-approved', T0 + DAY + 2000);
    const mine = tx(P.moonPack, 'tx-mine', T0 + DAY + 4000);
    g = buy.quote(cfg, g, T0 + DAY, [], T0 + DAY) as R.MergeGame;
    expect(buy.quoteId()).toBe('q2');
    // While the sheet is open the approval of the first purchase arrives: the store holds it. The sheet answers: paid.
    g = arrive(g, mine, T0 + DAY);
    // Before buyQuoted resolves, the held arrival is replayed and granted.
    g = sound(listing(g, [approval], false, T0 + DAY + 5000));
    // The ledger's end is the OTHER purchase; the entry by the closure's id is this Buy's: 500, as its button showed.
    expect(g.merge.paid.ledger[g.merge.paid.ledger.length - 1]).toMatchObject({ txId: 'tx-approved', quote: 'q1', gave: { stones: 320 }, seen: false });
    expect(R.paidEntry(g, buy.quoteId())).toMatchObject({ txId: 'tx-mine', quote: 'q2', gave: { ...NOTHING, stones: 500 }, seen: true });
    expect(g.gems).toBe(before.gems + 500 + 320);
  });
});

describe('saves, seasons and time (section 7)', () => {
  /** A game with every kind of quote in every state and every kind of ledger entry, all of it made by the rules. */
  function busy(): R.MergeGame {
    let g = game({ moonPack: { stones: 450 }, card: { n: 2, marks: 510, claimedFree: 11 } });
    g = arrive(quote(g, PACK80, T0, ['h-1']), tx(PACK80, 'tx-1', T0 + 1000), T0);
    g = arrive(quote(g, P.moonPack, T0 + 1), tx(P.moonPack, 'tx-2'), T0 + 1);
    g = arrive(quote(g, P.moonCard, T0 + 2), tx(P.moonCard, 'tx-3', T0 + 3000), T0 + 2);
    g = settle(quote(g, PACK480, T0 + 3, [], T0 + 3), 'pending', PACK480, T0 + 3);
    g = settle(quote(g, PACK260, T0 + 4, [], T0 + 4), 'declined', PACK260, T0 + 4);
    g = listing(g, [], true, T0 + 4 * DAY);
    g = settle(quote(g, PACK6500, T0 + 5 * DAY, ['h-2'], T0 + 5 * DAY), 'unconfirmed', PACK6500, T0 + 5 * DAY);
    g = quote(g, PACK1050, T0 + 6 * DAY, [], T0 + 6 * DAY);
    g = listing(g, [tx(PACK480, 'tx-4', T0 + 6 * DAY)], false, T0 + 6 * DAY);
    return sound(settle(quote(g, PACK480, T0 + 7 * DAY, [], T0 + 7 * DAY), 'pending', PACK480, T0 + 7 * DAY));
  }

  it('a reload keeps every quote and every entry exactly, twice over, but for the quote saved `open`: at a load no sheet can be up, so it is a sheet that was left', () => {
    const g = busy();
    expect(pending(g)).toEqual([['q5', 'old', null, true], ['q6', 'waiting', 'unconfirmed', false], ['q7', 'open', null, false], ['q8', 'waiting', 'pending', false]]);
    expect(g.merge.paid.ledger).toHaveLength(4);
    const back = reload(g);
    // q7 (the Lantern's sheet was up) is old and told; every other field of it, the three other quotes, the four entries and the count are exactly as saved.
    expect(pending(back)).toEqual([['q5', 'old', null, true], ['q6', 'waiting', 'unconfirmed', false], ['q7', 'old', null, true], ['q8', 'waiting', 'pending', false]]);
    expect(back.merge.paid).toEqual({ ...g.merge.paid, pending: g.merge.paid.pending.map((q) => (q.id === 'q7' ? { ...q, state: 'old', told: true } : q)) });
    expect(back.merge.paid).toEqual(paidAsLoaded(g.merge.paid));
    expect([back.merge.card, back.merge.moonPack, back.gems, back.merge.mstats.stones]).toEqual([g.merge.card, g.merge.moonPack, g.gems, g.merge.mstats.stones]);
    // A second reload changes nothing more.
    expect(reload(back).merge.paid).toEqual(back.merge.paid);
    sound(back);
    // The same game with that sheet answered (no quote open) reads back exactly, whatever the answer was.
    for (const outcome of ['pending', 'unconfirmed', 'cancelled', 'declined', 'unavailable', 'unsaved'] as const) {
      const answered = settle(g, outcome, PACK1050, T0 + 6 * DAY);
      expect(answered.merge.paid.pending.some((q) => q.state === 'open'), outcome).toBe(false);
      expect(reload(answered).merge.paid, outcome).toEqual(answered.merge.paid);
    }
  });

  it('a season close keeps all of it; ticks and time away never move it', () => {
    const g = busy();
    const full: R.MergeGame = { ...g, merge: { ...g.merge, festival: { lines: g.merge.festival.lines.map((l) => ({ ...l, filled: true })), filledAt: 90 } } };
    const closed = R.closeSeason(cfg, full, T0);
    expect(closed.merge.season).toBe(1);
    expect(closed.merge.paid).toBe(full.merge.paid);
    expect(R.SEASON_BOOKKEEPING['merge.paid']).toBe('kept');
    // A purchase waiting across the close is granted in the new season.
    expect(listing(closed, [tx(PACK6500, 'tx-late', T0 + 6 * DAY)], false, T0 + 8 * DAY).gems).toBe(closed.gems + 6500);
    let x = g;
    for (let i = 0; i < 200; i++) x = R.advanceMerge(cfg, x, 1.5, 0);
    expect(x.merge.paid).toBe(g.merge.paid);
    expect(R.mergeOffline(cfg, g, T0 + 5 * HOUR).game.merge.paid).toBe(g.merge.paid);
  });

  it('a purchase leaves the game as it was but for what it gave: no coins, nothing on the board, no event', () => {
    const g = busy();
    const out = listing(g, [tx(PACK6500, 'tx-late', T0 + 6 * DAY)], false, T0 + 8 * DAY);
    expect({ ...out, gems: g.gems, merge: { ...out.merge, paid: g.merge.paid, mstats: g.merge.mstats } }).toEqual(g);
    expect(out.cash).toBe(g.cash);
  });
});

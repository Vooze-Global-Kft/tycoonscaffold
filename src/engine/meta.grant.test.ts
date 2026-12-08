/**
 * The one case src/engine/meta.ts hands to a mode (yard-stage2.md 2.15.5, B5; market-round2.md 1.2): a product
 * of a kind a mode grants by quote (isModeGranted: `hoursOfIncome`, the first of the family, and `quoted`)
 * goes to the installed mode's grantProduct with its arrival (id, store date, own quote or none); without such a
 * mode it grants nothing; afterListing reaches the mode only with the grant route; applyProduct never grants it
 * (never the shared time warp, never `value` gems); every other kind through grantPurchase is exactly
 * applyProduct. Every case runs once for each kind of the family, on Pizza Empire's data with one such
 * product added in memory.
 */
import { afterEach, describe, expect, it } from 'vitest';
import pizza from '../../games/pizza-empire/game.json';
import { GameConfigSchema, IapProductSchema, type IapProduct } from '../config/schema';
import { createInitialState } from './economy';
import { afterListing, applyProduct, grantPurchase, grantsHoursOfIncome, isModeGranted, isNonConsumable } from './meta';
import { installEngineMode, type EngineMode, type ProductArrival, type ProductListing } from './mode';
import type { GameState } from './types';

/** The kinds a mode grants by quote. */
const KINDS = ['hoursOfIncome', 'quoted'] as const;
/** Pizza Empire with one more product for each given kind, in that order: `test_pack2`, `test_pack3`, ... */
const withPacks = (...kinds: (typeof KINDS)[number][]) => {
  const raw = JSON.parse(JSON.stringify(pizza));
  kinds.forEach((kind, i) => raw.monetization.iap.products.push({ id: `test_pack${i + 2}`, title: 'Pack', kind, value: 2 }));
  return GameConfigSchema.parse(raw);
};
const NOW = Date.UTC(2026, 10, 26, 12);

const calls: unknown[][] = [];
const double = (withGrant: boolean): EngineMode => ({
  id: 'sim',
  saveTag: 't',
  create: (_c, b) => b,
  reconcile: (_c, b) => b,
  tick: (_c, s) => s,
  income: () => 0,
  activeIncome: () => 0,
  offline: (_c, s) => ({ seconds: 0, earnings: 0, game: s }),
  prestige: (_c, s) => s,
  ...(withGrant
    ? {
        grantProduct: (_c: unknown, s: GameState, a: ProductArrival) => {
          calls.push([a.productId, a.txId, a.purchasedMs, a.own]);
          return { ...s, cash: s.cash + 5 };
        },
        afterListing: (_c: unknown, s: GameState, l: ProductListing, now: number) => {
          calls.push(['listing', l.txs.length, l.fresh, now]);
          return { ...s, cash: s.cash + 1 };
        },
      }
    : {}),
});

afterEach(() => {
  installEngineMode(null);
  calls.length = 0;
});

describe.each(KINDS)('%s in the shared purchase code', (kind) => {
  const cfg = withPacks(kind);
  const pack = cfg.monetization.iap.products.find((p) => p.id === 'test_pack2') as IapProduct;

  it('is a consumable, and applyProduct grants nothing for it (no time warp, no cash)', () => {
    const s = createInitialState(cfg, NOW);
    expect(pack.kind).toBe(kind);
    expect(isModeGranted(pack)).toBe(true);
    expect(isNonConsumable(pack)).toBe(false);
    const r = applyProduct(cfg, s, pack, NOW);
    expect(r.state.cash).toBe(s.cash);
    expect(r.state.entitlements).toEqual(s.entitlements);
    expect(r.granted).toEqual([]);
    expect(r.state, '`value` is the mode\'s to read: no gems, nothing at all').toBe(s);
  });

  it('grantPurchase hands it to the mode with its txId, store date and own quote (or none)', () => {
    installEngineMode(double(true));
    const s = createInitialState(cfg, NOW);
    expect(grantsHoursOfIncome(cfg)).toBe(true);
    const r = grantPurchase(cfg, s, pack, { txId: 'tx-9', purchasedMs: NOW - 7, own: { atMs: NOW - 9 } }, NOW);
    grantPurchase(cfg, s, pack, { txId: 'tx-10', purchasedMs: null, own: null }, NOW);
    expect(calls).toEqual([
      ['test_pack2', 'tx-9', NOW - 7, { atMs: NOW - 9 }],
      ['test_pack2', 'tx-10', null, null],
    ]);
    expect(r.state.cash).toBe(s.cash + 5);
  });

  it('afterListing reaches the mode only with the grant route; otherwise the same object', () => {
    const s = createInitialState(cfg, NOW);
    const l: ProductListing = { txs: [{ productId: 'test_pack2', txId: 'a', purchasedMs: NOW }], fresh: true };
    expect(afterListing(cfg, s, l, NOW), 'no mode').toBe(s);
    installEngineMode(double(false));
    expect(afterListing(cfg, s, l, NOW), 'a mode without grantProduct').toBe(s);
    installEngineMode(double(true));
    expect(afterListing(GameConfigSchema.parse(pizza), s, l, NOW), 'a game without the kind').toBe(s);
    expect(afterListing(cfg, s, l, NOW).cash).toBe(s.cash + 1);
    expect(calls).toEqual([['listing', 1, true, NOW]]);
  });

  it('without a mode that grants (none installed, or one without grantProduct): the same object', () => {
    const s = createInitialState(cfg, NOW);
    expect(grantsHoursOfIncome(cfg)).toBe(false);
    expect(grantPurchase(cfg, s, pack, { txId: 'tx', purchasedMs: NOW, own: null }, NOW).state).toBe(s);
    installEngineMode(double(false));
    expect(grantsHoursOfIncome(cfg)).toBe(false);
    expect(grantPurchase(cfg, s, pack, { txId: 'tx', purchasedMs: NOW, own: null }, NOW).state).toBe(s);
  });

  it('every other kind through grantPurchase is exactly applyProduct, and never reaches the mode', () => {
    installEngineMode(double(true));
    const s = createInitialState(cfg, NOW);
    const others = cfg.monetization.iap.products.filter((x) => x.kind !== kind);
    expect(others).toHaveLength(pizza.monetization.iap.products.length);
    for (const p of others) {
      expect(isModeGranted(p), p.id).toBe(false);
      expect(grantPurchase(cfg, s, p, { txId: 'tx', purchasedMs: NOW, own: null }, NOW)).toEqual(applyProduct(cfg, s, p, NOW));
    }
    expect(calls).toEqual([]);
  });

  it('a game without the kind never grants through a mode, even one with grantProduct', () => {
    installEngineMode(double(true));
    expect(grantsHoursOfIncome(GameConfigSchema.parse(pizza))).toBe(false);
  });
});

describe('the family of kinds a mode grants by quote (market-round2.md 1.2)', () => {
  it('isModeGranted is true for hoursOfIncome and quoted and for no other kind of the schema; none of the family is a non-consumable', () => {
    const product = (kind: IapProduct['kind']) => ({ id: 'x', title: 'X', kind, value: 1, fallbackPrice: '$0.99', highlight: false }) as IapProduct;
    const all = IapProductSchema.shape.kind.options;
    expect(all).toContain('quoted');
    expect(all.filter((k) => isModeGranted(product(k)))).toEqual(['hoursOfIncome', 'quoted']);
    expect(all.filter((k) => isModeGranted(product(k)) && isNonConsumable(product(k)))).toEqual([]);
  });

  it('a game that lists one of each: the route is on, and both go to the mode, each with its own product id', () => {
    const cfg = withPacks('hoursOfIncome', 'quoted');
    const [hours, quoted] = ['test_pack2', 'test_pack3'].map((id) => cfg.monetization.iap.products.find((p) => p.id === id) as IapProduct);
    expect([hours.kind, quoted.kind]).toEqual(['hoursOfIncome', 'quoted']);
    installEngineMode(double(true));
    expect(grantsHoursOfIncome(cfg)).toBe(true);
    const s = createInitialState(cfg, NOW);
    expect(grantPurchase(cfg, s, hours, { txId: 'tx-h', purchasedMs: NOW, own: null }, NOW).state.cash).toBe(s.cash + 5);
    expect(grantPurchase(cfg, s, quoted, { txId: 'tx-q', purchasedMs: null, own: { atMs: NOW } }, NOW)).toEqual({ state: { ...s, cash: s.cash + 5 }, granted: [] });
    expect(calls).toEqual([
      ['test_pack2', 'tx-h', NOW, null],
      ['test_pack3', 'tx-q', null, { atMs: NOW }],
    ]);
  });

  it('adding the kind changed no other product: Pizza Empire parses to the same products, none of them of the family', () => {
    const parsed = GameConfigSchema.parse(pizza).monetization.iap.products;
    expect(parsed.map((p) => [p.id, p.kind])).toEqual(pizza.monetization.iap.products.map((p) => [p.id, p.kind]));
    expect(parsed.some(isModeGranted)).toBe(false);
  });
});

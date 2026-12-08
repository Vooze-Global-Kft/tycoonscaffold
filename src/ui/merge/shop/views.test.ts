/**
 * The Shop's figures (Decision M57, docs/design/market-monetization.md): every number a card shows
 * is read from the rules or computed from the listed prices, never typed.
 * - a pack's "+N%" is its Moonstones a unit of price over the smallest pack's, rounded DOWN, and a
 *   larger pack is never the worse buy (the shipped table: +7, +19, +30, +42);
 * - the bundle's saving is counted against the parts the player still lacks, rounded down, and the
 *   bundle is not offered once the rest would be cheaper bought apart;
 * - a pouch's coins are the rules' `pouchCoins` (the one function that pays), printed as paid;
 * - the daily gift's row and its wait are the rules' `dailyGift`;
 * - the Opening Night Pack's contents are the product's own and the rules' Lucky Sparks.
 * On the shipped Lantern Row file's products (what a player is charged for) and the rules' fixtures.
 */
import { describe, expect, it } from 'vitest';
import night from '../../../../games/night-market/game.json';
import type { IapProduct } from '../../../config/schema';
import { mergeFixtures, mergeTestConfig } from '../../../engine/fixtures/merge';
import * as R from '../../../engine/merge';
import { coins } from '../sheets/views';
import { BUNDLE_PARTS, boostsView, bundleOffered, bundleSaving, dailyView, pouchView, productOf, productRole, refPrice, stonePacks, welcomeContents } from './views';

const base = mergeTestConfig();
/** The test rules selling the shipped game's products at their listed prices. */
const cfg: R.MergeConfig = {
  ...base,
  merge: { ...base.merge, products: night.merge.products as R.MergeConfig['merge']['products'] },
  monetization: { ...base.monetization, iap: { ...base.monetization.iap, products: night.monetization.iap.products.map((p) => ({ value: 1, highlight: false, ...p })) as IapProduct[] } },
};
const f = mergeFixtures(cfg);
const owning = (g: R.MergeGame, roles: readonly (typeof BUNDLE_PARTS)[number][] | ['bundle']): R.MergeGame => {
  const ids = roles.map((r) => productOf(cfg, r)!.id);
  return { ...g, entitlements: { ...g.entitlements, products: ids }, merge: { ...g.merge, perks: R.perksFor(cfg, ids) } };
};

describe('products and prices', () => {
  it('every product of the shipped game plays a part the Shop knows', () => {
    const roles = cfg.monetization.iap.products.map((p) => productRole(cfg, p));
    expect(roles).not.toContain('other');
    for (const role of ['welcome', 'bundle', 'seal', 'lateHours', 'quietEvening', 'awnings', 'moonPack', 'moonCard'] as const) expect(productOf(cfg, role), role).not.toBeNull();
    expect(roles.filter((r) => r === 'stones')).toHaveLength(6);
    // A pack is told by the ids the merge block names, never by its kind (M59).
    expect(cfg.monetization.iap.products.filter((p) => productRole(cfg, p) === 'stones').map((p) => p.id)).toEqual(cfg.merge.products.packs);
  });

  it('a reference price is read as a number, whatever the store wrote around it', () => {
    const p = (fallbackPrice: string) => ({ id: 'x', kind: 'gems', title: '', value: 1, highlight: false, fallbackPrice }) as IapProduct;
    expect(refPrice(p('$4.99'))).toBe(4.99);
    expect(refPrice(p('4,99 €'))).toBe(4.99);
    expect(refPrice(p('US$19.99'))).toBe(19.99);
    expect(refPrice(p('free'))).toBeNull();
    expect(refPrice(p(''))).toBeNull();
  });
});

describe('Moonstone packs', () => {
  const packs = stonePacks(cfg);

  it('come smallest first, each with its own heap, and a larger pack is never the worse buy', () => {
    expect(packs.map((p) => p.stones)).toEqual([80, 260, 480, 1050, 2300, 6500]);
    expect(packs.map((p) => p.heap)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(packs[0].bonusPct).toBe(0);
    for (let i = 1; i < packs.length; i++) expect(packs[i].bonusPct).toBeGreaterThanOrEqual(packs[i - 1].bonusPct);
  });

  it('the bonus is the pack\'s Moonstones a dollar over the smallest pack\'s, rounded down (never up)', () => {
    expect(packs.map((p) => p.bonusPct)).toEqual([0, 7, 19, 30, 42, 60]);
    const rate = (i: number) => packs[i].stones / refPrice(packs[i].product)!;
    for (let i = 1; i < packs.length; i++) {
      const exact = (rate(i) / rate(0) - 1) * 100;
      expect(packs[i].bonusPct).toBeLessThanOrEqual(exact);
      expect(packs[i].bonusPct).toBeGreaterThan(exact - 1);
    }
  });

  it('fewer than six packs still end on the largest heap', () => {
    const small = cfg.merge.products.packs.slice(0, 3);
    const three: R.MergeConfig = { ...cfg, merge: { ...cfg.merge, products: { ...cfg.merge.products, packs: small } } };
    expect(stonePacks(three).map((p) => p.stones)).toEqual([80, 260, 480]);
    expect(stonePacks(three).map((p) => p.heap)).toEqual([4, 5, 6]);
    // A pack the merge block names but the game does not list is not shown.
    const gone: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== small[1]) } } };
    expect(stonePacks(gone).map((p) => p.stones)).toEqual([80, 480, 1050, 2300, 6500]);
  });
});

describe('the Night Owl Bundle', () => {
  it('saves 40 % over the four bought apart (12.99 against 21.96), rounded down', () => {
    expect(bundleSaving(cfg)).toBe(40);
    expect(bundleSaving(cfg, f.fresh)).toBe(40);
    expect(bundleOffered(cfg, f.fresh)).toBe(true);
  });

  it('counts only the parts still missing, and is not offered once they are cheaper apart', () => {
    // Owning the two cheap parts: the Seal and Quiet Evening apart are 14.98, the bundle 12.99.
    const cheap = owning(f.fresh, ['awnings', 'lateHours']);
    expect(bundleSaving(cfg, cheap)).toBe(13);
    expect(bundleOffered(cfg, cheap)).toBe(true);
    // Owning the Seal: the other three apart are 11.97, less than the bundle.
    const seal = owning(f.fresh, ['seal']);
    expect(bundleSaving(cfg, seal)).toBe(0);
    expect(bundleOffered(cfg, seal)).toBe(false);
    // Owning everything, or the bundle itself: nothing to offer.
    expect(bundleOffered(cfg, owning(f.fresh, BUNDLE_PARTS))).toBe(false);
    expect(bundleOffered(cfg, owning(f.fresh, ['bundle']))).toBe(false);
  });

  it('a game that does not sell it offers nothing', () => {
    const none: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== cfg.merge.products.bundle) } } };
    expect(bundleSaving(none)).toBe(0);
    expect(bundleOffered(none, f.fresh)).toBe(false);
  });
});

describe('what Moonstones buy and what is given', () => {
  it('a pouch card prints exactly what the rules would pay now', () => {
    for (const g of [f.fresh, f.minute3, f.minute10, f.festivalNear]) {
      cfg.merge.shop.pouches.forEach((p, i) => {
        const v = pouchView(cfg, g, i);
        expect(v.stones).toBe(p.stones);
        expect(v.text).toBe(coins(cfg, R.pouchCoins(cfg, g, i)));
        expect(v.can).toBe(R.stonesOf(g) >= p.stones);
        const rich = { ...g, gems: 10_000 };
        // Shown equals paid: the purse grows by the printed amount.
        expect(coins(cfg, R.buyPouch(cfg, rich, i).cash - rich.cash)).toBe(v.text);
      });
    }
    expect(pouchView(cfg, f.fresh, 99)).toEqual({ stones: 0, text: '', can: false });
  });

  it('the daily gift shows the rules\' row, and its wait in whole minutes', () => {
    const now = 1_800_000_000_000;
    const d0 = dailyView(cfg, f.fresh, now);
    const r0 = R.dailyGift(cfg, f.fresh, now);
    expect(d0).toMatchObject({ ready: true, index: r0.index, stones: r0.stones, sparks: r0.sparks, done: 0, hours: 0, minutes: 0 });
    const claimed = R.claimDaily(cfg, f.fresh, now, false);
    const d1 = dailyView(cfg, claimed, now);
    expect(d1.ready).toBe(false);
    expect(d1.done).toBe(1);
    const left = R.dailyGift(cfg, claimed, now).msToNext;
    expect(d1.hours * 60 + d1.minutes).toBe(Math.ceil(left / 60_000));
    expect(d1.minutes).toBeLessThan(60);
  });

  it('the Opening Night Pack holds its own Moonstones and the rules\' Lucky Sparks', () => {
    expect(welcomeContents(cfg)).toEqual({ stones: 250, sparks: cfg.merge.shop.welcomeSparks });
  });

  it('the boosts\' rows read the rules: what can be watched, what Moonstones can take, the waits', () => {
    for (const g of [f.fresh, f.minute3, f.minute10, f.festivalNear]) {
      const b = boostsView(cfg, g);
      expect(b.rushOk).toBe(R.canWatchAd(cfg, g, 'gearRush'));
      expect(b.rushTake).toBe(R.canTakeAd(cfg, g, 'gearRush'));
      expect(b.stonesOk).toBe(R.canWatchAd(cfg, g, 'stones'));
      expect(b.giftBonus).toBe(g.merge.gift.bonus ?? 0);
      expect(b.skipHint).toBe(R.adSkipHint(cfg, g));
      for (const w of [b.fillWait, b.rushWait, b.dragonWait, b.stonesWait]) expect(w).toBeGreaterThanOrEqual(0);
      if (b.fillCounter >= 0) expect(g.merge.counters[b.fillCounter].ticket!.lines.filter((l) => !l.filled).length).toBeGreaterThanOrEqual(2);
      else expect(b.fillOk).toBe(false);
    }
  });
});

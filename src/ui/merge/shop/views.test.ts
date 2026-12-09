/**
 * The Shop's figures (Decision M57, docs/design/market-monetization.md; the second round,
 * docs/design/market-round2.md 2, 5.4 to 5.8): every number a card shows is read from the rules or
 * computed from prices, never typed.
 * - a pack's "+N%" is its Moonstones a unit of price over the smallest pack's, rounded DOWN, and a
 *   larger pack is never the worse buy (the shipped table: +7, +19, +30, +42, +60); the prices are
 *   the store's own, handed in as a function, and with a price of the comparison missing there is
 *   no percentage;
 * - the bundle's saving is counted against the parts the player still lacks, rounded down, and the
 *   bundle is not offered once the rest would be cheaper bought apart;
 * - a pouch's coins are the rules' `pouchCoins` (the one function that pays), printed as paid;
 * - the daily gift's row and its wait are the rules' `dailyGift`;
 * - the Opening Night Pack's contents are the product's own and the rules' Lucky Sparks;
 * - a price in Moonstones is said in money at the smallest pack's rate, in the platform's own
 *   format of the store's currency, and not at all without a price or a formatter;
 * - the Moon Pack's card has two sizes by its state, the Loyalty Card's line prints what a Claim
 *   pays, a receipt says what its purchase gave, and the list of purchases prints the rules' rows.
 * On the shipped Lantern Row file's products (what a player is charged for) and the rules' fixtures.
 */
import { describe, expect, it } from 'vitest';
import night from '../../../../games/night-market/game.json';
import type { IapProduct } from '../../../config/schema';
import { mergeFixtures, mergeSellingConfig, mergeState, mergeTestConfig } from '../../../engine/fixtures/merge';
import * as R from '../../../engine/merge';
import type { BuyResult } from '../../../modes/merge/actions';
import { moonBought } from '../card/views';
import { textWidth } from '../hud/barMetrics';
import { coins } from '../sheets/views';
import { S } from '../strings';
import { MONEY_FONT, MONEY_FONT_MIN, MONEY_PAD, MONEY_SLACK, BUNDLE_PARTS, boostsView, bundleOffered, bundleSaving, buyTold, cardLine, dailyView, grouped, moneyLine, tileRoom, listedPrices, moneyText, moonPackCard, packRows, paidIcon, pouchView, productOf, productRole, purchaseDate, purchaseRows, receiptBody, refPrice, standsQuietly, stonePacks, stonesMoney, welcomeContents, type PriceOf } from './views';

const base = mergeTestConfig();
/** The test rules selling the shipped game's products at their listed prices. */
const cfg: R.MergeConfig = {
  ...base,
  merge: { ...base.merge, products: night.merge.products as R.MergeConfig['merge']['products'] },
  monetization: { ...base.monetization, iap: { ...base.monetization.iap, products: night.monetization.iap.products.map((p) => ({ value: 1, highlight: false, ...p })) as IapProduct[] } },
};
const f = mergeFixtures(cfg);
/** The listed prices: what the simulated store of a development build answers with, and what the lints read. */
const listed = listedPrices(cfg);
/** The same prices with some products not given yet by the store. */
const without = (...ids: string[]): PriceOf => (id) => (ids.includes(id) ? null : listed(id));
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
    // All fourteen, each by its id (market-round2.md 1.3).
    expect(Object.fromEntries(cfg.monetization.iap.products.map((p) => [p.id, productRole(cfg, p)]))).toEqual({
      night_awnings: 'awnings',
      night_late_hours: 'lateHours',
      night_quiet_evening: 'quietEvening',
      night_welcome: 'welcome',
      night_masters_seal: 'seal',
      night_owl_bundle: 'bundle',
      night_stones_80: 'stones',
      night_stones_260: 'stones',
      night_stones_480: 'stones',
      night_stones_1050: 'stones',
      night_stones_2300: 'stones',
      night_stones_6500: 'stones',
      night_moon_pack: 'moonPack',
      night_moon_card: 'moonCard',
    });
    // A product the merge block does not name plays no part (and the Shop shows none for it).
    expect(productRole(cfg, { id: 'night_other', kind: 'gems', title: '', value: 1, highlight: false, fallbackPrice: '$0.99' } as IapProduct)).toBe('other');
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
  const packs = stonePacks(cfg, listed);

  it('come smallest first, each with its own heap, and a larger pack is never the worse buy', () => {
    expect(packs.map((p) => p.stones)).toEqual([80, 260, 480, 1050, 2300, 6500]);
    expect(packs.map((p) => p.heap)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(packs[0].bonusPct).toBe(0);
    for (let i = 1; i < packs.length; i++) expect(packs[i].bonusPct!).toBeGreaterThanOrEqual(packs[i - 1].bonusPct!);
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

  it('is computed from the prices handed in: another currency gives the same shares, other prices other shares', () => {
    // The same ladder in a currency of other numbers (every price times 150): a share has no unit.
    expect(stonePacks(cfg, (id) => (listed(id) === null ? null : listed(id)! * 150)).map((p) => p.bonusPct)).toEqual([0, 7, 19, 30, 42, 60]);
    // A store that prices the largest pack lower: its card says so, whatever the listed price is.
    const cheaper: PriceOf = (id) => (id === 'night_stones_6500' ? 39.99 : listed(id));
    expect(stonePacks(cfg, cheaper).map((p) => p.bonusPct)).toEqual([0, 7, 19, 30, 42, 101]);
    // A pack the store prices worse than the smallest claims nothing (never a negative share).
    expect(stonePacks(cfg, (id) => (id === 'night_stones_260' ? 3.99 : listed(id)))[1].bonusPct).toBe(0);
  });

  it('no price, no percentage: a missing price of the comparison leaves the card without one', () => {
    // The store has given nothing yet.
    expect(stonePacks(cfg, () => null).map((p) => p.bonusPct)).toEqual([null, null, null, null, null, null]);
    // The smallest pack's price is the other side of every comparison.
    expect(stonePacks(cfg, without('night_stones_80')).map((p) => p.bonusPct)).toEqual([null, null, null, null, null, null]);
    // One pack's own price is missing: that pack alone has none.
    expect(stonePacks(cfg, without('night_stones_1050')).map((p) => p.bonusPct)).toEqual([0, 7, 19, null, 42, 60]);
    // A price that is no price (zero, not a number) is none.
    expect(stonePacks(cfg, (id) => (id === 'night_stones_480' ? 0 : id === 'night_stones_2300' ? NaN : listed(id))).map((p) => p.bonusPct)).toEqual([0, 7, null, 30, null, 60]);
    // Amounts and pictures do not wait for prices.
    expect(stonePacks(cfg, () => null).map((p) => [p.stones, p.heap])).toEqual([[80, 1], [260, 2], [480, 3], [1050, 4], [2300, 5], [6500, 6]]);
  });

  it('are laid out three small, two wide, and the largest alone across the tab', () => {
    const rows = packRows(packs);
    expect(rows.small.map((row) => row.map((p) => p.stones))).toEqual([[80, 260, 480]]);
    expect(rows.wide.map((p) => p.stones)).toEqual([1050, 2300]);
    expect(rows.largest?.stones).toBe(6500);
    // The largest wears the wagon, and every pack is on the tab exactly once.
    expect(rows.largest?.heap).toBe(6);
    expect([...rows.small.flat(), ...rows.wide, ...(rows.largest ? [rows.largest] : [])]).toEqual(packs);
    // Other counts: the largest alone from three packs on, the two before it wide, the rest three to a row.
    expect(packRows([1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual({ small: [[1, 2, 3], [4, 5, 6]], wide: [7, 8], largest: 9 });
    expect(packRows([1, 2, 3])).toEqual({ small: [], wide: [1, 2], largest: 3 });
    expect(packRows([1, 2])).toEqual({ small: [], wide: [1, 2], largest: null });
    expect(packRows([1])).toEqual({ small: [], wide: [1], largest: null });
    expect(packRows([])).toEqual({ small: [], wide: [], largest: null });
  });

  it('fewer than six packs still end on the largest heap', () => {
    const small = cfg.merge.products.packs.slice(0, 3);
    const three: R.MergeConfig = { ...cfg, merge: { ...cfg.merge, products: { ...cfg.merge.products, packs: small } } };
    expect(stonePacks(three, listed).map((p) => p.stones)).toEqual([80, 260, 480]);
    expect(stonePacks(three, listed).map((p) => p.heap)).toEqual([4, 5, 6]);
    // A pack the merge block names but the game does not list is not shown.
    const gone: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== small[1]) } } };
    expect(stonePacks(gone, listed).map((p) => p.stones)).toEqual([80, 480, 1050, 2300, 6500]);
  });
});

describe('the Night Owl Bundle', () => {
  it('saves 40 % over the four bought apart (12.99 against 21.96), rounded down', () => {
    expect(bundleSaving(cfg, null, listed)).toBe(40);
    expect(bundleSaving(cfg, f.fresh, listed)).toBe(40);
    expect(bundleOffered(cfg, f.fresh, listed)).toBe(true);
  });

  it('counts only the parts still missing, and is not offered once they are cheaper apart', () => {
    // Owning the two cheap parts: the Seal and Quiet Evening apart are 14.98, the bundle 12.99.
    const cheap = owning(f.fresh, ['awnings', 'lateHours']);
    expect(bundleSaving(cfg, cheap, listed)).toBe(13);
    expect(bundleOffered(cfg, cheap, listed)).toBe(true);
    // Owning the Seal: the other three apart are 11.97, less than the bundle.
    const seal = owning(f.fresh, ['seal']);
    expect(bundleSaving(cfg, seal, listed)).toBe(0);
    expect(bundleOffered(cfg, seal, listed)).toBe(false);
    // Owning everything, or the bundle itself: nothing to offer.
    expect(bundleOffered(cfg, owning(f.fresh, BUNDLE_PARTS), listed)).toBe(false);
    expect(bundleOffered(cfg, owning(f.fresh, ['bundle']), listed)).toBe(false);
  });

  it('no price, no percentage: without the bundle\'s price or a missing part\'s, nothing is claimed', () => {
    const ids = cfg.merge.products;
    expect(bundleSaving(cfg, null, () => null)).toBeNull();
    expect(bundleSaving(cfg, f.fresh, without(ids.bundle))).toBeNull();
    expect(bundleSaving(cfg, f.fresh, without(ids.lateHours))).toBeNull();
    // A part the player owns is no part of the comparison: its price is not needed.
    const cheap = owning(f.fresh, ['awnings', 'lateHours']);
    expect(bundleSaving(cfg, cheap, without(ids.lateHours, ids.awnings))).toBe(13);
    expect(bundleSaving(cfg, cheap, without(ids.seal))).toBeNull();
    // Without prices it is offered, with no claim, only to a player who owns none of the parts.
    expect(bundleOffered(cfg, f.fresh, () => null)).toBe(true);
    expect(bundleOffered(cfg, cheap, () => null)).toBe(false);
    expect(bundleOffered(cfg, owning(f.fresh, ['bundle']), () => null)).toBe(false);
  });

  it('a game that does not sell it offers nothing', () => {
    const none: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== cfg.merge.products.bundle) } } };
    expect(bundleSaving(none, null, listedPrices(none))).toBeNull();
    expect(bundleOffered(none, f.fresh, listedPrices(none))).toBe(false);
    // A part it does not sell: nothing to compare with.
    const partless: R.MergeConfig = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== cfg.merge.products.awnings) } } };
    expect(bundleSaving(partless, null, listedPrices(partless))).toBeNull();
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

// ============================================================================ the second round (market-round2.md)

/** The rules' test content selling the fourteen products, with the thirty rewards and the Moon Pack's numbers. */
const sell = mergeSellingConfig();
const P = sell.merge.products;
const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;
/** A game in which the card and the Moon Pack have started (the 30th ticket is long filled). */
const playing = (d: Parameters<typeof mergeState>[1] = {}) => mergeState(sell, { feats: { tickets: 400 }, ...d });
/** A Buy of `product` at `at` whose sheet ended without an answer: the rules' quote, left waiting. */
function unanswered(g: R.MergeGame, product: string, at = NOW): R.MergeGame {
  const quoted = R.quotePaid(sell, g, product, at, [], at);
  expect(quoted, `the rules quote ${product}`).not.toBe(g);
  return R.settlePaid(sell, quoted, 'pending', { product, atMs: at });
}
/** The store delivers a transaction later, with no sheet up: the rules grant it to the newest quote that waits or waited for the store and can take it. */
const arrive = (g: R.MergeGame, product: string, txId: string, at = NOW + 60_000): R.MergeGame => R.grantPaid(sell, g, { productId: product, txId, purchasedMs: at, own: null });

describe('a price in Moonstones says what it is in money (5.8)', () => {
  /** The smallest pack's listed price, as the simulated store gives it. */
  const usd = { amount: 0.99, currency: 'USD' };

  it('the eight figures at the listed prices', () => {
    const shop = night.merge.shop;
    // Every price in Moonstones the shipped game prints: the pouches, the Lucky Sparks, a boost without its video.
    const prices = [...shop.pouches.map((p) => p.stones), ...shop.sparks.map((x) => x.stones), shop.adStones.fillLine, shop.adStones.gearRush, shop.adStones.callDragon];
    expect(prices).toEqual([30, 100, 320, 15, 60, 4, 6, 10]);
    expect(R.smallestPack(cfg)).toEqual({ id: 'night_stones_80', stones: 80 });
    expect(listed('night_stones_80')).toBe(usd.amount);
    expect(prices.map((n) => stonesMoney(cfg, n, usd, 'en-US'))).toEqual(['$0.37', '$1.24', '$3.96', '$0.19', '$0.74', '$0.05', '$0.07', '$0.12']);
    // The amount is the rules' own, the smallest pack's rate with no quantity discount.
    for (const n of prices) expect(stonesMoney(cfg, n, usd, 'en-US')).toBe(moneyText(R.stonesInMoney(cfg, n, usd.amount), 'USD', 'en-US'));
    // As a screen prints it, and as a screen reader is told.
    expect(S.shop.about(stonesMoney(cfg, 30, usd, 'en-US')!)).toBe('about $0.37');
    expect(S.shop.stonesPriceAbout(30, stonesMoney(cfg, 30, usd, 'en-US')!)).toBe('30 Moonstones, about $0.37');
  });

  it('is printed in the platform\'s own format of the store\'s currency: no hand-placed symbol, no fixed decimals', () => {
    expect(moneyText(0.37125, 'EUR', 'de-DE')).toMatch(/^0,37\s€$/);
    expect(moneyText(0.37125, 'GBP', 'en-GB')).toBe('£0.37');
    // A currency without cents is printed without them.
    expect(moneyText(55.7, 'JPY', 'en-US')).toBe('¥56');
    expect(stonesMoney(cfg, 30, { amount: 150, currency: 'JPY' }, 'en-US')).toBe('¥56');
    expect(moneyText(1234.5, 'USD', 'en-US')).toBe('$1,234.50');
  });

  it('nothing without a price', () => {
    expect(stonesMoney(cfg, 30, null, 'en-US')).toBeNull();
    expect(moneyText(null, 'USD', 'en-US')).toBeNull();
    expect(moneyText(undefined, 'USD', 'en-US')).toBeNull();
    expect(moneyText(Number.NaN, 'USD', 'en-US')).toBeNull();
    expect(moneyText(0, 'USD', 'en-US')).toBeNull();
    expect(moneyText(0.37, null, 'en-US')).toBeNull();
    expect(moneyText(0.37, '', 'en-US')).toBeNull();
    // A game that sells no pack has no rate to say.
    const noPacks: R.MergeConfig = { ...cfg, merge: { ...cfg.merge, products: { ...cfg.merge.products, packs: [] } } };
    expect(stonesMoney(noPacks, 30, usd, 'en-US')).toBeNull();
    // Under half of the currency's smallest unit there is nothing true to print ("about $0.00" is not a price).
    expect(moneyText(0.004, 'USD', 'en-US')).toBeNull();
    expect(moneyText(0.4, 'JPY', 'en-US')).toBeNull();
    expect(moneyText(0.006, 'USD', 'en-US')).toBe('$0.01');
  });

  it('nothing where the platform has no currency formatter', () => {
    const real = globalThis.Intl;
    const withIntl = (fake: unknown, fn: () => void) => {
      (globalThis as { Intl: unknown }).Intl = fake;
      try {
        fn();
      } finally {
        (globalThis as { Intl: unknown }).Intl = real;
      }
    };
    withIntl(undefined, () => expect(moneyText(0.37, 'USD')).toBeNull());
    withIntl({}, () => expect(moneyText(0.37, 'USD')).toBeNull());
    // A formatter that throws.
    withIntl({ NumberFormat: function NumberFormat() { throw new RangeError('no currency style'); } }, () => expect(moneyText(0.37, 'USD')).toBeNull());
    // One that does not know the currency style and prints a plain number.
    withIntl({ NumberFormat: class { resolvedOptions() { return { style: 'decimal', maximumFractionDigits: 3 }; } format(n: number) { return String(n); } } }, () => expect(moneyText(0.37, 'USD')).toBeNull());
    // One that says "currency" and still prints the bare number: no currency is named, so nothing is shown.
    withIntl({ NumberFormat: class { resolvedOptions() { return { style: 'currency', maximumFractionDigits: 2 }; } format(n: number) { return n.toFixed(2); } } }, () => expect(moneyText(0.37, 'USD')).toBeNull());
    // A code that is no currency code.
    expect(moneyText(0.37, 'DOLLARS', 'en-US')).toBeNull();
    expect(moneyText(0.37, 'USD', 'en-US')).toBe('$0.37');
  });
});

describe('the money line is whole under its button (5.8)', () => {
  /** The screens' generous estimate of a heavy line's width (the measure the button fits with). */
  const measure = (text: string, font: number) => textWidth(text, font, true);
  /** The room the fit leaves the amount under a button `width` points wide. */
  const roomOf = (width: number) => width - 2 * MONEY_PAD - MONEY_SLACK;
  /** The line's size before it is fitted, at a font scale. */
  const baseAt = (k: number) => Math.round(MONEY_FONT * Math.min(1.1, k) * 2) / 2;
  /** What 320 Moonstones (the largest pouch) are in a currency whose smallest pack costs `amount`, as the platform prints it. */
  const pouch = (amount: number, currency: string) => stonesMoney(cfg, 320, { amount, currency }, 'en-US')!;

  it('a tile of three on a 360 pt phone leaves its button 86 pt and a little', () => {
    expect(tileRoom(360, 3)).toBeCloseTo(86.67, 1);
    expect(tileRoom(375, 3)).toBeCloseTo(91.67, 1);
    expect(tileRoom(390, 3)).toBeCloseTo(96.67, 1);
    expect(tileRoom(360, 2)).toBe(144);
  });

  it('a twelve-character amount is whole in a three-tile row at 360 pt and font scale 1.3: the font shrinks, nothing is cut', () => {
    const tzs = pouch(0.99 * 2500, 'TZS');
    // The platform's own form: the code, a no-break space, the amount. It cannot wrap.
    expect(tzs).toMatch(/^TZS\u00A09,900\.00$/);
    expect([...tzs]).toHaveLength(12);
    const width = Math.floor(tileRoom(360, 3));
    // At its full size it is wider than the room (what was cut with dots).
    expect(measure(tzs, baseAt(1.3))).toBeGreaterThan(roomOf(width));
    const line = moneyLine(tzs, width, 1.3, measure);
    expect(line.rows).toBe(2);
    expect(line.text).toBe(`about ${tzs}`);
    expect(line.font).toBeLessThan(baseAt(1.3));
    expect(line.font).toBeGreaterThanOrEqual(MONEY_FONT_MIN);
    expect(measure(tzs, line.font)).toBeLessThanOrEqual(roomOf(width));
    // The other long currencies the finding names, at the same place.
    for (const [amount, currency] of [[1450, 'NGN'], [490, 'KZT'], [275, 'PKR'], [300, 'LKR'], [16000, 'IDR'], [25000, 'VND']] as const) {
      const money = pouch(amount, currency);
      const fitted = moneyLine(money, width, 1.3, measure);
      expect(fitted.rows, money).toBe(2);
      expect(fitted.font, money).toBeGreaterThanOrEqual(MONEY_FONT_MIN);
      expect(measure(money, fitted.font), money).toBeLessThanOrEqual(roomOf(width));
    }
  });

  it('at every size and font scale checked the amount fits its row, or the line takes a third', () => {
    const amounts = ['$3.96', '€3,67', pouch(0.99 * 2500, 'TZS'), pouch(1450, 'NGN'), pouch(16000, 'IDR'), 'TZS\u00A0123,456,789.00'];
    for (const w of [360, 375, 390, 412, 430])
      for (const k of [0.85, 1, 1.15, 1.3, 1.35])
        for (const n of [2, 3])
          for (const money of amounts) {
            const width = Math.floor(tileRoom(w, n));
            const line = moneyLine(money, width, k, measure);
            const where = `${money} at ${w} pt, ${n} tiles, font scale ${k}`;
            expect(line.font, where).toBeGreaterThanOrEqual(MONEY_FONT_MIN);
            expect(line.font, where).toBeLessThanOrEqual(baseAt(k));
            if (line.rows === 2) expect(measure(money, line.font), where).toBeLessThanOrEqual(roomOf(width));
            else {
              // A third row only at the floor, and each piece of the amount then fits a row of its own.
              expect(line.font, where).toBe(MONEY_FONT_MIN);
              expect(line.text, where).not.toMatch(/[\u00A0\u202F]/);
              for (const piece of line.text.split(' ')) expect(measure(piece, line.font), `${piece} of ${where}`).toBeLessThanOrEqual(roomOf(width));
            }
          }
  });

  it('a short amount keeps its size, and before the button is laid out the line is set as it was', () => {
    for (const k of [1, 1.3]) {
      expect(moneyLine('$0.37', Math.floor(tileRoom(360, 3)), k, measure)).toEqual({ font: baseAt(k), rows: 2, text: 'about $0.37' });
      expect(moneyLine('TZS\u00A09,900.00', 0, k, measure)).toEqual({ font: baseAt(k), rows: 2, text: 'about TZS\u00A09,900.00' });
    }
    // Under the wider button of a row or a sheet nothing shrinks.
    expect(moneyLine(pouch(0.99 * 2500, 'TZS'), 104, 1.3, measure).font).toBe(baseAt(1.3));
  });

  it('an amount too long for the floor takes a third row and breaks at its own space, never in a figure', () => {
    const line = moneyLine('TZS\u00A0123,456,789.00', Math.floor(tileRoom(360, 3)), 1.3, measure);
    expect(line).toEqual({ font: MONEY_FONT_MIN, rows: 3, text: 'about TZS 123,456,789.00' });
  });
});

describe('the Moon Pack\'s card (5.4): on no screen, a row, the full card', () => {
  const card = (g: R.MergeGame, c: R.MergeConfig = sell, now = NOW) => moonPackCard(c, R.moonPackView(c, g), R.paidView(c, g, c.merge.products.moonPack, now));

  it('is on no screen while the game does not sell it or it has not started', () => {
    // The plain test content sells no Moon Pack.
    expect(R.moonPackView(base, mergeFixtures(base).minute10).on).toBe(false);
    expect(card(mergeFixtures(base).minute10, base).form).toBe('none');
    // Sold, but the 30th ticket is not filled yet: its sentences would not be true of this game.
    const early = mergeState(sell, { feats: { tickets: 29 } });
    expect(R.moonPackView(sell, early).started).toBe(false);
    expect(card(early)).toMatchObject({ form: 'none', buy: 'none', standing: false });
  });

  it('is a row with no button while it is not for sale, and the full card with its price from the minimum on', () => {
    const mp = sell.merge.shop.moonPack;
    for (const stones of [3, 212, mp.min - 1]) {
      const g = playing({ moonPack: { stones, bought: 1 } });
      expect(card(g), String(stones)).toMatchObject({ form: 'row', buy: 'none', held: stones, min: mp.min, cap: mp.cap, full: false, standing: false, cameWith: 0 });
      // No sheet would open: the row has no button.
      expect(R.paidRefusal(sell, g, P.moonPack, NOW)).toBe('moonPackBelowMin');
    }
    for (const stones of [mp.min, 412, mp.cap]) {
      const g = playing({ moonPack: { stones, bought: 1 } });
      expect(card(g), String(stones)).toMatchObject({ form: 'card', buy: 'button', held: stones, full: stones === mp.cap });
      expect(R.paidRefusal(sell, g, P.moonPack, NOW)).toBeNull();
      // What stands beside the price is what a purchase gives.
      const quoted = R.quotePaid(sell, g, P.moonPack, NOW, [], NOW);
      const bought = R.grantPaid(sell, quoted, { productId: P.moonPack, txId: `tx-${stones}`, purchasedMs: NOW, own: { atMs: NOW } });
      expect(bought.gems - g.gems).toBe(card(g).held);
    }
  });

  it('draws the rules\' picture, and says what the first one came with only while that is true', () => {
    const mp = sell.merge.shop.moonPack;
    expect([3, 212, 412, 600].map((stones) => card(playing({ moonPack: { stones, bought: 1 } })).step)).toEqual([0, 1, 2, 3]);
    const first = playing({ moonPack: { stones: 412, bought: 0 } });
    expect(card(first)).toMatchObject({ ticket: mp.ticket, gold: mp.gold, cameWith: mp.start });
    expect(S.moonPack.first(grouped(card(first).cameWith))).toBe('This first one came with 200 in it.');
    expect(card(playing({ moonPack: { stones: 412, bought: 1 } })).cameWith).toBe(0);
  });

  it('shows the waiting sentence instead of the button while a purchase waits, and the quiet line once it only stands', () => {
    const g = unanswered(playing({ moonPack: { stones: 412, bought: 0 } }), P.moonPack);
    expect(card(g)).toMatchObject({ form: 'card', buy: 'waiting', standing: false });
    // A day later the button works again; the earlier purchase still stands.
    expect(card(g, sell, NOW + 25 * HOUR)).toMatchObject({ form: 'card', buy: 'button', standing: true });
    // Three that stand: the rules refuse a fourth Buy, so the line does not speak of buying again.
    const three = unanswered(unanswered(g, P.moonPack, NOW + 25 * HOUR), P.moonPack, NOW + 50 * HOUR);
    expect(R.paidView(sell, three, P.moonPack, NOW + 75 * HOUR)).toMatchObject({ standing: 3, waiting: false, refusal: 'threeStand' });
    expect(card(three, sell, NOW + 75 * HOUR)).toMatchObject({ form: 'card', buy: 'button', standing: false });
    expect(standsQuietly(R.paidView(sell, three, P.moonPack, NOW + 75 * HOUR))).toBe(false);
    expect(standsQuietly(R.paidView(sell, g, P.moonPack, NOW + 25 * HOUR))).toBe(true);
    expect(standsQuietly(R.paidView(sell, g, P.moonPack, NOW))).toBe(false);
    // A row says it too: one bought twice, the first arrival emptied it, the second purchase still waits.
    const twice = unanswered(unanswered(playing({ moonPack: { stones: 412, bought: 0 } }), P.moonPack, NOW - 30 * HOUR), P.moonPack);
    const emptied = arrive(twice, P.moonPack, 'tx-a', NOW - 29 * HOUR);
    expect(card(emptied)).toMatchObject({ form: 'row', buy: 'waiting', held: 0 });
  });
});

describe('the Loyalty Card\'s line in Offers (5.6)', () => {
  it('shows nothing until the card has started, then its marks to the next reward', () => {
    // A game without rewards has no card (the test content's default).
    expect(cardLine(R.cardView(cfg, f.minute10)).show).toBe(false);
    expect(cardLine(R.cardView(sell, mergeState(sell, { feats: { tickets: 29 } }))).show).toBe(false);
    const v = R.cardView(sell, playing({ card: { marks: 244, claimedFree: 6 } }));
    expect(cardLine(v)).toMatchObject({ show: true, claim: false, text: '34/60', gives: '', stones: 0, sparks: 0 });
    expect(cardLine(v).text).toBe(S.card.chip(v.stepDone, v.stepSize));
  });

  it('says how many rewards wait, and its Claim gives exactly what the rules pay', () => {
    for (const d of [{ marks: 244 }, { marks: 408, claimedFree: 7 }, { marks: 408, claimedFree: 7, claimedMoon: 2, moon: true }, { marks: 1900 }, { marks: 1900, moon: true }, { marks: 10 }]) {
      const g = playing({ card: d });
      const v = R.cardView(sell, g);
      const line = cardLine(v);
      expect(line.claim, JSON.stringify(d)).toBe(true);
      expect(line.text).toBe(S.card.offerWait(v.waiting));
      const after = R.claimCard(sell, g);
      expect(after.gems - g.gems).toBe(line.stones);
      expect(after.merge.luckySparks - g.merge.luckySparks).toBe(line.sparks);
      expect(line.gives).toBe(S.card.amount(line.stones, grouped(line.stones), line.sparks));
      // Claimed: nothing waits, and the line is back to its marks (or says the card is full).
      const done = cardLine(R.cardView(sell, after));
      expect(done).toMatchObject({ claim: false, gives: '', stones: 0, sparks: 0 });
      expect(done.text).toBe(d.marks >= 1650 ? S.card.full : S.card.chip(R.cardView(sell, after).stepDone, R.cardView(sell, after).stepSize));
    }
    expect(cardLine(R.cardView(sell, playing({ card: { marks: 10 } }))).text).toBe('1 reward waits');
    expect(cardLine(R.cardView(sell, playing({ card: { marks: 244 } }))).text).toBe('6 rewards wait');
  });
});

describe('what arrived: a receipt says what its purchase gave (5.6)', () => {
  const unseen = (g: R.MergeGame) => R.paidUnseen(sell, g);

  it('a pack: its Moonstones', () => {
    const g0 = playing();
    const g1 = arrive(unanswered(g0, P.packs[5]), P.packs[5], 'tx-pack');
    expect(unseen(g1)).toHaveLength(1);
    expect(receiptBody(unseen(g1)[0])).toBe('+6,500 Moonstones.');
    expect(g1.gems - g0.gems).toBe(6500);
    expect(paidIcon(unseen(g1)[0].kind)).toBe('art:moonstone');
  });

  it('the Moon Pack: everything it held', () => {
    const g0 = playing({ moonPack: { stones: 412, bought: 0 } });
    const g1 = arrive(unanswered(g0, P.moonPack), P.moonPack, 'tx-moon');
    expect(receiptBody(unseen(g1)[0])).toBe('The Moon Pack: +412 Moonstones.');
    expect(g1.gems - g0.gems).toBe(412);
    expect(paidIcon(unseen(g1)[0].kind)).toMatch(/^art:moonpack-/);
  });

  it('the Moon Card on its card: what it made ready to claim, or nothing yet', () => {
    const g0 = playing({ card: { n: 3, marks: 408, claimedFree: 9 } });
    const before = R.cardView(sell, g0);
    const g1 = arrive(unanswered(g0, P.moonCard), P.moonCard, 'tx-card');
    // Nothing entered the purse: the Moon side of the rewards already reached can be claimed.
    expect(g1.gems).toBe(g0.gems);
    expect(receiptBody(unseen(g1)[0])).toBe(S.paid.arrivedMoonCard(3, S.card.amount(before.moonNowStones, grouped(before.moonNowStones), before.moonNowSparks)));
    expect(receiptBody(unseen(g1)[0])).toMatch(/^The Moon Card for card 3\. It made \d+ Moonstones and \d+ Lucky Sparks? ready to claim\.$/);
    const claimed = R.claimCard(sell, g1);
    expect([claimed.gems - g1.gems, claimed.merge.luckySparks - g1.merge.luckySparks]).toEqual([before.moonNowStones, before.moonNowSparks]);
    expect(paidIcon(unseen(g1)[0].kind)).toBe('art:mooncard');
    // Bought before the first reward: nothing is ready, and the receipt does not say "0".
    const early = arrive(unanswered(playing({ card: { n: 3, marks: 4 } }), P.moonCard), P.moonCard, 'tx-early');
    expect(receiptBody(unseen(early)[0])).toBe('The Moon Card for card 3. Its rewards come as you fill the card.');
  });

  it('the Moon Card for a card already left: its whole Moon side, paid at once', () => {
    const g0 = unanswered(playing({ card: { n: 3, marks: 1650 } }), P.moonCard);
    const moved = R.nextCard(sell, g0);
    expect(moved.merge.card.n).toBe(4);
    const g1 = arrive(moved, P.moonCard, 'tx-left');
    const all = R.cardView(sell, g0);
    expect(receiptBody(unseen(g1)[0])).toBe(`The Moon Card for card 3: +${S.card.amount(all.moonAllStones, grouped(all.moonAllStones), all.moonAllSparks)}.`);
    expect(receiptBody(unseen(g1)[0])).toBe('The Moon Card for card 3: +1,200 Moonstones and 15 Lucky Sparks.');
    expect([g1.gems - moved.gems, g1.merge.luckySparks - moved.merge.luckySparks]).toEqual([1200, 15]);
  });

  it('a second Moon Card for one card: kept for the next', () => {
    const twice = unanswered(unanswered(playing({ card: { n: 3, marks: 408 } }), P.moonCard, NOW - 30 * HOUR), P.moonCard);
    const g1 = arrive(arrive(twice, P.moonCard, 'tx-1', NOW - 29 * HOUR), P.moonCard, 'tx-2');
    expect(unseen(g1).map(receiptBody)[1]).toBe('A second Moon Card. It is kept for your next card.');
    expect(g1.merge.card).toMatchObject({ moon: true, banked: 1 });
  });

  it('an entry whose figures cannot be read says only that it was added', () => {
    const blank = { stones: 0, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 };
    for (const kind of ['pack', 'moonPack', 'moonCard'] as const) expect(receiptBody({ kind, ...blank })).toBe(S.paid.arrivedPlain);
    // Every body ends as a sentence: the plate's label goes on with "Tap to close."
    expect(S.paid.receiptLabel(receiptBody({ kind: 'pack', ...blank, stones: 80 }))).toBe('Your purchase arrived. +80 Moonstones. Tap to close.');
  });
});

describe('what a screen does with the answer of a Buy by quote (1.5, 5.5, 5.6)', () => {
  /**
   * A Buy of `product` whose own sheet is answered at once: the rules' quote and grant, and the answer
   * the store action hands the screen. `meanwhile`: what happens while the store's sheet is up.
   */
  const bought = (g0: R.MergeGame, product: string, txId: string, meanwhile: (g: R.MergeGame) => R.MergeGame = (g) => g): { g: R.MergeGame; r: BuyResult } => {
    const quoted = R.quotePaid(sell, g0, product, NOW, [], NOW);
    expect(quoted, `the rules quote ${product}`).not.toBe(g0);
    const g = R.grantPaid(sell, meanwhile(quoted), { productId: product, txId, purchasedMs: NOW + 1000, own: { atMs: NOW } });
    const entry = g.merge.paid!.ledger.find((e) => e.txId === txId)!;
    // The sheet's own grant is seen: no receipt comes for it unless a screen asks for one.
    expect([entry.seen, entry.late]).toEqual([true, false]);
    expect(R.paidUnseen(sell, g).filter((x) => x.txId === txId)).toHaveLength(0);
    return { g, r: { outcome: 'granted', gave: entry.gave, refusal: null, txId } };
  };
  const other = (outcome: BuyResult['outcome'], refusal: BuyResult['refusal'] = null): BuyResult => ({ outcome, gave: null, refusal, txId: null });
  /** A second Moon Card for one card: an earlier purchase that had no answer for a day is delivered while this Buy's sheet is up, so this one is kept. */
  const secondCard = (txId: string) =>
    bought(unanswered(playing({ card: { n: 3, marks: 408 } }), P.moonCard, NOW - 30 * HOUR), P.moonCard, txId, (g) => arrive(g, P.moonCard, `${txId}-earlier`, NOW - 29 * HOUR));

  it('a screen that still stands: what entered the purse flies and is named; sentences go to a notice plate', () => {
    const pack = bought(playing(), P.packs[5], 'tx-pack');
    expect(buyTold(pack.r, true)).toEqual({ kind: 'gave', stones: 6500, sparks: 0 });
    const moonPack = bought(playing({ moonPack: { stones: 412, bought: 0 } }), P.moonPack, 'tx-moon');
    expect(buyTold(moonPack.r, true)).toEqual({ kind: 'gave', stones: 412, sparks: 0 });
    // A Moon Card put on the current card gives nothing into the purse: the card's screen says its own.
    const card = bought(playing({ card: { n: 3, marks: 408, claimedFree: 9 } }), P.moonCard, 'tx-card');
    expect(buyTold(card.r, true)).toEqual({ kind: 'nothing' });
    // A second one for the same card is kept, and said so.
    const second = secondCard('tx-second');
    expect(second.r.gave?.banked).toBe(true);
    expect(second.g.merge.card).toMatchObject({ moon: true, banked: 1 });
    expect(buyTold(second.r, true)).toEqual({ kind: 'say', text: 'A second Moon Card. It is kept for your next card.', icon: 'art:mooncard' });
    // A grant whose figures the ledger does not hold says no more than that it arrived.
    expect(buyTold({ outcome: 'granted', gave: null, refusal: null, txId: null }, true)).toEqual({ kind: 'say', text: 'Your purchase arrived.' });
    expect(buyTold(other('refused', 'threeStand'), true)).toEqual({ kind: 'say', text: 'An earlier purchase of this is still waiting.' });
    expect(buyTold(other('refused'), true)).toEqual({ kind: 'nothing' });
    expect(buyTold(other('unsaved'), true)).toEqual({ kind: 'say', text: 'Could not save. Nothing was charged.' });
    for (const outcome of ['cancelled', 'pending', 'unconfirmed', 'failed'] as const) expect(buyTold(other(outcome), true), outcome).toEqual({ kind: 'nothing' });
  });

  it('a screen that has gone when the purchase is granted shows nothing and hands it to its receipt, which tells it once', () => {
    const cases: readonly { txId: string; made: { g: R.MergeGame; r: BuyResult }; says: string }[] = [
      { txId: 'tx-pack', made: bought(playing(), P.packs[5], 'tx-pack'), says: '+6,500 Moonstones.' },
      { txId: 'tx-moon', made: bought(playing({ moonPack: { stones: 412, bought: 0 } }), P.moonPack, 'tx-moon'), says: 'The Moon Pack: +412 Moonstones.' },
      { txId: 'tx-early', made: bought(playing({ card: { n: 3, marks: 4 } }), P.moonCard, 'tx-early'), says: 'The Moon Card for card 3. Its rewards come as you fill the card.' },
      { txId: 'tx-second', made: secondCard('tx-second'), says: 'A second Moon Card. It is kept for your next card.' },
    ];
    for (const { txId, made, says } of cases) {
      const { g, r } = made;
      // No toast, no flight, no sentence: only the receipt's turn, by the Buy's own transaction id.
      expect(buyTold(r, false), txId).toEqual({ kind: 'later', txId });
      // What `tellPaidLater` does with that id (the rules' `markPaidUntold`): the receipt holds this purchase, as its sheet gave it.
      const untold = R.markPaidUntold(sell, g, txId, false);
      const receipts = R.paidUnseen(sell, untold).filter((x) => x.txId === txId);
      expect(receipts, txId).toHaveLength(1);
      expect(receiptBody(receipts[0]), txId).toBe(says);
      // The Buy has logged it: closing the receipt is not what logs it (`late` stays false).
      expect(untold.merge.paid!.ledger.find((e) => e.txId === txId)!.late).toBe(false);
      // Closed, it does not come back.
      expect(R.paidUnseen(sell, R.markPaidSeen(sell, untold, txId)).filter((x) => x.txId === txId)).toHaveLength(0);
    }
    // The receipt of a Moon Card says what it made ready, and nothing has been claimed for the player.
    const before = playing({ card: { n: 3, marks: 408, claimedFree: 9 } });
    const view = R.cardView(sell, before);
    const { g, r } = bought(before, P.moonCard, 'tx-gone');
    expect(moonBought(r, false)).toBe('nothing');
    expect(g.gems).toBe(before.gems);
    expect([g.merge.card.claimedFree, g.merge.card.claimedMoon]).toEqual([9, 0]);
    expect(receiptBody(R.paidUnseen(sell, R.markPaidUntold(sell, g, 'tx-gone', false))[0])).toBe(S.paid.arrivedMoonCard(3, S.card.amount(view.moonNowStones, grouped(view.moonNowStones), view.moonNowSparks)));
  });

  it('a screen that has gone says nothing of any other outcome', () => {
    expect(buyTold(other('refused', 'threeStand'), false)).toEqual({ kind: 'nothing' });
    expect(buyTold(other('refused', 'waiting'), false)).toEqual({ kind: 'nothing' });
    for (const outcome of ['unsaved', 'cancelled', 'pending', 'unconfirmed', 'failed'] as const) expect(buyTold(other(outcome), false), outcome).toEqual({ kind: 'nothing' });
  });

  it('the card\'s screen, the moment its Moon Card is bought: it claims what was made ready, only while it still stands', () => {
    // Rewards reached: what the sentence beside the price called "now" is claimed at once.
    const ready = bought(playing({ card: { n: 3, marks: 408, claimedFree: 9 } }), P.moonCard, 'tx-ready');
    expect(ready.r.gave!.readyStones).toBeGreaterThan(0);
    expect(moonBought(ready.r, true)).toBe('claim');
    expect(moonBought(ready.r, false)).toBe('nothing');
    // Bought before the first reward: nothing is ready, one line names the Moon Card.
    const early = bought(playing({ card: { n: 3, marks: 4 } }), P.moonCard, 'tx-early');
    expect([early.r.gave!.readyStones, early.r.gave!.readySparks]).toEqual([0, 0]);
    expect(moonBought(early.r, true)).toBe('say');
    expect(moonBought(early.r, false)).toBe('nothing');
    // Kept for a next card: the Buy's own telling has said it.
    const second = secondCard('tx-kept');
    expect(second.r.gave?.banked).toBe(true);
    expect(moonBought(second.r, true)).toBe('nothing');
    // No grant, no claim.
    for (const outcome of ['refused', 'unsaved', 'cancelled', 'pending', 'unconfirmed', 'failed'] as const) {
      expect(moonBought(other(outcome), true), outcome).toBe('nothing');
      expect(moonBought(other(outcome), false), outcome).toBe('nothing');
    }
    expect(moonBought({ outcome: 'granted', gave: null, refusal: null, txId: null }, true)).toBe('nothing');
  });
});

describe('"Purchases on this phone": the list (5.6)', () => {
  it('prints the store\'s date in the list\'s own words, and nothing without one', () => {
    expect(purchaseDate(Date.UTC(2026, 11, 2, 12))).toBe('2 Dec 2026');
    expect(purchaseDate(Date.UTC(2027, 0, 31, 12))).toBe('31 Jan 2027');
    for (const none of [null, 0, -5, Number.NaN]) expect(purchaseDate(none)).toBe('');
  });

  it('nothing bought: no rows', () => {
    expect(purchaseRows(sell, R.paidList(sell, playing()))).toEqual([]);
    expect(purchaseRows(cfg, R.paidList(cfg, f.fresh))).toEqual([]);
  });

  it('what still waits or has not arrived stands on top, then every granted purchase, newest first, with what it gave', () => {
    const day = 24 * HOUR;
    const title = (id: string) => sell.monetization.iap.products.find((p) => p.id === id)!.title;
    // A Jar answered at once five days ago; a Moon Pack that arrived late three days ago; a Moon Card bought on card 3
    // two days ago; a Cartful that waited four days and has not arrived; a Handful waiting since an hour.
    let g = playing({ card: { n: 3, marks: 408, claimedFree: 9 }, moonPack: { stones: 412, bought: 0 } });
    const jarAt = NOW - 5 * day;
    g = R.grantPaid(sell, R.quotePaid(sell, g, P.packs[2], jarAt, [], jarAt), { productId: P.packs[2], txId: 'tx-jar', purchasedMs: jarAt + 5_000, own: { atMs: jarAt } });
    g = arrive(unanswered(g, P.moonPack, NOW - 3 * day - HOUR), P.moonPack, 'tx-moon', NOW - 3 * day);
    const ready = R.cardView(sell, g);
    g = R.grantPaid(sell, R.quotePaid(sell, g, P.moonCard, NOW - 2 * day, [], NOW - 2 * day), { productId: P.moonCard, txId: 'tx-card', purchasedMs: null, own: { atMs: NOW - 2 * day } });
    g = R.afterListingPaid(sell, unanswered(g, P.packs[4], NOW - 4 * day), { txs: [], fresh: true, requestMs: NOW }, NOW);
    g = unanswered(g, P.packs[0], NOW - HOUR);
    const rows = purchaseRows(sell, R.paidList(sell, g));
    expect(rows.map((r) => [r.state, r.title])).toEqual([
      ['waiting', title(P.packs[0])],
      ['lapsed', title(P.packs[4])],
      ['done', title(P.moonCard)],
      ['done', title(P.moonPack)],
      ['done', title(P.packs[2])],
    ]);
    // The Moon Card put nothing into the purse: it made the Moon side of the rewards already reached claimable.
    expect(ready.moonNowStones).toBeGreaterThan(0);
    expect(rows.map((r) => r.what)).toEqual([S.paid.listWaiting, S.paid.listLapsed, `Made ${S.card.amount(ready.moonNowStones, grouped(ready.moonNowStones), ready.moonNowSparks)} ready to claim`, 'Gave 412 Moonstones', 'Gave 480 Moonstones']);
    // A Moon Card says which card it was for; the others say nothing more.
    expect(rows.map((r) => r.note)).toEqual(['', '', 'For card 3', '', '']);
    // The store's date; none printed where the store gave none (the Moon Card's transaction here).
    expect(rows.map((r) => r.date)).toEqual([purchaseDate(NOW - HOUR), purchaseDate(NOW - 4 * day), '', purchaseDate(NOW - 3 * day), purchaseDate(jarAt + 5_000)]);
    expect(rows.map((r) => r.icon)).toEqual(['art:moonstone', 'art:moonstone', 'art:mooncard', 'art:moonpack-2', 'art:moonstone']);
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length);
  });

  it('a Moon Card paid at once says its whole side; one kept says so; a product no longer listed keeps its id as its name', () => {
    const left = arrive(R.nextCard(sell, unanswered(playing({ card: { n: 3, marks: 1650 } }), P.moonCard)), P.moonCard, 'tx-left');
    expect(purchaseRows(sell, R.paidList(sell, left))[0]).toMatchObject({ what: 'Gave 1,200 Moonstones and 15 Lucky Sparks', note: 'For card 3', state: 'done' });
    const twice = unanswered(unanswered(playing({ card: { n: 3, marks: 408 } }), P.moonCard, NOW - 30 * HOUR), P.moonCard);
    const kept = arrive(arrive(twice, P.moonCard, 'tx-1', NOW - 29 * HOUR), P.moonCard, 'tx-2');
    expect(purchaseRows(sell, R.paidList(sell, kept))[0]).toMatchObject({ what: S.paid.listKept, note: '', state: 'done' });
    // Bought before the first reward: it gave nothing at once, and the row does not invent an amount.
    const early = arrive(unanswered(playing({ card: { n: 2, marks: 4 } }), P.moonCard), P.moonCard, 'tx-early');
    expect(purchaseRows(sell, R.paidList(sell, early))[0]).toMatchObject({ what: '', note: 'For card 2' });
    // A purchase that waits is drawn as what it is a purchase of.
    const packWaits = unanswered(playing({ moonPack: { stones: 412, bought: 0 } }), P.moonPack);
    expect(purchaseRows(sell, R.paidList(sell, packWaits))[0]).toMatchObject({ state: 'waiting', icon: 'art:moonpack-2', title: sell.monetization.iap.products.find((x) => x.id === P.moonPack)!.title, what: S.paid.listWaiting, note: '' });
    const cardWaits = unanswered(playing({ card: { n: 2, marks: 40 } }), P.moonCard);
    expect(purchaseRows(sell, R.paidList(sell, cardWaits))[0]).toMatchObject({ state: 'waiting', icon: 'art:mooncard', what: S.paid.listWaiting });
    const pack = arrive(unanswered(playing(), P.packs[1]), P.packs[1], 'tx-bowl');
    const unlisted: R.MergeConfig = { ...sell, monetization: { ...sell.monetization, iap: { ...sell.monetization.iap, products: sell.monetization.iap.products.filter((p) => p.id !== P.packs[1]) } } };
    expect(purchaseRows(unlisted, R.paidList(unlisted, pack))[0]).toMatchObject({ title: P.packs[1], what: 'Gave 260 Moonstones' });
  });
});

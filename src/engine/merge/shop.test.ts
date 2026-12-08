/**
 * Moonstones and what they buy (docs/design/market-monetization.md; src/engine/merge/shop.ts,
 * perks.ts, and the ad rewards of actions.ts): every rule with its refusals.
 * - Moonstones are whole, never negative, move only through `commitStones`, and a new game's first
 *   few are given once (a reload or an unreadable save never gives them again);
 * - a coin pouch pays exactly what its card shows (`pouchCoins`), booked as the sixth coin source;
 * - Lucky Sparks; an ad's reward for Moonstones (never for nothing, the cooldown untouched);
 * - the two new rewarded ads (free Moonstones on the play clock; the bag's coins once more);
 * - the daily gift's table: streaks, gaps, the cycle, the clock moved back and forward, doubling;
 * - ownership through the Night Owl Bundle, the Master's Seal on every price (never lower), the
 *   Opening Night Pack's Lucky Sparks, the starter offer's state, the ad-skip hint;
 * - a save from before all this loads, and a season close keeps and clears what it must;
 * - since docs/design/market-round2.md: the consumables are of the kind `quoted` and named by the
 *   merge block (the product lint of sections 1.3, 2 and 6), and a price in Moonstones says what it
 *   is in money (`stonesInMoney`, 5.8). The Loyalty Card and the Moon Pack: card.test.ts,
 *   moonPack.test.ts; their saves: repairKept.test.ts;
 * - every lint of that document's list (section 6, "The lints, as a list"), one by one: clean on
 *   the shipped numbers and refused once (section 7: this file holds them all).
 * Every rule is the real one, on the frozen test content (its `shop` block is the schema's defaults).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MERGE_STARTING_CONTENT } from '../../config/merge.content';
import { MergeSchema, lintMerge, lintMergeProducts, listedPrice } from '../../config/schema.merge';
import * as E from '../economy';
import { FIXTURE_NOW, MERGE_TEST_CONTENT, MERGE_TEST_PRODUCTS, MERGE_TEST_ROUND2, baseGameState, fixtureProblems, freshState, mergeFixtures, mergeSellingConfig, mergeState, mergeTestConfig } from '../fixtures/merge';
import * as R from '../merge';
import * as M from '../meta';
import { mergeEngineMode } from '../mergeMode';
import { installEngineMode } from '../mode';
import type { GameState } from '../types';

const cfg = mergeTestConfig();
const shop = cfg.merge.shop;
const P = cfg.merge.products;
const DAY = R.DAY_MS;
/** Noon UTC of a day, n days after the fixtures' epoch. */
const noon = (n: number) => FIXTURE_NOW + n * DAY;
/** A state holding `n` Moonstones as if a pack had been bought (the shared store's grant: not in the mode's ledger). */
const rich = (g: R.MergeGame, n = 1000): R.MergeGame => ({ ...g, gems: n });
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const withProducts = (g: R.MergeGame, ids: string[]): R.MergeGame => ({ ...g, entitlements: { ...g.entitlements, products: ids }, merge: { ...g.merge, perks: R.perksFor(cfg, ids) } });
/** The test config selling the review's products (the frozen shared fixture sells another game's): the offers ask whether a thing is on sale. */
const selling: R.MergeConfig = {
  ...cfg,
  monetization: {
    ...cfg.monetization,
    iap: {
      ...cfg.monetization.iap,
      products: [
        { id: P.quietEvening, kind: 'skipAds', title: 'Quiet Evening', value: 1, fallbackPrice: '$4.99', highlight: false },
        { id: P.welcome, kind: 'starterPack', title: 'Opening Night Pack', value: 1, fallbackPrice: '$1.99', highlight: false, contents: [{ type: 'gems', amount: 250 }] },
        { id: P.bundle, kind: 'unlock', title: 'Night Owl Bundle', value: 1, fallbackPrice: '$12.99', highlight: false },
      ],
    },
  },
};

describe('Moonstones: the shared gems, moved only through commitStones', () => {
  it('a new game starts with shop.startStones, booked once as "start"', () => {
    const g = freshState(cfg);
    expect(shop.startStones).toBe(10);
    expect(g.gems).toBe(10);
    expect(R.stonesOf(g)).toBe(10);
    expect(g.merge.mstats.stones).toEqual({ start: 10, daily: 0, lantern: 0, season: 0, ad: 0, pack: 0, moonPack: 0, card: 0, moon: 0, spend: 0 });
    expect(g.merge.daily).toEqual({ day: 0, streak: 0 });
    expect(g.merge.perks).toEqual({ pay: 1 });
    expect(g.merge.welcomeShown).toBe(false);
    expect(g.merge.gift.bonus).toBe(0);
    expect(fixtureProblems(cfg, g)).toEqual([]);
    // The engine mode's create is the same function.
    expect((mergeEngineMode.create(cfg, baseGameState(FIXTURE_NOW)) as R.MergeGame).gems).toBe(10);
  });

  it('commitStones: whole numbers, a spend the holding cannot cover is refused, zero and non-numbers change nothing', () => {
    const g = freshState(cfg);
    expect(R.commitStones(g, 0, 'ad')).toBe(g);
    expect(R.commitStones(g, NaN, 'ad')).toBe(g);
    expect(R.commitStones(g, Infinity, 'ad')).toBe(g);
    expect(R.commitStones(g, -11, 'spend')).toBe(g);
    const spent = R.commitStones(g, -10, 'spend');
    expect(spent.gems).toBe(0);
    expect(spent.merge.mstats.stones.spend).toBe(-10);
    expect(R.commitStones(spent, -1, 'spend')).toBe(spent);
    const given = R.commitStones(g, 7.9, 'daily');
    expect(given.gems).toBe(17);
    expect(given.merge.mstats.stones.daily).toBe(7);
    // giveStones is commitStones with the event; nothing for nothing.
    const ev: R.MergeEvent[] = [];
    expect(R.giveStones(g, 0, 'ad', ev)).toBe(g);
    expect(R.giveStones(g, 3, 'ad', ev).gems).toBe(13);
    expect(ev).toEqual([{ type: 'stones', amount: 3, from: 'ad' }]);
    // stonesOf never reads a broken number as Moonstones.
    expect(R.stonesOf({ gems: -4 })).toBe(0);
    expect(R.stonesOf({ gems: NaN })).toBe(0);
    expect(R.stonesOf({ gems: 12.7 })).toBe(12);
  });

  it('each lantern lit gives shop.lanternStones at the moment it is lit, and never again', () => {
    const g = freshState(cfg);
    const ev: R.MergeEvent[] = [];
    const lit = R.checkLanterns(cfg, { ...g, merge: { ...g.merge, feats: { ...g.merge.feats, tickets: 25 } } }, 0, ev);
    expect(lit.merge.lanterns).toEqual([1, 2]);
    expect(lit.gems).toBe(g.gems + 2 * shop.lanternStones);
    expect(lit.merge.mstats.stones.lantern).toBe(2 * shop.lanternStones);
    expect(ev.filter((e) => e.type === 'stones')).toEqual([{ type: 'stones', amount: 5, from: 'lantern' }, { type: 'stones', amount: 5, from: 'lantern' }]);
    expect(R.checkLanterns(cfg, lit, 0)).toBe(lit);
    // Lanterns already lit are never paid for again: only the ones a check lights now.
    const near = mergeFixtures(cfg).festivalNear;
    expect(near.merge.lanterns.length).toBeGreaterThan(3);
    const settled = R.checkLanterns(cfg, near, 0);
    const now = settled.merge.lanterns.length - near.merge.lanterns.length;
    expect(settled.merge.mstats.stones.lantern).toBe(now * shop.lanternStones);
    expect(settled.gems).toBe(near.gems + now * shop.lanternStones);
    expect(R.checkLanterns(cfg, settled, 0)).toBe(settled);
  });

  it('a season closed gives shop.seasonStones; Moonstones, the daily streak, the perks and the offer mark stay; gift.bonus is cleared', () => {
    const near = mergeFixtures(cfg).festivalNear;
    const before: R.MergeGame = {
      ...withProducts(near, [P.seal]),
      gems: 77,
      merge: { ...withProducts(near, [P.seal]).merge, festival: { lines: near.merge.festival.lines.map((l) => ({ ...l, filled: true })), filledAt: 9000 }, daily: { day: 20000, streak: 4 }, welcomeShown: true, gift: { ...near.merge.gift, bonus: 500 } },
    };
    const ev: R.MergeEvent[] = [];
    const after = R.closeSeason(cfg, before, 0, ev);
    expect(after.merge.season).toBe(1);
    const lit = after.merge.lanterns.length - before.merge.lanterns.length;
    expect(after.gems).toBe(77 + shop.seasonStones + lit * shop.lanternStones);
    expect(ev).toContainEqual({ type: 'stones', amount: shop.seasonStones, from: 'season' });
    expect(after.merge.daily).toEqual({ day: 20000, streak: 4 });
    expect(after.merge.perks).toEqual({ pay: shop.sealPay });
    expect(after.merge.welcomeShown).toBe(true);
    expect(after.merge.gift.bonus).toBe(0);
    expect(R.canWatchAd(cfg, after, 'giftDouble')).toBe(false);
    expect(fixtureProblems(cfg, after, { afterPlay: true })).toEqual([]);
  });
});

describe('coin pouches: Moonstones for coins, shown = paid', () => {
  it('pays roundCoins(pace × U) under the source "pouch", on every fixture', () => {
    expect(shop.pouches.map((p) => p.stones)).toEqual([30, 100, 320]);
    for (const [name, g0] of Object.entries(mergeFixtures(cfg))) {
      const g = rich(g0);
      const U = R.paceUnit(cfg, g);
      shop.pouches.forEach((p, i) => {
        const shown = R.pouchCoins(cfg, g, i);
        expect(shown, `${name} pouch ${i}`).toBe(R.roundCoins(cfg, p.pace * U));
        expect(shown).toBeGreaterThan(0);
        const ev: R.MergeEvent[] = [];
        const x = R.buyPouch(cfg, g, i, ev);
        expect(x.cash, `${name} pouch ${i}: paid`).toBe(g.cash + shown);
        expect(x.gems).toBe(g.gems - p.stones);
        expect(x.merge.mstats.coins.pouch).toBe(shown);
        expect(x.merge.mstats.stones.spend).toBe(g.merge.mstats.stones.spend - p.stones);
        expect(x.lifetimeEarnings).toBe(g.lifetimeEarnings + shown);
        expect(ev).toEqual([{ type: 'pouch', index: i, coins: shown }]);
        // Nothing else moved: the board, the tickets, the clocks.
        expect({ ...x.merge, mstats: g.merge.mstats }).toEqual(g.merge);
      });
      // A larger pouch pays more coins a Moonstone.
      const rate = shop.pouches.map((p, i) => R.pouchCoins(cfg, g, i) / p.stones);
      for (let i = 1; i < rate.length; i++) expect(rate[i], `${name}`).toBeGreaterThanOrEqual(rate[i - 1] * 0.99);
    }
  });

  it('is refused (the same object) without the Moonstones or for an index the content has not', () => {
    const g = mergeFixtures(cfg).minute10;
    expect(g.gems).toBe(10);
    expect(R.buyPouch(cfg, g, 0)).toBe(g);
    const r = rich(g, 99);
    expect(R.buyPouch(cfg, r, 1)).toBe(r);
    expect(R.buyPouch(cfg, r, 0)).not.toBe(r);
    for (const bad of [-1, 3, 1.5, NaN, Infinity]) {
      expect(R.pouchCoins(cfg, r, bad), `index ${bad}`).toBe(0);
      expect(R.buyPouch(cfg, rich(g), bad), `index ${bad}`).toEqual(rich(g));
    }
    const ev: R.MergeEvent[] = [];
    expect(R.buyPouch(cfg, g, 0, ev)).toBe(g);
    expect(ev).toEqual([]);
  });

  it('the price follows the state it is bought in: a stall level raises U and with it the pouch, never lowers it', () => {
    const g = rich(mergeFixtures(cfg).minute10);
    const before = R.pouchCoins(cfg, g, 0);
    const levelled = R.levelStall(cfg, { ...g, cash: 1e9 }, 2);
    expect(levelled).not.toBe(g);
    expect(R.pouchCoins(cfg, levelled, 0)).toBeGreaterThan(before);
    expect(R.buyPouch(cfg, levelled, 0).cash).toBe(levelled.cash + R.pouchCoins(cfg, levelled, 0));
  });

  it('the content lint refuses a larger pouch that is the worse buy', () => {
    const parsed = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_TEST_CONTENT)));
    expect(lintMerge(parsed)).toEqual([]);
    const worse = { ...parsed, shop: { ...parsed.shop, pouches: [{ stones: 30, pace: 60 }, { stones: 100, pace: 150 }] } };
    expect(lintMerge(worse).join('\n')).toMatch(/pays fewer coins a Moonstone/);
    const cheaper = { ...parsed, shop: { ...parsed.shop, pouches: [{ stones: 30, pace: 60 }, { stones: 20, pace: 240 }] } };
    expect(lintMerge(cheaper).join('\n')).toMatch(/not more than the pouch before it/);
    const same = { ...parsed, products: { ...parsed.products, bundle: parsed.products.seal } };
    expect(lintMerge(same).join('\n')).toMatch(/the product ids the rules read must differ/);
  });
});

describe('Lucky Sparks for Moonstones', () => {
  it('adds the Sparks and takes the Moonstones; refused without them or for a bad index', () => {
    const g = rich(mergeFixtures(cfg).minute3, 100);
    expect(shop.sparks).toEqual([{ stones: 15, sparks: 1 }, { stones: 60, sparks: 5 }]);
    const ev: R.MergeEvent[] = [];
    const one = R.buySparks(cfg, g, 0, ev);
    expect(one.merge.luckySparks).toBe(g.merge.luckySparks + 1);
    expect(one.gems).toBe(85);
    expect(one.cash).toBe(g.cash);
    const five = R.buySparks(cfg, one, 1, ev);
    expect(five.merge.luckySparks).toBe(g.merge.luckySparks + 6);
    expect(five.gems).toBe(25);
    expect(ev).toEqual([{ type: 'sparksBought', sparks: 1 }, { type: 'sparksBought', sparks: 5 }]);
    expect(R.buySparks(cfg, five, 1)).toBe(five);
    expect(R.buySparks(cfg, five, 2)).toBe(five);
    expect(R.buySparks(cfg, five, -1)).toBe(five);
    // A bought Spark is the same Spark: spent first on the next merge, one more tier.
    const s = mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 1, best: 5 }], goods: [[14, 0, 2], [15, 0, 2]], counters: [[[0, 5]], null], stones: 15 });
    const drop = R.dropAt(cfg, R.buySparks(cfg, s, 0), 14, { kind: 'cell', cell: 15 });
    expect(drop.result).toMatchObject({ kind: 'merge', spark: true, made: { c: 0, k: 4 } });
    expect(drop.game.merge.luckySparks).toBe(0);
  });
});

describe("an ad's reward at once for Moonstones", () => {
  const base = () => mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 3, best: 6 }, { c: 1, gear: 1, best: 4 }], goods: [[14, 0, 1]], counters: [[[0, 4], [1, 3], [0, 2]], [[1, 2]]], stones: 50 });

  it('costs shop.adStones for the three kinds and is not sold for the other two', () => {
    expect(R.adStonesCost(cfg, 'fillLine')).toBe(4);
    expect(R.adStonesCost(cfg, 'gearRush')).toBe(6);
    expect(R.adStonesCost(cfg, 'callDragon')).toBe(10);
    expect(R.adStonesCost(cfg, 'stones')).toBeNull();
    expect(R.adStonesCost(cfg, 'giftDouble')).toBeNull();
    const g = base();
    expect(R.takeAdWithStones(cfg, g, 'stones')).toBe(g);
    expect(R.takeAdWithStones(cfg, g, 'giftDouble')).toBe(g);
  });

  it('"Fill one line": the cheapest unfilled line, never the last; the cooldown and the count of videos untouched', () => {
    const g = base();
    const cooling: R.MergeGame = { ...g, merge: { ...g.merge, ads: { ...g.merge.ads, fillLine: 5000 } } };
    // The video is cooling down; the Moonstone path is open all the same.
    expect(R.canWatchAd(cfg, cooling, 'fillLine', 0)).toBe(false);
    expect(R.canTakeAd(cfg, cooling, 'fillLine', 0)).toBe(true);
    const ev: R.MergeEvent[] = [];
    const x = R.takeAdWithStones(cfg, cooling, 'fillLine', 0, ev);
    expect(x.merge.counters[0].ticket!.lines.map((l) => l.filled)).toEqual([false, false, true]);
    expect(x.gems).toBe(46);
    expect(x.merge.ads).toEqual(cooling.merge.ads);
    expect(x.merge.mstats.adsWatched).toBe(0);
    expect(ev).toEqual([{ type: 'lineFill', counter: 0, line: 2 }, { type: 'adForStones', kind: 'fillLine' }]);
    // Again: the next cheapest; then one line is left, which is the player's to bring.
    const y = R.takeAdWithStones(cfg, x, 'fillLine', 0);
    expect(y.merge.counters[0].ticket!.lines.filter((l) => !l.filled)).toHaveLength(1);
    expect(R.canTakeAd(cfg, y, 'fillLine', 0)).toBe(false);
    expect(R.takeAdWithStones(cfg, y, 'fillLine', 0)).toBe(y);
    expect(R.takeAdWithStones(cfg, y, 'fillLine', 1)).toBe(y);
    expect(y.gems).toBe(42);
  });

  it('"Gear rush": the goods now, and nothing paid when the board has no free cell', () => {
    const g = base();
    const ev: R.MergeEvent[] = [];
    const x = R.takeAdWithStones(cfg, g, 'gearRush', undefined, ev);
    expect(ev.filter((e) => e.type === 'drop').length).toBe(2 * cfg.merge.ads.gearRushGoods);
    expect(ev.at(-1)).toEqual({ type: 'adForStones', kind: 'gearRush' });
    expect(x.gems).toBe(44);
    expect(x.merge.ads.gearRush).toBe(g.merge.ads.gearRush);
    const full: R.MergeGame = { ...g, merge: { ...g.merge, board: g.merge.board.map((c) => (c === null ? { c: 0, k: 1 } : c)) } };
    expect(R.freeCells(full.merge)).toHaveLength(0);
    expect(R.canTakeAd(cfg, full, 'gearRush')).toBe(false);
    expect(R.takeAdWithStones(cfg, full, 'gearRush')).toBe(full);
  });

  it('"Call the dragon": seated now; with a Parade out it is banked once (M52), never paid for nothing', () => {
    const g = base();
    const ev: R.MergeEvent[] = [];
    // No empty counter: due from this moment (M46).
    const due = R.takeAdWithStones(cfg, g, 'callDragon', undefined, ev);
    expect(due.gems).toBe(40);
    expect(R.paradeDue(due.merge, 100)).toBe(true);
    expect(due.merge.ads.callDragon).toBe(g.merge.ads.callDragon);
    expect(ev).toEqual([{ type: 'adForStones', kind: 'callDragon' }]);
    // A Parade is due now: the next one is banked, once.
    expect(R.canTakeAd(cfg, due, 'callDragon')).toBe(true);
    const banked = R.takeAdWithStones(cfg, due, 'callDragon');
    expect(banked.merge.paradeBanked).toBe(1);
    expect(banked.gems).toBe(30);
    expect(R.canTakeAd(cfg, banked, 'callDragon')).toBe(false);
    expect(R.takeAdWithStones(cfg, banked, 'callDragon')).toBe(banked);
    // With an empty counter it is seated at once, the paper dragon's gold ticket in hand.
    const free = mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 3, best: 6 }, { c: 1, gear: 1, best: 4 }], goods: [[14, 0, 1]], counters: [[[0, 4]], null], stones: 50 });
    const seated = R.takeAdWithStones(cfg, free, 'callDragon');
    expect(seated.merge.counters[1].ticket?.gold).toBe(true);
    // While the opening script holds the counters: refused, nothing paid.
    const script = rich(freshState(cfg), 50);
    expect(script.merge.script).toBe('fox');
    expect(R.canTakeAd(cfg, script, 'callDragon')).toBe(false);
    expect(R.takeAdWithStones(cfg, script, 'callDragon')).toBe(script);
  });

  it('is refused without the Moonstones, whatever the reward', () => {
    const g = { ...base(), gems: 3 };
    for (const kind of ['fillLine', 'gearRush', 'callDragon'] as const) expect(R.takeAdWithStones(cfg, g, kind, kind === 'fillLine' ? 0 : undefined), kind).toBe(g);
  });
});

describe('the two new rewarded ads', () => {
  it('"free Moonstones": shop.freeStones a video, then ads.stonesCooldown of play (M10)', () => {
    const g = mergeFixtures(cfg).minute3;
    expect(R.canWatchAd(cfg, g, 'stones')).toBe(true);
    const ev: R.MergeEvent[] = [];
    const x = R.grantAd(cfg, g, 'stones', undefined, ev);
    expect(x.gems).toBe(g.gems + shop.freeStones);
    expect(x.merge.mstats.stones.ad).toBe(shop.freeStones);
    expect(x.merge.ads.stones).toBe(180 + cfg.merge.ads.stonesCooldown);
    expect(x.merge.mstats.adsWatched).toBe(1);
    expect(ev).toEqual([{ type: 'stones', amount: shop.freeStones, from: 'ad' }, { type: 'adGranted', kind: 'stones' }]);
    expect(R.canWatchAd(cfg, x, 'stones')).toBe(false);
    expect(R.grantAd(cfg, x, 'stones')).toBe(x);
    // The cooldown runs on the play clock: ticks bring it back, the wall clock does nothing.
    const later = R.advanceMerge(cfg, x, cfg.merge.ads.stonesCooldown, 0);
    expect(R.canWatchAd(cfg, later, 'stones')).toBe(true);
    // A game whose content gives none never offers the ad.
    const none = mergeTestConfig({ shop: { freeStones: 0 } } as never);
    expect(R.canWatchAd(none, freshState(none), 'stones')).toBe(false);
    expect(R.grantAd(none, freshState(none), 'stones')).toEqual(freshState(none));
  });

  it('"the bag\'s coins once more": only for coins a box just paid, once, and never for nothing', () => {
    const g0 = mergeFixtures(cfg).minute10;
    const coinsBox: R.GiftBox = { coins: 90, slots: [{ kind: 'coins' }, { kind: 'coins' }, { kind: 'spark' }] };
    const dryBox: R.GiftBox = { coins: 90, slots: [{ kind: 'spark' }, { kind: 'good', good: { c: 0, k: 3 } }, { kind: 'spark' }] };
    const g: R.MergeGame = { ...g0, merge: { ...g0.merge, gift: { ...g0.merge.gift, boxes: [coinsBox, dryBox, coinsBox] } } };
    // Nothing opened yet: nothing to double.
    expect(R.canWatchAd(cfg, g, 'giftDouble')).toBe(false);
    expect(R.grantAd(cfg, g, 'giftDouble')).toBe(g);
    const opened = R.openGiftBox(cfg, g);
    expect(opened.merge.gift.bonus).toBe(180);
    expect(opened.cash).toBe(g.cash + 180);
    expect(R.canWatchAd(cfg, opened, 'giftDouble')).toBe(true);
    const ev: R.MergeEvent[] = [];
    const doubled = R.grantAd(cfg, opened, 'giftDouble', undefined, ev);
    expect(doubled.cash).toBe(opened.cash + 180);
    expect(doubled.merge.mstats.coins.gift).toBe(g.merge.mstats.coins.gift + 360);
    expect(doubled.merge.gift.bonus).toBe(0);
    expect(ev).toEqual([{ type: 'adGranted', kind: 'giftDouble' }]);
    expect(R.grantAd(cfg, doubled, 'giftDouble')).toBe(doubled);
    // It is not sold for Moonstones.
    expect(R.takeAdWithStones(cfg, rich(opened), 'giftDouble')).toEqual(rich(opened));
    // A box with no coin slot leaves nothing to double (and replaces what the box before left).
    const dry = R.openGiftBox(cfg, opened);
    expect(dry.merge.gift.bonus).toBe(0);
    expect(R.canWatchAd(cfg, dry, 'giftDouble')).toBe(false);
    // The next box with coins stands in its place.
    expect(R.openGiftBox(cfg, dry).merge.gift.bonus).toBe(180);
  });

  it('every video counts toward the ad-skip hint; a reward taken for Moonstones does not', () => {
    let g = rich(mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 3, best: 6 }], goods: [[14, 0, 1]], counters: [[[0, 4], [0, 3], [0, 2]], null] }), 100);
    expect(shop.adSkipHintAfter).toBe(3);
    expect(R.adSkipHint(selling, g)).toBe(false);
    g = R.takeAdWithStones(cfg, g, 'gearRush');
    g = R.takeAdWithStones(cfg, g, 'fillLine', 0);
    expect(g.merge.mstats.adsWatched).toBe(0);
    g = R.grantAd(cfg, g, 'gearRush');
    g = R.grantAd(cfg, g, 'stones');
    expect(R.adSkipHint(selling, g)).toBe(false);
    g = R.grantAd(cfg, g, 'callDragon');
    expect(g.merge.mstats.adsWatched).toBe(3);
    expect(R.adSkipHint(selling, g)).toBe(true);
    // With the ad skip owned (Quiet Evening sets the shared flag; so does the bundle) the hint is gone.
    expect(R.adSkipHint(selling, { ...g, entitlements: { ...g.entitlements, skipRewarded: true } })).toBe(false);
    // A game that sells no ad skip never names one.
    expect(R.onSale(cfg, P.quietEvening)).toBe(false);
    expect(R.adSkipHint(cfg, g)).toBe(false);
  });
});

describe('the daily gift', () => {
  it('seven rows: 3, 4, 5, 6, 8, 10 and 20 Moonstones, the seventh with 2 Lucky Sparks', () => {
    expect(shop.daily).toEqual([
      { stones: 3, sparks: 0 },
      { stones: 4, sparks: 0 },
      { stones: 5, sparks: 0 },
      { stones: 6, sparks: 0 },
      { stones: 8, sparks: 0 },
      { stones: 10, sparks: 0 },
      { stones: 20, sparks: 2 },
    ]);
  });

  it('one row a UTC day; the day after continues the streak; after the seventh it starts again at the first', () => {
    let g = freshState(cfg);
    const day0 = Math.floor(noon(0) / DAY);
    expect(R.dailyGift(cfg, g, noon(0))).toEqual({ ready: true, index: 0, stones: 3, sparks: 0, streak: 0, msToNext: 0 });
    const paid: number[] = [];
    for (let n = 0; n < 9; n++) {
      const v = R.dailyGift(cfg, g, noon(n));
      expect(v.ready, `day ${n}`).toBe(true);
      expect(v.index, `day ${n}`).toBe(n % 7);
      expect(v.streak, `day ${n}`).toBe(n);
      const ev: R.MergeEvent[] = [];
      const x = R.claimDaily(cfg, g, noon(n), false, ev);
      paid.push(x.gems - g.gems);
      expect(x.merge.luckySparks - g.merge.luckySparks).toBe(n % 7 === 6 ? 2 : 0);
      expect(x.merge.daily).toEqual({ day: day0 + n, streak: n + 1 });
      expect(ev).toEqual([
        { type: 'dailyClaimed', index: n % 7, stones: shop.daily[n % 7].stones, sparks: shop.daily[n % 7].sparks, doubled: false },
        { type: 'stones', amount: shop.daily[n % 7].stones, from: 'daily' },
      ]);
      // The same day again, a minute or eleven hours later: nothing, and the time to the next UTC day.
      expect(R.claimDaily(cfg, x, noon(n) + 60_000, false)).toBe(x);
      expect(R.claimDaily(cfg, x, noon(n) + 11 * 3600_000, true)).toBe(x);
      expect(R.dailyGift(cfg, x, noon(n))).toEqual({ ready: false, index: n % 7, stones: shop.daily[n % 7].stones, sparks: shop.daily[n % 7].sparks, streak: n + 1, msToNext: DAY / 2 });
      g = x;
    }
    expect(paid).toEqual([3, 4, 5, 6, 8, 10, 20, 3, 4]);
    expect(g.merge.mstats.stones.daily).toBe(63);
  });

  it('a gap starts the streak again at the first row; a claim just before and just after midnight UTC are two days', () => {
    let g = R.claimDaily(cfg, freshState(cfg), noon(0), false);
    g = R.claimDaily(cfg, g, noon(1), false);
    expect(g.merge.daily.streak).toBe(2);
    // Two days later: the streak is lost.
    expect(R.dailyGift(cfg, g, noon(3))).toMatchObject({ ready: true, index: 0, stones: 3, streak: 0 });
    const again = R.claimDaily(cfg, g, noon(3), false);
    expect(again.merge.daily.streak).toBe(1);
    expect(again.gems - g.gems).toBe(3);
    // 23:59:59 and 00:00:01 UTC are different days: both claim, the second continues the streak.
    const midnight = (Math.floor(noon(10) / DAY) + 1) * DAY;
    const late = R.claimDaily(cfg, again, midnight - 1000, false);
    const early = R.claimDaily(cfg, late, midnight + 1000, false);
    expect(early.merge.daily.streak).toBe(2);
    expect(early.gems - late.gems).toBe(4);
  });

  it('the clock moved back gives nothing; moved forward it gives the next day (the known limit)', () => {
    const g = R.claimDaily(cfg, freshState(cfg), noon(5), false);
    for (const back of [noon(5) - 3600_000, noon(4), noon(0), noon(-30)]) {
      expect(R.dailyGift(cfg, g, back).ready).toBe(false);
      expect(R.claimDaily(cfg, g, back, true)).toBe(g);
    }
    expect(R.dailyGift(cfg, g, noon(2)).msToNext).toBe((Math.floor(noon(5) / DAY) + 1) * DAY - noon(2));
    expect(R.claimDaily(cfg, g, noon(6), false).merge.daily.streak).toBe(2);
    // A time that is no time is never a day.
    for (const bad of [NaN, Infinity, 0, -5]) {
      expect(R.dailyGift(cfg, freshState(cfg), bad).ready, String(bad)).toBe(false);
      expect(R.claimDaily(cfg, freshState(cfg), bad, false)).toEqual(freshState(cfg));
    }
  });

  it('doubled (after the rewarded ad) pays twice the row, Moonstones and Sparks', () => {
    let g = freshState(cfg);
    for (let n = 0; n < 6; n++) g = R.claimDaily(cfg, g, noon(n), false);
    const ev: R.MergeEvent[] = [];
    const x = R.claimDaily(cfg, g, noon(6), true, ev);
    expect(x.gems - g.gems).toBe(40);
    expect(x.merge.luckySparks - g.merge.luckySparks).toBe(4);
    expect(ev[0]).toEqual({ type: 'dailyClaimed', index: 6, stones: 40, sparks: 4, doubled: true });
  });
});

describe('ownership: one function, and the Night Owl Bundle stands for four', () => {
  it('owns() by product, and through the bundle', () => {
    const g = freshState(cfg);
    for (const what of ['awnings', 'lateHours', 'quietEvening', 'seal', 'welcome', 'bundle'] as const) expect(R.owns(cfg, g, what), what).toBe(false);
    for (const [id, what] of [[P.awnings, 'awnings'], [P.lateHours, 'lateHours'], [P.quietEvening, 'quietEvening'], [P.seal, 'seal'], [P.welcome, 'welcome']] as const) {
      const one = withProducts(g, [id]);
      for (const w of ['awnings', 'lateHours', 'quietEvening', 'seal', 'welcome', 'bundle'] as const) expect(R.owns(cfg, one, w), `${id} → ${w}`).toBe(w === what);
    }
    const all = withProducts(g, [P.bundle]);
    expect((['awnings', 'lateHours', 'quietEvening', 'seal', 'welcome', 'bundle'] as const).map((w) => R.owns(cfg, all, w))).toEqual([true, true, true, true, false, true]);
    expect(R.ownsIn(cfg, undefined, 'seal')).toBe(false);
  });

  it('the bundle is Late Hours for the away cap and the Seal for the pay', () => {
    const g = freshState(cfg);
    expect(R.mergeParams(cfg, g).awayCap).toBe(4 * 3600);
    expect(R.mergeParams(cfg, withProducts(g, [P.bundle])).awayCap).toBe(8 * 3600);
    expect(R.mergeParams(cfg, withProducts(g, [P.lateHours, P.bundle])).awayCap).toBe(8 * 3600);
    expect(R.perksFor(cfg, [P.bundle])).toEqual({ pay: shop.sealPay });
    expect(R.perksFor(cfg, [P.seal])).toEqual({ pay: shop.sealPay });
    expect(R.perksFor(cfg, [P.awnings, P.lateHours, P.quietEvening, P.welcome])).toEqual({ pay: 1 });
  });

  it('entitle: the bundle turns on the shared ad skip and the Seal\'s pay; the old three still change nothing', () => {
    const g = mergeFixtures(cfg).minute10;
    for (const id of [P.lateHours, P.awnings, P.quietEvening, 'night_unknown']) {
      const owned = { ...g, entitlements: { ...g.entitlements, products: [id] } };
      expect(mergeEngineMode.entitle!(cfg, owned, id)).toBe(owned);
    }
    const bought: R.MergeGame = { ...g, entitlements: { ...g.entitlements, products: [P.bundle] } };
    const x = mergeEngineMode.entitle!(cfg, bought, P.bundle) as R.MergeGame;
    expect(x.entitlements.skipRewarded).toBe(true);
    expect(x.merge.perks).toEqual({ pay: shop.sealPay });
    expect(R.adSkipHint(selling, { ...x, merge: { ...x.merge, mstats: { ...x.merge.mstats, adsWatched: 9 } } })).toBe(false);
    // The Seal alone: the pay, not the ad skip.
    const seal = mergeEngineMode.entitle!(cfg, { ...g, entitlements: { ...g.entitlements, products: [P.seal] } }, P.seal) as R.MergeGame;
    expect(seal.merge.perks).toEqual({ pay: shop.sealPay });
    expect(seal.entitlements.skipRewarded).toBe(false);
  });
});

describe("the Master's Seal: every price, consistently, never lower", () => {
  it('raises every good\'s value, so tickets, the till, the Basket, U, a pouch and a gift box\'s coins all follow', () => {
    for (const [name, g] of Object.entries(mergeFixtures(cfg))) {
      const s = withProducts(g, [P.seal]);
      for (let c = 0; c < R.CHAINS; c++) for (let k = 1; k <= R.TIERS; k++) expect(R.value(cfg, s, c, k), `${name} value(${c}, ${k})`).toBeCloseTo(R.value(cfg, g, c, k) * shop.sealPay, 9);
      const P0 = R.mergeParams(cfg, g);
      for (const ct of g.merge.counters) {
        if (!ct.ticket) continue;
        const before = R.ticketPrice(cfg, g, ct.ticket);
        const after = R.ticketPrice(cfg, s, ct.ticket);
        expect(after, `${name} ticket ${ct.ticket.id}`).toBeGreaterThan(before);
        // Rounded once, from the exact value: the shown price is the rule's own, not 1.5 × a rounded one.
        const exact = ct.ticket.lines.reduce((a, l) => a + R.value(cfg, g, l.c, l.k), 0) * (1 + P0.beta * (ct.ticket.lines.length - 1)) * (ct.ticket.gold ? P0.mods.paradeMultiplier : 1);
        expect(before).toBe(R.roundCoins(cfg, exact));
        expect(after).toBe(R.roundCoins(cfg, exact * shop.sealPay));
      }
      expect(R.paceUnit(cfg, s)).toBeCloseTo(R.paceUnit(cfg, g) * shop.sealPay, 6);
      expect(R.pouchCoins(cfg, s, 0)).toBeGreaterThan(R.pouchCoins(cfg, g, 0));
      expect(R.giftCoinAmount(cfg, s)).toBeGreaterThanOrEqual(R.giftCoinAmount(cfg, g));
      g.merge.chains.forEach((ch, c) => {
        if (ch.open && ch.minder > 0) expect(R.saleAmount(cfg, s, c), `${name} minder ${c}`).toBeGreaterThan(R.saleAmount(cfg, g, c));
      });
      g.merge.board.forEach((cell) => {
        if (R.isGood(cell)) expect(R.basketPrice(cfg, s, cell)).toBeGreaterThanOrEqual(R.basketPrice(cfg, g, cell));
      });
      // What things cost does not move: the Seal pays more, it prices nothing.
      const a = R.mergeParams(cfg, g);
      const b = R.mergeParams(cfg, s);
      expect(b.chains.map((x) => [x.gearCost, x.stallCost, x.minderCost, x.openCost])).toEqual(a.chains.map((x) => [x.gearCost, x.stallCost, x.minderCost, x.openCost]));
      expect(b.shutters).toEqual(a.shutters);
    }
  });

  it('a paid ticket pays the raised price it showed; with lantern 20 both hold (1.05 × 1.5)', () => {
    const g = mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 1, best: 5 }], goods: [[14, 0, 3]], counters: [[[0, 3]], null], products: [P.seal], lanterns: [20] });
    const mods = R.currentMods(cfg, g.merge);
    expect(mods.ticketPay).toBeCloseTo(1.05 * 1.5, 12);
    const shown = R.ticketPrice(cfg, g, g.merge.counters[0].ticket!);
    expect(shown).toBe(R.roundCoins(cfg, 5 * 2.4 ** 2 * 1.05 * 1.5));
    const ev: R.MergeEvent[] = [];
    const paid = R.dropAt(cfg, g, 14, { kind: 'counter', counter: 0 }, ev);
    expect(paid.result).toMatchObject({ kind: 'lineFill', paid: shown });
    expect(paid.game.cash).toBe(g.cash + shown);
  });

  it('bought in the middle of a ticket: its shown price rises at once and never falls', () => {
    const g = mergeFixtures(cfg).minute10;
    const prices = g.merge.counters.map((ct) => (ct.ticket ? R.ticketPrice(cfg, g, ct.ticket) : 0));
    const bought = mergeEngineMode.entitle!(cfg, { ...g, entitlements: { ...g.entitlements, products: [P.seal] } }, P.seal) as R.MergeGame;
    bought.merge.counters.forEach((ct, j) => {
      if (ct.ticket) expect(R.ticketPrice(cfg, bought, ct.ticket)).toBeGreaterThan(prices[j]);
    });
    expect(fixtureProblems(cfg, bought)).toEqual([]);
  });
});

describe('the Opening Night Pack and the starter offer', () => {
  beforeAll(() => installEngineMode(mergeEngineMode));
  afterAll(() => installEngineMode(null));

  it('through the shared purchase path: its Moonstones (the product\'s contents) and shop.welcomeSparks, once', () => {
    const product = { id: P.welcome, kind: 'starterPack' as const, title: 'Opening Night Pack', value: 1, fallbackPrice: '$1.99', highlight: false, contents: [{ type: 'gems' as const, amount: 250 }] };
    const g = E.createInitialState(cfg, FIXTURE_NOW) as R.MergeGame;
    // What the shared store does (src/state/store.ts applyProductNow): applyProduct, then the mode's entitle for a product recorded just now.
    const applied = M.applyProduct(cfg, g, product, FIXTURE_NOW).state as R.MergeGame;
    expect(applied.gems).toBe(g.gems + 250);
    expect(M.productOwned(applied, product)).toBe(true);
    const entitled = mergeEngineMode.entitle!(cfg, applied, product.id) as R.MergeGame;
    expect(entitled.merge.luckySparks).toBe(g.merge.luckySparks + shop.welcomeSparks);
    expect(entitled.gems).toBe(g.gems + 250);
    // The mode's ledger holds only what the mode gave: the pack's Moonstones came from the shared store.
    expect(sum(entitled.merge.mstats.stones)).toBe(shop.startStones);
    // Owned: the shared layer grants nothing a second time (and never calls entitle again).
    expect(M.applyProduct(cfg, entitled, product, FIXTURE_NOW).state).toBe(entitled);
    expect(R.welcomeOffer(cfg, entitled)).toBe('owned');
  });

  it("welcomeOffer: early, due after shop.welcomeAfterTickets paid tickets and the opening script, shown once, owned", () => {
    expect(shop.welcomeAfterTickets).toBe(12);
    const fresh = freshState(cfg);
    expect(R.welcomeOffer(selling, fresh)).toBe('early');
    // Twelve tickets on the counter but the opening script still running: early.
    expect(R.welcomeOffer(selling, { ...fresh, merge: { ...fresh.merge, feats: { ...fresh.merge.feats, tickets: 12 } } })).toBe('early');
    const m3 = mergeFixtures(cfg).minute3;
    expect(m3.merge.feats.tickets).toBe(8);
    expect(R.welcomeOffer(selling, m3)).toBe('early');
    const m10 = mergeFixtures(cfg).minute10;
    expect(R.welcomeOffer(selling, m10)).toBe('due');
    // A game that does not sell the pack never offers it.
    expect(R.welcomeOffer(cfg, m10)).toBe('early');
    const shown = R.markWelcomeShown(selling, m10);
    expect(shown.merge.welcomeShown).toBe(true);
    expect(R.welcomeOffer(selling, shown)).toBe('shown');
    expect(R.markWelcomeShown(selling, shown)).toBe(shown);
    expect(R.welcomeOffer(selling, withProducts(shown, [P.welcome]))).toBe('owned');
    expect(R.welcomeOffer(selling, withProducts(m10, [P.welcome]))).toBe('owned');
    // The bundle is not the starter pack.
    expect(R.welcomeOffer(selling, withProducts(m10, [P.bundle]))).toBe('due');
  });
});

describe('saves: before Moonstones, reloaded, unreadable', () => {
  beforeAll(() => installEngineMode(mergeEngineMode));
  afterAll(() => installEngineMode(null));

  /** A save as it was written before any of this existed. */
  function oldSave(g: R.MergeGame): Record<string, unknown> {
    const raw = JSON.parse(JSON.stringify(g)) as { gems: number; merge: Record<string, unknown> & { gift: Record<string, unknown>; ads: Record<string, unknown>; mstats: Record<string, unknown> & { coins: Record<string, unknown> } } };
    raw.gems = 0;
    delete raw.merge.daily;
    delete raw.merge.perks;
    delete raw.merge.welcomeShown;
    delete raw.merge.gift.bonus;
    delete raw.merge.ads.stones;
    delete raw.merge.ads.giftDouble;
    delete raw.merge.mstats.stones;
    delete raw.merge.mstats.adsWatched;
    delete raw.merge.mstats.coins.pouch;
    return raw;
  }

  it('a save from before Moonstones loads with every new field at its default, and is given nothing for the past', () => {
    const g = mergeFixtures(cfg).festivalNear;
    const back = E.reconcileState(cfg, oldSave(g), FIXTURE_NOW) as R.MergeGame;
    expect(back.gems).toBe(0);
    expect(back.merge.mstats.stones).toEqual({ start: 0, daily: 0, lantern: 0, season: 0, ad: 0, pack: 0, moonPack: 0, card: 0, moon: 0, spend: 0 });
    expect(back.merge.mstats.adsWatched).toBe(0);
    expect(back.merge.mstats.coins.pouch).toBe(0);
    expect(back.merge.daily).toEqual({ day: 0, streak: 0 });
    expect(back.merge.perks).toEqual({ pay: 1 });
    expect(back.merge.welcomeShown).toBe(false);
    expect(back.merge.gift.bonus).toBe(0);
    expect(back.merge.ads.stones).toBe(back.stats.playSeconds);
    expect(back.merge.lanterns).toEqual(g.merge.lanterns);
    expect(back.merge.board).toEqual(g.merge.board);
    expect(fixtureProblems(cfg, back, { afterPlay: true })).toEqual([]);
    // It plays on: the daily gift is ready, a lantern lit from now on pays.
    expect(R.dailyGift(cfg, back, FIXTURE_NOW).ready).toBe(true);
    expect(R.advanceMerge(cfg, back, 30, 0).merge.mstats.stones).toEqual(back.merge.mstats.stones);
  });

  it('a reload keeps the Moonstones and every new field exactly; the start Moonstones are never given twice', () => {
    let g = E.createInitialState(cfg, FIXTURE_NOW) as R.MergeGame;
    expect(g.gems).toBe(10);
    g = R.claimDaily(cfg, g, noon(0), true);
    g = R.grantAd(cfg, g, 'stones');
    g = R.markWelcomeShown(cfg, g);
    g = { ...g, gems: g.gems + 80, merge: { ...g.merge, gift: { ...g.merge.gift, bonus: 44 } } };
    const back = E.reconcileState(cfg, JSON.parse(JSON.stringify(g)), FIXTURE_NOW) as R.MergeGame;
    expect(back.gems).toBe(g.gems);
    expect(back.merge.mstats).toEqual(g.merge.mstats);
    expect(back.merge.daily).toEqual(g.merge.daily);
    expect(back.merge.welcomeShown).toBe(true);
    expect(back.merge.gift.bonus).toBe(44);
    expect(back.merge.ads).toEqual(g.merge.ads);
    // Twice over: still the same.
    expect((E.reconcileState(cfg, JSON.parse(JSON.stringify(back)), FIXTURE_NOW) as R.MergeGame).gems).toBe(g.gems);
  });

  it('a save whose merge block cannot be read starts the board afresh on the kept Moonstones, without a second start gift', () => {
    const g = E.createInitialState(cfg, FIXTURE_NOW) as R.MergeGame;
    const broken = { ...JSON.parse(JSON.stringify(g)), gems: 333, merge: { board: 'gone' } };
    const back = E.reconcileState(cfg, broken, FIXTURE_NOW) as R.MergeGame;
    expect(back.gems).toBe(333);
    expect(back.merge.mstats.stones.start).toBe(0);
    expect(fixtureProblems(cfg, back)).toEqual([]);
    const none = E.reconcileState(cfg, { ...JSON.parse(JSON.stringify(g)), merge: undefined }, FIXTURE_NOW) as R.MergeGame;
    expect(none.gems).toBe(10);
  });

  it('the perks are never read from a save: they follow the products the shared state owns', () => {
    const g = mergeFixtures(cfg).minute10;
    // A save that claims the Seal's pay without the product: 1.
    const forged = { ...JSON.parse(JSON.stringify(g)), merge: { ...JSON.parse(JSON.stringify(g.merge)), perks: { pay: 9 } } };
    expect((E.reconcileState(cfg, forged, FIXTURE_NOW) as R.MergeGame).merge.perks).toEqual({ pay: 1 });
    // A save with the product (bought, or restored onto an old save) and no perks: the Seal's pay.
    const owned = oldSave({ ...g, entitlements: { ...g.entitlements, products: [P.seal] } });
    expect((E.reconcileState(cfg, owned, FIXTURE_NOW) as R.MergeGame).merge.perks).toEqual({ pay: shop.sealPay });
    const bundle = oldSave({ ...g, entitlements: { ...g.entitlements, products: [P.bundle] } });
    expect((E.reconcileState(cfg, bundle, FIXTURE_NOW) as R.MergeGame).merge.perks).toEqual({ pay: shop.sealPay });
    // A new game on a shared state that already owns it (the store's reset keeps nothing, but a create must never be stale).
    const base: GameState = { ...baseGameState(FIXTURE_NOW), entitlements: { noAds: false, skipRewarded: false, products: [P.seal], multipliers: {} } };
    expect(R.withMergeFields(cfg, base).merge.perks).toEqual({ pay: shop.sealPay });
  });

  it('broken numbers in the new fields are repaired, never thrown on', () => {
    const g = mergeFixtures(cfg).minute10;
    const raw = JSON.parse(JSON.stringify(g));
    raw.gems = -50;
    raw.merge.daily = { day: 'yesterday', streak: -3 };
    raw.merge.gift.bonus = -7;
    raw.merge.welcomeShown = 'yes';
    raw.merge.ads.stones = null;
    raw.merge.mstats.stones = { start: 'x', spend: -12.9 };
    raw.merge.mstats.adsWatched = -4;
    const back = E.reconcileState(cfg, raw, FIXTURE_NOW) as R.MergeGame;
    expect(back.gems).toBeGreaterThanOrEqual(0);
    expect(back.merge.daily).toEqual({ day: 0, streak: 0 });
    expect(back.merge.gift.bonus).toBe(0);
    expect(back.merge.welcomeShown).toBe(false);
    expect(back.merge.mstats.stones).toEqual({ start: 0, daily: 0, lantern: 0, season: 0, ad: 0, pack: 0, moonPack: 0, card: 0, moon: 0, spend: -12 });
    expect(back.merge.mstats.adsWatched).toBe(0);
    expect(fixtureProblems(cfg, back, { afterPlay: true })).toEqual([]);
  });
});

describe('a player who uses none of it plays the game as before', () => {
  it('ticks, merges and paid tickets move no Moonstone and no new field (but a lantern lit gives its five)', () => {
    let g = freshState(cfg, 4242);
    const start = g;
    for (let i = 0; i < 400; i++) g = R.advanceMerge(cfg, g, 1.5, 0);
    expect(g.gems).toBe(start.gems);
    expect(g.merge.mstats.stones).toEqual(start.merge.mstats.stones);
    expect(g.merge.daily).toEqual(start.merge.daily);
    expect(g.merge.gift.bonus).toBe(0);
    expect(g.merge.mstats.coins.pouch).toBe(0);
    expect(g.merge.mstats.adsWatched).toBe(0);
    expect(g.merge.perks).toEqual({ pay: 1 });
  });

  it('tick(a + b) = tick(a) then tick(b) with Moonstone fields set', () => {
    let g = mergeFixtures(cfg).minute10;
    g = R.claimDaily(cfg, rich(g, 500), noon(0), false);
    g = R.buySparks(cfg, g, 0);
    g = { ...g, merge: { ...g.merge, gift: { ...g.merge.gift, bonus: 12 } } };
    const one = R.advanceMerge(cfg, g, 96, 0);
    const two = R.advanceMerge(cfg, R.advanceMerge(cfg, g, 32, 0), 64, 0);
    expect(two).toEqual(one);
  });
});

describe('what is sold against what the rules read (the game-data lint)', () => {
  const parsed = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_TEST_CONTENT)));
  type Sold = { id: string; kind: string; value?: number; contents?: { type: string; amount?: number }[] };
  const sold: Sold[] = [
    { id: P.awnings, kind: 'cosmetic' },
    { id: P.lateHours, kind: 'unlock' },
    { id: P.quietEvening, kind: 'skipAds' },
    { id: P.welcome, kind: 'starterPack', contents: [{ type: 'gems', amount: 250 }] },
    { id: P.seal, kind: 'unlock' },
    { id: P.bundle, kind: 'unlock' },
    { id: 'night_stones_80', kind: 'gems', value: 80 },
  ];

  it('the products of the review lint clean (the shipped game.json itself is checked in src/modes/merge/wiring.test.ts)', () => {
    expect(lintMergeProducts(parsed, sold)).toEqual([]);
    // The three products of M13 alone (the game as it shipped before) are clean too.
    expect(lintMergeProducts(parsed, sold.slice(0, 3))).toEqual([]);
  });

  it('refuses a product no merge rule reads, a wrong kind, an unlock nothing names, and a starter pack that is not Moonstones', () => {
    const problems = (extra: Sold[], base: Sold[] = sold) => lintMergeProducts(parsed, [...base, ...extra]).join('\n');
    expect(problems([{ id: 'night_x2', kind: 'multiplier', value: 2 }])).toMatch(/kind multiplier, which no merge rule reads/);
    expect(problems([{ id: 'night_warp', kind: 'timeWarp', value: 4 }])).toMatch(/no merge rule reads/);
    expect(problems([{ id: 'night_extra', kind: 'unlock' }])).toMatch(/named by no field of merge\.products/);
    expect(problems([], sold.map((p) => (p.id === P.seal ? { ...p, kind: 'cosmetic' } : p)))).toMatch(/must be of kind unlock/);
    expect(problems([], sold.map((p) => (p.id === P.welcome ? { id: p.id, kind: 'starterPack' } : p)))).toMatch(/lists its Moonstones in "contents"/);
    expect(problems([], sold.map((p) => (p.id === P.welcome ? { ...p, contents: [{ type: 'cash' }] } : p)))).toMatch(/Moonstones only/);
    expect(problems([{ id: 'night_stones_x', kind: 'gems', value: 2.5 }])).toMatch(/whole positive "value"/);
    expect(problems([{ id: P.seal, kind: 'unlock' }])).toMatch(/product id twice/);
    expect(lintMergeProducts({ ...parsed, shop: { ...parsed.shop, pouches: [], sparks: [] } }, sold).join('\n')).toMatch(/nothing to spend them on/);
  });
});

describe('the consumables are sold by quote (docs/design/market-round2.md 1.3, 2 and 6): the game-data lint', () => {
  const round2 = MergeSchema.parse(JSON.parse(JSON.stringify({ ...MERGE_TEST_CONTENT, ...MERGE_TEST_ROUND2 })));
  /** The test content as it is: no pack named, no card (the schema's defaults). */
  const parsedDefaults = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_TEST_CONTENT)));
  type Sold = { id: string; kind: string; value?: number; fallbackPrice?: string; contents?: { type: string; amount?: number }[] };
  const fourteen: Sold[] = MERGE_TEST_PRODUCTS.map((p) => ({ ...p }));
  const P2 = round2.products;
  const problems = (list: Sold[], m = round2) => lintMergeProducts(m, list).join('\n');
  const change = (id: string, patch: Partial<Sold>) => fourteen.map((p) => (p.id === id ? { ...p, ...patch } : p));

  it('the fourteen products lint clean: six that last for good, six packs, the Moon Pack and the Moon Card, all eight consumables of kind quoted', () => {
    expect(fourteen).toHaveLength(14);
    expect(fourteen.filter((p) => p.kind === 'quoted').map((p) => p.id)).toEqual([...P2.packs, P2.moonPack, P2.moonCard]);
    expect(P2.packs.map((id) => fourteen.find((p) => p.id === id)!.value)).toEqual([80, 260, 480, 1050, 2300, 6500]);
    expect(lintMerge(round2)).toEqual([]);
    expect(lintMergeProducts(round2, fourteen)).toEqual([]);
    // Each of the three new things alone beside the old products, and the packs alone.
    const base = fourteen.filter((p) => p.kind !== 'quoted');
    const packs = fourteen.filter((p) => P2.packs.includes(p.id));
    expect(lintMergeProducts(round2, [...base, ...packs])).toEqual([]);
    expect(lintMergeProducts(round2, [...base, ...packs, fourteen.find((p) => p.id === P2.moonPack)!])).toEqual([]);
    expect(lintMergeProducts(round2, [...base, ...packs, fourteen.find((p) => p.id === P2.moonCard)!])).toEqual([]);
    expect(lintMergeProducts(round2, [...base, fourteen.find((p) => p.id === P2.moonCard)!])).toEqual([]);
    // The game as it shipped before this round (packs of kind gems, no quoted product, the schema's defaults): still clean.
    expect(lintMergeProducts(parsedDefaults, [...base, { id: 'night_stones_80', kind: 'gems', value: 80, fallbackPrice: '$0.99' }, { id: 'night_stones_260', kind: 'gems', value: 260, fallbackPrice: '$2.99' }])).toEqual([]);
  });

  it('a quoted product must be named by the merge block, and a named one must be quoted', () => {
    expect(problems([...fourteen, { id: 'night_stones_9000', kind: 'quoted', value: 9000, fallbackPrice: '$99.99' }])).toMatch(/product "night_stones_9000" \(quoted\) is named by no field of merge\.products \(packs, moonPack, moonCard\): no rule could quote or grant it/);
    expect(problems(change(P2.moonPack, { kind: 'unlock' }))).toMatch(/product "night_moon_pack" must be of kind quoted \(it is unlock\)/);
    expect(problems(change(P2.moonCard, { kind: 'cosmetic' }))).toMatch(/product "night_moon_card" must be of kind quoted/);
    expect(problems(change(P2.packs[2], { kind: 'gems' }))).toMatch(/product "night_stones_480" must be of kind quoted \(it is gems\)/);
    // The ids the rules read must differ: a pack listed twice, or a pack that is also the Moon Pack.
    expect(lintMerge({ ...round2, products: { ...P2, packs: [...P2.packs, P2.packs[0]] } }).join('\n')).toMatch(/the product ids the rules read must differ/);
    expect(lintMerge({ ...round2, products: { ...P2, moonPack: P2.packs[1] } }).join('\n')).toMatch(/the product ids the rules read must differ/);
    expect(lintMerge({ ...round2, products: { ...P2, moonCard: P2.seal } }).join('\n')).toMatch(/the product ids the rules read must differ/);
  });

  it('a game that sells a quoted product sells no gems and no timeWarp product', () => {
    expect(problems([...fourteen, { id: 'night_stones_old', kind: 'gems', value: 100, fallbackPrice: '$0.99' }])).toMatch(/product "night_stones_old" is of kind gems in a game that sells a quoted product/);
    expect(problems([...fourteen, { id: 'night_warp', kind: 'timeWarp', value: 4 }])).toMatch(/product "night_warp" is of kind timeWarp in a game that sells a quoted product/);
    // Without a quoted product a pack of the shared kind gems is as before.
    expect(lintMergeProducts(parsedDefaults, [{ id: 'night_stones_old', kind: 'gems', value: 100 }])).toEqual([]);
  });

  it('a pack holds a whole number of Moonstones, at least 2, and has a listed price', () => {
    expect(problems(change(P2.packs[0], { value: 80.5 }))).toMatch(/product "night_stones_80": a pack of Moonstones needs a whole positive "value"/);
    // 1 is what a product row reads as when its "value" was left out (the shared schema's default).
    expect(problems(change(P2.packs[0], { value: 1 }))).toMatch(/product "night_stones_80": a pack of Moonstones needs a whole positive "value" of at least 2 \(it is 1; a row without a "value" reads as 1\)/);
    expect(problems(change(P2.packs[0], { value: 2 }))).toBe('');
    expect(problems(change(P2.packs[3], { fallbackPrice: 'soon' }))).toMatch(/product "night_stones_1050" has no listed price to read/);
    expect(problems(change(P2.moonPack, { fallbackPrice: undefined }))).toMatch(/product "night_moon_pack" has no listed price to read/);
    // A listed price is read as a number, whatever is written around it.
    expect(['$4.99', '4,99 €', 'US$19.99', 'free', '', undefined].map(listedPrice)).toEqual([4.99, 4.99, 19.99, null, null, null]);
  });

  it('the packs come smallest first, and a larger pack is never fewer Moonstones a dollar', () => {
    // Today: 80.8, 87.0, 96.2, 105.1, 115.1 and 130.0 a dollar.
    const rate = P2.packs.map((id) => fourteen.find((p) => p.id === id)!).map((p) => p.value! / listedPrice(p.fallbackPrice)!);
    expect(rate.map((r) => Math.round(r * 10) / 10)).toEqual([80.8, 87, 96.2, 105.1, 115.1, 130]);
    // A Wagonload of 5,700 Moonstones at $49.99 is 114.0 a dollar: fewer than the Cartful's 115.1.
    expect(problems(change(P2.packs[5], { value: 5700 }))).toMatch(/product "night_stones_6500" is 114\.0 Moonstones a dollar at the listed prices, fewer than the pack before it \(115\.1\): a larger pack is never fewer Moonstones a dollar/);
    expect(problems(change(P2.packs[5], { value: 5752 }))).not.toMatch(/fewer than the pack before it/);
    // The block's order is the packs' order: a smaller pack after a larger one is refused.
    const swapped = { ...round2, products: { ...P2, packs: [P2.packs[1], P2.packs[0], ...P2.packs.slice(2)] } };
    expect(problems(fourteen, swapped)).toMatch(/products\.packs: "night_stones_80" holds 80 Moonstones, not more than the pack before it \(260\): the packs come smallest first/);
    // A pack the block names and the game does not sell is skipped, not an error (a named product need not be sold).
    expect(lintMergeProducts(round2, fourteen.filter((p) => p.id !== P2.packs[1]))).toEqual([]);
    // The prices rise strictly too: a larger pack at the price of the one before it is refused, whatever its rate.
    expect(problems(change(P2.packs[2], { fallbackPrice: '$2.99' }))).toMatch(/products\.packs: "night_stones_480" is listed at 2\.99, not more than the pack before it \(2\.99\): a larger pack costs more/);
    expect(problems(change(P2.packs[2], { fallbackPrice: '$3.00' }))).not.toMatch(/a larger pack costs more/);
  });
});

describe('the lints, as a list (docs/design/market-round2.md section 6): each one clean on the shipped numbers and refused once', () => {
  /** The shipped numbers (src/config/merge.content.ts) and the block's defaults (the frozen test content names no pack and has no card). */
  const shipped = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_STARTING_CONTENT)));
  const defaults = MergeSchema.parse(JSON.parse(JSON.stringify(MERGE_TEST_CONTENT)));
  type Block = typeof shipped;
  type Sold = { id: string; kind: string; value?: number; fallbackPrice?: string; contents?: { type: string; amount?: number }[] };
  /** The fourteen products of 1.3 at their listed prices. */
  const fourteen: Sold[] = MERGE_TEST_PRODUCTS.map((p) => ({ ...p }));
  const S = shipped.products;
  const shopOf = (patch: Partial<Block['shop']>, m: Block = shipped): Block => ({ ...m, shop: { ...m.shop, ...patch } });
  const cardOf = (patch: Partial<Block['shop']['card']>): Block => shopOf({ card: { ...shipped.shop.card, ...patch } });
  const tierOf = (i: number, patch: Partial<Block['shop']['card']['tiers'][number]>): Block => cardOf({ tiers: shipped.shop.card.tiers.map((t, k) => (k === i ? { ...t, ...patch } : t)) });
  const packOf = (patch: Partial<Block['shop']['moonPack']>): Block => shopOf({ moonPack: { ...shipped.shop.moonPack, ...patch } });
  const namesOf = (patch: Partial<Block['products']>): Block => ({ ...shipped, products: { ...S, ...patch } });
  const sell = (id: string, patch: Partial<Sold>): Sold[] => fourteen.map((p) => (p.id === id ? { ...p, ...patch } : p));
  const without = (...ids: string[]): Sold[] => fourteen.filter((p) => !ids.includes(p.id));

  it('the shipped numbers are clean, alone and against the fourteen products; the defaults are clean alone, and against the products that last for good', () => {
    expect(lintMerge(shipped)).toEqual([]);
    expect(lintMergeProducts(shipped, fourteen)).toEqual([]);
    expect(lintMerge(defaults)).toEqual([]);
    expect(lintMergeProducts(defaults, fourteen.filter((p) => p.kind !== 'quoted'))).toEqual([]);
    // What the defaults are (section 6): no pack named, the two names, the start after 30 tickets, the card off, the Moon Pack's five numbers.
    expect([defaults.products.packs, defaults.products.moonPack, defaults.products.moonCard]).toEqual([[], 'night_moon_pack', 'night_moon_card']);
    expect(defaults.shop.startAfterTickets).toBe(30);
    expect(defaults.shop.card).toEqual({ marks: { ticket: 1, gold: 3 }, tiers: [] });
    expect(defaults.shop.moonPack).toEqual({ ticket: 1, gold: 3, start: 200, min: 300, cap: 600 });
  });

  /** One line of `lintMerge`'s list: blocks it refuses, with the words of the refusal. */
  const blockLints: [string, [Block, RegExp][]][] = [
    ['startAfterTickets > welcomeAfterTickets', [[shopOf({ startAfterTickets: 12 }), /shop\.startAfterTickets = 12 must be above shop\.welcomeAfterTickets = 12/]]],
    ['1 <= card.marks.ticket <= card.marks.gold', [[cardOf({ marks: { ticket: 0, gold: 3 } }), /shop\.card\.marks: a ticket marks 0 and the gold ticket 3; it must be 1 <= ticket <= gold/], [cardOf({ marks: { ticket: 4, gold: 3 } }), /1 <= ticket <= gold/]]],
    ['tiers.length <= 60', [[cardOf({ tiers: Array.from({ length: 61 }, (_, i) => ({ at: 10 * (i + 1), free: { stones: 1, sparks: 0 }, moon: { stones: 30, sparks: 0 } })) }), /shop\.card\.tiers has 61 rewards: a card holds at most 60/]]],
    [
      '`at` whole, at least 1, strictly rising',
      [
        [tierOf(0, { at: 0 }), /shop\.card\.tiers\[0\]\.at = 0: a reward stands at a whole number of marks, at least 1/],
        [tierOf(2, { at: 60.5 }), /shop\.card\.tiers\[2\]\.at = 60\.5: a reward stands at a whole number of marks, at least 1/],
        [tierOf(3, { at: 60 }), /shop\.card\.tiers\[3\]\.at = 60 is not above the reward before it \(60\): the counts of marks rise strictly/],
        [tierOf(3, { at: 59 }), /shop\.card\.tiers\[3\]\.at = 59 is not above the reward before it \(60\)/],
      ],
    ],
    [
      'every side whole and not negative',
      [
        [tierOf(1, { free: { stones: 2.5, sparks: 0 } }), /shop\.card\.tiers\[1\]\.free: 2\.5 Moonstones and 0 Lucky Sparks; a side is a whole number of each, never negative/],
        [tierOf(4, { moon: { stones: 45, sparks: -1 } }), /shop\.card\.tiers\[4\]\.moon: 45 Moonstones and -1 Lucky Sparks; a side is a whole number of each, never negative/],
      ],
    ],
    ['with tiers not empty, some free side above 0', [[cardOf({ tiers: shipped.shop.card.tiers.map((t) => ({ ...t, free: { stones: 0, sparks: 0 } })) }), /shop\.card\.tiers: the free side gives nothing on any reward/]]],
    ['1 <= moonPack.ticket <= moonPack.gold', [[packOf({ ticket: 0 }), /shop\.moonPack: a ticket adds 0 and the gold ticket 3; it must be 1 <= ticket <= gold/], [packOf({ ticket: 4 }), /shop\.moonPack: a ticket adds 4 and the gold ticket 3/]]],
    [
      '0 <= start < min <= cap',
      [
        [packOf({ start: 300 }), /shop\.moonPack: start 300, min 300, cap 600; it must be 0 <= start < min <= cap \(a Moon Pack is never for sale before it has started\)/],
        [packOf({ start: -1 }), /shop\.moonPack: start -1, min 300, cap 600; it must be 0 <= start < min <= cap/],
        [packOf({ min: 601 }), /shop\.moonPack: start 200, min 601, cap 600; it must be 0 <= start < min <= cap/],
      ],
    ],
    [
      'every id of `products` differs',
      [
        [namesOf({ packs: [...S.packs, S.packs[0]] }), /products: the product ids the rules read must differ/],
        [namesOf({ moonPack: S.packs[1] }), /products: the product ids the rules read must differ/],
        [namesOf({ moonCard: S.seal }), /products: the product ids the rules read must differ/],
        [namesOf({ moonCard: S.moonPack }), /products: the product ids the rules read must differ/],
        [namesOf({ welcome: S.awnings }), /products: the product ids the rules read must differ/],
      ],
    ],
  ];

  it.each(blockLints)('lintMerge: %s', (_name, refused) => {
    for (const [block, words] of refused) {
      const problems = lintMerge(block);
      expect(problems.join('\n')).toMatch(words);
      // One broken number, one lint: nothing else of the shipped block is touched by it.
      expect(problems, String(words)).toHaveLength(1);
    }
  });

  it('lintMerge: the edges that are still clean (a start one above the offer, a ticket equal to gold, 60 rewards, a start one below min, min equal to cap, a card that is off)', () => {
    expect(lintMerge(shopOf({ startAfterTickets: 13 }))).toEqual([]);
    expect(lintMerge(cardOf({ marks: { ticket: 3, gold: 3 } }))).toEqual([]);
    expect(lintMerge(cardOf({ tiers: Array.from({ length: 60 }, (_, i) => ({ at: i + 1, free: { stones: 1, sparks: 0 }, moon: { stones: 30, sparks: 0 } })) }))).toEqual([]);
    expect(lintMerge(packOf({ start: 299 }))).toEqual([]);
    expect(lintMerge(packOf({ start: 0, min: 600 }))).toEqual([]);
    expect(lintMerge(cardOf({ tiers: [] }))).toEqual([]);
    // Only one free side needs to give something.
    expect(lintMerge(cardOf({ tiers: shipped.shop.card.tiers.map((t, i) => ({ ...t, free: { stones: 0, sparks: i === 7 ? 1 : 0 } })) }))).toEqual([]);
  });

  /** One line of `lintMergeProducts`'s list: a block and a list of products it refuses, with the words of the refusal. */
  const productLints: [string, [Block, Sold[], RegExp][]][] = [
    [
      'the kinds allowed are cosmetic, unlock, skipAds, starterPack, quoted, and gems only while no quoted product is sold',
      [
        [shipped, [...fourteen, { id: 'night_x2', kind: 'multiplier', value: 2 }], /product "night_x2" is of kind multiplier, which no merge rule reads/],
        [shipped, [...fourteen, { id: 'night_noads', kind: 'noAds' }], /product "night_noads" is of kind noAds, which no merge rule reads/],
        [shipped, [...fourteen, { id: 'night_hours', kind: 'hoursOfIncome', value: 2 }], /product "night_hours" is of kind hoursOfIncome, which no merge rule reads/],
        [shipped, [...fourteen, { id: 'night_stones_old', kind: 'gems', value: 100, fallbackPrice: '$0.99' }], /product "night_stones_old" is of kind gems in a game that sells a quoted product/],
      ],
    ],
    [
      'a sold quoted product is named by `packs`, `moonPack` or `moonCard`, and a named one that is sold is quoted',
      [
        [shipped, [...fourteen, { id: 'night_stones_9000', kind: 'quoted', value: 9000, fallbackPrice: '$99.99' }], /product "night_stones_9000" \(quoted\) is named by no field of merge\.products \(packs, moonPack, moonCard\)/],
        [shipped, sell(S.packs[2], { kind: 'gems' }), /product "night_stones_480" must be of kind quoted \(it is gems\)/],
        [shipped, sell(S.moonPack, { kind: 'unlock' }), /product "night_moon_pack" must be of kind quoted \(it is unlock\)/],
        [shipped, sell(S.moonCard, { kind: 'cosmetic' }), /product "night_moon_card" must be of kind quoted \(it is cosmetic\)/],
      ],
    ],
    [
      'the listed price of a quoted product can be read',
      [
        [shipped, sell(S.packs[3], { fallbackPrice: 'soon' }), /product "night_stones_1050" has no listed price to read/],
        [shipped, sell(S.moonPack, { fallbackPrice: undefined }), /product "night_moon_pack" has no listed price to read/],
        [shipped, sell(S.moonCard, { fallbackPrice: '' }), /product "night_moon_card" has no listed price to read/],
      ],
    ],
    [
      "a sold pack's `value` is whole and at least 2",
      [
        [shipped, sell(S.packs[0], { value: 1 }), /product "night_stones_80": a pack of Moonstones needs a whole positive "value" of at least 2 \(it is 1/],
        [shipped, sell(S.packs[0], { value: 80.5 }), /product "night_stones_80": a pack of Moonstones needs a whole positive "value" of at least 2 \(it is 80\.5/],
        [shipped, sell(S.packs[0], { value: undefined }), /product "night_stones_80": a pack of Moonstones needs a whole positive "value" of at least 2 \(it is undefined/],
      ],
    ],
    [
      'over the sold packs in the order of `packs`: value and price strictly rising, value / price never falling',
      [
        [namesOf({ packs: [S.packs[1], S.packs[0], ...S.packs.slice(2)] }), fourteen, /products\.packs: "night_stones_80" holds 80 Moonstones, not more than the pack before it \(260\): the packs come smallest first/],
        [shipped, sell(S.packs[2], { fallbackPrice: '$2.99' }), /products\.packs: "night_stones_480" is listed at 2\.99, not more than the pack before it \(2\.99\): a larger pack costs more/],
        [shipped, sell(S.packs[5], { value: 5700 }), /product "night_stones_6500" is 114\.0 Moonstones a dollar at the listed prices, fewer than the pack before it \(115\.1\)/],
      ],
    ],
    ['no `timeWarp` beside a quoted product', [[shipped, [...fourteen, { id: 'night_warp', kind: 'timeWarp', value: 4 }], /product "night_warp" is of kind timeWarp in a game that sells a quoted product/]]],
    [
      'Moon Pack sold: min > price × R, R the best value / price of a pack that costs no more',
      [
        // $2.99 buys 260 as a pack (the Bowl): a Moon Pack for sale from 260 is no more than that.
        [packOf({ min: 260 }), fourteen, /shop\.moonPack\.min = 260 is not more than the 260\.0 Moonstones its listed price buys as a pack/],
        // At $9.99 the measure is the Lantern's 1,050.
        [shipped, sell(S.moonPack, { fallbackPrice: '$9.99' }), /shop\.moonPack\.min = 300 is not more than the 1050\.0 Moonstones/],
      ],
    ],
    [
      'Moon Card sold: tiers not empty, every Moon side gives something, the Moon side in all >= price × R',
      [
        [cardOf({ tiers: [] }), fourteen, /product "night_moon_card" \(the Moon Card\) is sold but shop\.card\.tiers is empty/],
        [tierOf(6, { moon: { stones: 0, sparks: 0 } }), fourteen, /shop\.card\.tiers\[6\]: the Moon side gives nothing/],
        // $4.99 buys 480 as a pack (the Jar): a Moon side of 479 in all is fewer.
        [cardOf({ tiers: shipped.shop.card.tiers.map((t, i) => ({ ...t, moon: { stones: i === 0 ? 479 : 0, sparks: 1 } })) }), fourteen, /the Moon side gives 479 Moonstones in all, fewer than the 480\.0 the Moon Card's listed price buys as a pack/],
      ],
    ],
    [
      "both sold with a pack: the largest pack's rate < cap / price(moonPack) < Moon Moonstones / price(moonCard)",
      [
        // 388 / 2.99 = 129.8 a dollar, under the Wagonload's 130.0.
        [packOf({ cap: 388 }), fourteen, /the full Moon Pack \(shop\.moonPack\.cap\) is 129\.8 Moonstones a dollar at the listed prices, not more than the largest pack \("night_stones_6500"\) at 130\.0/],
        // 720 / 2.99 = 240.8, over the Moon Card's 1,200 / 4.99 = 240.5.
        [packOf({ cap: 720 }), fourteen, /a whole card's Moon side \(shop\.card\.tiers\) is 240\.5 Moonstones a dollar at the listed prices, not more than the full Moon Pack \(shop\.moonPack\.cap\) at 240\.8/],
      ],
    ],
    [
      'Moonstones cannot buy Moonstones: the two inequalities of 3.3',
      [
        // V = 1,300 / 1,650 = 0.788 a mark: a gold ticket is worth 3 × V + 3 = 5.4, a ticket V + 1 = 1.8.
        [shopOf({ adStones: { ...shipped.shop.adStones, callDragon: 5 } }), fourteen, /"Call the dragon" costs 5 Moonstones \(shop\.adStones\.callDragon\) and its gold ticket is worth 5\.4 in marks and in the Moon Pack: Moonstones must not buy Moonstones/],
        [shopOf({ adStones: { ...shipped.shop.adStones, fillLine: 1 } }), fourteen, /"Fill one line" costs 1 Moonstones \(shop\.adStones\.fillLine\) and the ticket it finishes is worth 1\.8 in marks and in the Moon Pack/],
      ],
    ],
  ];

  it.each(productLints)('lintMergeProducts: %s', (_name, refused) => {
    for (const [block, sold, words] of refused) expect(lintMergeProducts(block, sold).join('\n'), String(words)).toMatch(words);
  });

  it('lintMergeProducts: a rule about a product applies only while that product is sold, and each is skipped as the list says', () => {
    const packs = fourteen.filter((p) => S.packs.includes(p.id));
    const forGood = fourteen.filter((p) => p.kind !== 'quoted');
    // gems is still a kind while no quoted product is sold (the game as it shipped before this round).
    expect(lintMergeProducts(defaults, [...forGood, { id: 'night_stones_80', kind: 'gems', value: 80, fallbackPrice: '$0.99' }])).toEqual([]);
    // A named product need not be sold: a pack, the Moon Pack or the Moon Card left out is no error.
    for (const id of [S.packs[1], S.moonPack, S.moonCard]) expect(lintMergeProducts(shipped, without(id)), id).toEqual([]);
    // Moon Pack: `min` is measured only while it is sold, and skipped when no pack costs as little as it does.
    expect(lintMergeProducts(packOf({ min: 260 }), without(S.moonPack))).toEqual([]);
    expect(lintMergeProducts(packOf({ min: 201 }), without(S.packs[0], S.packs[1]))).toEqual([]);
    // Moon Card: its three rules only while it is sold; the free card alone is clean.
    expect(lintMergeProducts(tierOf(6, { moon: { stones: 0, sparks: 0 } }), without(S.moonCard))).toEqual([]);
    expect(lintMergeProducts(cardOf({ tiers: [] }), without(S.moonCard))).toEqual([]);
    // The ladder: only with the Moon Pack, the Moon Card and a pack all sold.
    expect(lintMergeProducts(packOf({ cap: 388 }), without(S.moonCard)).join('\n')).not.toMatch(/the order that is meant/);
    expect(lintMergeProducts(packOf({ cap: 720 }), without(S.moonPack))).toEqual([]);
    expect(lintMergeProducts(packOf({ cap: 388 }), [...forGood, ...fourteen.filter((p) => p.id === S.moonPack || p.id === S.moonCard)]).join('\n')).not.toMatch(/the order that is meant/);
    // The two inequalities: the Moon side counts in V only while the Moon Card is sold, the Moon Pack's share only while
    // it is sold; with no tiers V is 0, and what is left is the Moon Pack's share alone (3 for a gold ticket, 1 for a ticket).
    const cheap = shopOf({ adStones: { ...shipped.shop.adStones, callDragon: 5 } });
    expect(lintMergeProducts(cheap, without(S.moonCard, S.moonPack))).toEqual([]);
    expect(lintMergeProducts(cheap, [...forGood, ...packs])).toEqual([]);
    const off = (callDragon: number, fillLine: number) => shopOf({ card: { ...shipped.shop.card, tiers: [] }, adStones: { ...shipped.shop.adStones, callDragon, fillLine } });
    expect(lintMergeProducts(off(4, 2), without(S.moonCard))).toEqual([]);
    expect(lintMergeProducts(off(3, 2), without(S.moonCard)).join('\n')).toMatch(/"Call the dragon" costs 3 Moonstones \(shop\.adStones\.callDragon\) and its gold ticket is worth 3\.0/);
    expect(lintMergeProducts(off(4, 1), without(S.moonCard)).join('\n')).toMatch(/"Fill one line" costs 1 Moonstones \(shop\.adStones\.fillLine\) and the ticket it finishes is worth 1\.0/);
    expect(lintMergeProducts(off(1, 1), without(S.moonCard, S.moonPack))).toEqual([]);
  });
});

describe('a price in Moonstones says what it is in money (market-round2.md 5.8)', () => {
  const selling2 = mergeSellingConfig();

  it('the Moonstones times the smallest pack\'s price divided by its Moonstones', () => {
    expect(R.smallestPack(selling2)).toEqual({ id: 'night_stones_80', stones: 80 });
    // At the listed prices: the pouches, the Lucky Sparks and the ads' rewards taken for Moonstones.
    const about = (stones: number) => R.stonesInMoney(selling2, stones, 0.99)!.toFixed(2);
    expect([30, 100, 320, 15, 60, 4, 6, 10].map(about)).toEqual(['0.37', '1.24', '3.96', '0.19', '0.74', '0.05', '0.07', '0.12']);
    expect(R.stonesInMoney(selling2, 80, 0.99)).toBeCloseTo(0.99, 12);
    expect(R.stonesInMoney(selling2, 0, 0.99)).toBe(0);
    // In the store's own currency: the pack's price there, never the listed dollars.
    expect(R.stonesInMoney(selling2, 160, 119)).toBe(238);
  });

  it('what a product is comes from the merge block, never from its kind; a pack holds its listed value', () => {
    const p = selling2.merge.products;
    expect(p.packs.map((id) => R.quotedKind(selling2, id))).toEqual(['pack', 'pack', 'pack', 'pack', 'pack', 'pack']);
    expect(R.quotedKind(selling2, p.moonPack)).toBe('moonPack');
    expect(R.quotedKind(selling2, p.moonCard)).toBe('moonCard');
    for (const id of [p.awnings, p.welcome, p.seal, p.bundle, 'night_unknown', '']) expect(R.quotedKind(selling2, id), id).toBeNull();
    expect(p.packs.map((id) => R.packStones(selling2, id))).toEqual([80, 260, 480, 1050, 2300, 6500]);
    expect(R.packStones(selling2, 'night_unknown')).toBeNull();
    // The plain test content names the Moon Pack and the Moon Card (a named product need not be sold) and no pack.
    expect(R.quotedKind(cfg, 'night_stones_80')).toBeNull();
    expect(R.quotedKind(cfg, cfg.merge.products.moonPack)).toBe('moonPack');
    expect(R.packStones(cfg, 'night_stones_80')).toBeNull();
  });

  it('nothing without a price or without a pack', () => {
    for (const price of [null, undefined, 0, -1, NaN, Infinity]) expect(R.stonesInMoney(selling2, 30, price), String(price)).toBeNull();
    for (const stones of [-1, NaN, Infinity]) expect(R.stonesInMoney(selling2, stones, 0.99), String(stones)).toBeNull();
    // A game that names no pack, or sells none of those it names.
    expect(R.smallestPack(cfg)).toBeNull();
    expect(R.stonesInMoney(cfg, 30, 0.99)).toBeNull();
    const unsold: R.MergeConfig = { ...selling2, monetization: { ...selling2.monetization, iap: { ...selling2.monetization.iap, products: selling2.monetization.iap.products.filter((p) => p.id !== 'night_stones_80') } } };
    // The smallest pack that IS sold then sets the rate.
    expect(R.smallestPack(unsold)).toEqual({ id: 'night_stones_260', stones: 260 });
    expect(R.stonesInMoney(unsold, 260, 2.99)).toBeCloseTo(2.99, 12);
  });
});


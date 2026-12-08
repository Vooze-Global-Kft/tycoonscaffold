/**
 * Where coins come from (spec 2.3, gate 8's sources: five since Decision M37, 10.2 `coins.test.ts`;
 * a sixth since docs/design/market-monetization.md, 'pouch': a coin pouch bought with Moonstones): on
 * a long random run of play (merges, deliveries, every purchase and button of 2.5, Basket sales and
 * undos, "Not tonight", the rewarded ads, gift boxes, season closes, time away, everything
 * Moonstones buy, the Loyalty Card's Claim and "Next card", and a pack of Moonstones bought now and
 * then), cash moves only through `commitCash` with a named source: every change of `cash` is
 * matched, coin for coin, by the change of `mstats.coins`; income is booked only under ticket, gift,
 * till, basket, away and pouch (the Festival pays none, M37); spending only under spend and undo. No
 * merge, discovery, lantern, level, Moonstone gift, purchase or Festival pays coins. Moonstones
 * likewise move only through `commitStones`: every change of the shared `gems` is in `mstats.stones`,
 * a bought pack's included (docs/design/market-round2.md 1.4: it is granted by its transaction's id,
 * to a quote, and booked as 'pack'; before that round the shared store added it outside the ledger).
 *
 * Time away is granted by the shared store (`E.grantCash`), not by the rules; this run books it
 * the way a trace must, with `bookAway` (commitCash 'away') on `mergeOffline`'s earnings.
 */
import { describe, expect, it } from 'vitest';
import { FIXTURE_NOW, freshState, mergeSellingConfig, playOnce, testPrng } from '../fixtures/merge';
import * as R from '../merge';
import { mergeEngineMode } from '../mergeMode';

/** The test content that sells the second round's products: a pack can be bought, and the Loyalty Card can be claimed. */
const cfg = mergeSellingConfig();
/** The smallest pack (80 Moonstones). */
const PACK = cfg.merge.products.packs[0];
const INCOME: readonly R.CoinSource[] = ['ticket', 'gift', 'till', 'basket', 'away', 'pouch'];
const OUT: readonly R.CoinSource[] = ['spend', 'undo'];
const sum = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);

describe('cash moves only through the named sources (2.3, gate 8)', () => {
  it('on a long random run: every change of cash is booked, under one of the six sources or spending; every Moonstone is booked too, a bought pack\'s included', () => {
    for (const seed of [1, 2026]) {
      const rnd = testPrng(seed);
      let g = freshState(cfg, seed);
      const seen = new Set<R.CoinSource>();
      let closes = 0;
      let bought = 0;
      for (let step = 0; step < 20_000; step++) {
        const before = g;
        const r = rnd();
        const ev: R.MergeEvent[] = [];
        if (step % 1500 === 750) {
          // A pack of Moonstones bought with money now and then, as the shared store runs a Buy: the mode's quote, then the
          // sheet's own transaction granted to it by its id. A step like any other: no coins, and every Moonstone booked.
          const at = FIXTURE_NOW + step;
          const buy = R.paidClosures(PACK);
          const quoted = buy.quote(cfg, g, at, [], at) as R.MergeGame;
          expect(buy.quoteId(), `step ${step}: the Buy was quoted`).not.toBeNull();
          g = R.grantPaid(cfg, quoted, { productId: PACK, txId: `tx-${seed}-${step}`, purchasedMs: at, own: { atMs: at } });
          expect(R.paidEntry(g, buy.quoteId())?.gave.stones, `step ${step}: the pack's Moonstones`).toBe(R.packStones(cfg, PACK));
          expect(g.cash).toBe(before.cash);
          bought += R.packStones(cfg, PACK) ?? 0;
        } else if (r < 0.45) g = R.advanceMerge(cfg, g, 0.25 + rnd() * 3, 0, ev);
        else if (r < 0.4502) {
          // Time away: the closed form returns earnings; the trace books them as 'away'.
          const away = R.mergeOffline(cfg, g, FIXTURE_NOW + (1 + rnd() * 5) * 3600_000);
          expect(away.game.cash).toBe(g.cash);
          g = R.bookAway(away.game, away.earnings);
        } else {
          g = playOnce(cfg, g, rnd(), ev, {
            close: (x) => {
              closes++;
              return mergeEngineMode.prestige(cfg, x, FIXTURE_NOW) as R.MergeGame;
            },
          });
        }
        // Moonstones: whole, never negative, and every change booked (also across a close, which never resets them).
        expect(Number.isInteger(g.gems) && g.gems >= 0, `step ${step}: gems ${g.gems}`).toBe(true);
        expect(g.gems - before.gems, `step ${step}: Moonstones moved`).toBe(sum(g.merge.mstats.stones) - sum(before.merge.mstats.stones));
        if (g.merge.season !== before.merge.season) continue; // the close resets cash (2.11), not a coin source
        const dCash = g.cash - before.cash;
        const dBook = sum(g.merge.mstats.coins) - sum(before.merge.mstats.coins);
        expect(Math.abs(dCash - dBook), `step ${step}: cash moved ${dCash}, booked ${dBook}`).toBeLessThanOrEqual(1e-6 * Math.max(1, Math.abs(g.cash)));
        for (const s of Object.keys(g.merge.mstats.coins) as R.CoinSource[]) {
          const d = g.merge.mstats.coins[s] - before.merge.mstats.coins[s];
          if (d === 0) continue;
          seen.add(s);
          if (INCOME.includes(s)) expect(d, s).toBeGreaterThan(0);
          else expect(OUT, s).toContain(s);
          if (OUT.includes(s)) expect(d, s).toBeLessThan(0);
        }
        // Merges, discoveries, lanterns and levels pay nothing: a step whose events hold only those keeps the purse.
        if (ev.length && ev.every((e) => ['merge', 'discovery', 'lanternLit', 'stones', 'sparksBought', 'dailyClaimed', 'move', 'swap', 'drop', 'shelved', 'released', 'gearWaiting', 'festivalLine', 'festivalDone'].includes(e.type))) expect(g.cash).toBe(before.cash);
      }
      expect([...seen].sort()).toEqual(expect.arrayContaining(['away', 'basket', 'pouch', 'spend', 'ticket', 'till', 'undo']));
      // The run gave and spent Moonstones (lanterns, the ad, the daily gift; pouches, Sparks, ad rewards), and the packs
      // it bought are in the same ledger: nothing enters the purse beside it.
      expect(g.merge.mstats.stones.spend).toBeLessThan(0);
      expect(bought).toBeGreaterThan(0);
      expect(g.merge.mstats.stones.pack).toBe(bought);
      expect(g.gems).toBe(sum(g.merge.mstats.stones));
      void closes;
    }
  }, 120_000);
});

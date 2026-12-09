/**
 * The whole merge engine PLAYED through its public interface (src/engine/merge.ts) only, the way
 * the store actions and the screens reach it: no file under src/engine/merge/ is imported here and
 * nothing is replaced by a stand-in.
 *
 * 1. A scripted hand plays the first ten minutes as specification 3.1 tells them (with section 11:
 *    6 Pepper Skewers, M18; drops every 4 s, M3): merge, the fox's Twin Skewer, the hedgehog's
 *    Glazed Skewer, the first gear level, a shutter, the Tea stall, a minder, a gift box, the first
 *    Parade. The times are printed (3.1's are placeholders; section 8 is the gate), the order and
 *    the amounts are checked.
 * 2. A long random-but-legal player (10^4 actions over simulated hours: every action type, refusals
 *    included, season closes, time away; and 3,000 more in a run where the app is closed and started
 *    again every 47 actions) checked after EVERY action and tick:
 *    - the invariants of the fixtures' checker (`fixtureProblems`), cash finite and never negative;
 *    - coins only through the named sources (M37: five; a sixth, 'pouch', for a coin pouch bought with
 *      Moonstones), coin for coin; Moonstones only through their own ledger (`mstats.stones`), whole and
 *      never negative; everything Moonstones buy, the two new rewarded ads and the daily gift among the
 *      actions (docs/design/market-monetization.md);
 *    - the Loyalty Card and the Moon Pack (docs/design/market-round2.md): a paid ticket marks the card and
 *      adds to the Moon Pack exactly when each had started, nothing else moves them but the card's own
 *      Claim and "Next card" (both among the actions, shown = given) and a granted purchase, never a tick
 *      and never time away;
 *    - the purchases (1.4): a Buy from the quote to the sheet's own result, a quote whose sheet is up with
 *      no answer, each outcome of a sheet, the app closed and started again (with a sheet up: the quote is
 *      read back as a sheet that was left, and play goes on from what the start read), a transaction
 *      arriving later (a fresh id, one already granted, one a quote knew, one the store dates before any
 *      Buy), a listing (fresh, not fresh, far in the future), a receipt and a line closed: each against
 *      what the screens can see, and after every step the step
 *      invariants (at most three quotes of a product stand and three old ones in each group, the ledger
 *      never shorter, every Moonstone booked, what the paid entries gave equal to what was booked as bought),
 *      and after every action a save and a load that keep the card, the Moon Pack and `merge.paid` exactly, but for
 *      the one thing a load knows (1.4, "At a load"): no sheet can be up, so a quote saved `open` is read back as a
 *      sheet that was left (old, told, still matched; its group keeps its newest three), and a second load changes
 *      nothing more;
 *    - every ticket drawn (by the tick, the opening script or "Call the dragon") inside bounds (a)
 *      to (d) on the exact state it was drawn on (`checkBounds`);
 *    - a ticket's lines never change, its shown price never falls, and the paid price is the shown
 *      one (M19, M26);
 *    - a refused action returns the same object, and only a refused one (predicates from what a
 *      screen can see);
 *    - tick(a + b) = tick(a) then tick(b), and = stepping event by event, around the actions.
 */
import { describe, expect, it } from 'vitest';
import { FIXTURE_NOW, MERGE_TEST_ROUND2, fixtureDay, fixtureProblems, freshState, mergeFixtures, mergeSellingConfig, paidAsLoaded, testPrng } from '../fixtures/merge';
import * as R from '../merge';

/**
 * The frozen test content selling the second round's products (docs/design/market-round2.md), with a
 * SHORT Loyalty Card (five rewards, full at 40 marks) so that the long player fills several cards and
 * takes "Next card", and a Moon Pack that grows FOUR times as fast as the shipped one (4 a ticket, 12
 * for the gold one; its start, its minimum and its cap as shipped), so that it is for sale, full and
 * bought many times in a run of a few hundred paid tickets. The scripted hand of part 1 never claims
 * and never buys, so it plays as on the plain content.
 */
const cfg = mergeSellingConfig({
  shop: {
    ...MERGE_TEST_ROUND2.shop,
    moonPack: { ...MERGE_TEST_ROUND2.shop.moonPack, ticket: 4, gold: 12 },
    card: {
      marks: { ticket: 1, gold: 3 },
      tiers: [
        { at: 4, free: { stones: 2, sparks: 0 }, moon: { stones: 10, sparks: 0 } },
        { at: 10, free: { stones: 2, sparks: 0 }, moon: { stones: 10, sparks: 0 } },
        { at: 18, free: { stones: 0, sparks: 1 }, moon: { stones: 12, sparks: 1 } },
        { at: 28, free: { stones: 3, sparks: 0 }, moon: { stones: 10, sparks: 0 } },
        { at: 40, free: { stones: 5, sparks: 1 }, moon: { stones: 20, sparks: 2 } },
      ],
    },
  },
});
const CARD_FULL = 40;
/** What the merge block names: the six packs smallest first, the Moon Pack, the Moon Card (`NAMED`, not `P`: the long player's `P` is the derived values of 2.3). */
const NAMED = cfg.merge.products;
/** The eight products sold by quote (docs/design/market-round2.md 1.3). */
const QUOTED: readonly string[] = [...NAMED.packs, NAMED.moonPack, NAMED.moonCard];
const HOUR_MS = 3_600_000;
/** The device's clock and the store's for the purchases: the fixtures' wall clock (a day every 576 s of play), so the 24 hours of a waiting quote and the 72 store hours pass many times in a run. */
const wall = (g: R.MergeGame) => Math.floor(fixtureDay(g));
const INCOME: readonly R.CoinSource[] = ['ticket', 'gift', 'till', 'basket', 'away', 'pouch'];
/** The sum of a ledger's entries (the Moonstone ledger `mstats.stones`). */
const total = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const OUT: readonly R.CoinSource[] = ['spend', 'undo'];

const goodAt = (g: R.MergeGame, i: number) => {
  const x = g.merge.board[i];
  return R.isGood(x) ? x : null;
};
const clockOf = (g: R.MergeGame) => g.stats.playSeconds;

/** Cells holding (c, k). */
function cellsOf(g: R.MergeGame, c: number, k: number): number[] {
  const out: number[] = [];
  g.merge.board.forEach((x, i) => R.isGood(x) && x.c === c && x.k === k && out.push(i));
  return out;
}

/** The lowest identical pair below tier 8 (a merge), or null. */
function lowestPair(g: R.MergeGame, chain?: number): [number, number] | null {
  let best: [number, number, number] | null = null;
  const seen = new Map<number, number>();
  g.merge.board.forEach((x, i) => {
    if (!R.isGood(x) || x.k >= R.TIERS || (chain !== undefined && x.c !== chain)) return;
    const key = x.c * 8 + x.k;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i);
    else if (!best || x.k < best[2]) best = [j, i, x.k];
  });
  return best ? [best[0], best[1]] : null;
}

/** A delivery: a good on the board that an unfilled line wants, as [cell, target code]; tickets before the Festival (only the opening script's with `scripted`). */
function delivery(g: R.MergeGame, scripted = false): [number, R.TargetCode] | null {
  const wanted = (code: R.TargetCode) => code >= R.TARGET_COUNTER && (!scripted || (code < R.TARGET_FESTIVAL && !!g.merge.counters[code - R.TARGET_COUNTER]?.ticket?.scripted));
  for (let i = 0; i < g.merge.board.length; i++) {
    const t = R.isGood(g.merge.board[i]) ? R.targetsFor(cfg, g, i).find(wanted) : undefined;
    if (t !== undefined) return [i, t];
  }
  return null;
}

// ============================================================================================ 1. the first ten minutes

/** The first ten minutes of `seed`'s new game (see the file comment); returns what happened when. */
function firstMinutes(seed: number) {
  {
    let g = freshState(cfg, seed);
    const times: Record<string, number> = {};
    const mark = (what: string) => (times[what] ??= clockOf(g));
    const paid: { id: number; coins: number; gold: boolean; at: number }[] = [];
    let luckyOpening = false;
    const ACT = 1.5;
    const check = () => expect(fixtureProblems(cfg, g, { afterPlay: true }), `at ${clockOf(g)} s`).toEqual([]);
    const onEvents = (ev: R.MergeEvent[]) => {
      for (const e of ev) {
        if (e.type === 'ticketPaid') paid.push({ id: e.ticket.id, coins: e.coins, gold: e.ticket.gold, at: clockOf(g) });
        if (e.type === 'paradeArrive') mark('parade');
        if (e.type === 'giftEarned') mark('giftEarned');
      }
    };
    const tick = (dt: number) => {
      const ev: R.MergeEvent[] = [];
      g = R.advanceMerge(cfg, g, dt, 0, ev);
      onEvents(ev);
      check();
    };
    /** One player action; it must be accepted (a new object), then the hand rests ACT seconds. */
    const act = (what: string, f: (x: R.MergeGame, ev: R.MergeEvent[]) => R.MergeGame) => {
      const ev: R.MergeEvent[] = [];
      const next = f(g, ev);
      expect(next, what).not.toBe(g);
      g = next;
      onEvents(ev);
      check();
      tick(ACT);
    };
    const drop = (from: number, code: R.TargetCode) => (x: R.MergeGame, ev: R.MergeEvent[]) => R.dropAt(cfg, x, from, R.decodeTarget(code), ev).game;

    // 0:00. Six Pepper Skewers (M18), the fox holds a Twin Skewer ticket (+12), the hedgehog waits for the first merge.
    expect(cellsOf(g, 0, 1)).toHaveLength(6);
    const fox = g.merge.counters[0].ticket!;
    expect(cfg.merge.tickets.customers[fox.customer]).toBe('fox');
    expect(fox.lines).toEqual([{ c: 0, k: 2, filled: false }]);
    expect(R.ticketPrice(cfg, g, fox)).toBe(12);
    expect(g.merge.counters[1].ticket).toBeNull();
    expect(R.hintsFor(cfg, g)[0]).toMatchObject({ kind: 'drag', id: 'merge:0:1' });
    expect(g.cash).toBe(0);

    // The first merge: a Twin Skewer (a Ladder Book stamp, no coins; a Glazed one on a Lucky roll, 1 in 25);
    // the hedgehog steps up with a Glazed Skewer (+29).
    const [a, b] = lowestPair(g)!;
    const first = R.dropAt(cfg, g, a, { kind: 'cell', cell: b });
    expect(first.result.kind).toBe('merge');
    luckyOpening = first.result.kind === 'merge' && first.result.lucky;
    act('the first merge', () => first.game);
    expect(goodAt(g, b)).toEqual({ c: 0, k: luckyOpening ? 3 : 2 });
    expect(g.merge.book[0][1]).toBe(true); // a tier Lucky skipped is stamped too
    expect(g.cash).toBe(0);
    const hedgehog = g.merge.counters[1].ticket!;
    expect(cfg.merge.tickets.customers[hedgehog.customer]).toBe('hedgehog');
    expect(hedgehog.lines).toEqual([{ c: 0, k: 3, filled: false }]);
    expect(R.ticketPrice(cfg, g, hedgehog)).toBe(29);
    expect(R.checkBounds(cfg, g, 1, hedgehog.lines, { scripted: true })).toEqual({ a: false, bOutput: false, bHand: false, c: false, d: false });

    // Both scripted tickets from the opening board (2.7: they need exactly 6 Pepper Skewers): deliver, else merge.
    const scriptedPaid = () => paid.filter((p) => p.id === fox.id || p.id === hedgehog.id);
    while (scriptedPaid().length < 2) {
      const d = delivery(g, true);
      if (d) act('deliver a scripted ticket', drop(d[0], d[1]));
      else if (lowestPair(g, 0)) act('merge toward the scripted tickets', drop(...lowestPair(g, 0)!));
      else tick(ACT); // another counter's ticket took a good the script needed: wait for the next drop
    }
    // The first coins come from the first ticket, under 15 s (gate 1, 10.1 item 1).
    expect(paid[0].at).toBeLessThanOrEqual(15);
    expect(scriptedPaid().map((p) => [p.id, p.coins]).sort((x, y) => x[0] - y[0])).toEqual([
      [fox.id, 12],
      [hedgehog.id, 29],
    ]);
    expect(g.cash).toBe(paid.reduce((a, p) => a + p.coins, 0)); // nothing else paid yet: no merge, discovery or lantern pays
    expect(g.merge.script).toBe('done');

    // Then a plain hand until the first Parade is paid and a gift box opened: the scripted purchases
    // of 3.1 in order as soon as each is affordable, deliver, the gift box, the advised purchase,
    // merge the lowest pair, the Basket only when the board is deadlocked.
    const goals: [string, (x: R.MergeGame) => R.MergeGame][] = [
      ['gear2', (x) => R.levelGear(cfg, x, 0)],
      ['shutter', (x) => R.openShutter(cfg, x, 0)],
      ['tea', (x) => R.openStall(cfg, x, 1)],
      ['minder', (x) => R.hireMinder(cfg, x, 0)],
    ];
    for (let n = 0; n < 2000 && !(paid.some((p) => p.gold) && times.giftOpened !== undefined && clockOf(g) >= 600); n++) {
      const goal = goals.find(([what]) => times[what] === undefined);
      if (goal) {
        const next = goal[1](g);
        if (next !== g) {
          mark(goal[0]);
          act(goal[0], () => next);
          continue;
        }
      }
      const d = delivery(g);
      if (d) {
        act('deliver', drop(d[0], d[1]));
        continue;
      }
      if (g.merge.gift.boxes.length) {
        const box = g.merge.gift.boxes[0];
        const cash = g.cash;
        act('open the gift box', (x, ev) => R.openGiftBox(cfg, x, ev));
        mark('giftOpened');
        expect(g.cash).toBe(cash + box.coins * box.slots.filter((s) => s.kind === 'coins').length);
        continue;
      }
      if (!goal) {
        const adv = R.advice(cfg, g);
        if (adv && adv.cost > 0 && adv.cost <= g.cash) {
          const buy: Partial<Record<R.AdviceKind, (x: R.MergeGame, t: number) => R.MergeGame>> = {
            gear: (x, t) => R.levelGear(cfg, x, t),
            stall: (x, t) => R.levelStall(cfg, x, t),
            minderHire: (x, t) => R.hireMinder(cfg, x, t),
            minderLevel: (x, t) => R.levelMinder(cfg, x, t),
            openStall: (x, t) => R.openStall(cfg, x, t),
            shutter: (x, t) => R.openShutter(cfg, x, t),
          };
          const f = buy[adv.kind];
          if (f && adv.target !== null) {
            act(`advised ${adv.kind}`, (x) => f(x, adv.target!));
            continue;
          }
        }
      }
      const pair = lowestPair(g);
      if (pair) {
        act('merge', drop(pair[0], pair[1]));
        continue;
      }
      const basket = R.basketCell(cfg, g);
      if (basket !== null) {
        act('the Basket (deadlock)', drop(basket, R.TARGET_BASKET));
        continue;
      }
      tick(ACT);
    }
    console.log(`[play] seed ${seed} first minutes (s): ${Object.entries(times).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}; tickets paid by 10:00: ${paid.filter((p) => p.at <= 600).length}${luckyOpening ? '; the first merge was Lucky' : ''}`);
    // 3.1's order: the first gear level, then a shutter, then Tea, then a minder.
    expect(times.gear2).toBeLessThan(times.shutter);
    expect(times.shutter).toBeLessThan(times.tea);
    expect(times.tea).toBeLessThan(times.minder);
    expect(times.minder).toBeLessThan(600);
    expect(g.merge.chains[1].open).toBe(true);
    // The first Parade: due at season clock 360 s, a gold ticket, paid by the hand.
    expect(times.parade).toBeGreaterThanOrEqual(cfg.merge.parade.first);
    expect(paid.some((p) => p.gold)).toBe(true);
    expect(times.giftOpened).toBeGreaterThan(times.giftEarned);
    expect(g.merge.feats.tickets).toBeGreaterThanOrEqual(cfg.merge.gift.every);
    expect(g.merge.lanterns).toContain(1); // three tickets: a third counter
    expect(g.merge.counters.length).toBeGreaterThanOrEqual(3);
    return { times, luckyOpening };
  }
}

describe('the first ten minutes, played as 3.1 by a scripted hand', () => {
  it('merge, the fox, the hedgehog, gear level 2, a shutter, Tea, a minder, a gift box, the first Parade', () => {
    // M42: no merge of the opening is Lucky, on any seed (seed 12345's first merge rolled Lucky before M42).
    for (const seed of [4, 12345, 99, 7, 2026]) expect(firstMinutes(seed).luckyOpening).toBe(false);
  }, 120_000);
});

describe('the opening script is deterministic on every seed (M42, regression of the integration check)', () => {
  /** The opening of `seed` played by the shortest hand: merge the lowest pair, deliver to a scripted ticket. */
  function opening(seed: number) {
    let g = freshState(cfg, seed);
    const goals: string[] = [];
    const ordinary: { id: number; at: number }[] = [];
    let hedgehogPaidAt: number | null = null;
    let lucky = false;
    for (let n = 0; n < 60 && hedgehogPaidAt === null; n++) {
      const adv = R.advice(cfg, g);
      goals.push(adv ? `${adv.kind}:${adv.target}` : 'none');
      const ev: R.MergeEvent[] = [];
      const d = delivery(g, true);
      const pair = lowestPair(g, 0);
      if (d) g = R.dropAt(cfg, g, d[0], R.decodeTarget(d[1]), ev).game;
      else if (pair) {
        const res = R.dropAt(cfg, g, pair[0], { kind: 'cell', cell: pair[1] }, ev);
        if (res.result.kind === 'merge' && res.result.lucky) lucky = true;
        g = res.game;
      }
      g = R.advanceMerge(cfg, g, 1.5, 0, ev);
      for (const e of ev) {
        if (e.type === 'ticketDrawn' && !e.ticket.scripted) ordinary.push({ id: e.ticket.id, at: clockOf(g) });
        if (e.type === 'ticketPaid' && e.ticket.scripted && cfg.merge.tickets.customers[e.ticket.customer] === 'hedgehog') hedgehogPaidAt = clockOf(g);
      }
      expect(fixtureProblems(cfg, g, { afterPlay: true }), `seed ${seed} at ${clockOf(g)}`).toEqual([]);
    }
    return { g, goals, ordinary, hedgehogPaidAt, lucky };
  }

  it('on 300 seeds: no Lucky merge, both scripted tickets paid from the 6 opening goods, no ordinary ticket before the hedgehog is paid, the goal line on the tickets', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const o = opening(seed);
      expect(o.lucky, `seed ${seed}`).toBe(false);
      expect(o.hedgehogPaidAt, `seed ${seed}: the hedgehog paid from the opening board`).not.toBeNull();
      expect(o.hedgehogPaidAt!, `seed ${seed}`).toBeLessThanOrEqual(20); // M18: the first 20 s are merges and two paid tickets
      expect(o.g.merge.script).toBe('done');
      expect(o.ordinary, `seed ${seed}: an ordinary ticket while the script waited`).toEqual([]);
      // Every goal before the first coins is a scripted ticket (never a lantern, M42 with 2.10).
      const beforeCoins = o.goals.slice(0, 2);
      for (const goal of beforeCoins) expect(goal, `seed ${seed}`).toMatch(/^fillTicket:/);
      // The first ordinary ticket comes refillDelay after the hedgehog's is paid (at most one tick later).
      let g = o.g;
      let first: number | null = null;
      for (let n = 0; n < 20 && first === null; n++) {
        const ev: R.MergeEvent[] = [];
        g = R.advanceMerge(cfg, g, 0.5, 0, ev);
        const drawn = ev.find((e) => e.type === 'ticketDrawn');
        if (drawn) first = clockOf(g);
      }
      expect(first, `seed ${seed}`).not.toBeNull();
      expect(first! - o.hedgehogPaidAt!).toBeGreaterThanOrEqual(cfg.merge.tickets.refillDelay - 1.5 - 1e-9);
      expect(first! - o.hedgehogPaidAt!).toBeLessThanOrEqual(cfg.merge.tickets.refillDelay + 0.5 + 1e-9);
    }
  }, 120_000);

  it('a scripted ticket sent off with "Not tonight" holds the counter while the other waits, and ends the script when it was the last', () => {
    let g = freshState(cfg, 4);
    const [a, b] = lowestPair(g)!;
    g = R.dropAt(cfg, g, a, { kind: 'cell', cell: b }).game; // the hedgehog steps up
    expect(g.merge.script).toBe('hedgehog');
    g = R.notTonight(cfg, g, 0);
    expect(g.merge.counters[0]).toMatchObject({ ticket: null, refillAt: null, blockedAt: null });
    expect(g.merge.script).toBe('hedgehog');
    g = R.advanceMerge(cfg, g, 30, 0);
    expect(g.merge.counters[0].ticket).toBeNull();
    g = R.notTonight(cfg, g, 1);
    expect(g.merge.script).toBe('done');
    expect(g.merge.counters.every((ct) => ct.ticket || ct.refillAt === clockOf(g) + cfg.merge.tickets.refillDelay)).toBe(true);
    expect(fixtureProblems(cfg, g, { afterPlay: true })).toEqual([]);
  });
});

// ============================================================================================ 2. the long random player

type Kind =
  | 'merge'
  | 'deliver'
  | 'festival'
  | 'move'
  | 'anyDrop'
  | 'basket'
  | 'undo'
  | 'levelGear'
  | 'levelStall'
  | 'hireMinder'
  | 'levelMinder'
  | 'openStall'
  | 'openShutter'
  | 'advised'
  | 'notTonight'
  | 'fillLine'
  | 'gearRush'
  | 'callDragon'
  | 'giftBox'
  | 'close'
  | 'away'
  | 'pouch'
  | 'sparks'
  | 'adStones'
  | 'stonesAd'
  | 'giftDouble'
  | 'daily'
  | 'claimCard'
  | 'nextCard'
  | 'buy'
  | 'quote'
  | 'settle'
  | 'restart'
  | 'arrive'
  | 'listing'
  | 'seen'
  | 'told';

/** Lines and the highest shown price of every ticket seen, by id. */
type Seen = Map<number, { lines: string; price: number }>;

interface Run {
  g: R.MergeGame;
  seen: Seen;
  accepted: Map<Kind, number>;
  refused: Map<Kind, number>;
  drawn: number;
  /** Every event type the rules reported. */
  events: Set<R.MergeEvent['type']>;
  closes: number;
  ticks: number;
  splits: number;
  /** Transaction ids made so far (each new one is `tx-<n>`). */
  tx: number;
  /** What the purchase actions came to, by case (`settle:pending`, `arrive:fresh:granted`, `gave:moonPack`, ...). */
  paid: Map<string, number>;
  /** The ids of the quotes a restart read as sheets that were left (their sheets were up when the app was closed). */
  left: Set<string>;
}

const linesKey = (t: R.Ticket) => JSON.stringify(t.lines.map((l) => [l.c, l.k, !!l.stretch]));
const ok = { a: false, bOutput: false, bHand: false, c: false, d: false };

/** The checks of every step: invariants, cash, the coins' sources, lines and prices of the tickets out. */
function checkStep(run: Run, before: R.MergeGame, after: R.MergeGame, what: string): void {
  expect(fixtureProblems(cfg, after, { afterPlay: true }), what).toEqual([]);
  expect(Number.isFinite(after.cash) && after.cash >= 0, `${what}: cash ${after.cash}`).toBe(true);
  // Moonstones: whole, never negative, every change booked by the mode, a pack bought with money included (it is granted
  // by its transaction's id and booked as 'pack': docs/design/market-round2.md 1.4).
  expect(Number.isInteger(after.gems) && after.gems >= 0, `${what}: gems ${after.gems}`).toBe(true);
  expect(after.gems - before.gems, `${what}: Moonstones moved`).toBe(total(after.merge.mstats.stones) - total(before.merge.mstats.stones));
  expect(after.merge.perks, what).toEqual(R.perksFor(cfg, after.entitlements.products));
  // The Loyalty Card and the Moon Pack move only in the player's own actions: never in a tick, never while away.
  if (what.startsWith('tick ') || what.startsWith('away ')) {
    expect(after.merge.card, what).toEqual(before.merge.card);
    expect(after.merge.moonPack, what).toEqual(before.merge.moonPack);
    expect(after.merge.paid, what).toBe(before.merge.paid);
  }
  // The purchases, after every step (the step invariants of 1.4): the ledger of granted transactions is never shorter
  // and keeps its order; at most three quotes of a product stand and at most three old ones in each of its two groups;
  // the Moonstones the paid entries gave are those booked as bought.
  const led = after.merge.paid.ledger;
  const was = before.merge.paid.ledger;
  if (led !== was) expect(led.slice(0, was.length).map((e) => e.txId), `${what}: the ledger`).toEqual(was.map((e) => e.txId));
  for (const product of new Set(after.merge.paid.pending.map((q) => q.product))) {
    const qs = R.quotesOf(after, product);
    expect(qs.filter((q) => q.state !== 'old').length, `${what}: quotes of ${product} standing`).toBeLessThanOrEqual(3);
    expect(R.standingQuotes(after, product), what).toBe(qs.filter((q) => q.state !== 'old').length);
    expect(qs.filter((q) => q.state === 'old' && q.wait !== null).length, `${what}: old quotes of ${product} that waited`).toBeLessThanOrEqual(3);
    expect(qs.filter((q) => q.state === 'old' && q.wait === null).length, `${what}: old quotes of ${product} that were left`).toBeLessThanOrEqual(3);
  }
  const gave = (kind: R.PaidWhat['kind']) => led.reduce((a, e) => a + (e.what.kind === kind ? e.gave.stones : 0), 0);
  expect(after.merge.mstats.stones.pack, `${what}: booked as packs`).toBe(gave('pack'));
  expect(after.merge.mstats.stones.moonPack, `${what}: booked from the Moon Pack`).toBe(gave('moonPack'));
  // A save written after any action reads back with the Loyalty Card, the Moon Pack and `merge.paid` exactly as they are:
  // the three readers of a load change nothing in a state the rules made (a tick never touches the three), but for the one
  // thing a load knows (1.4, "At a load"): no sheet can be up, so each quote the save holds `open` is a sheet that was
  // left. It is old, told and of the group that was left, and that group keeps its newest three (`paidAsLoaded` says it
  // without the reader). Nothing else moves, and a second save and load change nothing more.
  if (!what.startsWith('tick ')) {
    const paid = after.merge.paid;
    const loaded = R.readKept(cfg, JSON.parse(JSON.stringify(after.merge)));
    const expected = paidAsLoaded(paid);
    expect(loaded, `${what}: a save and a load`).toEqual({ card: after.merge.card, moonPack: after.merge.moonPack, paid: expected });
    expect(R.readKept(cfg, JSON.parse(JSON.stringify(loaded))), `${what}: a second save and load`).toEqual(loaded);
    const open = paid.pending.filter((q) => q.state === 'open');
    // Without a quote open the save reads back exactly; with one, exactly those quotes moved, and only to be old and told.
    if (!open.length) expect(expected, `${what}: no sheet is up`).toEqual(paid);
    else if (after !== before) {
      count(run, 'load:left');
      if (expected.pending.length < paid.pending.length) count(run, 'load:fourth');
    }
    for (const q of loaded.paid.pending) {
      const was = paid.pending.find((o) => o.id === q.id);
      expect(q, `${what}: ${q.id} after a save and a load`).toEqual(was?.state === 'open' ? { ...was, state: 'old', wait: null, told: true } : was);
    }
    // After that start nothing stands for a sheet that was up: each product's standing count is its waiting quotes alone,
    // and what the game holds did not move (the three blocks are all a load reads here).
    const started: R.MergeGame = { ...after, merge: { ...after.merge, ...loaded } };
    for (const product of new Set(open.map((q) => q.product))) {
      const waiting = paid.pending.filter((q) => q.product === product && q.state === 'waiting').length;
      expect(R.standingQuotes(started, product), `${what}: ${product} after a save and a load`).toBe(waiting);
      if (!waiting) expect(R.paidView(cfg, started, product, wall(after)), `${what}: ${product} after a save and a load`).toMatchObject({ standing: 0, waiting: false });
      expect(R.quotesOf(started, product).filter((q) => q.state === 'old' && q.wait === null).length, `${what}: sheets of ${product} that were left`).toBeLessThanOrEqual(3);
    }
  }
  if (after.merge.season === before.merge.season) {
    const a = before.merge.mstats.coins;
    const b = after.merge.mstats.coins;
    let booked = 0;
    for (const s of Object.keys(b) as R.CoinSource[]) {
      const d = b[s] - a[s];
      if (d === 0) continue;
      booked += d;
      if (INCOME.includes(s)) expect(d, `${what}: ${s}`).toBeGreaterThan(0);
      else {
        expect(OUT, `${what}: source ${s}`).toContain(s);
        expect(d, `${what}: ${s}`).toBeLessThan(0);
      }
    }
    expect(Object.keys(b).sort(), what).toEqual([...INCOME, ...OUT].sort());
    expect(Math.abs(after.cash - before.cash - booked), `${what}: cash moved ${after.cash - before.cash}, booked ${booked}`).toBeLessThanOrEqual(1e-6 * Math.max(1, after.cash));
  }
  for (const ct of after.merge.counters) {
    const t = ct.ticket;
    if (!t) continue;
    const price = R.ticketPrice(cfg, after, t);
    const prev = run.seen.get(t.id);
    if (prev) {
      expect(linesKey(t), `${what}: ticket ${t.id} lines`).toBe(prev.lines);
      expect(price, `${what}: ticket ${t.id} price fell`).toBeGreaterThanOrEqual(prev.price);
    }
    run.seen.set(t.id, { lines: linesKey(t), price: Math.max(price, prev?.price ?? 0) });
  }
}

/** Every ticket an action or an event drew, checked on the state it was drawn on. */
function checkDrawn(run: Run, state: R.MergeGame, ev: readonly R.MergeEvent[], opts: { scripted?: boolean } = {}): void {
  for (const e of ev) {
    if (e.type !== 'ticketDrawn') continue;
    run.drawn++;
    expect(run.seen.has(e.ticket.id), `ticket ${e.ticket.id} drawn twice`).toBe(false);
    const f = R.checkBounds(cfg, state, e.counter, e.ticket.lines, { parade: e.ticket.gold, scripted: opts.scripted || !!e.ticket.scripted });
    expect(f, `ticket ${e.ticket.id} (${linesKey(e.ticket)}) at ${clockOf(state)} s`).toEqual(ok);
  }
}

/**
 * A tick of `dt` three ways: in one call, split at `a`, and event by event (checking every ticket
 * drawn on the exact state before its refill). All three must be the same game with the same events.
 */
function tickThreeWays(run: Run, g: R.MergeGame, dt: number, a: number): R.MergeGame {
  const evOne: R.MergeEvent[] = [];
  const one = R.advanceMerge(cfg, g, dt, 0, evOne);
  const evSplit: R.MergeEvent[] = [];
  const split = R.advanceMerge(cfg, R.advanceMerge(cfg, g, a, 0, evSplit), dt - a, 0, evSplit);
  expect(split, `tick(${a} + ${dt - a}) at ${clockOf(g)}`).toEqual(one);
  expect(evSplit).toEqual(evOne);
  run.splits++;
  // Event by event (2.4): the queue's next event at its own time, then the clock to the end.
  const end = clockOf(g) + dt;
  let x = g;
  const evSteps: R.MergeEvent[] = [];
  for (let n = 0; n < 1_000_000; n++) {
    const e = R.nextEvent(cfg, x, end);
    if (!e) break;
    const at = x.stats.playSeconds === e.at ? x : { ...x, stats: { ...x.stats, playSeconds: e.at } };
    const ev: R.MergeEvent[] = [];
    x = R.runEvent(cfg, at, e, ev);
    checkDrawn(run, at, ev);
    evSteps.push(...ev);
  }
  x = x.stats.playSeconds === end ? x : { ...x, stats: { ...x.stats, playSeconds: end } };
  expect(x, `event stepping over ${dt} s at ${clockOf(g)}`).toEqual(one);
  expect(evSteps).toEqual(evOne);
  for (const e of evOne) run.events.add(e.type);
  run.ticks++;
  checkStep(run, g, one, `tick at ${clockOf(g)}`);
  return one;
}

/** Dyadic times keep the split exact (2.4; MECHANICS's note: equal clock values at the split points). */
const q = (x: number) => Math.max(1 / 64, Math.round(x * 64) / 64);

const count = (run: Run, what: string) => run.paid.set(what, (run.paid.get(what) ?? 0) + 1);

/**
 * The quote a LATER arrival uses up, said as section 1.4 says it: never an id in the ledger;
 * else, of the quotes of its product (the list's order) whose `known` lacks the id and whose
 * `askedMs` is not more than an hour after the store's date of the transaction (when it has one),
 * the newest that waits or waited for the store, and only with none the newest whose sheet was left.
 */
function quoteOf(g: R.MergeGame, a: { productId: string; txId: string; purchasedMs: number | null }): R.PendingQuote | null {
  if (g.merge.paid.ledger.some((e) => e.txId === a.txId)) return null;
  const fits = (q: R.PendingQuote) => q.product === a.productId && !q.known.includes(a.txId) && (a.purchasedMs === null || q.askedMs - a.purchasedMs <= HOUR_MS);
  const newest = [...g.merge.paid.pending].reverse();
  return newest.find((q) => fits(q) && (q.state === 'waiting' || q.wait !== null)) ?? newest.find(fits) ?? null;
}

/**
 * A transaction used up the quote `q`: the quote is gone, the ledger's new entry names it and keeps
 * what was given for it, the other quotes of the product know the id, and what it gave is what the
 * views showed on the game before it (`before`): a pack's Moonstones, the Moon Pack's contents and
 * never less than a button showed, the Moon Card by the four cases of 1.4. The sheet's own result
 * (`own`) is given exactly what its own quote froze. A later arrival is given the largest amount
 * any quote kept for the product froze (1.4, "Grant"): when another quote's figure gives it more
 * than it would have had, that quote and `q` have exchanged what they froze.
 */
function checkGranted(run: Run, before: R.MergeGame, after: R.MergeGame, q: R.PendingQuote, txId: string, own: boolean, what: string): void {
  const m = before.merge;
  const entry = after.merge.paid.ledger[after.merge.paid.ledger.length - 1];
  expect(after.merge.paid.ledger.length, what).toBe(m.paid.ledger.length + 1);
  expect(entry, what).toMatchObject({ txId, product: q.product, quote: q.id, seen: own });
  expect(after.merge.paid.pending.some((p) => p.id === q.id), what).toBe(false);
  expect(after.merge.paid.n, what).toBeGreaterThanOrEqual(m.paid.n);
  for (const o of R.quotesOf(after, q.product)) expect(o.known, `${what}: ${o.id} knows the granted id`).toContain(txId);
  // The amount a quote froze, as a grant compares them (the Moon Card freezes none), the largest any quote kept for the
  // product froze, and what this purchase would have had from its own quote alone (the Moon Pack gives all it holds).
  const amount = (w: R.PaidWhat) => (w.kind === 'pack' ? w.stones : w.kind === 'moonPack' ? Math.min(cfg.merge.shop.moonPack.cap, w.shown) : 0);
  const largest = Math.max(...R.quotesOf(before, q.product).map((o) => amount(o.what)));
  const alone = Math.max(amount(q.what), q.what.kind === 'moonPack' ? m.moonPack.stones : 0);
  const larger = !own && q.what.kind !== 'moonCard' && largest > alone;
  // Every other quote is as it was, in its place: another product's untouched; one of this product knows the id now;
  // at most ONE of them took over the earlier date bound of the quote that was used up (never a later one); and when a
  // later arrival was given another quote's larger figure, that ONE quote (the oldest that held it) holds `q`'s own instead.
  const others = m.paid.pending.filter((p) => p.id !== q.id);
  expect(after.merge.paid.pending.map((p) => p.id), what).toEqual(others.map((p) => p.id));
  let heirs = 0;
  let gave = 0;
  after.merge.paid.pending.forEach((o, k) => {
    const was = others[k];
    if (o.product !== q.product) {
      expect(o, `${what}: ${o.id}`).toBe(was);
      return;
    }
    expect({ ...o, askedMs: was.askedMs, known: was.known, what: was.what }, `${what}: ${o.id}`).toEqual(was);
    expect(o.known, `${what}: ${o.id}`).toEqual(was.known.includes(txId) ? was.known : [...was.known, txId]);
    if (o.what !== was.what) {
      gave++;
      expect(larger, `${what}: ${o.id} gave what it froze`).toBe(true);
      expect(amount(was.what), `${what}: ${o.id} held the largest`).toBe(largest);
      expect(others.findIndex((p) => p.product === q.product && amount(p.what) === largest), `${what}: ${o.id} is the oldest that held it`).toBe(k);
      expect(o.what, `${what}: ${o.id} keeps the used-up quote's own`).toBe(q.what);
      expect(entry.what, `${what}: the entry keeps what was given`).toBe(was.what);
    }
    if (o.askedMs === was.askedMs) return;
    heirs++;
    expect(o.askedMs, `${what}: ${o.id} took over the bound`).toBe(q.askedMs);
    expect(q.askedMs, `${what}: ${o.id}`).toBeLessThan(was.askedMs);
  });
  expect(heirs, what).toBeLessThanOrEqual(1);
  if (heirs) count(run, 'gave:bound');
  expect(gave, `${what}: quotes that gave what they froze`).toBe(larger ? 1 : 0);
  if (!larger) expect(entry.what, what).toBe(q.what);
  else count(run, 'gave:larger');
  // A quote a restart read as a sheet that was left is matched like any other (the purchase paid at that sheet is given).
  if (run.left.has(q.id)) {
    expect([q.state, q.wait, q.told, own], what).toEqual(['old', null, true, false]);
    count(run, 'gave:left');
  }
  const stones = R.stonesOf(after) - R.stonesOf(before);
  const sparks = after.merge.luckySparks - m.luckySparks;
  expect([entry.gave.stones, entry.gave.sparks], what).toEqual([stones, sparks]);
  const none = { stones: 0, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 };
  if (q.what.kind === 'pack') {
    expect(q.what.stones, what).toBe(R.packStones(cfg, q.product));
    expect(entry.gave, what).toEqual({ ...none, stones: own ? q.what.stones : largest });
    expect([after.merge.card, after.merge.moonPack], what).toEqual([m.card, m.moonPack]);
    count(run, 'gave:pack');
  } else if (q.what.kind === 'moonPack') {
    // Everything it holds, and never less than its own button showed; a later arrival never less than ANY kept quote's
    // button showed; and one grant never more than the cap.
    expect(entry.gave, what).toEqual({ ...none, stones: Math.max(m.moonPack.stones, own ? q.what.shown : largest) });
    expect(entry.gave.stones, what).toBeGreaterThanOrEqual(q.what.shown);
    expect(entry.gave.stones, what).toBeLessThanOrEqual(cfg.merge.shop.moonPack.cap);
    expect(q.what.shown, what).toBeGreaterThanOrEqual(cfg.merge.shop.moonPack.min);
    expect(after.merge.moonPack, what).toEqual({ stones: 0, bought: m.moonPack.bought + 1 });
    expect(after.merge.card, what).toEqual(m.card);
    count(run, m.moonPack.stones >= q.what.shown ? 'gave:moonPack' : 'gave:moonPack:shown');
  } else {
    const v = R.cardView(cfg, before);
    const quoted = q.what.card;
    const hadOne = m.paid.ledger.some((e) => e.what.kind === 'moonCard' && e.gave.card === quoted && !e.gave.banked);
    expect(quoted, what).toBeLessThanOrEqual(m.card.n);
    expect(after.merge.moonPack, what).toEqual(m.moonPack);
    if (quoted < m.card.n && !hadOne) {
      // The card was left: its whole Moon side at once, and the card the player is on as it was.
      expect(entry.gave, what).toEqual({ ...none, stones: v.moonAllStones, sparks: v.moonAllSparks, card: quoted });
      expect(after.merge.card, what).toEqual(m.card);
      count(run, 'gave:moonCard:whole');
    } else if (!m.card.moon) {
      expect(entry.gave, what).toEqual({ ...none, card: m.card.n, readyStones: v.moonNowStones, readySparks: v.moonNowSparks });
      expect(after.merge.card, what).toEqual({ ...m.card, moon: true });
      // What became ready is what the card's own Claim now gives more than before.
      const now = R.cardView(cfg, after);
      expect([now.claimStones - v.claimStones, now.claimSparks - v.claimSparks], what).toEqual([v.moonNowStones, v.moonNowSparks]);
      count(run, quoted < m.card.n ? 'gave:moonCard:second' : 'gave:moonCard:on');
    } else {
      expect(entry.gave, what).toEqual({ ...none, banked: true });
      expect(after.merge.card, what).toEqual({ ...m.card, banked: m.card.banked + 1 });
      count(run, 'gave:moonCard:kept');
    }
  }
}

/** One random legal action of `kind`, with the rules' verdict checked against what the screens can see. */
function actOnce(run: Run, kind: Kind, r: () => number): void {
  const g = run.g;
  const m = g.merge;
  const P = R.mergeParams(cfg, g);
  const ev: R.MergeEvent[] = [];
  const clock = clockOf(g);
  const randCell = () => Math.floor(r() * R.BOARD_CELLS);
  const goods = m.board.map((x, i) => (R.isGood(x) ? i : -1)).filter((i) => i >= 0);
  const anyGood = () => goods[Math.floor(r() * goods.length)];
  let out: R.MergeGame = g;
  let refusedBy: boolean;
  const chainR = Math.floor(r() * R.CHAINS);
  const ch = P.chains[chainR];
  const afford = (cost: number | null) => cost !== null && cost <= g.cash + 1e-9;
  switch (kind) {
    case 'merge':
    case 'deliver':
    case 'festival':
    case 'move':
    case 'anyDrop':
    case 'basket': {
      if (!goods.length) return;
      let from = anyGood();
      let code: R.TargetCode;
      if (kind === 'merge') {
        const p = r() < 0.7 ? lowestPair(g) : null;
        const targets = R.targetsFor(cfg, g, from).filter((c) => c < R.BOARD_CELLS);
        if (p) [from, code] = p;
        else code = targets.length ? targets[Math.floor(r() * targets.length)] : randCell();
      } else if (kind === 'deliver' || kind === 'festival') {
        const d = kind === 'deliver' ? delivery(g) : null;
        const f = kind === 'festival' ? goods.find((i) => R.targetsFor(cfg, g, i).includes(R.TARGET_FESTIVAL)) : undefined;
        if (d) [from, code] = d;
        else if (f !== undefined) [from, code] = [f, R.TARGET_FESTIVAL];
        else code = R.TARGET_COUNTER + Math.floor(r() * 4); // a ticket with no matching line shakes
      } else if (kind === 'move') code = randCell();
      else if (kind === 'basket') code = R.TARGET_BASKET;
      else code = [R.TARGET_NONE, R.TARGET_FESTIVAL, R.TARGET_BASKET, R.TARGET_COUNTER, R.TARGET_COUNTER + 3, 57, -5, randCell()][Math.floor(r() * 8)];
      const res = R.dropAt(cfg, g, from, R.decodeTarget(code), ev);
      out = res.game;
      refusedBy = res.result.kind === 'return' || res.result.kind === 'ticketShake';
      // M42: no merge is Lucky while the opening script's tickets wait.
      if (res.result.kind === 'merge' && m.script !== 'done') expect(res.result.lucky, `a Lucky merge in the opening at ${clock}`).toBe(false);
      // Paid = shown: a ticket that paid in this drop paid the price it showed just before.
      for (const e of ev) {
        if (e.type !== 'ticketPaid') continue;
        const shown = m.counters[e.counter].ticket!;
        expect(shown.id).toBe(e.ticket.id);
        expect(e.coins, `ticket ${e.ticket.id}`).toBe(R.ticketPrice(cfg, g, shown));
        expect(e.coins).toBeGreaterThanOrEqual(run.seen.get(e.ticket.id)?.price ?? 0);
      }
      checkDrawn(run, out, ev, { scripted: true }); // the hedgehog of the opening script steps up at the first merge
      // A paid ticket marks the card and adds to the Moon Pack exactly when each had started before the drop (ticket 30
      // brings them, ticket 31 is the first to count); the gold ticket three times; their events come last.
      const paidTicket = ev.find((e) => e.type === 'ticketPaid');
      const marks = paidTicket?.type === 'ticketPaid' && R.cardStarted(cfg, g) ? R.cardMarksFor(cfg, paidTicket.ticket) : 0;
      const added = paidTicket?.type === 'ticketPaid' && R.moonPackStarted(cfg, g) ? Math.min(cfg.merge.shop.moonPack.cap - m.moonPack.stones, R.moonPackAddFor(cfg, paidTicket.ticket)) : 0;
      expect(out.merge.card, `${kind} at ${clock}: the card`).toEqual({ ...m.card, marks: m.card.marks + marks });
      expect(out.merge.moonPack, `${kind} at ${clock}: the Moon Pack`).toEqual({ ...m.moonPack, stones: m.moonPack.stones + added });
      expect(ev.filter((e) => e.type === 'cardMark').map((e) => (e.type === 'cardMark' ? [e.marks, e.total] : null))).toEqual(marks ? [[marks, m.card.marks + marks]] : []);
      expect(ev.filter((e) => e.type === 'moonPackAdd').map((e) => (e.type === 'moonPackAdd' ? [e.stones, e.held] : null))).toEqual(added ? [[added, m.moonPack.stones + added]] : []);
      // The one ticket that makes the card start says so (`cardBegan`), and no other; a paid ticket's events end
      // ..., [cardBegan], [cardMark], [moonPackAdd].
      const began = !R.cardStarted(cfg, g) && R.cardStarted(cfg, out);
      if (began) {
        expect(paidTicket && out.merge.feats.tickets, `${kind} at ${clock}: the card began`).toBe(cfg.merge.shop.startAfterTickets);
        count(run, 'cardBegan');
      }
      const last = [...(began ? ['cardBegan'] : []), ...(marks ? ['cardMark'] : []), ...(added ? ['moonPackAdd'] : [])];
      expect(ev.filter((e) => e.type === 'cardBegan' || e.type === 'cardMark' || e.type === 'moonPackAdd').map((e) => e.type), `${kind} at ${clock}`).toEqual(last);
      if (last.length) expect(ev.slice(-last.length).map((e) => e.type), `${kind} at ${clock}: the card's and the Moon Pack's events come last`).toEqual(last);
      break;
    }
    case 'undo': {
      out = R.undoBasket(cfg, g, ev);
      const u = m.basketUndo;
      refusedBy = !u || clock >= u.until || g.cash + 1e-9 < u.refund || m.board[u.cell] !== null;
      break;
    }
    case 'levelGear':
      out = R.levelGear(cfg, g, chainR, ev);
      refusedBy = !afford(ch.gearCost);
      break;
    case 'levelStall':
      out = R.levelStall(cfg, g, chainR, ev);
      refusedBy = !afford(ch.stallCost);
      break;
    case 'hireMinder':
      out = R.hireMinder(cfg, g, chainR, ev);
      refusedBy = m.chains[chainR].minder !== 0 || !afford(ch.minderCost);
      break;
    case 'levelMinder':
      out = R.levelMinder(cfg, g, chainR, ev);
      // M45: a level the gear holds back (or at its top) changes nothing and is refused; the sheet shows why.
      refusedBy = m.chains[chainR].minder < 1 || R.minderLevelBlock(cfg, g, chainR) !== null || !afford(ch.minderCost);
      break;
    case 'openStall':
      out = R.openStall(cfg, g, chainR, ev);
      refusedBy = !afford(ch.openCost);
      break;
    case 'openShutter': {
      const grp = Math.floor(r() * 4);
      const s = P.shutters[grp];
      out = R.openShutter(cfg, g, grp, ev);
      refusedBy = !s || !s.allowed || !afford(s.cost);
      break;
    }
    case 'advised': {
      const adv = R.advice(cfg, g);
      if (!adv || adv.target === null || adv.cost <= 0 || adv.cost > g.cash) return;
      const t = adv.target;
      const f = { gear: R.levelGear, stall: R.levelStall, minderHire: R.hireMinder, minderLevel: R.levelMinder, openStall: R.openStall, shutter: R.openShutter }[adv.kind as 'gear'];
      if (!f) return;
      out = f(cfg, g, t, ev);
      refusedBy = false; // an affordable advised purchase is never refused (the goal line never contradicts the sheet)
      break;
    }
    case 'notTonight': {
      const j = Math.floor(r() * m.counters.length);
      const ct = m.counters[j];
      out = R.notTonight(cfg, g, j, ev);
      refusedBy = !ct.ticket || clock + 1e-9 < ct.notTonightAt || !R.notTonightRoom(g, j).room;
      break;
    }
    case 'fillLine':
    case 'gearRush':
    case 'callDragon': {
      const counter = kind === 'fillLine' && r() < 0.5 ? Math.floor(r() * m.counters.length) : undefined;
      const can = R.canWatchAd(cfg, g, kind, counter);
      out = R.grantAd(cfg, g, kind, counter, ev);
      // The dragon after a video that a Parade overtook (due or out, cooldown over, script done) is banked, not refused.
      const banked = kind === 'callDragon' && !can && clock + 1e-9 >= m.ads.callDragon && m.script === 'done' && (m.counters.some((ct) => ct.ticket?.gold) || clock >= m.seasonStartedAt + m.paradeAt);
      if (banked) expect(out.merge.paradeBanked, `callDragon at ${clock}: banked`).toBe((m.paradeBanked ?? 0) + 1);
      refusedBy = !can && !banked;
      checkDrawn(run, g, ev); // the dragon's gold ticket, on the state it was drawn on
      break;
    }
    case 'giftBox':
      out = R.openGiftBox(cfg, g, ev);
      refusedBy = m.gift.boxes.length === 0;
      break;
    case 'close': {
      const can = R.canCloseSeason(cfg, g);
      out = R.closeSeason(cfg, g, FIXTURE_NOW + clock * 1000, ev);
      refusedBy = !can;
      if (!refusedBy) {
        run.closes++;
        expect(out.merge.season).toBe(m.season + 1);
        expect(out.merge.gift.boxes).toEqual([]); // M36
        run.seen.clear(); // the close resets the tickets
      }
      break;
    }
    case 'pouch': {
      // A coin pouch for Moonstones: what the card shows (`pouchCoins`) is what is paid.
      const i = Math.floor(r() * (cfg.merge.shop.pouches.length + 1)); // one index past the last, too
      const p = cfg.merge.shop.pouches[i];
      const shown = R.pouchCoins(cfg, g, i);
      out = R.buyPouch(cfg, g, i, ev);
      refusedBy = !p || R.stonesOf(g) < p.stones;
      if (!refusedBy) {
        expect(shown, `pouch ${i} at ${clock}`).toBe(R.roundCoins(cfg, p.pace * R.paceUnit(cfg, g)));
        expect(out.cash).toBe(g.cash + shown);
        expect(R.stonesOf(out)).toBe(R.stonesOf(g) - p.stones);
        expect(ev).toEqual([{ type: 'pouch', index: i, coins: shown }]);
      }
      break;
    }
    case 'sparks': {
      const i = Math.floor(r() * (cfg.merge.shop.sparks.length + 1));
      const p = cfg.merge.shop.sparks[i];
      out = R.buySparks(cfg, g, i, ev);
      refusedBy = !p || R.stonesOf(g) < p.stones;
      if (!refusedBy) {
        expect(out.merge.luckySparks).toBe(m.luckySparks + p.sparks);
        expect(R.stonesOf(out)).toBe(R.stonesOf(g) - p.stones);
        expect(out.cash).toBe(g.cash);
      }
      break;
    }
    case 'adStones': {
      // An ad's reward at once for Moonstones: never for nothing, the cooldown and the count of videos untouched.
      const k = (['fillLine', 'gearRush', 'callDragon', 'stones', 'giftDouble'] as R.MergeAdKind[])[Math.floor(r() * 5)];
      const counter = k === 'fillLine' && r() < 0.5 ? Math.floor(r() * m.counters.length) : undefined;
      const cost = R.adStonesCost(cfg, k);
      const can = R.canTakeAd(cfg, g, k, counter);
      out = R.takeAdWithStones(cfg, g, k, counter, ev);
      refusedBy = cost === null || R.stonesOf(g) < cost || !can;
      if (!refusedBy) {
        expect(R.stonesOf(out)).toBe(R.stonesOf(g) - (cost as number));
        expect(out.merge.ads, `${k} for Moonstones at ${clock}: the cooldown`).toEqual(m.ads);
        expect(out.merge.mstats.adsWatched).toBe(m.mstats.adsWatched);
        expect(ev.at(-1)).toEqual({ type: 'adForStones', kind: k });
        expect(ev.some((e) => e.type === 'adGranted')).toBe(false);
        // The dragon while one is out or due is banked, once (M52); else it is seated or due now.
        const here = m.counters.some((ct) => ct.ticket?.gold) || clock >= m.seasonStartedAt + m.paradeAt;
        if (k === 'callDragon' && here) expect(out.merge.paradeBanked).toBe(1);
        // Every reward changed something besides the Moonstones.
        expect({ ...out, gems: g.gems, merge: { ...out.merge, mstats: m.mstats } }).not.toEqual({ ...g, merge: { ...m, mstats: m.mstats } });
      }
      checkDrawn(run, g, ev);
      break;
    }
    case 'stonesAd': {
      const can = R.canWatchAd(cfg, g, 'stones');
      out = R.grantAd(cfg, g, 'stones', undefined, ev);
      refusedBy = !can;
      expect(can).toBe(clock + 1e-9 >= m.ads.stones);
      if (!refusedBy) {
        expect(R.stonesOf(out)).toBe(R.stonesOf(g) + cfg.merge.shop.freeStones);
        expect(out.merge.ads.stones).toBe(clock + cfg.merge.ads.stonesCooldown);
        expect(out.merge.mstats.adsWatched).toBe(m.mstats.adsWatched + 1);
      }
      break;
    }
    case 'giftDouble': {
      const can = R.canWatchAd(cfg, g, 'giftDouble');
      out = R.grantAd(cfg, g, 'giftDouble', undefined, ev);
      refusedBy = !can;
      expect(can).toBe(m.gift.bonus > 0);
      if (!refusedBy) {
        // The bag's coins once more, booked as gift coins; then nothing stands to double.
        expect(out.cash).toBe(g.cash + m.gift.bonus);
        expect(out.merge.mstats.coins.gift).toBe(m.mstats.coins.gift + m.gift.bonus);
        expect(out.merge.gift.bonus).toBe(0);
        expect(R.grantAd(cfg, out, 'giftDouble')).toBe(out);
      }
      break;
    }
    case 'daily': {
      // The daily gift on the fixtures' wall clock (a day every 576 s of play), now and then with the clock moved back.
      const now = fixtureDay(g) - (r() < 0.2 ? Math.floor(1 + r() * 3) * R.DAY_MS : 0);
      const v = R.dailyGift(cfg, g, now);
      const doubled = r() < 0.3;
      out = R.claimDaily(cfg, g, now, doubled, ev);
      refusedBy = !v.ready;
      expect(v.ready).toBe(Math.floor(now / R.DAY_MS) > m.daily.day);
      if (!refusedBy) {
        const row = cfg.merge.shop.daily[v.index];
        const times = doubled ? 2 : 1;
        expect(R.stonesOf(out)).toBe(R.stonesOf(g) + row.stones * times);
        expect(out.merge.luckySparks).toBe(m.luckySparks + row.sparks * times);
        expect(out.merge.daily).toEqual({ day: Math.floor(now / R.DAY_MS), streak: v.streak + 1 });
        // Once a day: the same moment, and any earlier one, gives nothing more.
        expect(R.claimDaily(cfg, out, now, false)).toBe(out);
        expect(R.claimDaily(cfg, out, now - R.DAY_MS, true)).toBe(out);
        expect(R.dailyGift(cfg, out, now)).toMatchObject({ ready: false, index: v.index, streak: v.streak + 1 });
      }
      break;
    }
    case 'buy': {
      // A purchase from Buy to the sheet's own result, as the shared store runs it (docs/design/market-round2.md 1.4): the
      // quote through the closures the store action hands to `buyQuoted`, with the ids the listing read at Buy shows, then
      // the transaction that is new against them handed to the mode as that quote's own.
      const product = r() < 0.5 ? NAMED.packs[Math.floor(r() * NAMED.packs.length)] : r() < 0.5 ? NAMED.moonPack : NAMED.moonCard;
      const now = wall(g);
      const why = R.paidRefusal(cfg, g, product, now);
      const buy = R.paidClosures(product);
      const quoted = buy.quote(cfg, g, now, m.paid.ledger.filter((e) => e.product === product).map((e) => e.txId), now) as R.MergeGame;
      refusedBy = why !== null;
      count(run, `buy:${why ?? 'sheet'}`);
      if (refusedBy) {
        expect(quoted, `buy at ${clock}: refused (${why})`).toBe(g);
        expect(buy.quoteId()).toBeNull();
        break;
      }
      const q = quoted.merge.paid.pending[quoted.merge.paid.pending.length - 1];
      expect(q.id).toBe(buy.quoteId());
      const txId = `tx-${++run.tx}`;
      out = R.grantPaid(cfg, quoted, { productId: product, txId, purchasedMs: now + 1000, own: { atMs: now } });
      checkGranted(run, g, out, q, txId, true, `buy ${product} at ${clock}`);
      // The Buy reads what ITS purchase gave by its quote's id; nothing is left to tell, and the same transaction again gives nothing.
      expect(R.paidEntry(out, buy.quoteId())).toBe(out.merge.paid.ledger[out.merge.paid.ledger.length - 1]);
      expect(R.paidUnseen(cfg, out)).toBe(R.paidUnseen(cfg, out));
      expect(R.grantPaid(cfg, out, { productId: product, txId, purchasedMs: now + 1000, own: { atMs: now } })).toBe(out);
      expect(R.grantPaid(cfg, out, { productId: product, txId, purchasedMs: null, own: null })).toBe(out);
      break;
    }
    case 'quote': {
      // Buy, and the sheet is up with no answer yet (the store's answer is still to come: `settle`; or the app is closed at it: `restart`).
      // One of the three things (a pack, the Moon Pack, the Moon Card); often a product a purchase already stands for (so that
      // three come to stand, and one is asked again within its day); now and then a product the game does not sell.
      const asked = [...new Set(m.paid.pending.filter((q) => q.state !== 'old').map((q) => q.product))];
      const thing = r();
      const any = thing < 0.4 ? NAMED.packs[Math.floor(r() * NAMED.packs.length)] : thing < 0.7 ? NAMED.moonPack : NAMED.moonCard;
      const product = r() < 0.08 ? 'night_unknown' : asked.length && r() < 0.6 ? asked[Math.floor(r() * asked.length)] : any;
      const now = wall(g);
      // What the listing read at Buy shows for the product: its granted purchases, and now and then one of another save.
      const known = m.paid.ledger.filter((e) => e.product === product).map((e) => e.txId);
      if (r() < 0.4) known.push(`store-${++run.tx}`);
      const why = R.paidRefusal(cfg, g, product, now);
      out = R.quotePaid(cfg, g, product, now, known, now);
      refusedBy = why !== null;
      count(run, `quote:${why ?? 'made'}`);
      count(run, `quote:${R.quotedKind(cfg, product) ?? 'none'}:${why ? 'refused' : 'made'}`);
      const standing = R.quotesOf(g, product).filter((q) => q.state !== 'old');
      if (!refusedBy) {
        // What it froze is what the buttons show now, and nothing a player holds moved.
        const kind = R.quotedKind(cfg, product);
        const what = kind === 'moonPack' ? { kind, shown: R.moonPackView(cfg, g).stones } : kind === 'moonCard' ? { kind, card: R.cardView(cfg, g).n } : { kind, stones: R.packStones(cfg, product) };
        const made = { id: `q${m.paid.n + 1}`, product, atMs: now, askedMs: now, known, state: 'open', wait: null, told: false, what };
        expect(out.merge.paid, `quote ${product} at ${clock}`).toEqual({ pending: [...m.paid.pending, made], ledger: m.paid.ledger, n: m.paid.n + 1 });
        expect({ ...out, merge: { ...out.merge, paid: m.paid } }).toEqual(g);
        expect(standing.length).toBeLessThan(3);
      } else if (why === 'notOnSale') expect(QUOTED.includes(product)).toBe(false);
      else if (why === 'threeStand') expect(standing.length).toBe(3);
      else if (why === 'waiting') expect(standing.some((q) => q.state === 'waiting' && now >= q.atMs && now - q.atMs < 24 * HOUR_MS)).toBe(true);
      else if (why === 'moonPackBelowMin') expect(product === NAMED.moonPack && !(R.moonPackView(cfg, g).started && R.moonPackView(cfg, g).forSale)).toBe(true);
      else if (why === 'cardOff') expect(product === NAMED.moonCard && !R.cardView(cfg, g).started).toBe(true);
      else expect(product === NAMED.moonCard && R.cardView(cfg, g).moon).toBe(true);
      break;
    }
    case 'settle': {
      // The outcome of a sheet (half of them leave the purchase waiting), told to its quote by product and atMs; now and then
      // to a quote that is not open any more, or to none.
      const outcome = (['cancelled', 'declined', 'unavailable', 'unsaved', 'pending', 'unconfirmed', 'pending', 'unconfirmed'] as const)[Math.floor(r() * 8)];
      const open = m.paid.pending.filter((q) => q.state === 'open');
      const pool = open.length && r() < 0.85 ? open : m.paid.pending;
      const picked = pool.length ? pool[Math.floor(r() * pool.length)] : null;
      const name = picked ? { product: picked.product, atMs: picked.atMs } : { product: NAMED.packs[0], atMs: 1 };
      out = R.settlePaid(cfg, g, outcome, name);
      // The quote the name means: the newest open one of that product made at that time.
      const named = [...m.paid.pending].reverse().find((q) => q.product === name.product && q.atMs === name.atMs && q.state === 'open') ?? null;
      refusedBy = !named;
      if (named) {
        const now = out.merge.paid.pending.find((q) => q.id === named.id);
        if (outcome === 'unavailable' || outcome === 'unsaved') expect(now, `settle ${outcome} at ${clock}`).toBeUndefined();
        else if (outcome === 'pending' || outcome === 'unconfirmed') expect(now, `settle ${outcome} at ${clock}`).toEqual({ ...named, state: 'waiting', wait: outcome });
        else expect(now, `settle ${outcome} at ${clock}`).toEqual({ ...named, state: 'old', wait: null, told: true });
        // Every other quote is as it was, but the oldest of the product's old quotes that were left, when a fourth joins them.
        const others = m.paid.pending.filter((q) => q.id !== named.id);
        const left = others.filter((q) => q.product === named.product && q.state === 'old' && q.wait === null);
        const pushedOut = (outcome === 'cancelled' || outcome === 'declined') && left.length === 3 ? left[0].id : null;
        expect(out.merge.paid.pending.filter((q) => q.id !== named.id)).toEqual(others.filter((q) => q.id !== pushedOut));
        expect(out.merge.paid.ledger).toBe(m.paid.ledger);
        expect({ ...out, merge: { ...out.merge, paid: m.paid } }).toEqual(g);
        count(run, `settle:${outcome}`);
        if (pushedOut) count(run, 'settle:fourth');
      }
      break;
    }
    case 'restart': {
      // The app is closed and started again; with a sheet up, it was closed or killed at the store's sheet. The Loyalty Card,
      // the Moon Pack and `merge.paid` are what the save's three readers make of them (1.4, "At a load"), and play goes on
      // from that. (The board goes on as it is: its own repair is tested with ./create.ts.)
      const open = m.paid.pending.filter((q) => q.state === 'open');
      const loaded = R.readKept(cfg, JSON.parse(JSON.stringify(m)));
      refusedBy = open.length === 0;
      // With no sheet up a start changes nothing of the three: the game goes on as the very object it is.
      if (refusedBy) {
        expect(loaded, `restart at ${clock}`).toEqual({ card: m.card, moonPack: m.moonPack, paid: m.paid });
        break;
      }
      out = { ...g, merge: { ...m, ...loaded } };
      const now = wall(g);
      const expected = paidAsLoaded(m.paid);
      expect(out.merge.paid, `restart at ${clock}`).toEqual(expected);
      expect(out.merge.paid.pending.some((q) => q.state === 'open'), `restart at ${clock}`).toBe(false);
      expect([out.merge.card, out.merge.moonPack, out.merge.paid.ledger, out.merge.paid.n], `restart at ${clock}`).toEqual([m.card, m.moonPack, m.paid.ledger, m.paid.n]);
      // Every sheet that was up is a sheet that was left; of a product's group of them the newest three are kept.
      const kept = new Set(expected.pending.map((q) => q.id));
      for (const q of open) if (kept.has(q.id)) run.left.add(q.id);
      count(run, expected.pending.length < m.paid.pending.length ? 'restart:fourth' : 'restart:left');
      const waitingOf = (product: string) => m.paid.pending.filter((q) => q.product === product && q.state === 'waiting');
      for (const product of new Set(open.map((q) => q.product))) {
        // Nothing stands for a sheet that was up: only the purchases that wait for the store do, and "Waiting" is theirs alone.
        const waiting = waitingOf(product);
        expect(R.paidView(cfg, out, product, now), `restart at ${clock}: ${product}`).toMatchObject({ standing: waiting.length, waiting: waiting.some((q) => now >= q.atMs && now - q.atMs < 24 * HOUR_MS) });
        // So three sheets that were up refuse no Buy any more: three stand only while three wait.
        if (R.paidRefusal(cfg, g, product, now) === 'threeStand') {
          count(run, waiting.length === 3 ? 'restart:threeWait' : 'restart:threeStood');
          expect(R.paidRefusal(cfg, out, product, now) === 'threeStand', `restart at ${clock}: ${product}`).toBe(waiting.length === 3);
        }
      }
      // What the card's screen and the Moon Pack's card read of it: a Moon Card is "on its way" to this card only while one
      // bought ON this card waits; one that waits for an earlier card is counted apart (it pays that card's Moon side).
      const cardWaits = waitingOf(NAMED.moonCard);
      const forThisCard = cardWaits.filter((q) => q.what.kind === 'moonCard' && !(q.what.card < out.merge.card.n));
      const cv = R.cardView(cfg, out);
      expect([cv.standing, cv.standingEarlier], `restart at ${clock}`).toEqual([forThisCard.length, cardWaits.length - forThisCard.length]);
      if (cv.standingEarlier > 0) count(run, 'restart:earlierCard');
      expect(R.moonPackView(cfg, out).standing, `restart at ${clock}`).toBe(waitingOf(NAMED.moonPack).length > 0);
      // No outcome of those sheets is left to tell: the store's settle finds no open quote by their names.
      for (const q of open) expect(R.settlePaid(cfg, out, 'pending', { product: q.product, atMs: q.atMs }), `restart at ${clock}: ${q.id}`).toBe(out);
      break;
    }
    case 'arrive': {
      // A transaction handed over as a later arrival (the listener, a listing, the next start): with a fresh id, one already
      // granted, one a quote knew, one the store dates long before any Buy of this game; mostly of a product a quote waits for.
      const pend = m.paid.pending;
      const product = pend.length && r() < 0.9 ? pend[Math.floor(r() * pend.length)].product : QUOTED[Math.floor(r() * QUOTED.length)];
      const now = wall(g);
      const u = r();
      const led = m.paid.ledger;
      const knew = R.quotesOf(g, product).flatMap((q) => q.known).filter((id) => !led.some((e) => e.txId === id));
      let txId = `tx-${++run.tx}`;
      let sub = 'fresh';
      if (u < 0.12 && led.length) [txId, sub] = [led[Math.floor(r() * led.length)].txId, 'repeat'];
      else if (u < 0.3 && knew.length) [txId, sub] = [knew[Math.floor(r() * knew.length)], 'known'];
      else if (u > 0.88) sub = 'dated';
      const purchasedMs = sub === 'dated' ? now - 400 * 24 * HOUR_MS : u > 0.7 ? null : now;
      const a = { productId: product, txId, purchasedMs, own: null };
      const q = quoteOf(g, a);
      out = R.grantPaid(cfg, g, a);
      refusedBy = !q;
      count(run, `arrive:${sub}:${q ? 'granted' : 'none'}`);
      if (q) {
        checkGranted(run, g, out, q, txId, false, `arrive ${sub} ${product} at ${clock}`);
        // A receipt tells it, last of those waiting; the same transaction again gives nothing.
        const unseen = R.paidUnseen(cfg, out);
        expect(unseen[unseen.length - 1]).toMatchObject({ txId, product, kind: q.what.kind });
        expect(R.grantPaid(cfg, out, a)).toBe(out);
      }
      break;
    }
    case 'listing': {
      // A listing was handed over (its arrivals first): fresh from the store with the store's own time, now or far in the
      // future; the listener's report, which is not fresh; one whose time could not be read. The device's clock reads anything.
      const now = wall(g);
      const u = r();
      const far = now + 400 * 24 * HOUR_MS;
      const l = u < 0.5 ? { fresh: true, requestMs: now as number | null } : u < 0.8 ? { fresh: true, requestMs: far } : u < 0.9 ? { fresh: false, requestMs: far } : { fresh: true, requestMs: null };
      out = R.afterListingPaid(cfg, g, { txs: [], ...l }, r() < 0.5 ? 0 : now * 3);
      const turns = (q: R.PendingQuote) => l.fresh && l.requestMs !== null && q.state !== 'old' && l.requestMs - q.askedMs >= 72 * HOUR_MS;
      refusedBy = !m.paid.pending.some(turns);
      count(run, `listing:${u < 0.5 ? 'now' : u < 0.8 ? 'far' : 'idle'}:${refusedBy ? 'none' : 'old'}`);
      if (!refusedBy) {
        // One that waited keeps why and its line is still to be shown; a sheet that was left is old without a line;
        // of each product's two groups the newest three are kept.
        const aged = m.paid.pending.map((q): R.PendingQuote => (turns(q) ? { ...q, state: 'old', wait: q.state === 'waiting' ? q.wait : null, told: q.state !== 'waiting' } : q));
        const kept = aged.filter((q, i) => q.state !== 'old' || aged.filter((o, k) => k > i && o.state === 'old' && o.product === q.product && (o.wait === null) === (q.wait === null)).length < 3);
        expect(out.merge.paid.pending, `listing at ${clock}`).toEqual(kept);
        if (kept.length < aged.length) count(run, 'listing:fourth');
        expect(out.merge.paid.ledger).toBe(m.paid.ledger);
        expect({ ...out, merge: { ...out.merge, paid: m.paid } }).toEqual(g);
      }
      break;
    }
    case 'seen': {
      // The player taps a receipt: the oldest one waiting; now and then a purchase that needs none, or no purchase at all.
      const unseen = R.paidUnseen(cfg, g);
      const txId = unseen.length && r() < 0.8 ? unseen[0].txId : m.paid.ledger.length && r() < 0.5 ? m.paid.ledger[0].txId : 'tx-none';
      out = R.markPaidSeen(cfg, g, txId);
      refusedBy = !unseen.some((x) => x.txId === txId);
      expect(unseen.map((x) => x.txId)).toEqual(m.paid.ledger.filter((e) => !e.seen).map((e) => e.txId));
      if (!refusedBy) {
        expect(R.paidUnseen(cfg, out).map((x) => x.txId)).toEqual(unseen.filter((x) => x.txId !== txId).map((x) => x.txId));
        expect(out.merge.paid.pending).toBe(m.paid.pending);
        expect({ ...out, merge: { ...out.merge, paid: m.paid } }).toEqual(g);
      }
      break;
    }
    case 'told': {
      // The player closes the line "a purchase that was waiting has not arrived" of a product (one that shows it, mostly).
      const now = wall(g);
      const lapsed = QUOTED.filter((id) => R.paidView(cfg, g, id, now).lapsed);
      const product = lapsed.length && r() < 0.8 ? lapsed[Math.floor(r() * lapsed.length)] : QUOTED[Math.floor(r() * QUOTED.length)];
      out = R.markLapsedTold(cfg, g, product);
      refusedBy = !lapsed.includes(product);
      expect(lapsed.includes(product)).toBe(m.paid.pending.some((q) => q.product === product && q.state === 'old' && !q.told));
      if (!refusedBy) {
        expect(R.paidView(cfg, out, product, now).lapsed).toBe(false);
        // The quotes are all still there, as matchable as before: only the mark moved.
        expect(out.merge.paid.pending.map((q) => ({ ...q, told: false }))).toEqual(m.paid.pending.map((q) => ({ ...q, told: false })));
        expect(out.merge.paid.ledger).toBe(m.paid.ledger);
      }
      break;
    }
    case 'claimCard': {
      // The Loyalty Card's Claim: what its button shows (`cardView`) is what is given, once.
      const v = R.cardView(cfg, g);
      out = R.claimCard(cfg, g, ev);
      refusedBy = v.waiting === 0;
      if (!refusedBy) {
        expect(R.stonesOf(out), `claim at ${clock}`).toBe(R.stonesOf(g) + v.claimStones);
        expect(out.merge.luckySparks).toBe(m.luckySparks + v.claimSparks);
        expect(out.merge.card).toEqual({ ...m.card, claimedFree: v.reached, claimedMoon: m.card.moon ? v.reached : m.card.claimedMoon });
        expect(ev[0]).toEqual({ type: 'cardClaimed', free: v.claimFree, moon: v.claimMoon, stones: v.claimStones, sparks: v.claimSparks });
        expect(out.merge.mstats.stones.card + out.merge.mstats.stones.moon).toBe(m.mstats.stones.card + m.mstats.stones.moon + v.claimStones);
        expect(R.claimCard(cfg, out)).toBe(out);
        expect(R.cardView(cfg, out).waiting).toBe(0);
      }
      break;
    }
    case 'nextCard': {
      // "Next card": only a full card; it claims what is left, carries the marks beyond the last reward and never waits.
      const v = R.cardView(cfg, g);
      out = R.nextCard(cfg, g, ev);
      refusedBy = !v.full;
      expect(v.full).toBe(m.card.marks >= CARD_FULL);
      if (!refusedBy) {
        expect(out.merge.card, `next card at ${clock}`).toEqual({ n: m.card.n + 1, marks: m.card.marks - CARD_FULL, moon: m.card.banked > 0, banked: Math.max(0, m.card.banked - 1), claimedFree: 0, claimedMoon: 0 });
        expect(R.stonesOf(out)).toBe(R.stonesOf(g) + v.claimStones);
        expect(out.merge.luckySparks).toBe(m.luckySparks + v.claimSparks);
        expect(ev.at(-1)).toEqual({ type: 'cardNext', n: m.card.n + 1 });
        expect(ev.some((e) => e.type === 'cardClaimed')).toBe(v.waiting > 0);
        // A purchase of the Moon Card that stands stays the card's it was bought on: on the new card it is an earlier card's,
        // and nothing is on its way to the new card.
        const after = R.cardView(cfg, out);
        expect([after.standing, after.standingEarlier], `next card at ${clock}`).toEqual([0, v.standing + v.standingEarlier]);
        if (after.standingEarlier > 0) count(run, 'nextCard:earlier');
      }
      break;
    }
    case 'away': {
      const hours = r() * 6;
      const now = Math.max(g.lastSavedAt, g.stats.clockHigh) + hours * 3600_000;
      const off = R.mergeOffline(cfg, g, now);
      expect(off.game.cash).toBe(g.cash);
      expect(clockOf(off.game)).toBe(clock);
      out = R.bookAway({ ...off.game, lastSavedAt: now, stats: { ...off.game.stats, clockHigh: now } }, off.earnings);
      // Time already paid is never paid again.
      expect(R.mergeOffline(cfg, out, now).earnings).toBe(0);
      refusedBy = false;
      break;
    }
  }
  if (refusedBy) expect(out, `${kind} at ${clock}: refused must return the same object`).toBe(g);
  else expect(out, `${kind} at ${clock}: accepted must return a new object`).not.toBe(g);
  // Only a paid ticket and a granted purchase move the Moon Pack, and only a paid ticket, a Claim, "Next card" and a granted
  // Moon Card the Loyalty Card (a close pays no ticket; an ad's filled line is never a ticket's last). What a grant did to
  // them is checked where it is made (`checkGranted`).
  const grants = kind === 'buy' || kind === 'arrive';
  if (!ev.some((e) => e.type === 'ticketPaid') && !grants) {
    expect(out.merge.moonPack, `${kind} at ${clock}`).toEqual(m.moonPack);
    if (kind !== 'claimCard' && kind !== 'nextCard') expect(out.merge.card, `${kind} at ${clock}`).toEqual(m.card);
  }
  // Nothing but the purchase actions and a start touches merge.paid (the very object stays), and neither has events.
  if (PAID_STEPS.includes(kind)) expect(ev, `${kind} at ${clock}`).toEqual([]);
  else expect(out.merge.paid, `${kind} at ${clock}`).toBe(m.paid);
  for (const e of ev) run.events.add(e.type);
  const tally = refusedBy ? run.refused : run.accepted;
  tally.set(kind, (tally.get(kind) ?? 0) + 1);
  checkStep(run, g, out, `${kind} at ${clock}`);
  run.g = out;
}

/** The Moonstone kinds of the mix (docs/design/market-monetization.md). */
const STONE_KINDS: readonly Kind[] = ['pouch', 'sparks', 'adStones', 'stonesAd', 'giftDouble', 'daily'];
/** The Loyalty Card's two actions (docs/design/market-round2.md 3.1). */
const CARD_KINDS: readonly Kind[] = ['claimCard', 'nextCard'];
/** The purchase actions (docs/design/market-round2.md 1.4). */
const PAID_KINDS: readonly Kind[] = ['buy', 'quote', 'settle', 'arrive', 'listing', 'seen', 'told'];
/** Everything that may move `merge.paid`: the purchase actions, and a start of the app (no action of the mix: `play`'s `restartEvery`). */
const PAID_STEPS: readonly Kind[] = [...PAID_KINDS, 'restart'];

/** The mix of actions: mostly a hand that plays (deliveries, merges, purchases), and every other action now and then. */
const MIX: [Kind, number][] = [
  ['deliver', 22],
  ['festival', 6],
  ['merge', 28],
  ['advised', 8],
  ['levelGear', 1.5],
  ['levelStall', 1],
  ['hireMinder', 1],
  ['levelMinder', 1],
  ['openStall', 1],
  ['openShutter', 1.5],
  ['move', 3],
  ['anyDrop', 3],
  ['basket', 1.5],
  ['undo', 1],
  ['notTonight', 2],
  ['fillLine', 1],
  ['gearRush', 1],
  ['callDragon', 3],
  ['giftBox', 2],
  ['close', 2],
  ['away', 0.3],
  ['pouch', 1.2],
  ['sparks', 0.4],
  ['adStones', 1],
  ['stonesAd', 0.8],
  ['giftDouble', 1.2],
  ['daily', 0.8],
  ['claimCard', 1.2],
  ['nextCard', 0.6],
  ['buy', 0.6],
  ['quote', 1.4],
  ['settle', 1],
  ['arrive', 1],
  ['listing', 0.4],
  ['seen', 0.3],
  ['told', 0.3],
];

function pickKind(r: () => number): Kind {
  const total = MIX.reduce((a, [, w]) => a + w, 0);
  let x = r() * total;
  for (const [k, w] of MIX) {
    if (x < w) return k;
    x -= w;
  }
  return 'merge';
}

/**
 * `restartEvery` above 0: the app is closed and started again after every so many actions of the hand (a start is no
 * action of the mix: it draws nothing from the player's stream, so a start that finds no sheet up leaves the run exactly
 * as it was). 0: one run of the app from the first action to the last, in which every sheet a `quote` leaves up stays up
 * until a `settle` or an arrival answers it.
 */
function play(start: R.MergeGame, seed: number, actions: number, restartEvery = 0): Run {
  const r = testPrng(seed);
  const restarts = testPrng(seed + 1);
  const run: Run = { g: start, seen: new Map(), accepted: new Map(), refused: new Map(), drawn: 0, events: new Set(), closes: 0, ticks: 0, splits: 0, tx: 0, paid: new Map(), left: new Set() };
  checkStep(run, start, start, 'start');
  for (let n = 0; n < actions; n++) {
    let kind = pickKind(r);
    // A basket sale is often followed at once by its undo (the undo path needs the chip alive).
    if (kind === 'basket' && r() < 0.5) {
      actOnce(run, 'basket', r);
      kind = 'undo';
    }
    // A filled Festival is closed soon (the close is the player's choice; this player takes it).
    if (R.canCloseSeason(cfg, run.g) && r() < 0.2) kind = 'close';
    actOnce(run, kind, r);
    if (restartEvery > 0 && n % restartEvery === restartEvery - 1) actOnce(run, 'restart', restarts);
    // The hand rests 0.5 to 3 s (dyadic), sometimes a long pause with the game running.
    const dt = r() < 0.02 ? q(30 + r() * 600) : q(0.5 + r() * 2.5);
    run.g = tickThreeWays(run, run.g, dt, q(r() * dt) >= dt ? dt / 2 : q(r() * dt));
  }
  return run;
}

describe('a long random-but-legal player, checked after every action and tick', () => {
  const report = (name: string, run: Run) =>
    console.log(
      `[play] ${name}: ${run.ticks} ticks over ${(clockOf(run.g) / 3600).toFixed(2)} h of play, season ${run.g.merge.season + 1}, ${run.closes} closes, ${run.drawn} tickets drawn, ${run.g.merge.feats.tickets} paid, ${run.g.merge.mstats.setups} "Setting up…", cash ${run.g.cash}; accepted ${JSON.stringify(Object.fromEntries(run.accepted))}; refused ${JSON.stringify(Object.fromEntries(run.refused))}; purchases ${JSON.stringify(Object.fromEntries([...run.paid].sort()))}; ${run.g.merge.paid.ledger.length} granted, ${run.g.merge.paid.pending.length} quotes kept`,
    );

  it('its grant check holds where a later arrival is given another quote\'s larger figure (rare in the runs below): the two quotes exchange what they froze', () => {
    const fresh = freshState(cfg, 777);
    const { min, cap } = cfg.merge.shop.moonPack;
    const run: Run = { g: fresh, seen: new Map(), accepted: new Map(), refused: new Map(), drawn: 0, events: new Set(), closes: 0, ticks: 0, splits: 0, tx: 0, paid: new Map(), left: new Set() };
    const MP = NAMED.moonPack;
    const T = Math.floor(fixtureDay(fresh));
    const ask = (g: R.MergeGame, at: number) => R.settlePaid(cfg, R.quotePaid(cfg, g, MP, at, [], at), 'pending', { product: MP, atMs: at });
    // A request at a full Moon Pack that is never answered; the same contents bought at the sheet a day later.
    const waits = ask({ ...fresh, merge: { ...fresh.merge, moonPack: { stones: cap, bought: 1 } } }, T);
    const sheet = R.quotePaid(cfg, waits, MP, T + 25 * HOUR_MS, [], T + 25 * HOUR_MS);
    let g = R.grantPaid(cfg, sheet, { productId: MP, txId: 'tx-sheet', purchasedMs: T + 25 * HOUR_MS + 1000, own: { atMs: T + 25 * HOUR_MS } });
    checkGranted(run, waits, g, sheet.merge.paid.pending[1], 'tx-sheet', true, 'bought at the sheet');
    expect(g.gems - waits.gems).toBe(cap);
    // The next Moon Pack reaches its least; a request at that figure is approved and delivered late.
    while (g.merge.moonPack.stones < min) g = R.moonPackTicket(cfg, g, { gold: false });
    const before = ask(g, T + 50 * HOUR_MS);
    const a = { productId: MP, txId: 'tx-late', purchasedMs: T + 50 * HOUR_MS + 60_000, own: null };
    const used = quoteOf(before, a);
    expect(used).toMatchObject({ id: 'q3', what: { kind: 'moonPack', shown: min } });
    const after = R.grantPaid(cfg, before, a);
    checkGranted(run, before, after, used as R.PendingQuote, 'tx-late', false, 'delivered late');
    // It was given the full Moon Pack the first request froze, and that request holds the smaller figure now.
    expect(run.paid.get('gave:larger')).toBe(1);
    expect(after.gems - before.gems).toBe(cap);
    expect(after.merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q1', { kind: 'moonPack', shown: min }]]);
    expect(fixtureProblems(cfg, after, { afterPlay: true })).toEqual([]);
  });

  it('from a new game: 6,000 actions over hours of play', () => {
    // One run of the app, never closed: every sheet a `quote` leaves up stays up until it is answered (three can stand).
    const run = play(freshState(cfg, 777), 781, 6000);
    report('from a new game', run);
    // Every action type was taken at least once (a purchase directly or as the advised one), and refused too.
    for (const k of ['merge', 'deliver', 'move', 'anyDrop', 'basket', 'undo', 'levelGear', 'advised', 'notTonight', 'fillLine', 'gearRush', 'callDragon', 'giftBox', 'away'] as Kind[]) {
      expect(run.accepted.get(k) ?? 0, `accepted ${k}`).toBeGreaterThan(0);
    }
    const kinds: R.MergeEvent['type'][] = ['merge', 'move', 'swap', 'lineFill', 'ticketShake', 'ticketPaid', 'basketSell', 'undo', 'undoExpired', 'stallOpen', 'gearLevel', 'stallLevel', 'minderHire', 'minderLevel', 'shutterOpen', 'notTonight', 'adGranted', 'giftEarned', 'giftOpened', 'giftGoodPlaced', 'lanternLit', 'discovery', 'drop', 'shelved', 'released', 'sale', 'tillRoll', 'ticketDrawn', 'paradeArrive'];
    for (const k of kinds) expect(run.events.has(k), `event ${k}`).toBe(true);
    for (const k of ['levelGear', 'openStall', 'openShutter', 'undo', 'notTonight', 'close', 'anyDrop'] as Kind[]) expect(run.refused.get(k) ?? 0, `refused ${k}`).toBeGreaterThan(0);
    // Everything Moonstones buy, the two new ads and the daily gift: each taken and each refused at least once.
    for (const k of STONE_KINDS) {
      expect(run.accepted.get(k) ?? 0, `accepted ${k}`).toBeGreaterThan(0);
      expect(run.refused.get(k) ?? 0, `refused ${k}`).toBeGreaterThan(0);
    }
    for (const k of ['stones', 'pouch', 'sparksBought', 'dailyClaimed', 'adForStones'] as R.MergeEvent['type'][]) expect(run.events.has(k), `event ${k}`).toBe(true);
    expect(run.g.merge.mstats.coins.pouch).toBeGreaterThan(0);
    // The Loyalty Card's Claim and "Next card": each taken and each refused at least once; the card's and the Moon Pack's events seen.
    for (const k of CARD_KINDS) {
      expect(run.accepted.get(k) ?? 0, `accepted ${k}`).toBeGreaterThan(0);
      expect(run.refused.get(k) ?? 0, `refused ${k}`).toBeGreaterThan(0);
    }
    for (const k of ['cardBegan', 'cardMark', 'cardClaimed', 'cardNext', 'moonPackAdd'] as R.MergeEvent['type'][]) expect(run.events.has(k), `event ${k}`).toBe(true);
    // The card began once, with the 30th paid ticket of the game.
    expect(run.paid.get('cardBegan')).toBe(1);
    expect(run.g.merge.card.n).toBeGreaterThan(1);
    expect(run.g.merge.mstats.stones.card).toBeGreaterThan(0);
    // The purchases: every action taken and refused at least once ...
    for (const k of PAID_KINDS) {
      expect(run.accepted.get(k) ?? 0, `accepted ${k}`).toBeGreaterThan(0);
      expect(run.refused.get(k) ?? 0, `refused ${k}`).toBeGreaterThan(0);
    }
    // ... each outcome of a sheet; a transaction with a fresh id, one already granted, one a quote knew, one the store dates
    // before any Buy; a listing far in the future that makes quotes old; each of the three things given, and a Moon Card in
    // each of its cases but the rarest.
    const cases = ['settle:cancelled', 'settle:declined', 'settle:unavailable', 'settle:unsaved', 'settle:pending', 'settle:unconfirmed', 'arrive:fresh:granted', 'arrive:fresh:none', 'arrive:repeat:none', 'arrive:known:none', 'arrive:dated:none', 'listing:far:old', 'listing:idle:none', 'buy:sheet', 'quote:made', 'quote:notOnSale', 'gave:pack', 'gave:moonPack', 'gave:moonCard:on'];
    for (const k of cases) expect(run.paid.get(k) ?? 0, k).toBeGreaterThan(0);
    // A quote of each of the three things was made and was refused, and a Buy was refused for each reason the rules have.
    for (const kind of ['pack', 'moonPack', 'moonCard']) for (const end of ['made', 'refused']) expect(run.paid.get(`quote:${kind}:${end}`) ?? 0, `quote ${kind} ${end}`).toBeGreaterThan(0);
    const refusedFor = (why: R.PaidRefusal) => (run.paid.get(`quote:${why}`) ?? 0) + (run.paid.get(`buy:${why}`) ?? 0);
    for (const why of ['notOnSale', 'threeStand', 'waiting', 'moonPackBelowMin', 'cardOff', 'cardHasMoon'] as const) expect(refusedFor(why), `refused: ${why}`).toBeGreaterThan(0);
    // The save and the load of `checkStep` met a sheet that was up after many an action (read back as a sheet that was left),
    // and a save whose group of such sheets was then fuller than three (the oldest went).
    for (const k of ['load:left', 'load:fourth']) expect(run.paid.get(k) ?? 0, k).toBeGreaterThan(0);
    // Nothing of the Moon Pack is the player's until it is bought: what was booked from it is what its purchases gave
    // (`checkStep`, after every step), and the packs' Moonstones are in the ledger like every other.
    expect(run.g.merge.mstats.stones.pack).toBeGreaterThan(0);
    expect(run.g.merge.paid.ledger.length).toBeGreaterThan(20);
    expect(run.g.gems).toBe(total(run.g.merge.mstats.stones));
    expect(clockOf(run.g)).toBeGreaterThan(3 * 3600);
    expect(run.g.merge.chains.filter((ch) => ch.open).length).toBeGreaterThanOrEqual(3);
  }, 600_000);

  it('from the Festival one line short: 4,000 actions with season closes', () => {
    const run = play(mergeFixtures(cfg).festivalNear, 2026, 4000);
    report('from the Festival one line short', run);
    expect(run.closes).toBeGreaterThanOrEqual(1);
    for (const k of ['festivalLine', 'festivalDone', 'seasonClosed'] as R.MergeEvent['type'][]) expect(run.events.has(k), `event ${k}`).toBe(true);
    // A card that had started long before (410 tickets paid) never begins again, whatever a season close resets.
    expect(run.events.has('cardBegan')).toBe(false);
    expect(run.accepted.get('festival') ?? 0).toBeGreaterThan(0);
    expect(run.g.merge.season).toBeGreaterThanOrEqual(1);
  }, 600_000);

  it('with the app closed and started again every 47 actions: 3,000 actions, and every sheet that was up at a start is a sheet that was left', () => {
    const run = play(mergeFixtures(cfg).festivalNear, 31337, 3000, 47);
    report('with starts', run);
    // The app was closed with a sheet up, and with none (then the start changes nothing: the same object).
    expect(run.accepted.get('restart') ?? 0, 'starts with a sheet up').toBeGreaterThan(5);
    expect(run.refused.get('restart') ?? 0, 'starts with no sheet up').toBeGreaterThan(5);
    // A start that read sheets as left; one whose group of them was then fuller than three (the oldest went); a product
    // that three sheets had refused and that was for sale again after the start; and purchases given, later, to quotes a
    // start had read as left (each checked like every other grant, `checkGranted`).
    for (const k of ['restart:left', 'restart:fourth', 'restart:threeStood', 'gave:left']) expect(run.paid.get(k) ?? 0, k).toBeGreaterThan(0);
    // The purchase actions went on around the starts (a line to close, `told`, is the first run's: a quote must wait three
    // days for it), and the books hold at the end as after every step.
    for (const k of ['buy', 'quote', 'settle', 'arrive', 'listing', 'seen'] as Kind[]) expect(run.accepted.get(k) ?? 0, `accepted ${k}`).toBeGreaterThan(0);
    expect(run.g.merge.paid.ledger.length).toBeGreaterThan(20);
    expect(run.g.gems).toBe(total(run.g.merge.mstats.stones));
    expect(run.events.has('cardBegan')).toBe(false);
  }, 600_000);
});

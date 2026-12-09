/**
 * Selecting from the merge game in the shared store (AGENTS.md: select the few values a component
 * shows; the game changes ten times a second). `useMerge(fn, fallback)` calls `fn` with the merge
 * config and game, or returns `fallback` outside a merge game; it must return a primitive or a
 * reference the rules keep stable (the board array, a counter: the tick returns the same objects
 * while they do not change). `useMergeShallow` compares a small object or array by its entries.
 *
 * Below them, the small selectors every package needs (the purse, the season chip, the gift count,
 * the play clock, the advised goal, a stall's rows, a shutter, a ticket's rows, the ads): each
 * returns a primitive or a flat object of primitives compared with useShallow, never the whole game.
 * Their builders, pure and reading every figure from the rules, are in ./sheets/views.ts.
 *
 * Written by the skeleton; owned afterwards by the bars package (BARS, 7a).
 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import * as R from '../../engine/merge';
import { useGame } from '../../state/store';
import * as V from './sheets/views';

function pick<T>(fn: (cfg: R.MergeConfig, g: R.MergeGame) => T, fallback: T) {
  return (s: { cfg: unknown; game: unknown }): T => {
    const cfg = s.cfg as R.MergeConfig;
    const g = s.game as R.MergeGame;
    return R.isMerge(cfg) && g.merge ? fn(cfg, g) : fallback;
  };
}

export function useMerge<T>(fn: (cfg: R.MergeConfig, g: R.MergeGame) => T, fallback: T): T {
  return useGame(pick(fn, fallback));
}

export function useMergeShallow<T extends object>(fn: (cfg: R.MergeConfig, g: R.MergeGame) => T, fallback: T): T {
  return useGame(useShallow(pick(fn, fallback)));
}

/** The same, made safe while the rules are integrated: a selector that throws gives `fallback` (no red screen). */
function safe<T>(fn: (cfg: R.MergeConfig, g: R.MergeGame) => T, fallback: T) {
  return (cfg: R.MergeConfig, g: R.MergeGame): T => {
    try {
      return fn(cfg, g);
    } catch {
      return fallback;
    }
  };
}

/** The merge config, or null outside a merge game (it does not change while the game runs). */
export function useMergeCfg(): R.MergeConfig | null {
  return useGame((s) => (R.isMerge(s.cfg) ? s.cfg : null));
}

/** The purse: the shared cash (the till joins it with every paid ticket and each minute, 2.4). */
export function usePurse(): number {
  return useMerge((_c, g) => g.cash, 0);
}

const NO_CHIP: V.ChipView = { season: '', filled: 0, lines: 0, done: false };
/** The season chip's values: the season's name, the Festival's filled and total lines. */
export function useSeasonChip(): V.ChipView {
  return useMergeShallow(safe(V.chipView, NO_CHIP), NO_CHIP);
}

/** The Moonstones: the shared `gems` (market-monetization.md: the premium currency, kept across seasons). */
export function useStones(): number {
  return useMerge((_c, g) => g.gems ?? 0, 0);
}

/**
 * What waits in the Shop for free right now (its tile's badge): it counts the things, not their
 * size (docs/design/market-round2.md 5.6): 1 for the daily gift when it can be claimed, 1 for the
 * Loyalty Card while a Claim would pay something. Never a thing that costs money (a Moon Pack for
 * sale does not light it). Not during the scripted opening: a new player's first minute belongs to
 * the fox's ticket (the gift is there all the same for whoever opens the Shop).
 */
export function useShopBadge(): number {
  return useMerge(
    safe((c, g) => (g.merge.script === 'done' ? (R.dailyGift(c, g, Date.now()).ready ? 1 : 0) + (R.cardView(c, g).waiting > 0 ? 1 : 0) : 0), 0),
    0,
  );
}

/** Gift boxes waiting (M35: the bag shows only while this is above 0). */
export function useGiftCount(): number {
  return useMerge((_c, g) => g.merge.gift.boxes.length, 0);
}

/** The play clock in whole seconds (cooldowns "ready after 4 min of play", M10): one render a second at most. */
export function usePlaySecond(): number {
  return useMerge((_c, g) => Math.floor(g.stats.playSeconds), 0);
}

const NO_GOAL: V.GoalView = { kind: 'none', target: -1, cost: 0, costText: '', estN: -1, estUnit: 's', name: '', level: 0, tier: '', have: 0, need: 0, festivalGear: false };
/** The advised goal (2.10) as the goal line shows it ('none' when the rules name nothing). */
export function useGoal(): V.GoalView {
  return useMergeShallow(heldGoal, NO_GOAL);
}

/** The goal line's hold (views.ts holdGoal): one per app, advanced by whichever reader sees a new game first. */
let hold: V.GoalHold | null = null;
let holdFor: unknown = null;
function heldGoal(cfg: R.MergeConfig, g: R.MergeGame): V.GoalView {
  if (holdFor !== g) {
    hold = V.holdGoal(hold, V.goalView(cfg, g), g);
    holdFor = g;
  }
  return hold ? hold.view : NO_GOAL;
}

/** A stall's rows (gear, stall level, minder, shelf, ads, opening); `exists` false outside a merge game or for a chain that does not exist. */
export function useStallView(c: number): (V.StallView & { exists: true }) | { exists: false } {
  return useMergeShallow<(V.StallView & { exists: true }) | { exists: false }>(
    safe((cfg, g) => (g.merge.chains[c] ? { ...V.stallView(cfg, g, c), exists: true as const } : NOT), NOT),
    NOT,
  );
}
const NOT = { exists: false } as const;

/** The next shutter of a group, for its confirm. */
export function useShutterView(group: number): V.ShutterView {
  return useMergeShallow(
    safe((cfg, g) => V.shutterView(cfg, g, group), NO_SHUTTER),
    NO_SHUTTER,
  );
}
const NO_SHUTTER: V.ShutterView = { exists: false, allowed: false, cost: 0, cash: 0, holdsGood: false, condKind: 'open', condName: '' };

/** A counter's ticket rows (lines, values, price, Not tonight, the fill-one-line ad). */
export function useTicketView(counter: number): V.TicketView {
  return useMergeShallow(
    safe((cfg, g) => V.ticketView(cfg, g, counter), NO_TICKET),
    NO_TICKET,
  );
}
const NO_TICKET: V.TicketView = { exists: false, id: -1, gold: false, species: '', coat: 0, lines: '', price: '', bonusPct: 0, parade: '', unfilled: 0, ntGoods: 0, ntRoom: true, ntWait: 0, adOk: false, adWait: 0 };

/** The rewarded ads' readiness (5.7, M10, M14). */
export function useAdsView(): V.AdsView {
  return useMergeShallow(safe(V.adsView, NO_ADS), NO_ADS);
}
const NO_ADS: V.AdsView = { fillWait: 0, fillTicket: false, rushOk: false, rushWait: 0, dragonOk: false, dragonWait: 0, dragonOut: false, dragonDue: false };

/** The ad skip is owned (the shared kind skipAds, Quiet Evening, M13): every "Watch ad" gives its reward with no video. */
export function useAdFree(): boolean {
  return useGame((s) => !!s.game.entitlements.skipRewarded);
}

// ----------------------------------------------------------------------------- the Loyalty Card, the Moon Pack, purchases by quote
// (docs/design/market-round2.md 3.3, 4.2, 1.4: the rules' own flat views; no screen subtracts or sums.)

const NO_CARD: R.CardView = { on: false, started: false, n: 1, marks: 0, full: false, reached: 0, size: 0, stepDone: 0, stepSize: 0, toNext: 0, toLast: 0, waiting: 0, claimFree: 0, claimMoon: 0, claimStones: 0, claimSparks: 0, moon: false, banked: 0, moonSold: false, moonAllStones: 0, moonAllSparks: 0, moonNowStones: 0, moonNowSparks: 0, moonLaterStones: 0, moonLaterSparks: 0, standing: 0, standingEarlier: 0, nextLeavesMoon: false, first: false };
/** The Loyalty Card as its chip, its line in the Shop and its screen show it (`started` false: nothing of it is on any screen yet). */
export function useCardView(): R.CardView {
  return useMergeShallow(safe(R.cardView, NO_CARD), NO_CARD);
}

const NO_ROWS: readonly R.CardRow[] = [];
/** The card's rows, rebuilt only when one can have changed: the card's number, the rewards reached, a counter of claims, its Moon Card. */
export function useCardRows(): readonly R.CardRow[] {
  const key = useMerge(
    safe((c, g) => {
      const k = g.merge.card;
      return `${k.n}|${R.cardView(c, g).reached}|${k.claimedFree}|${k.claimedMoon}|${k.moon ? 1 : 0}`;
    }, ''),
    '',
  );
  return useMemo(() => {
    const s = useGame.getState() as { cfg: unknown; game: unknown };
    const cfg = s.cfg as R.MergeConfig;
    const g = s.game as R.MergeGame;
    if (!key || !R.isMerge(cfg) || !g.merge) return NO_ROWS;
    try {
      return R.cardRows(cfg, g);
    } catch {
      return NO_ROWS;
    }
  }, [key]);
}

const NO_PACK: R.MoonPackView = { on: false, started: false, stones: 0, min: 0, cap: 0, full: false, forSale: false, toMin: 0, step: 0, ticket: 0, gold: 0, bought: 0, first: false, standing: false };
/** The Moon Pack as its card and the Moonstones' square show it (`started` false: no Moon Pack on any screen). */
export function useMoonPackView(): R.MoonPackView {
  return useMergeShallow(safe(R.moonPackView, NO_PACK), NO_PACK);
}

const NO_PAID: R.PaidView = { standing: 0, waiting: false, lapsed: false, refusal: null };
/**
 * What stands between a product sold by quote and its next Buy (5.5): how many purchases of it
 * stand, whether one is still waiting for the store (its button is off), whether one "has not
 * arrived" (its row shows until closed). The device's clock is read here; the rules take it as an
 * argument. `null` (a game that does not sell the thing) asks nothing.
 */
export function usePaid(productId: string | null): R.PaidView {
  return useMergeShallow(
    safe((c, g) => (productId ? R.paidView(c, g, productId, Date.now()) : NO_PAID), NO_PAID),
    NO_PAID,
  );
}

/**
 * The oldest purchase that arrived later than its sheet and has not been told (its receipt, 5.6),
 * or null. The rules keep that list per `merge.paid`, so the reference is stable between purchases.
 */
export function usePaidUnseen(): R.PaidReceipt | null {
  return useMerge<R.PaidReceipt | null>(
    safe((c, g) => R.paidUnseen(c, g)[0] ?? null, null),
    null,
  );
}

/** The ids of the game's products that are sold by quote, in the order the Shop shows them: the Moon Pack, the packs, the Moon Card. */
export function quotedIds(cfg: R.MergeConfig): string[] {
  const p = cfg.merge.products;
  const listed = new Set(cfg.monetization.iap.products.map((x) => x.id));
  return [p.moonPack, ...p.packs, p.moonCard].filter((id) => listed.has(id));
}

/**
 * The products with a purchase that "has not arrived" (5.6: one row each, until closed), as their
 * ids joined by '|' (a string, so the selector's value is stable): the caller splits it.
 */
export function useLapsed(): string {
  return useMerge(
    safe((c, g) => {
      const now = Date.now();
      return quotedIds(c)
        .filter((id) => R.paidView(c, g, id, now).lapsed)
        .join('|');
    }, ''),
    '',
  );
}

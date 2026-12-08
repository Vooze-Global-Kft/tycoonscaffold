/**
 * Moonstones and what they buy (docs/design/market-monetization.md): the premium currency of
 * Lantern Row, kept in the shared `gems` (whole numbers, never reset by a season close), bought in
 * packs (the products `merge.products.packs` names, granted by their transaction's id since
 * docs/design/market-round2.md: ./paid.ts) or given by the game (a new game's first few, the daily
 * gift, each lantern lit, each season closed, a rewarded ad, the Loyalty Card: ./card.ts).
 *
 * What they buy, all of it named and exact (nothing random is sold, no gift box, no timer):
 * - a coin pouch: `roundCoins(pace × U)` coins, U the pace unit of 2.3 (the unit a gift box's coin
 *   slot is priced in), booked as the coin source 'pouch'; what the card shows is what is paid,
 *   because both are `pouchCoins`;
 * - Lucky Sparks;
 * - an ad's reward at once, with no video and without touching the ad's cooldown ("Fill one line",
 *   "Gear rush", "Call the dragon"): only while the reward would do something (`canTakeAd`), and
 *   the Moonstones are taken only after the reward changed the game.
 * The daily gift: one row of `shop.daily` a UTC day; `now` (ms) comes in as an argument, as every
 * time in the rules. A claim on the day right after the last one continues the streak, a gap starts
 * it again at the first row, after the last row it starts again at the first. Moving the device
 * clock back gives nothing (a day already claimed, or one before it, is never ready); moving it
 * forward gives the next day early: a known limit of every wall-clock reward here (as Decision M49
 * for time away), named in the document.
 *
 * Pure: every function returns a new game, or the SAME object when it is refused. No bot buys,
 * claims or watches any of this, so section 8's gates measure the game without it. Ownership and
 * the Moonstone clamp are ./perks.ts; the ads' rewards are ./actions.ts.
 */
import { adReward, canTakeAd, commitCash } from './actions';
import { MAX_CASH, paceUnit, roundCoins } from './params';
import { commitStones, giveStones, onSale, owns, stonesOf } from './perks';
import { packStones } from './quotes';
import type { MergeAdKind, MergeConfig, MergeEvent, MergeGame } from './types';

export { commitStones, giveStones, onSale, owns, ownsIn, perksFor, stonesOf } from './perks';

/** One UTC day in ms (the daily gift's unit). */
export const DAY_MS = 86_400_000;

// ----------------------------------------------------------------------------- coin pouches

/** What coin pouch `index` pays now: roundCoins(pace × U) (M19), 0 for an index the content has not. The card's figure and the paid one. */
export function pouchCoins(cfg: MergeConfig, g: MergeGame, index: number): number {
  const p = cfg.merge.shop.pouches[index];
  return p ? roundCoins(cfg, p.pace * paceUnit(cfg, g)) : 0;
}

/** Buys coin pouch `index` with Moonstones: its coins join the purse ('pouch'). Refused without the Moonstones, for a bad index, or when it would pay nothing. */
export function buyPouch(cfg: MergeConfig, g: MergeGame, index: number, events?: MergeEvent[]): MergeGame {
  const p = cfg.merge.shop.pouches[index];
  if (!p) return g;
  const coins = pouchCoins(cfg, g, index);
  if (!(coins > 0) || stonesOf(g) < p.stones || g.cash >= MAX_CASH) return g;
  const paid = commitStones(g, -p.stones, 'spend');
  if (paid === g) return g;
  const x = commitCash(paid, coins, 'pouch');
  if (x === paid) return g;
  events?.push({ type: 'pouch', index, coins });
  return x;
}

// ----------------------------------------------------------------------------- Lucky Sparks

/** Buys Lucky Spark pack `index` with Moonstones. Refused without the Moonstones or for a bad index. */
export function buySparks(cfg: MergeConfig, g: MergeGame, index: number, events?: MergeEvent[]): MergeGame {
  const p = cfg.merge.shop.sparks[index];
  if (!p || stonesOf(g) < p.stones) return g;
  const paid = commitStones(g, -p.stones, 'spend');
  if (paid === g) return g;
  events?.push({ type: 'sparksBought', sparks: p.sparks });
  return { ...paid, merge: { ...paid.merge, luckySparks: paid.merge.luckySparks + p.sparks } };
}

// ----------------------------------------------------------------------------- an ad's reward for Moonstones

/** The Moonstones that take the reward of ad `kind` at once, or null when that kind is not sold so ("free Moonstones", "double the bag's coins"). */
export function adStonesCost(cfg: MergeConfig, kind: MergeAdKind): number | null {
  const a = cfg.merge.shop.adStones;
  const v = kind === 'fillLine' ? a.fillLine : kind === 'gearRush' ? a.gearRush : kind === 'callDragon' ? a.callDragon : undefined;
  return typeof v === 'number' && v > 0 ? v : null;
}

/**
 * The reward of ad `kind` at once for Moonstones: no video, the ad's own cooldown untouched, not
 * counted as a video watched. Refused (the same object) for a kind that is not sold so, without the
 * Moonstones, or when the reward would change nothing now (`canTakeAd`); the Moonstones are taken
 * only after the reward changed the game, so they are never paid for nothing. "Call the dragon"
 * while a Parade is out or due banks the next one (at most one banked this way, M52). The reward's
 * own events come first, then `adForStones`.
 */
export function takeAdWithStones(cfg: MergeConfig, g: MergeGame, kind: MergeAdKind, counter?: number, events?: MergeEvent[]): MergeGame {
  const cost = adStonesCost(cfg, kind);
  if (cost === null || stonesOf(g) < cost || !canTakeAd(cfg, g, kind, counter)) return g;
  const ev: MergeEvent[] = [];
  const rewarded = adReward(cfg, g, kind, counter, 1, ev);
  if (rewarded === g) return g;
  const paid = commitStones(rewarded, -cost, 'spend');
  if (paid === rewarded) return g;
  events?.push(...ev, { type: 'adForStones', kind });
  return paid;
}

// ----------------------------------------------------------------------------- the daily gift

/** The UTC day of wall time `now` (ms), or −1 for a time that is no time. */
const dayOf = (now: number) => (Number.isFinite(now) && now > 0 ? Math.floor(now / DAY_MS) : -1);

/**
 * The daily gift at wall time `now` (ms): `ready` when today's row can be claimed (a UTC day after
 * the last claim's); `index`, `stones`, `sparks`: the row a claim now would pay, or, when not
 * ready, the row that was paid at the last claim; `streak`: the claims in the running streak (when
 * ready: the streak a claim now would continue, 0 after a gap or before the first claim); `msToNext`:
 * ms until the next row can be claimed (0 when ready).
 */
export function dailyGift(cfg: MergeConfig, g: MergeGame, now: number): { ready: boolean; index: number; stones: number; sparks: number; streak: number; msToNext: number } {
  const rows = cfg.merge.shop.daily;
  const d = g.merge.daily ?? { day: 0, streak: 0 };
  const today = dayOf(now);
  const ready = rows.length > 0 && today > 0 && today > d.day;
  const continued = d.day > 0 && today === d.day + 1;
  const running = ready ? (continued ? d.streak : 0) : d.streak;
  const claimNo = ready ? running + 1 : Math.max(1, d.streak);
  const index = rows.length ? (claimNo - 1) % rows.length : 0;
  const row = rows[index];
  const msToNext = ready || today < 0 ? 0 : Math.max(0, (d.day + 1) * DAY_MS - now);
  return { ready, index, stones: row?.stones ?? 0, sparks: row?.sparks ?? 0, streak: running, msToNext };
}

/**
 * Claims the daily gift at wall time `now` (ms): the row's Moonstones ('daily') and Lucky Sparks,
 * twice both with `doubled` (the store action showed a rewarded ad first). Refused (the same
 * object) when today's row was claimed already, or the clock reads a day at or before the last
 * claim's.
 */
export function claimDaily(cfg: MergeConfig, g: MergeGame, now: number, doubled: boolean, events?: MergeEvent[]): MergeGame {
  const v = dailyGift(cfg, g, now);
  if (!v.ready) return g;
  const times = doubled ? 2 : 1;
  const stones = v.stones * times;
  const sparks = v.sparks * times;
  let x: MergeGame = { ...g, merge: { ...g.merge, daily: { day: dayOf(now), streak: v.streak + 1 }, luckySparks: g.merge.luckySparks + sparks } };
  events?.push({ type: 'dailyClaimed', index: v.index, stones, sparks, doubled });
  x = giveStones(x, stones, 'daily', events);
  return x;
}

// ----------------------------------------------------------------------------- a price in Moonstones, in money

/**
 * The smallest pack of Moonstones the game sells: the first id of `merge.products.packs` that is on
 * sale, with its Moonstones (the product's `value`); null in a game that sells none. Its price is
 * the rate with no quantity discount, which `stonesInMoney` uses.
 */
export function smallestPack(cfg: MergeConfig): { id: string; stones: number } | null {
  for (const id of cfg.merge.products.packs ?? []) {
    const stones = packStones(cfg, id);
    if (stones !== null) return { id, stones };
  }
  return null;
}

/**
 * What `stones` Moonstones are in money (docs/design/market-round2.md 5.8): Moonstones can be
 * bought, so beside every price in Moonstones stands its price in money, the Moonstones times the
 * smallest pack's price divided by its Moonstones. `price` is that pack's price as a number (the
 * screens pass the store's own, in the store's currency, for the product `smallestPack(cfg).id`;
 * the tests the listed one). null without a price or without a pack: nothing is shown then. Not
 * rounded: the screen prints it in the store's currency ("about $0.37").
 */
export function stonesInMoney(cfg: MergeConfig, stones: number, price: number | null | undefined): number | null {
  const pack = smallestPack(cfg);
  if (!pack || typeof price !== 'number' || !Number.isFinite(price) || !(price > 0) || !Number.isFinite(stones) || stones < 0) return null;
  return (stones * price) / pack.stones;
}

// ----------------------------------------------------------------------------- offers the screens ask about

/**
 * Where the starter offer (the Opening Night Pack) stands: 'owned'; 'early' (too soon to show it by
 * itself, or the game does not sell it); 'due' (the opening script is done,
 * `shop.welcomeAfterTickets` tickets are paid, it is on sale, not owned and was never shown: the
 * screens may show it once, at a calm moment); 'shown' (it was shown once; from then on it lives in
 * the shop). It never expires and has no timer.
 */
export function welcomeOffer(cfg: MergeConfig, g: MergeGame): 'owned' | 'early' | 'due' | 'shown' {
  if (owns(cfg, g, 'welcome')) return 'owned';
  if (g.merge.welcomeShown) return 'shown';
  if (!onSale(cfg, cfg.merge.products.welcome)) return 'early';
  return g.merge.script === 'done' && g.merge.feats.tickets >= cfg.merge.shop.welcomeAfterTickets ? 'due' : 'early';
}

/** The starter offer was shown by itself: never again (the same object when already marked). */
export function markWelcomeShown(cfg: MergeConfig, g: MergeGame): MergeGame {
  void cfg;
  return g.merge.welcomeShown ? g : { ...g, merge: { ...g.merge, welcomeShown: true } };
}

/**
 * Whether the ad buttons should name the ad skip: `shop.adSkipHintAfter` videos watched, no ad skip
 * owned (the shared flag, so the bundle counts), and one on sale (Quiet Evening or the bundle).
 */
export function adSkipHint(cfg: MergeConfig, g: MergeGame): boolean {
  if (g.entitlements?.skipRewarded) return false;
  if (!onSale(cfg, cfg.merge.products.quietEvening) && !onSale(cfg, cfg.merge.products.bundle)) return false;
  return (g.merge.mstats.adsWatched ?? 0) >= cfg.merge.shop.adSkipHintAfter;
}

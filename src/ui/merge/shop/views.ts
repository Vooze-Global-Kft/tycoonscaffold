/**
 * What the Shop shows, read from the rules and the game's products (market-monetization.md; "no
 * number of our own"): which product plays which part, the Moonstone packs smallest first with what
 * each adds over the smallest one's rate, what the Opening Night Pack holds, what the bundle saves,
 * the daily gift's row, the pouches' coins. Every amount of coins comes from the rules
 * (`pouchCoins`, the one function that also pays) and is printed with the screens' `coins`; every
 * price is the store's own string (services/iap). A percentage here (a pack's bonus, the bundle's
 * saving) is computed from the listed reference prices, never typed, and is shown only when it is
 * a whole per cent or more in the player's favour.
 *
 * Pure: no React. Tested in views.test.ts; src/ui/merge/shop/Shop.tsx wraps them as selectors.
 */
import type { IapProduct } from '../../../config/schema';
import * as R from '../../../engine/merge';
import { coins } from '../sheets/views';

export type ProductRole = 'welcome' | 'bundle' | 'seal' | 'lateHours' | 'quietEvening' | 'awnings' | 'stones' | 'moonPack' | 'moonCard' | 'other';

/** The part a product plays in this game, by the ids the merge block names (a pack is an id of `merge.products.packs`, never a kind: M59). */
export function productRole(cfg: R.MergeConfig, p: IapProduct): ProductRole {
  const ids = cfg.merge.products;
  if (p.id === ids.welcome) return 'welcome';
  if (p.id === ids.bundle) return 'bundle';
  if (p.id === ids.seal) return 'seal';
  if (p.id === ids.lateHours) return 'lateHours';
  if (p.id === ids.quietEvening) return 'quietEvening';
  if (p.id === ids.awnings) return 'awnings';
  if (p.id === ids.moonPack) return 'moonPack';
  if (p.id === ids.moonCard) return 'moonCard';
  if (ids.packs.includes(p.id)) return 'stones';
  return 'other';
}

/** The product that plays `role`, or null when the game does not sell one. */
export function productOf(cfg: R.MergeConfig, role: Exclude<ProductRole, 'stones' | 'other'>): IapProduct | null {
  return cfg.monetization.iap.products.find((p) => productRole(cfg, p) === role) ?? null;
}

/** A product's reference price as a number ("$4.99" gives 4.99), or null when it has none to read. */
export function refPrice(p: IapProduct): number | null {
  const m = /(\d+(?:[.,]\d{1,2})?)/.exec(p.fallbackPrice ?? '');
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export interface StonePack {
  product: IapProduct;
  stones: number;
  /** Whole per cent more Moonstones per unit of price than the smallest pack gives (0: none to speak of). */
  bonusPct: number;
  /** 1 to 6: which heap the card draws (art:stones-<n>), by the pack's rank; the largest pack always wears the last. */
  heap: number;
}

/** The pictures of the packs (art:stones-1 to -6). */
export const PACK_HEAPS = 6;

/** The Moonstone packs the game sells, in the order the merge block names them (smallest first). */
export function stonePacks(cfg: R.MergeConfig): StonePack[] {
  const listed = new Map(cfg.monetization.iap.products.map((p) => [p.id, p] as const));
  const packs = cfg.merge.products.packs.map((id) => listed.get(id)).filter((p): p is IapProduct => !!p);
  const base = packs[0];
  const baseRate = base ? base.value / (refPrice(base) ?? NaN) : NaN;
  return packs.map((p, i) => {
    const price = refPrice(p);
    const rate = price ? p.value / price : NaN;
    const more = Number.isFinite(rate) && Number.isFinite(baseRate) && baseRate > 0 ? Math.floor((rate / baseRate - 1) * 100 + 1e-6) : 0;
    return { product: p, stones: Math.round(p.value), bonusPct: Math.max(0, more), heap: Math.min(PACK_HEAPS, i + 1 + Math.max(0, PACK_HEAPS - packs.length)) };
  });
}

/** What the Opening Night Pack holds: its Moonstones (the product's own contents) and the Lucky Sparks the rules add. */
export function welcomeContents(cfg: R.MergeConfig): { stones: number; sparks: number } | null {
  const p = productOf(cfg, 'welcome');
  if (!p) return null;
  const stones = (p.contents ?? []).reduce((a, r) => a + (r.type === 'gems' ? r.amount : 0), 0);
  return { stones, sparks: cfg.merge.shop.welcomeSparks };
}

/** The bundle's four parts, in the order the card lists them. */
export const BUNDLE_PARTS = ['seal', 'quietEvening', 'lateHours', 'awnings'] as const;

/**
 * What the bundle saves a player now, at reference prices: whole per cent under the parts they do
 * not own yet, bought apart (all four for a player who owns none: without `g`, the listing's own
 * claim). 0: nothing to claim.
 */
export function bundleSaving(cfg: R.MergeConfig, g?: R.MergeGame): number {
  const b = productOf(cfg, 'bundle');
  const price = b ? refPrice(b) : null;
  if (!b || !price) return 0;
  let apart = 0;
  for (const role of BUNDLE_PARTS) {
    const p = productOf(cfg, role);
    const v = p ? refPrice(p) : null;
    if (!v) return 0;
    if (!g || !R.owns(cfg, g, role)) apart += v;
  }
  return apart > price ? Math.floor((1 - price / apart) * 100 + 1e-6) : 0;
}

/**
 * Whether the bundle is worth showing: on sale, not owned, and cheaper than the parts still missing
 * bought apart. A player who already owns the dear parts would pay more for the bundle than for the
 * rest, so the Shop shows them the parts and not the bundle (market-monetization.md 2.4, 4).
 */
export function bundleOffered(cfg: R.MergeConfig, g: R.MergeGame): boolean {
  if (!productOf(cfg, 'bundle') || R.owns(cfg, g, 'bundle')) return false;
  if (bundleSaving(cfg, g) > 0) return true;
  // No reference prices to compare (a store without them): offered only to a player who owns none of the parts.
  return bundleSaving(cfg) === 0 && BUNDLE_PARTS.every((role) => !R.owns(cfg, g, role));
}

export interface DailyView {
  ready: boolean;
  /** The row a claim would pay now, or the one paid today. */
  index: number;
  stones: number;
  sparks: number;
  /** Rows already claimed in the running row of days (when ready: before today's). */
  done: number;
  /** Until the next gift, in whole hours and minutes (0 and 0 when ready). */
  hours: number;
  minutes: number;
}

/** The daily gift at wall time `now` (ms), flat for a selector (the wait in whole minutes, so it changes once a minute). */
export function dailyView(cfg: R.MergeConfig, g: R.MergeGame, now: number): DailyView {
  const d = R.dailyGift(cfg, g, now);
  const mins = Math.ceil(d.msToNext / 60_000);
  const rows = cfg.merge.shop.daily.length;
  // Claimed rows of this pass through the table: when ready, the rows before today's; else today's too.
  const done = d.ready ? d.index : rows > 0 ? d.index + 1 : 0;
  return { ready: d.ready, index: d.index, stones: d.stones, sparks: d.sparks, done, hours: Math.floor(mins / 60), minutes: mins % 60 };
}

export interface PouchView {
  stones: number;
  /** What it pays now, printed (the rules' own amount). */
  text: string;
  /** The purse of Moonstones covers it. */
  can: boolean;
}

/** Pouch `index` now: its price in Moonstones and its coins as the rules would pay them this instant. */
export function pouchView(cfg: R.MergeConfig, g: R.MergeGame, index: number): PouchView {
  const p = cfg.merge.shop.pouches[index];
  if (!p) return { stones: 0, text: '', can: false };
  return { stones: p.stones, text: coins(cfg, R.pouchCoins(cfg, g, index)), can: R.stonesOf(g) >= p.stones };
}

/** The rewarded ads' state the Shop's rows show (cooldowns in whole seconds of play, M10). */
export interface BoostsView {
  fillOk: boolean;
  fillWait: number;
  /** The counter "fill one line" would act on, or −1. */
  fillCounter: number;
  rushOk: boolean;
  rushTake: boolean;
  rushWait: number;
  dragonOk: boolean;
  dragonTake: boolean;
  dragonWait: number;
  dragonOut: boolean;
  dragonDue: boolean;
  stonesOk: boolean;
  stonesWait: number;
  /** Coins the "double the last bag" video would pay (0: none stands). */
  giftBonus: number;
  skipHint: boolean;
}

const safe = <T,>(fn: () => T, fallback: T): T => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

export function boostsView(cfg: R.MergeConfig, g: R.MergeGame): BoostsView {
  const m = g.merge;
  const clock = g.stats.playSeconds;
  const wait = (kind: R.MergeAdKind) => Math.ceil(Math.max(0, (m.ads[kind] ?? 0) - clock));
  const can = (kind: R.MergeAdKind, counter?: number) => safe(() => R.canWatchAd(cfg, g, kind, counter), false);
  const take = (kind: R.MergeAdKind, counter?: number) => safe(() => R.canTakeAd(cfg, g, kind, counter), false);
  const fillCounter = m.counters.findIndex((ct) => (ct.ticket?.lines.filter((l) => !l.filled).length ?? 0) >= 2);
  return {
    fillOk: fillCounter >= 0,
    fillWait: wait('fillLine'),
    fillCounter,
    rushOk: can('gearRush'),
    rushTake: take('gearRush'),
    rushWait: wait('gearRush'),
    dragonOk: can('callDragon'),
    dragonTake: take('callDragon'),
    dragonWait: wait('callDragon'),
    dragonOut: m.counters.some((ct) => !!ct.ticket?.gold),
    dragonDue: safe(() => R.paradeDue(m, clock), false),
    stonesOk: can('stones'),
    stonesWait: wait('stones'),
    giftBonus: Math.max(0, m.gift.bonus ?? 0),
    skipHint: safe(() => R.adSkipHint(cfg, g), false),
  };
}

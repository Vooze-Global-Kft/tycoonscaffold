/**
 * What a player owns for good, and the one clamp through which the mode moves Moonstones
 * (docs/design/market-monetization.md). A leaf of the rules: it imports types only, so params.ts,
 * lanterns.ts, season.ts and create.ts can all read it without a cycle.
 *
 * - `owns` is THE test of ownership: the screens, the away cap and the Seal's pay all ask it, so the
 *   Night Owl Bundle (one product that stands for four) is honoured in one place.
 * - `perksFor` turns the owned products into the numbers the value functions read from the state
 *   (`merge.perks`): `entitleMerge` sets it, `withMergeFields` and `reconcileMerge` re-derive it.
 * - `commitStones` is to Moonstones what `commitCash` is to coins: every Moonstone the mode gives or
 *   takes goes through it and is booked in `mstats.stones`. Moonstones live in the shared `gems`
 *   (whole numbers, kept across seasons). Since docs/design/market-round2.md a pack bought with
 *   money is granted by the mode by its transaction's id and booked here as 'pack' (./paid.ts);
 *   only the starter pack's Moonstones, and a pack of the shared kind `gems` in a game that still
 *   sells one, are added by the shared store and are not in the mode's ledger.
 */
import type { MergeConfig, MergeEvent, MergeGame, Owned, StoneSource } from './types';

/** Whether the owned product ids `products` hold `what`; the bundle counts as the four permanent purchases. */
export function ownsIn(cfg: MergeConfig, products: readonly string[] | undefined, what: Owned): boolean {
  const p = cfg.merge.products;
  const has = (id: string) => !!products && products.includes(id);
  switch (what) {
    case 'bundle':
      return has(p.bundle);
    case 'welcome':
      return has(p.welcome);
    case 'awnings':
      return has(p.awnings) || has(p.bundle);
    case 'lateHours':
      return has(p.lateHours) || has(p.bundle);
    case 'quietEvening':
      return has(p.quietEvening) || has(p.bundle);
    case 'seal':
      return has(p.seal) || has(p.bundle);
    default:
      return false;
  }
}

/** Whether the game sells the product `id` at all (`monetization.iap.products`): an offer is never made for what cannot be bought. */
export function onSale(cfg: MergeConfig, id: string): boolean {
  return !!cfg.monetization?.iap?.products?.some((p) => p.id === id);
}

/** The one test of ownership (bought, restored, or held through the Night Owl Bundle). */
export function owns(cfg: MergeConfig, g: Pick<MergeGame, 'entitlements'>, what: Owned): boolean {
  return ownsIn(cfg, g.entitlements?.products, what);
}

/** The numbers the owned products change (`merge.perks`): the Seal's pay. */
export function perksFor(cfg: MergeConfig, products: readonly string[] | undefined): { pay: number } {
  return { pay: ownsIn(cfg, products, 'seal') ? Math.max(1, cfg.merge.shop.sealPay) : 1 };
}

/** The Moonstones held (the shared `gems`), a whole number, never negative. */
export function stonesOf(g: Pick<MergeGame, 'gems'>): number {
  const n = g.gems;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * The one way the mode changes Moonstones: adds `delta` whole Moonstones (negative to spend, booked
 * under 'spend'), booked in `mstats.stones`. Returns the same object for a zero or non-finite
 * delta, and for a spend the holding cannot cover.
 */
export function commitStones(g: MergeGame, delta: number, source: StoneSource | 'spend'): MergeGame {
  if (!Number.isFinite(delta)) return g;
  const d = Math.trunc(delta);
  if (d === 0) return g;
  const have = stonesOf(g);
  if (d < 0 && have + d < 0) return g;
  const ledger = g.merge.mstats.stones;
  const stones = { ...ledger, [source]: (ledger[source] ?? 0) + d };
  return { ...g, gems: Math.min(Number.MAX_SAFE_INTEGER, have + d), merge: { ...g.merge, mstats: { ...g.merge.mstats, stones } } };
}

/** Moonstones the mode gives (a lantern lit, a season closed, the daily gift, the ad, a new game, the Loyalty Card, a granted purchase): `commitStones` and the `stones` event. The same object for nothing. */
export function giveStones(g: MergeGame, amount: number, from: StoneSource, events?: MergeEvent[]): MergeGame {
  if (!(amount > 0)) return g;
  const x = commitStones(g, amount, from);
  if (x !== g) events?.push({ type: 'stones', amount: Math.trunc(amount), from });
  return x;
}

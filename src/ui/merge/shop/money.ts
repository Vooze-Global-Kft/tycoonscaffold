/**
 * The store's own prices as the Shop's builders take them (docs/design/market-round2.md 2, 5.8):
 * - `useStorePrices()`: a function from a product id to the store's price of it as a number, or null
 *   until the store has given it (what `stonePacks` and `bundleSaving` in ./views.ts work their
 *   percentages out from; on the simulated store of a development build these are the listed prices);
 * - `useStonesMoney(stones)`: what a price in Moonstones is in money, printed ("$0.37"), at the
 *   smallest pack's rate in the store's currency; null while the store has not given that price or
 *   the device cannot print a currency (then nothing is shown).
 * Both re-render when the store returns prices. No number is typed here: the amounts are the
 * purchase service's (`iap.priceNumber`) and the rules' (`stonesInMoney`).
 */
import { useMemo, useSyncExternalStore } from 'react';
import * as R from '../../../engine/merge';
import { iap } from '../../../services/iap';
import { useMergeCfg } from '../useMerge';
import { stonesMoney, type PriceOf, type StorePrice } from './views';

let tick = 0;
iap.onChange(() => {
  tick++;
});
const subscribe = (fn: () => void) => iap.onChange(fn);
const read = () => tick;

/** Counts the times the store has returned prices: a value to re-render and to re-make a memo on. */
export function usePriceTick(): number {
  return useSyncExternalStore(subscribe, read, read);
}

/** The store's price of each of the game's products, by id, as the purchase service has it now. */
export function storePrices(cfg: R.MergeConfig): PriceOf {
  const byId = new Map(cfg.monetization.iap.products.map((p) => [p.id, p] as const));
  return (id) => {
    const p = byId.get(id);
    return p ? (iap.priceNumber(p)?.amount ?? null) : null;
  };
}

/** The store's prices for the percentages of the Shop's cards (a new function when prices arrive, so a selector made with it runs again). */
export function useStorePrices(cfg: R.MergeConfig): PriceOf {
  const t = usePriceTick();
  // `t` is the reason to make it again: the service answers differently once prices have arrived.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => storePrices(cfg), [cfg, t]);
}

/** The store's price of the smallest Moonstone pack (the rate with no quantity discount), or null. */
export function smallestPackPrice(cfg: R.MergeConfig): StorePrice {
  const small = R.smallestPack(cfg);
  const p = small ? cfg.monetization.iap.products.find((x) => x.id === small.id) : undefined;
  return p ? iap.priceNumber(p) : null;
}

/** What `stones` Moonstones are in money, printed in the store's currency, or null when nothing may be shown. */
export function useStonesMoney(stones: number): string | null {
  const cfg = useMergeCfg();
  usePriceTick();
  return cfg ? stonesMoney(cfg, stones, smallestPackPrice(cfg)) : null;
}

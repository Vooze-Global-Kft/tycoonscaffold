/**
 * What every screen that sells shares (the Shop, the offer sheet, the Loyalty Card's screen): the
 * values a card needs (`useShop`), the toasts over the screen, which purchase is running, and the
 * price button. One place, so that a purchase is answered the same way wherever it was pressed
 * (docs/design/market-monetization.md; docs/design/market-round2.md 1.5, 5.5).
 *
 * - A product kept for good (the six of them) is bought through the shared store's `purchase()`;
 *   "bought" is told by whether `entitlements.products` holds THIS product's id after and not
 *   before, never by the call's boolean (on the quote route it can be true for another product's
 *   late arrival) and never by the rules' `owns` (which counts the bundle as its parts).
 * - A thing that is used up (a Moonstone pack, the Moon Pack, the Moon Card) is sold by quote
 *   (`buyQuoted`, through the store actions): what every screen does with the answer is done here
 *   once (the Moonstones given fly to the screen's pill and are named in the toast; a refusal's
 *   reason and "Could not save" are said in a notice plate; ./views.ts `buyTold` decides), and the
 *   answer is handed back for what only that screen does (the card's screen claims at once after a
 *   Moon Card, 5.3).
 * - A Buy can answer after its screen has gone (Back works from the press until the store's sheet
 *   opens, and the sheet then stands over the street). The scope knows whether it still stands: a
 *   screen that has gone shows no toast, flies nothing and claims nothing; a purchase granted then
 *   is handed to its receipt (`mergeActions.tellPaidLater`), which tells it at the next calm
 *   moment (5.6), and the caller gets null.
 * - While a purchase runs every price button is slate (`useBuying`: kept outside React, so it
 *   survives a change of screen while the store's sheet is up).
 * - The toast is one short line for 1.75 s: it is for amounts. A sentence is said with `say`
 *   (../overlays/say.ts), a notice plate that wraps.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useWindowDimensions } from 'react-native';
import { create } from 'zustand';
import type { IapProduct } from '../../../config/schema';
import * as R from '../../../engine/merge';
import { mergeActions, type BuyResult } from '../../../modes/merge/actions';
import { iap } from '../../../services/iap';
import { useGame } from '../../../state/store';
import { claimToasts } from '../card/views';
import { say } from '../overlays/say';
import { flyTo } from '../pop/FlyLayer';
import { PopButton, usePopScale, type PressPoint } from '../pop/PopButton';
import { Body, displayWidth } from '../pop/PopText';
import { POP, type PopSize } from '../pop/tokens';
import { S } from '../strings';
import { useMergeUi, type ShopTab } from '../uiState';
import { useMergeCfg, usePaid } from '../useMerge';
import { Toast, type ToastItem } from './parts';
import { buyTold } from './views';

/** What is sold by quote (1.3): one of the Moonstone packs by its id, the Moon Pack, the Moon Card. */
export type QuotedThing = { kind: 'pack'; productId: string } | { kind: 'moonPack' } | { kind: 'moonCard' };

/** The product a quoted thing is in this game, or null when the game does not sell it. */
export function quotedProduct(cfg: R.MergeConfig, thing: QuotedThing): IapProduct | null {
  const ids = cfg.merge.products;
  const id = thing.kind === 'pack' ? (ids.packs.includes(thing.productId) ? thing.productId : null) : thing.kind === 'moonPack' ? ids.moonPack : ids.moonCard;
  return id ? (cfg.monetization.iap.products.find((p) => p.id === id) ?? null) : null;
}

export interface ShopValues {
  cfg: R.MergeConfig;
  /** The kit's text scale. */
  k: number;
  /** One short line over the screen (an amount: "+405 Moonstones"). */
  toast(text: string, icon?: string): void;
  go(tab: ShopTab): void;
  /** Buys a product that is kept for good; thanks when it lands (the starter pack's Moonstones fly to their pill). */
  buy(p: IapProduct, at: PressPoint): void;
  /**
   * Buys a thing sold by quote and answers what every screen answers the same way (see the head of
   * this file). Resolves to the store action's result, or null when there is nothing more for the
   * screen to do: no Buy was started (another purchase is running, or the game does not sell the
   * thing), or the screen had gone when the Buy answered (a purchase granted then is handed to its
   * receipt).
   */
  buyQuoted(thing: QuotedThing, at: PressPoint): Promise<BuyResult | null>;
  /** Whether this screen still stands (a Buy can answer after its screen has gone: it then shows and claims nothing). */
  here(): boolean;
  /** The product whose purchase is running, or null: every price button is slate meanwhile. */
  busy: string | null;
  /** Where Moonstones given on this screen fly to: its own pill first, then the top bar's. */
  stonesTo: readonly string[];
}
const ShopCtx = createContext<ShopValues | null>(null);
/** The values of the ShopScope round this card (a card that sells must stand inside one). */
export const useShop = () => useContext(ShopCtx) as ShopValues;

/** A whole number with its thousands apart ("1,050"). */
export function group(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A size in points at the kit's text scale, to the half point. */
export const sz = (n: number, k: number) => Math.round(n * k * 2) / 2;

/** The toast over a selling screen is drawn at this size times the text scale. */
export const TOAST_FONT = 17;
/**
 * Whether one line fits that toast on a screen `width` points wide: its picture, the words at the
 * toast's size, its padding and edges. The toast does not wrap, so a longer line is told another
 * way (an amount in two toasts, a sentence in a notice plate).
 */
export function toastFits(text: string, k: number, width: number): boolean {
  const size = sz(TOAST_FONT, k);
  return displayWidth(text, size) + Math.round(size * 1.4) + 6 + 44 <= width - 8;
}

let priceTick = 0;
iap.onChange(() => {
  priceTick++;
});
/** Re-renders when the store returns prices. */
export function usePrices(): number {
  return useSyncExternalStore(
    (fn) => iap.onChange(fn),
    () => priceTick,
    () => priceTick,
  );
}

/** The purchase that is running (one at a time for the whole game, whichever screen started it). */
export const useBuying = create<{ product: string | null }>(() => ({ product: null }));

/** Takes the one slot for a purchase of `productId`; false when another purchase holds it. */
export function startBuying(productId: string): boolean {
  if (useBuying.getState().product !== null) return false;
  useBuying.setState({ product: productId });
  return true;
}

export function endBuying(productId: string): void {
  if (useBuying.getState().product === productId) useBuying.setState({ product: null });
}

/** A product's price button (the store's own price string; dimmed while the store has not returned it). */
export function PriceButton({ p, size = 'md', shine, hug }: { p: IapProduct; size?: 'sm' | 'md' | 'lg'; shine?: boolean; hug?: boolean }) {
  const { buy, busy } = useShop();
  usePrices();
  return <PopButton size={size} tone="gold" label={iap.price(p)} enabled={iap.available(p) && busy === null} onPress={(at) => buy(p, at)} shine={shine} hug={hug} accessibilityLabel={`${p.title}, ${iap.price(p)}`} />;
}

/**
 * The price button of a thing sold by quote, with the one short line under it that says where its
 * Buy stands (5.5): "Asking the store..." from the press until the store's sheet opens (the pressed
 * button keeps its tone; every other price button is slate), "Waiting" while a purchase of it
 * waits for the store's answer (its button is off). Its label is the store's price and nothing
 * else, and it never pulses or shines (5.0). `enabled` false: slate (a Moon Pack below its
 * minimum has no button at all: do not render one). `onResult` gets the action's answer.
 */
export function QuotedPrice({ thing, size = 'md', hug, enabled = true, onResult }: { thing: QuotedThing; size?: PopSize; hug?: boolean; enabled?: boolean; onResult?: (r: BuyResult, at: PressPoint) => void }) {
  const { cfg, k, buyQuoted, busy } = useShop();
  usePrices();
  const p = quotedProduct(cfg, thing);
  const paid = usePaid(p?.id ?? null);
  if (!p) return null;
  const asking = busy === p.id;
  const line = asking ? S.paid.asking : paid.waiting ? S.paid.waiting : null;
  const press = (at: PressPoint) => {
    if (asking) return;
    void buyQuoted(thing, at).then((r) => {
      if (r) onResult?.(r, at);
    });
  };
  return (
    <>
      <PopButton size={size} tone="gold" label={iap.price(p)} enabled={enabled && iap.available(p) && !paid.waiting && (busy === null || asking)} onPress={press} hug={hug} accessibilityLabel={`${p.title}, ${iap.price(p)}${line ? `. ${line}` : ''}`} />
      {line ? (
        <Body size={sz(11, k)} color={POP.paperSoft} center lines={2}>
          {line}
        </Body>
      ) : null}
    </>
  );
}

let toastSeq = 0;
const SHOP_STONES = ['shop:stones', 'stones'] as const;

/**
 * The shared values and the toasts over a screen that shows Shop cards. It renders its toasts as
 * absolutely placed siblings of its children, so it stands OUTSIDE a ScrollView. `stonesTo` names
 * the screen's own Moonstone pill when it is not the Shop's.
 */
export function ShopScope({ children, toastTop, stonesTo = SHOP_STONES }: { children: ReactNode; toastTop: number; stonesTo?: readonly string[] }) {
  const cfg = useMergeCfg();
  const k = usePopScale();
  const { width } = useWindowDimensions();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const busy = useBuying((s) => s.product);
  const toast = useCallback((text: string, icon?: string) => setToasts((t) => [...t.slice(-2), { key: ++toastSeq, text, icon }]), []);
  const done = useCallback((key: number) => setToasts((t) => t.filter((x) => x.key !== key)), []);
  const go = useCallback((tab: ShopTab) => useMergeUi.getState().openShop(tab), []);
  const buy = useCallback(
    (p: IapProduct, at: PressPoint) => {
      if (!startBuying(p.id)) return;
      const owned = () => useGame.getState().game.entitlements.products.includes(p.id);
      const before = owned();
      void useGame
        .getState()
        .purchase(p)
        .then(() => {
          // Bought: this product's id is held now and was not before (1.5).
          if (before || !owned()) return;
          // The starter pack's Moonstones fly to their pill (the store's own notice names the amount); anything else kept for good is thanked.
          if (p.kind === 'starterPack') flyTo({ icon: 'art:moonstone', from: at, to: stonesTo, count: 10, pulse: 'stones' });
          else toast(S.shop.thanks);
        })
        .finally(() => endBuying(p.id));
    },
    [toast, stonesTo],
  );
  // Whether this screen still stands when a Buy answers: from the press until the store's sheet opens
  // Back works, and the sheet then stands over another screen (5.6).
  const standing = useRef(true);
  useEffect(() => {
    standing.current = true;
    return () => {
      standing.current = false;
    };
  }, []);
  const here = useCallback(() => standing.current, []);
  const buyQuoted = useCallback(
    async (thing: QuotedThing, at: PressPoint): Promise<BuyResult | null> => {
      const p = cfg ? quotedProduct(cfg, thing) : null;
      if (!p || !startBuying(p.id)) return null;
      try {
        const r = thing.kind === 'pack' ? await mergeActions.buyPack(p.id) : thing.kind === 'moonPack' ? await mergeActions.buyMoonPack() : await mergeActions.buyMoonCard();
        const told = buyTold(r, standing.current);
        if (told.kind === 'gave') {
          if (told.stones > 0) flyTo({ icon: 'art:moonstone', from: at, to: stonesTo, count: 10, pulse: 'stones' });
          // One line where the screen holds it, else one for each (a Moon side paid whole: "+1,200 Moonstones", "+15 Lucky Sparks").
          for (const t of claimToasts(told.stones, told.sparks, (text) => toastFits(text, k, width))) toast(t.text, t.icon);
        } else if (told.kind === 'say') say(told.text, told.icon);
        // The screen had gone: no toast, no flight, and nothing for its caller to claim. The purchase's receipt tells it.
        else if (told.kind === 'later') mergeActions.tellPaidLater(told.txId);
        return standing.current ? r : null;
      } finally {
        endBuying(p.id);
      }
    },
    [cfg, toast, stonesTo, k, width],
  );
  const ctx = useMemo(() => (cfg ? { cfg, k, toast, go, buy, buyQuoted, here, busy, stonesTo } : null), [cfg, k, toast, go, buy, buyQuoted, here, busy, stonesTo]);
  if (!ctx) return null;
  return (
    <ShopCtx.Provider value={ctx}>
      {children}
      {toasts.map((t, i) => (
        <Toast key={t.key} item={t} top={toastTop + i * 40} onDone={done} size={sz(TOAST_FONT, k)} />
      ))}
    </ShopCtx.Provider>
  );
}

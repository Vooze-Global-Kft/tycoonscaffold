/**
 * What the Shop shows, read from the rules and the game's products (market-monetization.md; "no
 * number of our own"): which product plays which part, the Moonstone packs smallest first with what
 * each adds over the smallest one's rate, what the Opening Night Pack holds, what the bundle saves,
 * the daily gift's row, the pouches' coins, the Moon Pack's card, the Loyalty Card's line, what a
 * screen does with a Buy's answer, what a purchase that arrived gave, the list of purchases, and
 * what a price in Moonstones is in money.
 * Every amount of coins comes from the rules (`pouchCoins`, the one function that also pays) and is
 * printed with the screens' `coins`; every price is the store's own string (services/iap).
 *
 * A percentage here (a pack's bonus, the bundle's saving) is computed from THE STORE'S OWN PRICES
 * (docs/design/market-round2.md 2): each builder takes `priceOf`, a function from a product id to
 * its price as a number or null, and gives no percentage while a price of the comparison is
 * missing. The Shop passes the store's prices (`iap.priceNumber`: on the simulated store of a
 * development build they are the listed ones), the tests the listed prices (`listedPrices`). Never
 * typed, rounded down, and shown only when it is a whole per cent or more in the player's favour.
 * The money beside a price in Moonstones (5.8) is the rules' `stonesInMoney`, printed by
 * `moneyText` in the platform's own format of the store's currency, or not at all.
 *
 * Pure: no React. Tested in views.test.ts; src/ui/merge/shop/Shop.tsx wraps them as selectors.
 */
import type { IapProduct } from '../../../config/schema';
import * as R from '../../../engine/merge';
import type { BuyResult } from '../../../modes/merge/actions';
import { EDGE } from '../pop/tokens';
import { coins } from '../sheets/views';
import { S } from '../strings';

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

/** A product's listed price as a number ("$4.99" gives 4.99), or null when it has none to read. */
export function refPrice(p: IapProduct): number | null {
  const m = /(\d+(?:[.,]\d{1,2})?)/.exec(p.fallbackPrice ?? '');
  if (!m) return null;
  const v = Number(m[1].replace(',', '.'));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** A product's price by its id, as a number in the store's currency; null while it is not known. */
export type PriceOf = (productId: string) => number | null;

/**
 * The listed prices of the game's products (game.json `fallbackPrice`) as a `PriceOf`: what the
 * tests and the tools compare with. The app never claims from them: it passes the store's own
 * prices (`iap.priceNumber`), which a development build's simulated store reads from the same list.
 */
export function listedPrices(cfg: R.MergeConfig): PriceOf {
  const byId = new Map(cfg.monetization.iap.products.map((p) => [p.id, refPrice(p)] as const));
  return (id) => byId.get(id) ?? null;
}

export interface StonePack {
  product: IapProduct;
  stones: number;
  /**
   * Whole per cent more Moonstones for the money than the smallest pack gives, rounded down (0: none
   * to speak of, and the smallest pack itself); null while the store has not given this pack's price
   * or the smallest one's: no percentage is shown then.
   */
  bonusPct: number | null;
  /** 1 to 6: which heap the card draws (art:stones-<n>), by the pack's rank; the largest pack always wears the last. */
  heap: number;
}

/** The pictures of the packs (art:stones-1 to -6). */
export const PACK_HEAPS = 6;

/** A ribbon shows a percentage from this many per cent on (under it there is nothing worth a ribbon). */
export const PCT_SHOWN_FROM = 5;

/** The Moonstone packs the game sells, in the order the merge block names them (smallest first), at the prices `priceOf` gives. */
export function stonePacks(cfg: R.MergeConfig, priceOf: PriceOf): StonePack[] {
  const listed = new Map(cfg.monetization.iap.products.map((p) => [p.id, p] as const));
  const packs = cfg.merge.products.packs.map((id) => listed.get(id)).filter((p): p is IapProduct => !!p);
  const price = (p: IapProduct | undefined): number | null => {
    const v = p ? priceOf(p.id) : null;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
  };
  const base = packs[0];
  const basePrice = price(base);
  const baseRate = base && basePrice !== null && base.value > 0 ? base.value / basePrice : null;
  return packs.map((p, i) => {
    const own = price(p);
    const more = baseRate === null || own === null ? null : Math.max(0, Math.floor((p.value / own / baseRate - 1) * 100 + 1e-6));
    return { product: p, stones: Math.round(p.value), bonusPct: more, heap: Math.min(PACK_HEAPS, i + 1 + Math.max(0, PACK_HEAPS - packs.length)) };
  });
}

export interface PackRows<T> {
  /** The small packs, three to a row. */
  small: T[][];
  /** The two before the largest: one row, wider tiles. */
  wide: T[];
  /** The largest pack, alone across the tab (from three packs on; with fewer, the tab has no such card). */
  largest: T | null;
}

/**
 * How the Stones tab lays the packs out, smallest first (docs/design/market-round2.md 2, 5.5):
 * three small ones in a row, two wide ones, and the largest as one card across the tab. With other
 * counts the largest still stands alone (from three packs on) and the two before it are the wide ones.
 */
export function packRows<T>(packs: readonly T[]): PackRows<T> {
  const largest = packs.length >= 3 ? packs[packs.length - 1] : null;
  const rest = largest === null ? [...packs] : packs.slice(0, -1);
  const lone = rest.slice(0, Math.max(0, rest.length - 2));
  const small: T[][] = [];
  for (let i = 0; i < lone.length; i += 3) small.push(lone.slice(i, i + 3));
  return { small, wide: rest.slice(-2), largest };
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
 * What the bundle saves a player now, at the prices `priceOf` gives: whole per cent under the parts
 * they do not own yet, bought apart (all four for a player who owns none: with `g` null, the
 * listing's own claim), rounded down; 0 when it saves nothing. null when nothing can be said: the
 * game does not sell the bundle or one of its parts, or the store has not given a price of the
 * comparison (the bundle's, or a part's the player still lacks).
 */
export function bundleSaving(cfg: R.MergeConfig, g: R.MergeGame | null, priceOf: PriceOf): number | null {
  const b = productOf(cfg, 'bundle');
  const good = (v: number | null): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
  const price = b ? priceOf(b.id) : null;
  if (!b || !good(price)) return null;
  let apart = 0;
  for (const role of BUNDLE_PARTS) {
    const p = productOf(cfg, role);
    if (!p) return null;
    // A part the player owns is no part of the comparison: its price is not needed.
    if (g && R.owns(cfg, g, role)) continue;
    const v = priceOf(p.id);
    if (!good(v)) return null;
    apart += v;
  }
  return apart > price ? Math.floor((1 - price / apart) * 100 + 1e-6) : 0;
}

/**
 * Whether the bundle is worth showing: on sale, not owned, and cheaper than the parts still missing
 * bought apart. A player who already owns the dear parts would pay more for the bundle than for the
 * rest, so the Shop shows them the parts and not the bundle (market-monetization.md 2.4, 4). While
 * the store has not given the prices to compare, it is offered only to a player who owns none of
 * the parts (and its card claims no saving).
 */
export function bundleOffered(cfg: R.MergeConfig, g: R.MergeGame, priceOf: PriceOf): boolean {
  if (!productOf(cfg, 'bundle') || R.owns(cfg, g, 'bundle')) return false;
  const saving = bundleSaving(cfg, g, priceOf);
  if (saving !== null) return saving > 0;
  return BUNDLE_PARTS.every((role) => !R.owns(cfg, g, role));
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

// ----------------------------------------------------------------------------- what a price in Moonstones is in money (5.8)

/** A whole number with its thousands apart ("1,050"). */
export function grouped(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * An amount of money as the platform prints it in the store's currency ("$0.37", "0,37 €", "¥46":
 * it knows which currencies have no cents), or null when nothing may be shown: no amount, no
 * currency code, an amount under half of the currency's smallest unit, or a device whose JavaScript
 * engine has no currency formatter (never a hand-placed symbol or a fixed number of decimals).
 * `locale` is for the tests; the screens leave it to the device.
 */
export function moneyText(amount: number | null | undefined, currency: string | null | undefined, locale?: string): string | null {
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || !currency) return null;
  try {
    if (typeof Intl === 'undefined' || typeof Intl.NumberFormat !== 'function') return null;
    const f = new Intl.NumberFormat(locale, { style: 'currency', currency });
    const options = f.resolvedOptions();
    if (options.style !== 'currency') return null;
    if (Math.round(amount * 10 ** (options.maximumFractionDigits ?? 2)) <= 0) return null;
    const text = f.format(amount);
    // A formatter that printed the bare number has named no currency: not shown.
    return typeof text === 'string' && /[^\d\s.,'’   -]/.test(text) ? text : null;
  } catch {
    return null;
  }
}

/** The store's price of a product: its number and its currency code (services/iap `priceNumber`), or null. */
export type StorePrice = { amount: number; currency: string } | null;

/**
 * What `stones` Moonstones are in money, printed: the rules' `stonesInMoney` (the smallest pack's
 * rate, with no quantity discount) in the currency of that pack's store price, or null while the
 * store has not given that price. `smallest` is the store's price of `R.smallestPack(cfg)`'s product.
 */
export function stonesMoney(cfg: R.MergeConfig, stones: number, smallest: StorePrice, locale?: string): string | null {
  if (!smallest) return null;
  return moneyText(R.stonesInMoney(cfg, stones, smallest.amount), smallest.currency, locale);
}

// ----------------------------------------------------------------------------- the money line's fit (5.8)

/** The Shop's grid, in points: the body's side padding, the gap between tiles, a tile's inner side padding (the styles of Shop.tsx and parts.tsx are made of these). */
export const SHOP_PAD = 12;
export const GRID_GAP = 8;
export const TILE_PAD = 8;

/** The room inside a tile of a row of `n` on a screen `width` points wide: what its button, and the money line under it, may take. */
export function tileRoom(width: number, n: number): number {
  return (width - 2 * SHOP_PAD - (n - 1) * GRID_GAP) / n - 2 * EDGE - 2 * TILE_PAD;
}

/** The money line's font at font scale 1 and its floor, the side padding of its strip, and what the fit leaves beside a measured width, in points. */
export const MONEY_FONT = 10.5;
export const MONEY_FONT_MIN = 8.5;
export const MONEY_PAD = 4;
export const MONEY_SLACK = 2;

export interface MoneyLine {
  /** The font, in points. */
  font: number;
  /** The rows the line may take: two ("about" over the amount, or both on the first), or three. */
  rows: 2 | 3;
  /** The line as it is set: on three rows the amount's own spaces are plain ones, so that it breaks there and nowhere else. */
  text: string;
}

/**
 * The line under a price in Moonstones ("about $0.37"), fitted to the room under its button
 * (`width`: the button's own width; 0 while it has not been laid out). The amount is the figure the
 * line exists for and the platform writes it with a no-break space ("TZS 9,900.00"), so it never
 * wraps: where it is wider than the room the font shrinks until it fits, down to a floor, and an
 * amount that does not fit even there takes a third row, broken at its own space. It is never cut
 * with dots. `measure`: the width of a text at a font in the line's face (the screens' generous
 * estimate; `MONEY_SLACK` more is kept beside it).
 */
export function moneyLine(money: string, width: number, k: number, measure: (text: string, font: number) => number): MoneyLine {
  const base = Math.round(MONEY_FONT * Math.min(1.1, k) * 2) / 2;
  const text = S.shop.about(money);
  const room = width - 2 * MONEY_PAD - MONEY_SLACK;
  const w = measure(money, base);
  if (width <= 0 || w <= room) return { font: base, rows: 2, text };
  const font = Math.max(MONEY_FONT_MIN, Math.floor(((base * room) / w) * 2) / 2);
  if (measure(money, font) <= room) return { font, rows: 2, text };
  return { font, rows: 3, text: S.shop.about(money.replace(/[\u00A0\u202F]/g, ' ')) };
}

// ----------------------------------------------------------------------------- the Moon Pack's card (5.4)

export interface MoonPackCard {
  /**
   * 'none': no Moon Pack on any screen (not sold, or not started); 'row': it is not for sale yet (a
   * row of about 110 pt, no button); 'card': it is for sale (the full card with its price).
   */
  form: 'none' | 'row' | 'card';
  /** Which of its four pictures (the rules' `step`). */
  step: number;
  held: number;
  min: number;
  cap: number;
  full: boolean;
  /** What a ticket and the dragon's gold ticket add. */
  ticket: number;
  gold: number;
  /** What this first one came with, or 0 when that sentence is not said (one was bought, or it began empty). */
  cameWith: number;
  /**
   * What stands where the price is: 'button' (a Buy would open the store's sheet), 'waiting' (a
   * purchase of it waits for the store's answer: the waiting sentence instead), 'none' (not for sale).
   */
  buy: 'none' | 'button' | 'waiting';
  /** An earlier purchase stands and no longer waits, and the button works: the quiet line beside it (buying again is a second purchase). */
  standing: boolean;
}

/**
 * An earlier purchase of a product stands, no longer waits, and a Buy would open the store's sheet
 * again (5.5: "the button works, and one quiet line says..."). Not while the rules would refuse the
 * Buy (three already stand): the line would promise a purchase that cannot be made.
 */
export function standsQuietly(paid: Pick<R.PaidView, 'standing' | 'waiting' | 'refusal'>): boolean {
  return paid.standing > 0 && !paid.waiting && paid.refusal === null;
}

/** The Moon Pack's card from the rules' two views of it (`moonPackView`, `paidView` of its product); no figure of its own. */
export function moonPackCard(cfg: R.MergeConfig, v: R.MoonPackView, paid: Pick<R.PaidView, 'standing' | 'waiting' | 'refusal'>): MoonPackCard {
  const form = !v.on || !v.started ? 'none' : v.forSale ? 'card' : 'row';
  const buy = form === 'none' ? 'none' : paid.waiting ? 'waiting' : v.forSale ? 'button' : 'none';
  return {
    form,
    step: v.step,
    held: v.stones,
    min: v.min,
    cap: v.cap,
    full: v.full,
    ticket: v.ticket,
    gold: v.gold,
    cameWith: v.first ? cfg.merge.shop.moonPack.start : 0,
    buy,
    standing: buy === 'button' && standsQuietly(paid),
  };
}

// ----------------------------------------------------------------------------- the Loyalty Card's line in Offers (5.6)

export interface CardLine {
  /** The card is on and has started: until then nothing of it is on any screen. */
  show: boolean;
  /** Its marks ("34/60"), "3 rewards wait", or that the card is full. */
  text: string;
  /** A Claim would give something: the jade button shows. */
  claim: boolean;
  /** What that Claim gives, printed ("8 Moonstones and 1 Lucky Spark"): the rules' own amounts. */
  gives: string;
  stones: number;
  sparks: number;
}

/** The Loyalty Card's line from the rules' `cardView`. */
export function cardLine(v: R.CardView): CardLine {
  const claim = v.waiting > 0;
  return {
    show: v.on && v.started,
    text: claim ? S.card.offerWait(v.waiting) : v.full ? S.card.full : S.card.chip(v.stepDone, v.stepSize),
    claim,
    gives: claim ? S.card.amount(v.claimStones, grouped(v.claimStones), v.claimSparks) : '',
    stones: claim ? v.claimStones : 0,
    sparks: claim ? v.claimSparks : 0,
  };
}

// ----------------------------------------------------------------------------- what a Buy by quote answered (1.5, 5.5, 5.6)

/**
 * What the screen that pressed a Buy by quote does with its answer, decided once for every screen:
 * - `gave`: what entered the purse flies to the screen's Moonstone pill and is named in its toasts;
 * - `say`: a sentence in a notice plate (a refusal's reason, "Could not save", a second Moon Card
 *   that is kept, a grant whose figures the ledger does not hold);
 * - `later`: the screen had gone when the purchase was granted (Back while the store was being
 *   asked; the store's sheet then stood over the street). It shows nothing and claims nothing, and
 *   hands the purchase to its receipt (the action `tellPaidLater` with this `txId`), which tells it
 *   at the next calm moment (5.6): a purchase is told where it was bought or by its receipt, never
 *   by nobody;
 * - `nothing`: nothing is said here. A Moon Card put on the current card: the card's screen says
 *   its own (card/views.ts `moonBought`). A cancelled sheet. Whatever else answers a screen that
 *   has gone: the store's own notices still show.
 */
export type BuyTold = { kind: 'nothing' } | { kind: 'gave'; stones: number; sparks: number } | { kind: 'say'; text: string; icon?: string } | { kind: 'later'; txId: string | null };

/** `here`: the screen that pressed the Buy still stands when the Buy answers. */
export function buyTold(r: BuyResult, here: boolean): BuyTold {
  if (!here) return r.outcome === 'granted' ? { kind: 'later', txId: r.txId } : { kind: 'nothing' };
  if (r.outcome === 'granted') {
    const g = r.gave;
    if (!g) return { kind: 'say', text: `${S.paid.receiptTitle}.` };
    // What entered the purse with this purchase: a pack, the Moon Pack, a Moon side paid at once.
    if (g.stones > 0 || g.sparks > 0) return { kind: 'gave', stones: g.stones, sparks: g.sparks };
    if (g.banked) return { kind: 'say', text: S.paid.gotMoonCardKept, icon: 'art:mooncard' };
    return { kind: 'nothing' };
  }
  if (r.outcome === 'refused') {
    const why = r.refusal ? S.paid.refusal[r.refusal] : undefined;
    return why ? { kind: 'say', text: why } : { kind: 'nothing' };
  }
  if (r.outcome === 'unsaved') return { kind: 'say', text: S.paid.unsaved };
  return { kind: 'nothing' };
}

// ----------------------------------------------------------------------------- what arrived (5.6)

/** What a purchase gave or made ready, as one amount ("405 Moonstones and 4 Lucky Sparks"), or '' when its figures are all zero. */
function gaveText(stones: number, sparks: number): string {
  return S.card.amount(Math.max(0, stones), grouped(Math.max(0, stones)), Math.max(0, sparks));
}

type Given = Pick<R.PaidReceipt, 'kind' | 'stones' | 'sparks' | 'card' | 'banked' | 'readyStones' | 'readySparks'>;

/**
 * The body of a receipt (a purchase that arrived later than its sheet), from the figures frozen in
 * the ledger when it arrived: a pack's Moonstones; the Moon Pack's; the Moon Card's three cases
 * (what it made ready on its card, or nothing yet; its whole Moon side for a card already left; a
 * second one, kept). An entry whose figures cannot be read says only that it was added.
 */
export function receiptBody(r: Given): string {
  if (r.kind === 'pack') return r.stones > 0 ? S.paid.arrivedPack(grouped(r.stones)) : S.paid.arrivedPlain;
  if (r.kind === 'moonPack') return r.stones > 0 ? S.paid.arrivedMoonPack(grouped(r.stones)) : S.paid.arrivedPlain;
  if (r.banked) return S.paid.arrivedMoonCardKept;
  if (r.card === null) return S.paid.arrivedPlain;
  if (r.stones > 0 || r.sparks > 0) return S.paid.arrivedMoonCardLeft(r.card, gaveText(r.stones, r.sparks));
  if (r.readyStones > 0 || r.readySparks > 0) return S.paid.arrivedMoonCard(r.card, gaveText(r.readyStones, r.readySparks));
  return S.paid.arrivedMoonCardNone(r.card);
}

/** The picture beside a purchase, by what was bought. */
export function paidIcon(kind: R.PaidReceipt['kind']): string {
  return kind === 'moonCard' ? 'art:mooncard' : kind === 'moonPack' ? 'art:moonpack-2' : 'art:moonstone';
}

// ----------------------------------------------------------------------------- "Purchases on this phone" (5.6)

export interface PurchaseRow {
  key: string;
  icon: string;
  /** What was bought (the product's title from game.json). */
  title: string;
  /** The store's date ("2 Dec 2026"), or '' when the store gave none: nothing is printed then. */
  date: string;
  /** What it gave ("Gave 480 Moonstones", "Kept for the next card"), or where it stands ("Waiting for the store's answer"). */
  what: string;
  /** For a Moon Card: the card it was for ("For card 3"), else ''. */
  note: string;
  state: 'waiting' | 'lapsed' | 'done';
}

/** A store date as the list prints it, in the phone's own time zone ("2 Dec 2026"); '' for no date. */
export function purchaseDate(ms: number | null): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return '';
  const d = new Date(ms);
  const month = S.paid.months[d.getMonth()];
  return month && Number.isFinite(d.getDate()) ? S.paid.date(d.getDate(), month, d.getFullYear()) : '';
}

/**
 * The rows of "Purchases on this phone" from the rules' `paidList`: the purchases still waiting or
 * not arrived on top (newest first), then every granted purchase (newest first), each with the
 * store's date and what it gave: a pack's and the Moon Pack's Moonstones, a Moon Card's whole side
 * when it was paid at once, what it made ready to claim on its card, or that it is kept.
 */
export function purchaseRows(cfg: R.MergeConfig, list: R.PaidList): PurchaseRow[] {
  const icon = (product: string, kind?: R.PaidReceipt['kind']) => paidIcon(kind ?? R.quotedKind(cfg, product) ?? 'pack');
  const waiting = list.waiting.map(
    (w, i): PurchaseRow => ({ key: `w${i}:${w.product}:${w.askedMs}`, icon: icon(w.product), title: w.title, date: purchaseDate(w.askedMs), what: w.state === 'waiting' ? S.paid.listWaiting : S.paid.listLapsed, note: '', state: w.state }),
  );
  const done = list.done.map((d): PurchaseRow => {
    const card = d.kind === 'moonCard';
    // What entered the purse with it; for a Moon Card put on its card, what it made claimable there instead.
    const gave = gaveText(d.stones, card ? d.sparks : 0);
    const ready = card && !gave ? gaveText(d.readyStones, d.readySparks) : '';
    const what = card && d.banked ? S.paid.listKept : gave ? S.paid.listGave(gave) : ready ? S.paid.listReady(ready) : '';
    return { key: `d:${d.txId}`, icon: icon(d.product, d.kind), title: d.title, date: purchaseDate(d.purchasedMs), what, note: card && d.card !== null ? S.paid.listMoonCard(d.card) : '', state: 'done' };
  });
  return [...waiting, ...done];
}

/**
 * The game store: one zustand store holding the config, the engine state and
 * the few bits of UI state that several screens share.
 *
 * Every action here is "engine transition + side effects": it calls a pure
 * engine function, stores the result, then plays feedback (sound and haptics
 * through `fx`), logs analytics and queues celebrations. Screens never call
 * the engine to change state; they call these actions.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { ACTIVE_GAME_ID, applyRemoteOverrides, baseGame, remoteDefaults } from '../config/game';
import type { GameConfig, IapProduct } from '../config/schema';
import * as E from '../engine/economy';
import type { GameEvent } from '../engine/economy';
import { formatNumber } from '../engine/format';
import * as M from '../engine/meta';
import { engineFor, installedEngine } from '../engine/mode';
import type { GrantedReward } from '../engine/meta';
import type { BuyAmount, GameState } from '../engine/types';
import { ads } from '../services/ads';
import { analytics, crash, fetchRemoteOverrides } from '../services/firebase';
import { fx } from '../services/fx';
import { iap, type PurchaseResult, type StoreListing, type StoreTransaction } from '../services/iap';
import { detectRegion } from '../services/region';
import { simEvents } from './events';
import { modeEvents } from './modeEvents';
import { overlays } from './overlays';

/**
 * Where the save lives. A mode with its own engine names its own tag (src/engine/mode.ts
 * `saveTag`), so a save of the game's earlier mode is never read; sim and classic keep "v1".
 * Read when used, not at load: the mode entry installs its engine after this file is loaded.
 */
const saveKey = () => `save:${ACTIVE_GAME_ID}:${installedEngine()?.saveTag ?? 'v1'}`;

export type Tab = 'home' | 'staff' | 'upgrades' | 'empire' | 'shop';

/** A dialog that more than one screen can open. */
export type Modal =
  | { type: 'missions' }
  | { type: 'settings' }
  | { type: 'chestOdds'; chestId: string }
  | { type: 'card'; cardId: string };

export interface Celebration {
  id: number;
  kind: 'unlock' | 'milestone' | 'hire' | 'bonus' | 'venue' | 'reward';
  title: string;
  subtitle: string;
  icon: string;
}

/** A chest being opened: the UI plays the reveal for `rewards`, then calls closeChest(). */
export interface ChestOpening {
  id: number;
  chestId: string;
  rewards: GrantedReward[];
}

interface Store {
  cfg: GameConfig;
  game: GameState;
  hydrated: boolean;
  buyAmount: BuyAmount;
  tab: Tab;
  modal: Modal | null;
  /** Time away to pay. `report` is a mode engine's own account of it (haul: the Shift Log), when it has one. */
  offline: { seconds: number; earnings: number; report?: unknown } | null;
  /** Floating "+$123" numbers; the UI drains them. */
  tapEvents: { id: number; amount: number; x: number; y: number; big?: boolean }[];
  /** Quick taps in a row; drives the combo multiplier. */
  combo: { taps: number; lastTapAt: number };
  /** The flying bonus: when the next one appears, and the one on screen now (if any). */
  bonus: { nextAt: number; activeId: number | null };
  /** Queue of celebration banners (unlocks, milestones, hires, rewards). */
  celebrations: Celebration[];
  chestOpening: ChestOpening | null;
  /** Id of a deal to present once in a popup, or null. */
  dealPopup: string | null;
  /** The player's country (ISO alpha-2) when known. Decides whether chests may be sold: see chestSalesAllowed. */
  region: string | null;

  /** Loads the save and starts the game. Call once at startup; later calls behave like resume(). */
  boot(): Promise<void>;
  /** The app went to the background: stop the clock and save. */
  pause(): Promise<void>;
  /**
   * The app came back to the foreground: pay offline earnings for the time away, measured from
   * the in-memory state (never re-read from disk), repair timers, count a new session if the
   * player was away long enough, refresh the time-based meta systems. On the grant route a new
   * session also reads the store's listing once (not waited for), handed over as the listener's.
   */
  resume(): void;
  tick(dt: number): void;
  /** Writes the save. True once it is on disk; false when the write failed (recorded), and before boot has loaded the save (nothing is written then). */
  save(): Promise<boolean>;
  setBuyAmount(a: BuyAmount): void;
  setTab(t: Tab): void;
  openModal(m: Modal): void;
  closeModal(): void;

  // --- tapping ---
  tapHero(x: number, y: number): void;
  spawnBonus(): void;
  missBonus(): void;
  collectBonus(x: number, y: number): void;
  dismissCelebration(): void;
  consumeTapEvent(id: number): void;

  // --- businesses / stations (in the venue on screen) ---
  startBusiness(id: string): void;
  buy(id: string): void;
  hire(id: string): void;
  buyUpgrade(id: string): void;

  // --- sim mode ---
  buyTransport(): void;
  buySales(): void;
  hireTransportManager(): void;
  ringBell(): void;
  unlockVenue(venueId: string): void;
  setVenue(venueId: string): void;
  startRush(): void;
  /** Watch a rewarded ad to make the rush skill ready again. */
  adResetRush(): Promise<void>;

  // --- cards, chests, missions, deals ---
  levelUpCard(cardId: string): void;
  /**
   * Opens one owned chest. While a chest is being revealed it is refused, unless `replaces` is the id
   * of that opening (the overlay's "Open next"); a repeat within a moment is always refused.
   */
  openChest(chestId: string, replaces?: number): void;
  closeChest(): void;
  claimFreeChest(): void;
  watchAdChest(): Promise<void>;
  buyChest(chestId: string): void;
  claimMission(index: number): void;
  buyDeal(dealId: string): Promise<void>;
  dismissDealPopup(): void;
  buyDailyOffer(offerId: string): void;

  // --- the rest ---
  /** The run reset. `choice` is a mode engine's own (haul: `{ traitId, buys }`, src/engine/haulMode.ts); sim and classic take none. */
  prestige(choice?: unknown): void;
  collectOffline(doubled: boolean): Promise<void>;
  watchBoostAd(): Promise<void>;
  claimDaily(): void;
  gemTimeWarp(): void;
  dismissStory(): void;
  /**
   * Resolves true when the product was paid for and granted. A product its mode grants by quote (meta
   * `isModeGranted`: `hoursOfIncome`, `quoted`) is refused here (buyQuoted sells it).
   */
  purchase(product: IapProduct): Promise<boolean>;
  /**
   * Sells a product its mode grants (`hoursOfIncome`, `quoted`) with the mode's quote (yard-stage2.md
   * 2.15.4, B6; RULING2 section 15; market-round2.md 1.2):
   * the store's listing is read afresh (a live store that cannot be asked, or whose listing is not fresh
   * or has no request time of its own, opens no sheet: 15.12 e) and handed over; `quote` adds the mode's
   * quote with the product's `known` ids and that listing's request time as `askedMs` (same object:
   * refused, no sheet);
   * the save is written; only then the store's sheet opens, and that product's later arrivals are held
   * until it answers; paid, the id the purchase's listing shows new against `known` goes to the mode's
   * grantProduct as that quote's own; otherwise `settle` tells the mode the outcome of THAT quote.
   * A store that has not answered the listing within BUY_LISTING_LIMIT_MS opens no sheet either
   * ('failed', with the "Store not reachable" notice): no quote exists yet, and its answer is handed
   * over when it comes. The mode's shop calls this from its Buy; nothing else does.
   */
  buyQuoted(product: IapProduct, quote: QuoteFn, settle: SettleFn): Promise<QuotedOutcome>;
  /**
   * Asks the store for the account's purchases and applies the non-consumables the game does not own yet.
   * Answers how many non-consumables came back: those the store names that the game did not own when this
   * was called, whether applied here or, on the grant route, by the listener while the store was asked.
   * Never a consumable. 0 while another restore runs.
   */
  restorePurchases(): Promise<number>;
  /** Dev only: wipe the save. */
  reset(): Promise<void>;
}

let tapSeq = 0;
let celebrationSeq = 0;
let chestSeq = 0;
/** Date.now() when the last chest opening started (see openChestNow). */
let chestOpenedAt = 0;
/** No reveal is shorter than this: a second open request inside it is a repeated tap. */
const CHEST_REOPEN_GUARD_MS = 700;
/** Seconds since the last housekeeping pass (deals, daily shop, missions). */
let houseClock = 0;
let rushWasActive = false;
let leaveCount = 0;
/** At most one deal popup per session, and none in the very first session. */
let dealPopupShown = false;
/** Date.now() when this session started: no offer popup in its first minute. */
let sessionStartedAt = 0;
/** No offer popup in the first minute of a session, nor within a few seconds of any dialog closing. */
const POPUP_SESSION_QUIET_MS = 60_000;
const POPUP_AFTER_CLOSE_MS = 5_000;
/** Counts successful grants, so purchase() can tell whether the product it routed was granted. */
let grantSeq = 0;
/** Reused every tick so the 10 Hz loop allocates as little as possible (listeners get a copy). */
const tickEvents: GameEvent[] = [];
/** boot() runs once; a second call (the app returning to the foreground in older App.tsx builds) becomes resume(). */
let booting: Promise<void> | null = null;
/** True between pause() and resume(): the loop must not earn while the app is in the background. */
let paused = false;
/** Wall-clock time the last tick ran. Offline time is measured from here, so time already played is never paid twice. */
let lastTickAt = 0;
/** Async actions in progress (an ad or a payment sheet is open); a second tap while one runs is ignored. */
const inFlight = new Set<string>();
/** The interstitial after a prestige waits this long, so the reset is seen before the ad covers it. */
const PRESTIGE_AD_DELAY_MS = 1000;
/** A tick never simulates more than this many seconds; longer gaps are offline time. */
const MAX_TICK_SECONDS = 5;
/** Time in the background shorter than the offline popup threshold, and at most this long, is simulated as one long tick. */
const MAX_CATCH_UP_SECONDS = 300;
/**
 * How long the start waits for the services that need the network. In a game without the grant route it
 * is the remote config's alone, as it always was. On the grant route (a game whose mode grants products
 * by quote) it is the ONE limit of the whole start, counted from its beginning, for the remote config,
 * iap.init() and the first listing together: the purchase service may not hold the game back
 * (market-round2.md 1.2). An answer within it is applied before the first frame; a listing that answers
 * later is handed over when it arrives, by the listener's path.
 */
export const START_LIMIT_MS = 2500;
/**
 * How long a Buy waits for the store's fresh listing before the quote (buyQuoted; market-round2.md 1.2).
 * Without an answer by then no sheet opens ("Store not reachable", outcome 'failed'): no quote exists yet,
 * so giving up costs nothing, and the answer is handed over when it arrives.
 */
export const BUY_LISTING_LIMIT_MS = 8000;

/**
 * Runs one engine call that may fail (the meta systems are still being written, and a bug in
 * one must never stop the game loop, boot or a purchase): on error it is reported and the
 * fallback is used instead.
 */
function safe<T>(where: string, fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch (e) {
    crash.record(e, where);
    return fallback;
  }
}

/** Runs an async action unless the same one is still running (double taps while an ad or a payment sheet opens). */
async function once(key: string, fn: () => Promise<void>): Promise<void> {
  if (inFlight.has(key)) return;
  inFlight.add(key);
  try {
    await fn();
  } finally {
    inFlight.delete(key);
  }
}

/** What a wait under a time limit comes to when the limit passed first. The work goes on: its answer is the caller's to hand over. */
const LATE = Symbol('late');

/**
 * One time limit that several waits can share. `late` resolves (it never rejects) once `ms` have passed;
 * `clear` stops the timer as soon as nothing waits for it any more, so no timer outlives its use.
 */
function timeLimit(ms: number): { late: Promise<void>; clear(): void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      timer = null;
      resolve();
    }, ms);
  });
  return {
    late,
    clear() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}

/**
 * `work`'s answer when it comes before the limit has passed, else LATE. Decided once: the caller either
 * uses the answer here or, on LATE, hands the same promise's answer over when it arrives, never both.
 */
function within<T>(work: Promise<T>, late: Promise<void>): Promise<T | typeof LATE> {
  return Promise.race([work, late.then((): typeof LATE => LATE)]);
}

/** Asks a service whose call must never throw into the asker: a throw of the call itself becomes a rejection of the promise. */
function ask<T>(call: () => Promise<T>): Promise<T> {
  try {
    return Promise.resolve(call());
  } catch (e) {
    return Promise.reject(e);
  }
}

/**
 * iap.purchase's result. A bare boolean (the stand-in purchase services of tests written before the
 * result carried a transaction) reads as paid or not, with no listing.
 */
function asPurchase(r: PurchaseResult | boolean): PurchaseResult {
  if (typeof r !== 'boolean') return r;
  return r ? { ok: true, txId: '', purchasedMs: null, listed: null, requestMs: null } : { ok: false };
}

/** Transaction ids a grant was seen to apply in this run of the app (buyQuoted tells "granted" from "paid, not granted"). */
const grantedTx = new Set<string>();

/**
 * Hands one store transaction of a product its mode grants (meta.isModeGranted: `hoursOfIncome`, `quoted`)
 * to the mode (meta.grantPurchase, src/engine/mode.ts grantProduct), as the own result of the quote made at
 * `own.atMs`, or (own null) as a later arrival. The mode grants it once by id at its saved quote and returns
 * the same object otherwise. Any other product, an unknown one or an id the store did not give: unchanged.
 */
export function grantTransaction(cfg: GameConfig, game: GameState, t: StoreTransaction, now: number, own: { atMs: number } | null = null): GameState {
  const p = cfg.monetization.iap.products.find((x) => x.id === t.productId);
  if (!p || !M.isModeGranted(p) || !t.txId) return game;
  const next = safe('meta.grantPurchase', () => M.grantPurchase(cfg, game, p, { txId: t.txId, purchasedMs: t.purchasedMs, own }, now).state, game);
  if (next !== game) grantedTx.add(t.txId);
  return next;
}

/**
 * One listing of the store account's transactions, on the grant route (RULING2 15.5, 15.6, 15.7): each
 * transaction of a product the mode grants to the mode as a later arrival; each non-consumable not yet
 * owned applied now (a look approved later appears at once, as boot's owned() does at the next start); then
 * the mode's afterListing. `granted`: how many purchases were granted or applied.
 */
function applyListing(cfg: GameConfig, game: GameState, l: StoreListing, now: number): { game: GameState; granted: number } {
  let g = game;
  let granted = 0;
  for (const t of l.txs) {
    const p = cfg.monetization.iap.products.find((x) => x.id === t.productId);
    if (!p) continue;
    const before = g;
    if (M.isModeGranted(p)) g = grantTransaction(cfg, g, t, now);
    else if (M.isNonConsumable(p) && !M.productOwned(g, p)) g = safe('meta.applyProduct', () => applyProductNow(cfg, g, p, now).state, g);
    if (g !== before) granted++;
  }
  const at = g;
  g = safe('meta.afterListing', () => M.afterListing(cfg, at, l, now), at);
  return { game: g, granted };
}

/**
 * The non-consumables among `ids` (what the store says this account owns: a reinstall, a new device)
 * that the game does not own yet, each applied once by its id.
 */
function applyOwned(cfg: GameConfig, game: GameState, ids: Iterable<string>, now: number): GameState {
  let g = game;
  for (const id of ids) {
    const p = cfg.monetization.iap.products.find((x) => x.id === id);
    if (p && M.isNonConsumable(p) && !M.productOwned(g, p)) g = safe('meta.applyProduct', () => applyProductNow(cfg, g, p, now).state, g);
  }
  return g;
}

/** Products whose store sheet is open on the grant route: their arrivals are held until it answers (RULING2 15.5). */
const sheetsOpen = new Map<string, number>();
/**
 * What arrived for those products meanwhile (by id), whether any of it came in a fresh listing, and the
 * store's request time of the latest fresh listing held (handed on with the replay, RULING2 15.12 a).
 */
const held = new Map<string, StoreTransaction>();
let heldFresh = false;
let heldRequestMs: number | null = null;

/** The store's unsubscribe of the listener, kept per JS context so that a store made again (a development reload) removes the old one's (15.8). */
const UNSUBSCRIBE_SLOT = '__itfStoreTxUnsubscribe';
type UnsubscribeSlot = { [UNSUBSCRIBE_SLOT]?: () => void };

/** What buyQuoted came to (yard-stage2.md 2.15.4, 2.15.5; RULING2 15.4). */
export type QuotedOutcome =
  /** Paid and granted by the mode. */
  | 'granted'
  /** The store waits for an approval: the quote stays (WAITING); the grant comes through the listener or the check at start. "Waiting for approval". */
  | 'pending'
  /** A store error that does not prove nothing was charged, or paid but not yet granted: the quote stays (WAITING); the store showed "has not confirmed". */
  | 'unconfirmed'
  /** Not sold: no grant route, a purchase of it already running, or the mode's quote refused. No sheet opened. */
  | 'refused'
  /** The player closed the store's sheet: the quote is withdrawn. */
  | 'cancelled'
  /**
   * Nothing was charged: the store refused (not allowed, invalid, not for sale), the product is unavailable, or the
   * store could not be reached before any quote (also: it did not answer within BUY_LISTING_LIMIT_MS). The store showed why.
   */
  | 'failed'
  /** The save could not be written: the quote is withdrawn and no sheet opened. */
  | 'unsaved';

/**
 * What became of a quote's sheet, told to the mode's `settle` (RULING2 15.4). Withdraw the quote on
 * 'cancelled', 'declined' (the store refused: not allowed, invalid, not for sale), 'unavailable' (no sheet
 * could open) and 'unsaved' (no sheet opened); keep it WAITING on 'pending' and 'unconfirmed'.
 */
export type QuoteOutcome = 'cancelled' | 'declined' | 'unavailable' | 'unsaved' | 'pending' | 'unconfirmed';
/** The outcomes that withdraw a quote (nothing was charged). */
export const WITHDRAWING: readonly QuoteOutcome[] = ['cancelled', 'declined', 'unavailable', 'unsaved'];

/**
 * The mode's quote: appends its quote of the product to the state with `atMs` = `now` (the device's
 * clock), the ids the store already lists for the product (`known`, RULING2 15.3) and `askedMs`, the
 * store's own request time of the fresh listing that supplied `known` (15.12 a: the quote keeps it as
 * its askedMs; in the simulated store, the simulation's own clock), or returns the same object to refuse.
 */
export type QuoteFn = (cfg: GameConfig, game: GameState, now: number, known: readonly string[], askedMs: number) => GameState;
/** Tells the mode what became of the quote made at `q.atMs` (only that one; if it no longer stands, the same object). */
export type SettleFn = (cfg: GameConfig, game: GameState, outcome: QuoteOutcome, q: { product: string; atMs: number }) => GameState;

/**
 * Applies a product (meta.applyProduct) and, for a non-consumable recorded just now, lets a mode
 * with its own engine apply it to the run in progress (src/engine/mode.ts `entitle`; haul: Hangar
 * Expansion's start drones). Sim and classic install no engine: exactly applyProduct.
 */
export function applyProductNow(cfg: GameConfig, game: GameState, product: IapProduct, now: number): { state: GameState; granted: GrantedReward[] } {
  const r = M.applyProduct(cfg, game, product, now);
  const mode = engineFor(cfg);
  if (!mode?.entitle || !M.isNonConsumable(product) || M.productOwned(game, product) || !M.productOwned(r.state, product)) return r;
  const entitled = safe('engine.entitle', () => mode.entitle!(cfg, r.state, product.id), r.state);
  return { state: entitled, granted: r.granted };
}

/** The time-based meta refreshes, each isolated so one failing does not skip the others. */
function refreshMeta(cfg: GameConfig, game: GameState, now: number): GameState {
  game = safe('meta.refreshDeals', () => M.refreshDeals(cfg, game, now), game);
  game = safe('meta.refreshDailyShop', () => M.refreshDailyShop(cfg, game, now), game);
  return safe('meta.refreshMissions', () => M.refreshMissions(cfg, game, now), game);
}

/** Two reports of one absence as one (a mode engine's `mergeReport`, else the newer one); no key at all when neither exists. */
function mergedReport(cfg: GameConfig, older: unknown, newer: unknown): { report?: unknown } {
  if (older === undefined && newer === undefined) return {};
  const merge = engineFor(cfg)?.mergeReport;
  return { report: merge ? safe('engine.mergeReport', () => merge(older, newer), newer ?? older) : (newer ?? older) };
}

simEvents.onError((e, where) => crash.record(e, where));
modeEvents.onError((e, where) => crash.record(e, where));

function nextBonusAt(cfg: GameConfig, now: number) {
  const { minSec, maxSec } = cfg.economy.bonus;
  return now + (minSec + Math.random() * Math.max(0, maxSec - minSec)) * 1000;
}

/** The quiet soundscape of the venue on screen. Never vibrates: the player did not cause these. */
function playSimSounds(events: readonly GameEvent[]) {
  const quiet = { haptic: false } as const;
  for (const e of events) {
    switch (e.type) {
      case 'cycle':
        fx.play('cook_done', quiet);
        fx.play('toss', quiet);
        break;
      case 'load':
        fx.play('pickup', quiet);
        break;
      case 'unload':
        fx.play('serve', quiet);
        break;
      case 'arrive':
        fx.play('door', quiet);
        break;
      case 'pay':
        fx.play('cash', quiet);
        fx.play('coin', quiet);
        break;
      case 'leave':
        if (++leaveCount % 3 === 0) fx.play('happy', quiet);
        break;
    }
  }
}

export const useGame = create<Store>((set, get, api) => {
  const syncAds = (game: GameState) => {
    ads.noAds = game.entitlements.noAds;
    ads.skipRewarded = game.entitlements.skipRewarded;
  };

  /**
   * A mode that keeps an age band (src/engine/mode.ts adAudience) hands its ad treatment to the ad
   * service now and on every change of the game, whoever changes it (a mode's own actions set the
   * store directly). Without adAudience nothing subscribes and the ad service is never told.
   */
  const followAudience = (cfg: GameConfig, game: GameState) => {
    const mode = engineFor(cfg);
    if (!mode?.adAudience) return;
    const tell = (c: GameConfig, g: GameState) => ads.setAudience(safe('engine.adAudience', () => mode.adAudience!(c, g), null));
    tell(cfg, game);
    api.subscribe((st, prev) => {
      if (st.game !== prev.game || st.cfg !== prev.cfg) tell(st.cfg, st.game);
    });
  };

  /** Writes the save; true once it is on disk. Before boot has loaded the save nothing is written (false). */
  const writeSave = async (): Promise<boolean> => {
    // Before boot has loaded the save, the in-memory game is a blank one: writing it would wipe the player.
    if (!get().hydrated) return false;
    // While paused (in the background) a save (App.tsx's autosave, its timer alive on Android or
    // overdue at will-enter-foreground on iOS) still writes, but never moves the start of the time away.
    const game = { ...get().game, lastSavedAt: paused ? get().game.lastSavedAt : Date.now() };
    set({ game });
    try {
      await AsyncStorage.setItem(saveKey(), JSON.stringify(game));
      return true;
    } catch (e) {
      crash.record(e, 'save');
      return false;
    }
  };

  /**
   * A listing the store reports (the listener, the check after subscribing, the read at Buy, and a
   * listing of the start or of a Buy that answered after its time limit: market-round2.md 1.2): handed
   * over by applyListing and saved when anything changed. Arrivals of a product whose sheet is open
   * are held and replayed when it has answered (15.5), and meanwhile no listing counts as fresh, so
   * the mode withdraws no quote whose arrival is held. Every grant is by id against the mode's saved
   * ledger, so the order in which listings arrive, and the same listing arriving again, changes nothing.
   */
  const routeListing = (l: StoreListing) => {
    if (!get().hydrated) return;
    let listing = l;
    if (sheetsOpen.size > 0) {
      for (const t of l.txs) if (sheetsOpen.has(t.productId)) held.set(t.txId, t);
      if (l.fresh) heldRequestMs = l.requestMs;
      heldFresh = heldFresh || l.fresh;
      listing = { txs: l.txs.filter((t) => !sheetsOpen.has(t.productId)), fresh: false, requestMs: l.requestMs };
    }
    const before = get().game;
    let granted = 0;
    const next = update((s, cfg) => {
      const r = applyListing(cfg, s, listing, Date.now());
      granted = r.granted;
      return r.game;
    });
    if (granted > 0) {
      grantSeq++;
      fx.play('purchase_success');
    }
    if (next !== before) get().save();
  };

  /** A sheet of this product opens on the grant route: hold its arrivals. */
  const holdArrivals = (productId: string) => sheetsOpen.set(productId, (sheetsOpen.get(productId) ?? 0) + 1);
  /** That sheet has answered: replay what was held for it (once no sheet of it is open). */
  const releaseArrivals = (productId: string) => {
    const n = (sheetsOpen.get(productId) ?? 1) - 1;
    if (n > 0) return void sheetsOpen.set(productId, n);
    sheetsOpen.delete(productId);
    // Everything held whose product has no sheet open now (a purchase's own listing parks other products' too).
    const txs = [...held.values()].filter((t) => !sheetsOpen.has(t.productId));
    const fresh = heldFresh && sheetsOpen.size === 0;
    const requestMs = fresh ? heldRequestMs : null;
    if (sheetsOpen.size === 0) {
      heldFresh = false;
      heldRequestMs = null;
    }
    if (txs.length === 0) return;
    for (const t of txs) held.delete(t.txId);
    routeListing({ txs, fresh, requestMs });
  };

  /**
   * What iap.owned() names when it answers after the start has stopped waiting for it (the grant route
   * asks it without waiting: market-round2.md 1.2). Its non-consumables are applied to the running game
   * as the start applies them: once by id, with no notice and no sound, and the game is saved when
   * anything changed. Before the save is loaded nothing is done.
   */
  const routeOwned = (ids: Iterable<string>) => {
    if (!get().hydrated) return;
    const before = get().game;
    const next = update((s, cfg) => applyOwned(cfg, s, ids, Date.now()));
    if (next !== before) get().save();
  };

  const waitingBanner = () => {
    fx.play('ui_denied');
    celebrate({ kind: 'reward', title: 'Waiting for approval', subtitle: 'The purchase arrives here once it is approved.', icon: get().cfg.theme.icons.tabShop });
  };
  const unconfirmedBanner = () => {
    fx.play('ui_denied');
    celebrate({ kind: 'reward', title: 'Not confirmed yet', subtitle: 'The store has not confirmed this purchase yet. If you were charged, it arrives when it does.', icon: get().cfg.theme.icons.tabShop });
  };
  const unreachableBanner = () => {
    fx.play('ui_denied');
    celebrate({ kind: 'reward', title: 'Store not reachable', subtitle: 'The store cannot be reached. Nothing was charged.', icon: get().cfg.theme.icons.tabShop });
  };

  /** Apply an engine transition and keep ads in sync with entitlements. */
  const update = (fn: (s: GameState, cfg: GameConfig) => GameState) => {
    const { game, cfg } = get();
    const next = fn(game, cfg);
    if (next !== game) {
      syncAds(next);
      set({ game: next });
    }
    return next;
  };

  const celebrate = (c: Omit<Celebration, 'id'>) =>
    set({ celebrations: [...get().celebrations.slice(-3), { ...c, id: ++celebrationSeq }] });

  /** A purchase that did not go through says why (review P7), unless the player cancelled it. Nothing was charged. */
  const purchaseFailed = () => {
    if (!iap.lastFailure) return;
    fx.play('ui_denied');
    celebrate(
      iap.lastFailure === 'unavailable'
        ? { kind: 'reward', title: 'Not available right now', subtitle: 'The store has not loaded this item yet. Nothing was charged.', icon: get().cfg.theme.icons.tabShop }
        : { kind: 'reward', title: 'Purchase did not go through', subtitle: 'Nothing was charged. Please try again later.', icon: get().cfg.theme.icons.tabShop },
    );
  };

  /** One banner per granted reward (chests are not announced here: opening them is the announcement). */
  const celebrateRewards = (granted: GrantedReward[]) => {
    const { cfg } = get();
    for (const g of granted) {
      if (g.type === 'gems' && g.amount > 0) {
        celebrate({ kind: 'reward', title: `+${formatNumber(g.amount)} ${cfg.strings.gemName}`, subtitle: 'Reward', icon: cfg.strings.gemIcon });
      } else if (g.type === 'cash') {
        celebrate({ kind: 'reward', title: `+${cfg.strings.currencySymbol}${formatNumber(g.amount)}`, subtitle: 'Reward', icon: cfg.strings.currencyIcon });
      } else if (g.type === 'card') {
        const card = cfg.meta.cards.find((c) => c.id === g.cardId);
        if (card) celebrate({ kind: 'reward', title: `${card.name} ×${g.copies}`, subtitle: g.isNew ? 'New card!' : 'Card copies', icon: card.icon });
      } else if (g.type === 'chest') {
        const chest = cfg.meta.chests.find((c) => c.id === g.chestId);
        if (chest) celebrate({ kind: 'reward', title: `${chest.name}${g.count > 1 ? ` ×${g.count}` : ''}`, subtitle: 'Chest earned', icon: chest.icon });
      }
    }
  };

  /** Deals, the daily shop and missions depend on the clock and on progress; refresh them now and then. */
  const housekeeping = () => {
    const now = Date.now();
    const game = update((s, cfg) => refreshMeta(cfg, s, now));
    const quiet = !overlays.anyOpen() && overlays.msSinceClose() >= POPUP_AFTER_CLOSE_MS && now - sessionStartedAt >= POPUP_SESSION_QUIET_MS;
    const canPop = !dealPopupShown && quiet && game.stats.sessions >= 2 && get().dealPopup === null && get().modal === null && get().chestOpening === null && get().offline === null;
    if (canPop && E.pendingStoryBeat(get().cfg, game) === null) {
      const { cfg, region } = get();
      const deal = safe('meta.dealToShow', () => M.dealToShow(cfg, game, now), null);
      // Where chests may not be sold, an offer containing one is never shown.
      if (deal && safe('meta.chestSalesAllowed', () => M.chestSalesAllowed(cfg, region) || !M.containsChest(deal.contents), false)) {
        dealPopupShown = true;
        set({ dealPopup: deal.id });
        // Policy: no haptic on a sales prompt (docs/design/research/policy.md, checklist item 6).
        fx.play('deal_popup', { haptic: false });
        analytics.log('deal_shown', { deal_id: deal.id });
      }
    }
  };

  /**
   * Opens a chest and starts its reveal. Refused while another opening is on screen (logic C4: a
   * double tap on "Open next" opened two chests and the first one's rewards were never shown), except
   * for the overlay's own "Open next", which names the opening it replaces. A second request within
   * CHEST_REOPEN_GUARD_MS of the last opening is always refused: no reveal is that short, so it can
   * only be a repeated tap. A refused chest stays in the inventory.
   */
  const openChestNow = (chestId: string, replaces?: number) => {
    const current = get().chestOpening;
    if (current && ((replaces !== undefined && replaces !== current.id) || Date.now() - chestOpenedAt < CHEST_REOPEN_GUARD_MS)) return;
    const { cfg, game } = get();
    const result = safe('meta.openChest', () => M.openChest(cfg, game, chestId, Date.now()), null);
    if (!result) return fx.play('ui_denied');
    syncAds(result.state);
    chestOpenedAt = Date.now();
    set({ game: result.state, chestOpening: { id: ++chestSeq, chestId, rewards: result.rewards } });
    analytics.log('chest_open', { chest_id: chestId });
    get().save();
  };

  return {
    cfg: baseGame,
    game: E.createInitialState(baseGame, Date.now()),
    hydrated: false,
    buyAmount: 1,
    tab: 'home',
    modal: null,
    offline: null,
    tapEvents: [],
    combo: { taps: 0, lastTapAt: 0 },
    bonus: { nextAt: nextBonusAt(baseGame, Date.now()), activeId: null },
    celebrations: [],
    chestOpening: null,
    dealPopup: null,
    region: null,

    boot() {
      // Once only. Re-reading the save on every return to the foreground (what App.tsx used to do)
      // replaced the in-memory game with an older copy: progress since the last save, purchases made
      // while boot awaited Remote Config, and open popups were lost, and sessions were counted twice.
      if (booting) {
        return booting.then(() => get().resume());
      }
      booting = (async () => {
        const now = Date.now();
        // The grant route (yard-stage2.md 2.15.5; market-round2.md 1.2): a game that lists a product its mode
        // grants by quote. It follows from the game's own data and its installed mode, which the remote
        // overrides never touch, so it is known before anything is awaited. On that route the purchase
        // service may not hold the game back: ONE limit, counted from here, for the remote config, iap.init()
        // and the first listing together. A game without the route never starts that clock: it starts as before.
        const grants = M.grantsHoursOfIncome(baseGame);
        const limit = grants ? timeLimit(START_LIMIT_MS) : null;
        let game = E.createInitialState(baseGame, now);
        let returning = false;
        try {
          const raw = await AsyncStorage.getItem(saveKey());
          if (raw) {
            game = E.reconcileState(baseGame, JSON.parse(raw), now);
            returning = true;
          }
        } catch (e) {
          crash.record(e, 'load-save');
        }

        let overrides: Parameters<typeof applyRemoteOverrides>[1];
        /** The grant route's first listing: the store's answer within the limit (null: it cannot be asked), or LATE. */
        let first: StoreListing | null | typeof LATE = null;
        /** That listing's promise when it is LATE: its answer is handed over once the listener is subscribed (below). */
        let firstLate: Promise<StoreListing | null> | null = null;
        /** iap.owned() on the grant route: its answer until the start has used it; an answer after that goes to routeOwned. */
        const owned = { ids: null as Iterable<string> | null, used: false };
        if (!limit) {
          // Remote Config, ads and IAP in parallel; none of them may block play.
          [overrides] = await Promise.all([
            Promise.race([fetchRemoteOverrides(remoteDefaults(baseGame)), new Promise<{}>((r) => setTimeout(() => r({}), START_LIMIT_MS))]),
            iap.init(),
          ]);
        } else {
          const config = fetchRemoteOverrides(remoteDefaults(baseGame));
          // init() configures the service before it first waits; its product fetch goes on in the background
          // (prices appear through the service's change listener) and is waited for only within the limit.
          const init = ask(() => iap.init()).catch((e) => crash.record(e, 'iap.init'));
          // Still asked, no longer waited for: it answers from the store's cache, also with no network. What it
          // names is applied when it answers: below if the answer is here by then, else by routeOwned.
          ask(() => iap.owned())
            .then((ids) => (owned.used ? routeOwned(ids) : void (owned.ids = ids)))
            .catch((e) => crash.record(e, 'iap.owned'));
          const listing = init
            .then(() => iap.listing())
            .catch((e): StoreListing | null => {
              crash.record(e, 'iap.listing');
              return null;
            });
          try {
            [overrides, first] = await Promise.all([within(config, limit.late).then((o) => (o === LATE ? {} : o)), within(listing, limit.late)]);
          } finally {
            limit.clear();
          }
          if (first === LATE) firstLate = listing;
        }
        const cfg = applyRemoteOverrides(baseGame, overrides);
        ads.firstInterstitialAfterSec = cfg.monetization.ads.firstInterstitialAfterSec;
        ads.interstitialCooldownSec = cfg.monetization.ads.interstitialCooldownSec;
        ads.interstitials = cfg.monetization.ads.interstitials !== false;
        ads.maxAdContentRating = cfg.monetization.ads.maxAdContentRating;

        const at = Date.now();
        game = E.clampClock(cfg, game, at);
        // Re-grant non-consumables the store says this account owns (reinstall, new device). Without the grant
        // route the start waits for the answer, as before. With it, an answer that is already here is applied
        // now, before the first frame, and a later one when it comes (routeOwned), in exactly the same way.
        let ownedIds: Iterable<string>;
        if (limit) {
          ownedIds = owned.ids ?? [];
          owned.used = true;
        } else ownedIds = await iap.owned();
        game = applyOwned(cfg, game, ownedIds, at);
        // The check at start (yard-stage2.md 2.15.5, RULING2 15.5, 15.8): a game on the grant route hands its
        // mode the store's listing, read afresh; the mode grants what it holds a standing quote for and has
        // not granted, then may withdraw old quotes (afterListing). An answer within the start's limit is
        // handed over here, before the first frame; a later one when it arrives (below, by the listener's
        // path). Games without such a product never ask (their start is as before).
        if (first !== LATE && first) game = applyListing(cfg, game, first, at).game;
        game = safe('meta.registerSession', () => M.registerSession(game, at), game);
        game = safe('meta.startFreeChestTimer', () => M.startFreeChestTimer(cfg, game, at), game);
        game = refreshMeta(cfg, game, at);

        const offline = returning ? E.computeOffline(cfg, game, at) : null;
        // A mode engine fast-forwards its own state while away (haul: rocks, piles, the hold); keep it.
        if (offline?.game) game = offline.game;
        // A mode that is paid when its absence is computed (decree, 2.15) gets the earnings in this same update.
        if (offline && offline.earnings > 0 && engineFor(cfg)?.paysOnCompute) game = E.grantCash(game, offline.earnings);
        syncAds(game);
        // Before the ad service may start (below): its first requests already carry the band.
        followAudience(cfg, game);
        rushWasActive = E.isRushActive(game, at);
        lastTickAt = at;
        sessionStartedAt = at;
        paused = false;
        set({
          cfg,
          game: { ...game, lastSavedAt: at },
          hydrated: true,
          offline: offline && offline.seconds >= cfg.economy.offline.minSecondsToShow && worthShowing(cfg, offline) ? { seconds: offline.seconds, earnings: offline.earnings, report: offline.report } : null,
        });
        analytics.log(returning ? 'session_resume' : 'first_open_game', { prestige: game.prestigeCount, mode: cfg.mode, session: game.stats.sessions });
        // A purchase approved later (or completed after a kill) reaches the mode while the game runs; saved at
        // once. One subscription per JS context: a store made again removes the earlier one's (15.8). Then the
        // listing is read once more, for an approval that landed between the check above and the subscription.
        if (grants) {
          const slot = globalThis as UnsubscribeSlot;
          safe('iap.unsubscribe', () => slot[UNSUBSCRIBE_SLOT]?.(), undefined);
          slot[UNSUBSCRIBE_SLOT] = safe('iap.onTransactions', () => iap.onTransactions(routeListing), undefined);
          // The first listing, when the start's limit passed before it answered: handed over when it arrives,
          // by the same path as the listener's reports (and only here: it was not applied above).
          firstLate?.then((l) => l && routeListing(l)).catch((e) => crash.record(e, 'iap.listing'));
          ask(() => iap.listing())
            .then((l) => l && routeListing(l))
            .catch((e) => crash.record(e, 'iap.listing'));
        }
        // 'firstOffer': consent, tracking and the SDK wait for the mode's first ad button (ads.firstOffer()).
        if ((cfg.monetization.ads.initOn ?? 'boot') === 'boot') ads.init();
        detectRegion().then((region) => set({ region }));
      })();
      return booting;
    },

    async pause() {
      if (!get().hydrated || paused) return;
      // The time away starts now: stamp it before pausing, since a save while paused keeps it.
      set({ game: { ...get().game, lastSavedAt: Date.now() } });
      paused = true;
      await get().save();
    },

    resume() {
      const { cfg, hydrated } = get();
      if (!hydrated) return;
      const now = Date.now();
      paused = false;
      let game = get().game;
      // Time away starts when the game last ran: the later of the last save and the last tick (on
      // Android the JS loop can keep running for a while in the background, and that time was
      // already paid by the ticks themselves).
      const awayFrom = Math.max(game.lastSavedAt, lastTickAt);
      // clampClock caps it at now, and remembers a later time (clock moved back) so it is not paid twice.
      game = E.clampClock(cfg, { ...game, lastSavedAt: awayFrom }, now);
      const sessionsBefore = game.stats.sessions;
      game = safe('meta.registerSession', () => M.registerSession(game, now), game);
      const newSession = game.stats.sessions > sessionsBefore;
      if (newSession) {
        dealPopupShown = false;
        sessionStartedAt = now;
      }
      game = safe('meta.startFreeChestTimer', () => M.startFreeChestTimer(cfg, game, now), game);
      game = refreshMeta(cfg, game, now);

      const computed = E.computeOffline(cfg, game, now);
      const away = { seconds: computed.seconds, earnings: computed.earnings, report: computed.report };
      let offline = get().offline;
      // A mode engine that fast-forwarded its own state (haul) has already moved the run; keep it,
      // and never also tick the same time again below.
      const advanced = computed.game !== undefined && away.seconds > 0;
      if (advanced) game = computed.game!;
      // The two seams of a mode engine (src/engine/mode.ts; decree, 2.15): paid in this update, and its own
      // catch-up limit. A mode that sets neither takes exactly the old path.
      const seams = engineFor(cfg);
      const paysNow = seams?.paysOnCompute === true;
      const catchUp = seams?.catchUpSeconds ?? MAX_CATCH_UP_SECONDS;
      if (paysNow && away.earnings > 0) game = E.grantCash(game, away.earnings);
      if (away.earnings > 0 || (away.seconds >= cfg.economy.offline.minSecondsToShow && worthShowing(cfg, away))) {
        if (offline || away.seconds >= cfg.economy.offline.minSecondsToShow) {
          // Merge with a popup that is still open, so nothing earned while away is dropped.
          offline = offline ? { seconds: offline.seconds + away.seconds, earnings: offline.earnings + away.earnings, ...mergedReport(cfg, offline.report, away.report) } : away;
        } else if (paysNow) {
          // Already paid above; a short absence shows no report.
        } else if (away.seconds <= catchUp && !advanced) {
          // A short trip to the background (a notification, the app switcher, and on Android every
          // full-screen ad) is simply caught up at full speed: the chain runs on, nothing is popped up.
          game = E.tick(cfg, game, away.seconds, now);
        } else {
          game = E.grantCash(game, away.earnings);
        }
      }
      rushWasActive = E.isRushActive(game, now);
      lastTickAt = now;
      syncAds(game);
      set({ game: { ...game, lastSavedAt: now }, offline, combo: { taps: 0, lastTapAt: 0 } });
      if (newSession) analytics.log('session_resume', { prestige: game.prestigeCount, mode: cfg.mode, session: game.stats.sessions });
      get().save();
      // The grant route: a new session reads the store's listing once, as the start does after subscribing,
      // by the listener's path. The listener's own reports are never fresh, so in a game that is never closed
      // nothing else would let the mode age its quotes (market-round2.md 1.2). Not at every return to the
      // foreground (a video, the app switcher). A game without the route never asks.
      if (newSession && M.grantsHoursOfIncome(cfg)) {
        ask(() => iap.listing())
          .then((l) => l && routeListing(l))
          .catch((e) => crash.record(e, 'iap.listing'));
      }
    },

    tick(dt) {
      const { cfg, game, hydrated } = get();
      if (!hydrated || paused || !(dt > 0)) return;
      const now = Date.now();
      lastTickAt = now;
      tickEvents.length = 0;
      const next = safe('engine.tick', () => E.tick(cfg, game, Math.min(dt, MAX_TICK_SECONDS), now, tickEvents), game);
      if (next !== game) set({ game: next });
      if (tickEvents.length > 0) {
        // Listeners may keep what they get; the reused array is only the engine's scratch space.
        const events = tickEvents.slice();
        // A mode with its own engine reports its own events to its own listeners (src/state/modeEvents.ts).
        if (engineFor(cfg)) modeEvents.emit(events);
        else {
          if (E.isSim(cfg)) safe('fx.sim', () => playSimSounds(events), undefined);
          simEvents.emit(events);
        }
      }
      // A rush ends by time, not by an action: compare the state before and after this tick.
      const rushActive = E.isRushActive(next, now);
      // A mode with its own engine has no rush (rushWasActive stays false for it).
      if (rushWasActive && !rushActive && !engineFor(cfg)) fx.play('rush_end');
      rushWasActive = rushActive;
      houseClock += dt;
      if (houseClock >= 2) {
        houseClock = 0;
        safe('housekeeping', housekeeping, undefined);
      }
    },

    async save() {
      return writeSave();
    },

    setBuyAmount(buyAmount) {
      fx.play('ui_tap');
      set({ buyAmount });
    },
    setTab(tab) {
      if (tab === get().tab) return;
      fx.play('ui_tab');
      // No interstitial here: changing tabs is the player choosing to do something else (policy.md item 11).
      set({ tab });
    },
    openModal(modal) {
      fx.play('ui_open');
      set({ modal });
    },
    closeModal() {
      if (get().modal === null) return;
      fx.play('ui_close');
      set({ modal: null });
    },

    // ------------------------------------------------------------ tapping

    tapHero(x, y) {
      const { cfg, game, combo } = get();
      const now = Date.now();
      const taps = now - combo.lastTapAt > cfg.economy.combo.decayMs ? 1 : combo.taps + 1;
      const mult = E.comboMultiplier(cfg, taps);
      const before = E.comboMultiplier(cfg, taps - 1);
      const r = E.tapHero(cfg, game, now, mult);
      // The tap note climbs an eight-step ladder (step 0 is the lowest) as the combo builds towards its maximum.
      const span = cfg.economy.combo.tapsPerLevel * Math.max(1, cfg.economy.combo.maxMultiplier - 1);
      fx.play('tap', { step: Math.min(7, Math.floor((taps / span) * 8)) });
      if (mult > before) fx.play(mult >= cfg.economy.combo.maxMultiplier ? 'combo_max' : 'combo_up');
      const evt = { id: ++tapSeq, amount: r.earned, x, y, big: mult > 1 };
      set({ game: r.state, combo: { taps, lastTapAt: now }, tapEvents: [...get().tapEvents.slice(-15), evt] });
    },
    consumeTapEvent: (id) => set({ tapEvents: get().tapEvents.filter((e) => e.id !== id) }),

    spawnBonus() {
      if (get().bonus.activeId !== null) return;
      fx.play('bonus_appear');
      set({ bonus: { ...get().bonus, activeId: ++tapSeq } });
    },
    missBonus() {
      set({ bonus: { nextAt: nextBonusAt(get().cfg, Date.now()), activeId: null } });
    },
    collectBonus(x, y) {
      const { cfg, game, bonus } = get();
      if (bonus.activeId === null) return;
      const now = Date.now();
      const r = E.collectBonus(cfg, game, now);
      fx.play('bonus_collect');
      set({
        game: r.state,
        bonus: { nextAt: nextBonusAt(cfg, now), activeId: null },
        tapEvents: [...get().tapEvents.slice(-15), { id: ++tapSeq, amount: r.earned, x, y, big: true }],
      });
      celebrate({ kind: 'bonus', title: cfg.economy.bonus.name + '!', subtitle: 'Bonus collected', icon: cfg.theme.icons.bonus });
      analytics.log('bonus_collect', { value: r.earned });
    },
    dismissCelebration: () => set({ celebrations: get().celebrations.slice(1) }),

    // ------------------------------------------------------------ businesses

    startBusiness(id) {
      const before = get().game;
      if (!before.venues[before.activeVenue]?.businesses[id]) return;
      const next = update((s) => E.startBusiness(s, s.activeVenue, id));
      if (next !== before) fx.play('ui_tap');
    },

    buy(id) {
      const venueId = get().game.activeVenue;
      if (!get().game.venues[venueId]?.businesses[id]) return fx.play('ui_denied');
      const before = get().game.venues[venueId].businesses[id].owned;
      const next = update((s, cfg) => E.buyBusiness(cfg, s, venueId, id, get().buyAmount));
      const after = next.venues[venueId].businesses[id].owned;
      if (after === before) return fx.play('ui_denied');
      const cfg = get().cfg;
      const b = cfg.businesses.find((x) => x.id === id)!;
      const crossed = E.previousMilestone(cfg, after) > before;
      if (before === 0) {
        fx.play('unlock');
        analytics.log('unlock_business', { business_id: id, venue: venueId });
        celebrate({ kind: 'unlock', title: b.name, subtitle: E.isSim(cfg) ? 'New station!' : 'New business unlocked!', icon: b.icon });
      } else if (crossed) {
        const level = E.previousMilestone(cfg, after);
        const [m0, m1] = [E.milestoneMults(cfg, before), E.milestoneMults(cfg, after)];
        const perk = m1.speed > m0.speed ? `${formatNumber(m1.speed / m0.speed)}× faster` : `${formatNumber(m1.revenue / m0.revenue)}× profits`;
        fx.play('milestone');
        analytics.log('level_up', { character: id, level, venue: venueId });
        celebrate({ kind: 'milestone', title: `${b.name} ×${level}`, subtitle: perk, icon: b.icon });
      } else {
        fx.play('buy');
      }
    },

    hire(id) {
      const venueId = get().game.activeVenue;
      if (!get().game.venues[venueId]?.businesses[id]) return fx.play('ui_denied');
      const next = update((s, cfg) => E.hireManager(cfg, s, venueId, id));
      if (!next.venues[venueId].businesses[id].managed) return fx.play('ui_denied');
      fx.play('hire');
      analytics.log('hire_manager', { business_id: id, venue: venueId });
      const cfg = get().cfg;
      const b = cfg.businesses.find((x) => x.id === id)!;
      celebrate({ kind: 'hire', title: b.managerName ?? 'Manager hired', subtitle: `now runs ${b.name}`, icon: b.managerIcon ?? (b.workerLook ? `char:${b.workerLook}` : cfg.theme.icons.manager) });
    },

    buyUpgrade(id) {
      const next = update((s, cfg) => E.buyUpgrade(cfg, s, id));
      if (!next.upgrades.includes(id)) return fx.play('ui_denied');
      fx.play('upgrade');
      analytics.log('buy_upgrade', { upgrade_id: id });
    },

    // ------------------------------------------------------------ sim mode

    buyTransport() {
      const { cfg, game } = get();
      if (!E.isSim(cfg)) return;
      const venueId = game.activeVenue;
      const before = game.venues[venueId].chain!;
      const next = update((s) => E.buyTransport(cfg, s, venueId, get().buyAmount)).venues[venueId].chain!;
      if (next.transportLevel === before.transportLevel) return fx.play('ui_denied');
      if (next.workers.length > before.workers.length) {
        fx.play('hire');
        celebrate({ kind: 'hire', title: `New ${cfg.sim.transport.workerName.toLowerCase()}!`, subtitle: `${cfg.sim.transport.name}: ${next.workers.length}`, icon: cfg.sim.transport.icon });
        analytics.log('transport_worker', { count: next.workers.length, venue: venueId });
      } else fx.play('buy');
    },

    buySales() {
      const { cfg, game } = get();
      if (!E.isSim(cfg)) return;
      const venueId = game.activeVenue;
      const before = game.venues[venueId].chain!;
      const next = update((s) => E.buySales(cfg, s, venueId, get().buyAmount)).venues[venueId].chain!;
      if (next.salesLevel === before.salesLevel) return fx.play('ui_denied');
      if (next.seats.length > before.seats.length) {
        fx.play('milestone');
        celebrate({ kind: 'milestone', title: `New ${cfg.sim.sales.seatName.toLowerCase()}!`, subtitle: `${cfg.sim.sales.name}: ${next.seats.length}`, icon: cfg.sim.sales.icon });
        analytics.log('sales_seat', { count: next.seats.length, venue: venueId });
      } else fx.play('buy');
    },

    hireTransportManager() {
      const { cfg, game } = get();
      if (!E.isSim(cfg)) return;
      const venueId = game.activeVenue;
      const next = update((s) => E.hireTransportManager(cfg, s, venueId));
      if (next === game) return fx.play('ui_denied');
      fx.play('hire');
      const t = cfg.sim.transport;
      celebrate({ kind: 'hire', title: t.managerName, subtitle: `now runs the ${t.name.toLowerCase()}`, icon: t.managerIcon ?? cfg.theme.icons.manager });
      analytics.log('hire_transport_manager', { venue: venueId });
    },

    ringBell() {
      // The bell always rings, even when everyone is already busy: it has to feel good to hit.
      fx.play('bell');
      update((s) => E.ringVenueBell(s, s.activeVenue));
    },

    unlockVenue(venueId) {
      const { cfg, game } = get();
      if (!E.isSim(cfg)) return;
      const next = update((s) => E.unlockVenue(cfg, s, venueId));
      if (next === game) return fx.play('ui_denied');
      const v = cfg.sim.venues.find((x) => x.id === venueId)!;
      fx.play('unlock_venue');
      celebrate({ kind: 'venue', title: v.name, subtitle: v.place ? `Now open in ${v.place}` : 'Now open!', icon: v.icon });
      analytics.log('unlock_venue', { venue: venueId });
      set({ tab: 'home' });
      get().save();
    },

    setVenue(venueId) {
      const before = get().game;
      const next = update((s) => E.setActiveVenue(s, venueId));
      if (next !== before) fx.play('ui_tab');
    },

    startRush() {
      const { cfg, game } = get();
      const next = update((s) => E.startRush(cfg, s, Date.now()));
      if (next === game) return fx.play('ui_denied');
      rushWasActive = true;
      fx.play('rush_start');
      analytics.log('rush_start', { count: next.stats.rushes });
    },

    adResetRush: () =>
      once('rush_reset', async () => {
        const { game } = get();
        const now = Date.now();
        if (E.isRushActive(game, now) || now >= game.rush.readyAt) return;
        const ok = await ads.showRewarded('rush_reset');
        if (!ok) return;
        update((s) => E.resetRushCooldown(s, Date.now()));
        fx.play('boost_start');
        get().save();
      }),

    // ------------------------------------------------------------ cards, chests, missions, deals

    levelUpCard(cardId) {
      const before = get().game;
      const next = update((s, cfg) => safe('meta.levelUpCard', () => M.levelUpCard(cfg, s, cardId), s));
      if (next === before) return fx.play('ui_denied');
      fx.play('card_levelup');
      analytics.log('card_level_up', { card_id: cardId, level: next.cards[cardId]?.level ?? 0 });
      get().save();
    },

    openChest: (chestId, replaces) => openChestNow(chestId, replaces),
    closeChest() {
      // No interstitial after a chest: the reveal is the reward moment (critique-fun.md sections 6 and 7).
      if (get().chestOpening === null) return;
      set({ chestOpening: null });
    },

    claimFreeChest() {
      const { cfg, game } = get();
      const chestId = cfg.meta.freeChest?.chestId;
      const next = update((s) => safe('meta.claimFreeChest', () => M.claimFreeChest(cfg, s, Date.now()), s));
      if (!chestId || next === game) return fx.play('ui_denied');
      analytics.log('chest_free_claim');
      openChestNow(chestId);
    },

    watchAdChest: () =>
      once('ad_chest', async () => {
        const { cfg, game } = get();
        const chestId = cfg.meta.adChest?.chestId;
        const status = safe('meta.adChestStatus', () => M.adChestStatus(cfg, game, Date.now()), null);
        if (!chestId || !status || status.left <= 0 || status.nextInMs > 0) return fx.play('ui_denied');
        const ok = await ads.showRewarded('ad_chest');
        if (!ok) return;
        // The ad took a while: grant against the latest state, and open only if the grant really happened
        // (otherwise this would open a chest the player owned from somewhere else).
        const before = get().game;
        const next = update((s) => safe('meta.grantAdChest', () => M.grantAdChest(cfg, s, Date.now()), s));
        if (next === before) return fx.play('ui_denied');
        openChestNow(chestId);
      }),

    buyChest(chestId) {
      if (!safe('meta.chestSalesAllowed', () => M.chestSalesAllowed(get().cfg, get().region), false)) return fx.play('ui_denied');
      const before = get().game;
      const next = update((s, cfg) => safe('meta.buyChest', () => M.buyChest(cfg, s, chestId), s));
      if (next === before) return fx.play('ui_denied');
      analytics.log('spend_virtual_currency', { virtual_currency_name: 'gems', value: before.gems - next.gems, item_name: `chest_${chestId}` });
      openChestNow(chestId);
    },

    claimMission(index) {
      const { cfg, game } = get();
      const result = safe('meta.claimMission', () => M.claimMission(cfg, game, index, Date.now()), null);
      if (!result) return fx.play('ui_denied');
      syncAds(result.state);
      set({ game: result.state });
      fx.play('mission_complete');
      celebrateRewards(result.granted);
      analytics.log('mission_claim', { index });
      get().save();
    },

    buyDeal: (dealId) =>
      once(`deal:${dealId}`, async () => {
      const { cfg, game } = get();
      const deal = cfg.meta.deals.find((d) => d.id === dealId);
      if (!deal) return;
      // Where chests may not be sold, a paid deal containing one is never sold (the schema forbids it
      // unless chestsForSale is on, but Remote Config can change the config).
      if (!safe('meta.offerAllowed', () => M.offerAllowed(cfg, get().region, deal.contents, true), false)) return fx.play('ui_denied');
      const now = Date.now();
      let result: { state: GameState; granted: GrantedReward[] } | null;
      if (deal.productId) {
        const product = cfg.monetization.iap.products.find((p) => p.id === deal.productId);
        if (!product || !safe('meta.activeDeals', () => M.activeDeals(cfg, game, now), []).some((d) => d.deal.id === dealId)) return fx.play('ui_denied');
        const ok = asPurchase(await iap.purchase(product)).ok;
        if (!ok) return purchaseFailed();
        // Use the latest state: the game kept running while the payment sheet was open.
        result = safe('meta.grantDeal', () => M.grantDeal(cfg, get().game, dealId, Date.now()), null);
        if (!result) {
          // Money was taken: never fail silently. (A grant can only fail here if the meta code is broken.)
          crash.record(new Error(`deal ${dealId} paid but not granted`), 'buyDeal');
        }
      } else {
        result = safe('meta.buyDealWithGems', () => M.buyDealWithGems(cfg, game, dealId, now), null);
      }
      if (!result) return fx.play('ui_denied');
      syncAds(result.state);
      grantSeq++;
      set({ game: result.state, dealPopup: null });
      fx.play('purchase_success');
      celebrateRewards(result.granted);
      analytics.log('deal_buy', { deal_id: dealId, paid: deal.productId ? 'money' : 'gems' });
      get().save();
      }),

    dismissDealPopup() {
      const id = get().dealPopup;
      if (id === null) return;
      update((s) => safe('meta.markDealSeen', () => M.markDealSeen(s, id), s));
      set({ dealPopup: null });
      fx.play('ui_close');
    },

    buyDailyOffer(offerId) {
      const { cfg, game } = get();
      const offer = cfg.meta.dailyShop.offers.find((o) => o.id === offerId);
      if (!offer || !safe('meta.offerAllowed', () => M.offerAllowed(cfg, get().region, [offer.reward], offer.gemCost > 0), false)) return fx.play('ui_denied');
      const result = safe('meta.buyDailyOffer', () => M.buyDailyOffer(cfg, game, offerId, Date.now()), null);
      if (!result) return fx.play('ui_denied');
      syncAds(result.state);
      set({ game: result.state });
      fx.play('daily_claim');
      celebrateRewards(result.granted);
      analytics.log('daily_offer', { offer_id: offerId });
      get().save();
    },

    // ------------------------------------------------------------ the rest

    prestige(choice) {
      const { cfg, game } = get();
      const gained = E.prestigePointsAvailable(cfg, game);
      // A mode whose reset is not bought with points says itself whether it may happen (merge: the
      // Festival is filled); every other mode keeps the points gate.
      const gate = engineFor(cfg)?.canPrestige;
      const allowed = gate ? safe('engine.canPrestige', () => gate(cfg, game), false) : gained > 0;
      if (!allowed) return fx.play('ui_denied');
      const next = update((s) => {
        const now = Date.now();
        const reset = E.prestige(cfg, s, now, choice);
        // The mode's own gate passed but its rules refused (the same object): nothing happens.
        if (gate && reset === s) return s;
        // A mode whose reset waits for a later step to start the run (haul: the Jump's condition) refills
        // the run's missions when it starts (rules-6: an "earn" target priced on a run that earns nothing).
        const waits = safe('engine.awaitsRunStart', () => engineFor(cfg)?.awaitsRunStart?.(reset) ?? false, false);
        const fresh = waits ? reset : safe('meta.missionsAfterReset', () => M.missionsAfterReset(cfg, reset, now), reset);
        return safe('meta.refreshDeals', () => M.refreshDeals(cfg, fresh, now), fresh);
      });
      if (gate && next === game) return fx.play('ui_denied');
      fx.play('prestige');
      analytics.log('prestige', { points: gained, count: game.prestigeCount + 1 });
      set({ tab: 'home' });
      get().save();
      // Policy (policy.md item 11): a short pause so the reset is seen before an interstitial covers it.
      // (A game whose data turns interstitials off never shows one: src/services/ads.ts `interstitials`.)
      ads.maybeShowInterstitial('prestige', PRESTIGE_AD_DELAY_MS);
    },

    collectOffline: (doubled) =>
      once('offline', async () => {
        const offline = get().offline;
        if (!offline) return;
        let amount = offline.earnings;
        // A mode paid when the absence was computed (decree, 2.15) has the earnings in cash already: here
        // it gets only the ad's extra, earnings × (multiplier − 1), and nothing without a watched ad.
        const paidOnCompute = engineFor(get().cfg)?.paysOnCompute === true;
        let adMult: number | null = null;
        if (doubled) {
          const ok = await ads.showRewarded('offline_double');
          // Sim and classic double it; a mode with its own rules says what the ad adds (haul, Decision 42: +50 %).
          const mult = engineFor(get().cfg)?.offlineAdMultiplier;
          if (ok) {
            const m = mult ? safe('engine.offlineAdMultiplier', () => mult(get().cfg), 1) : 2;
            adMult = m;
            amount *= m;
          }
        }
        // Clear the popup in the same update that pays it, and only pay what is still pending:
        // a resume() while the ad was open may have merged more time into it.
        const pending = get().offline;
        if (pending && pending !== offline) amount += pending.earnings - offline.earnings;
        // Paid on compute: only the ad's extra, on the report as it stands after the ad (a resume during the
        // ad merged more time into it, already in cash: that part gets its half too).
        if (paidOnCompute) amount = adMult === null ? 0 : Math.max(0, (pending ?? offline).earnings * (adMult - 1));
        // A mode that rounds what it shows grants the rounded figure (merge, M19); without the hook the amount is unchanged.
        const round = engineFor(get().cfg)?.roundPayout;
        if (round) amount = safe('engine.roundPayout', () => round(get().cfg, amount), amount);
        update((s) => E.grantCash(s, amount));
        set({ offline: null });
        get().save();
        fx.play('offline_collect');
        analytics.log('earn_virtual_currency', { virtual_currency_name: 'cash', value: amount, source: 'offline' });
        // No interstitial after collecting: it would only ever follow a declined rewarded ad (policy.md item 11).
      }),

    watchBoostAd: () =>
      once('boost', async () => {
        const { cfg, game } = get();
        if (!E.canBoost(cfg, game, Date.now())) return;
        const ok = await ads.showRewarded('boost');
        if (!ok) return;
        update((s, c) => E.activateBoost(c, s, Date.now()));
        fx.play('boost_start');
        get().save();
      }),

    claimDaily() {
      // Decision 53: a game without a daily gift (economy.daily.gems empty) offers no claim.
      if (!E.dailyOffered(get().cfg)) return;
      const before = get().game.gems;
      const next = update((s, cfg) => E.claimDaily(cfg, s, Date.now()));
      if (next.gems <= before) return;
      fx.play('daily_claim');
      fx.play('gems');
      analytics.log('daily_claim', { streak: next.daily.streak, gems: next.gems - before });
      get().save();
    },

    gemTimeWarp() {
      const before = get().game.gems;
      const next = update((s, cfg) => E.buyTimeWarpWithGems(cfg, s, Date.now()));
      if (next.gems >= before) return fx.play('ui_denied');
      fx.play('offline_collect');
      analytics.log('spend_virtual_currency', { virtual_currency_name: 'gems', value: before - next.gems, item_name: 'time_warp' });
      get().save();
    },

    dismissStory() {
      const { cfg, game } = get();
      const beat = E.pendingStoryBeat(cfg, game);
      if (!beat) return;
      update((s) => E.markStorySeen(s, beat));
      if (beat.rewardGems > 0) fx.play('gems');
      analytics.log('story_beat', { beat_id: beat.id });
      if (beat.id === cfg.story[0]?.id) analytics.log('tutorial_complete');
      if (beat.rewardGems > 0) get().save();
    },

    purchase: (product) => {
      // A deal's product grants nothing by itself (its contents are the deal's): route it through
      // buyDeal, which checks the timer and the purchase limit, so money is never taken for nothing.
      if (product.kind === 'deal') {
        const deal = get().cfg.meta.deals.find((d) => d.productId === product.id);
        if (!deal) {
          fx.play('ui_denied');
          return Promise.resolve(false);
        }
        const seq = grantSeq;
        return get().buyDeal(deal.id).then(() => grantSeq > seq);
      }
      // A product its mode grants (hours of income, a quoted consumable) is sold only with the mode's quote,
      // saved first (buyQuoted): never a sheet without one.
      if (M.isModeGranted(product)) {
        fx.play('ui_denied');
        return Promise.resolve(false);
      }
      const seq = grantSeq;
      // A game that sells such a product (the grant route) holds this product's arrivals while its sheet is
      // open, and says "Waiting for approval" / "not confirmed" instead of "did not go through" (RULING2 15.7).
      // The other games: exactly as before.
      const grants = M.grantsHoursOfIncome(get().cfg);
      const sell = async () => {
        const r = asPurchase(await iap.purchase(product));
        if (!r.ok && grants && r.pending) return waitingBanner();
        if (!r.ok && grants && r.unconfirmed) return unconfirmedBanner();
        if (!r.ok) return purchaseFailed();
        // The payment sheet was open for a while: apply to the latest state, never to a copy taken before.
        const result = safe('meta.applyProduct', () => applyProductNow(get().cfg, get().game, product, Date.now()), null);
        if (!result) {
          // Money was taken: never fail silently.
          crash.record(new Error(`product ${product.id} paid but not granted`), 'purchase');
          return;
        }
        grantSeq++;
        syncAds(result.state);
        set({ game: result.state });
        fx.play('purchase_success');
        celebrateRewards(result.granted);
        get().save();
      };
      return once(`iap:${product.id}`, async () => {
        if (M.isNonConsumable(product) && M.productOwned(get().game, product)) return;
        if (!grants) return sell();
        holdArrivals(product.id);
        try {
          await sell();
        } finally {
          releaseArrivals(product.id);
        }
      }).then(() => grantSeq > seq);
    },

    async buyQuoted(product, quote, settle) {
      const key = `iap:${product.id}`;
      const { cfg } = get();
      if (!M.isModeGranted(product) || !M.grantsHoursOfIncome(cfg) || !get().hydrated || inFlight.has(key)) {
        fx.play('ui_denied');
        return 'refused';
      }
      inFlight.add(key);
      let holding = false;
      try {
        // 15.3: what the store already lists for this product, read afresh, and handed over first (an arrival
        // for an older quote is granted before this quote exists). A real store that cannot be asked, or whose
        // answer is not fresh (the cache could not be cleared and read anew) or carries no request time of its
        // own: no quote, no sheet (15.3, 15.12 e).
        const listing = ask(() => iap.listing()).catch((e): StoreListing | null => {
          crash.record(e, 'iap.listing');
          return null;
        });
        // The purchase service may not hold the game back (market-round2.md 1.2): a store that has not
        // answered within the limit opens no sheet either. No quote exists yet, so giving up costs nothing;
        // `known` is never made from an answer that did not come, and the answer, when it does come, is
        // handed over by the listener's path (held, like any arrival, while a sheet of its product is open).
        const limit = timeLimit(BUY_LISTING_LIMIT_MS);
        const answer = await within(listing, limit.late);
        limit.clear();
        if (answer === LATE) {
          listing.then((late) => late && routeListing(late)).catch((e) => crash.record(e, 'iap.listing'));
          unreachableBanner();
          return 'failed';
        }
        // From the answer to the hold below nothing is awaited: no other listing can be handed over between
        // `known` and the moment this product's arrivals start to wait for the sheet.
        const l: StoreListing | null = answer;
        if (l) routeListing(l);
        if (iap.live && (!l || !l.fresh || l.requestMs == null)) {
          unreachableBanner();
          return 'failed';
        }
        const known = (l?.txs ?? []).filter((t) => t.productId === product.id).map((t) => t.txId);
        const atMs = Date.now();
        // The store's own time of that listing (15.12 a). The simulated store (Expo Go: no listing, no money)
        // is always fresh, and its clock is the simulation's own, the device's.
        const askedMs = l?.requestMs ?? atMs;
        const before = get().game;
        // From the quote on, this product's arrivals wait for the sheet's answer (15.5).
        holdArrivals(product.id);
        holding = true;
        const quoted = safe('mode.quote', () => quote(cfg, before, atMs, known, askedMs), before);
        if (quoted === before) {
          fx.play('ui_denied');
          return 'refused';
        }
        syncAds(quoted);
        set({ game: quoted });
        const q = { product: product.id, atMs };
        const tell = (outcome: QuoteOutcome) => {
          update((s, c) => safe('mode.settle', () => settle(c, s, outcome, q), s));
          get().save();
        };
        // The quote is on disk before the store's sheet opens (B6): a kill at any later moment loses no paid pack.
        if (!(await writeSave())) {
          tell('unsaved');
          return 'unsaved';
        }
        const r = asPurchase(await iap.purchase(product));
        if (!r.ok) {
          if (r.pending) {
            tell('pending');
            waitingBanner();
            return 'pending';
          }
          if (r.unconfirmed) {
            tell('unconfirmed');
            unconfirmedBanner();
            return 'unconfirmed';
          }
          const failure = iap.lastFailure;
          tell(failure === 'unavailable' ? 'unavailable' : failure ? 'declined' : 'cancelled');
          if (failure) purchaseFailed();
          return failure ? 'failed' : 'cancelled';
        }
        // 15.2, 15.5: the purchase is read through the listing returned with it; the id new against `known`
        // is this quote's own (the result's own id picks among several, else the latest dated).
        const fresh = (r.listed ?? []).filter((t) => t.productId === product.id && !known.includes(t.txId));
        const mine = fresh.find((t) => t.txId === r.txId) ?? [...fresh].sort((x, y) => (x.purchasedMs ?? -Infinity) - (y.purchasedMs ?? -Infinity)).at(-1);
        // The rest of that listing (another device's purchase among them) arrives after the sheet's answer.
        for (const t of r.listed ?? []) if (t !== mine) held.set(t.txId, t);
        if (!mine) {
          // Paid, but the listing does not show it yet: the listener or the next start brings it to this quote.
          tell('unconfirmed');
          unconfirmedBanner();
          return 'unconfirmed';
        }
        const prior = get().game;
        const next = update((s, c) => grantTransaction(c, s, mine, Date.now(), { atMs }));
        if (next === prior && !grantedTx.has(mine.txId)) {
          // Money was taken and the mode granted nothing: never fail silently. The quote stays, WAITING.
          crash.record(new Error(`product ${product.id} paid (${mine.txId}) but not granted`), 'buyQuoted');
          tell('unconfirmed');
          unconfirmedBanner();
          return 'unconfirmed';
        }
        if (next !== prior) {
          grantSeq++;
          fx.play('purchase_success');
        }
        await writeSave();
        return 'granted';
      } finally {
        inFlight.delete(key);
        if (holding) releaseArrivals(product.id);
      }
    },

    async restorePurchases() {
      // A second tap while the store dialog is open would apply the same products twice in a race.
      if (inFlight.has('restore')) return 0;
      inFlight.add('restore');
      try {
        // The game as it was when Restore was pressed. On the grant route the store may report the restored
        // account to the listener before restore() answers, and routeListing applies it: those purchases
        // came back through this Restore as well, so the answer counts them (a screen says how many were
        // restored from this number). Without the listener nothing is applied meanwhile: the count of before.
        const was = get().game;
        const ids = await iap.restore();
        let count = 0;
        const back = new Set<string>();
        for (const id of ids) {
          const p = get().cfg.monetization.iap.products.find((x) => x.id === id);
          if (!p || !M.isNonConsumable(p)) continue;
          if (!M.productOwned(get().game, p)) {
            update((s, cfg) => safe('meta.applyProduct', () => applyProductNow(cfg, s, p, Date.now()).state, s));
            count++;
          } else if (!M.productOwned(was, p) && !back.has(id)) count++;
          back.add(id);
        }
        get().save();
        return count;
      } finally {
        inFlight.delete('restore');
      }
    },

    async reset() {
      // The game the player had: a mode may keep what was paid for across the restart (EngineMode.onReset).
      const old = get().game;
      await AsyncStorage.removeItem(saveKey());
      const now = Date.now();
      const { cfg } = get();
      let fresh = E.createInitialState(cfg, now);
      fresh = safe('engine.onReset', () => engineFor(cfg)?.onReset?.(cfg, old, fresh) ?? fresh, fresh);
      fresh = safe('meta.registerSession', () => M.registerSession(fresh, now), fresh);
      fresh = safe('meta.startFreeChestTimer', () => M.startFreeChestTimer(cfg, fresh, now), fresh);
      fresh = refreshMeta(cfg, fresh, now);
      syncAds(fresh);
      set({ game: fresh, offline: null, chestOpening: null, dealPopup: null, celebrations: [] });
    },
  };
});

/** An absence worth a popup: it earned something, or the mode says its report speaks alone (src/engine/mode.ts `reportAlone`). */
function worthShowing(cfg: GameConfig, away: { earnings: number; report?: unknown }): boolean {
  if (away.earnings > 0) return true;
  const mode = engineFor(cfg);
  return away.report !== undefined && !!mode?.reportAlone && safe('engine.reportAlone', () => mode.reportAlone!(away.report), false);
}

/** True when the player already owns a non-consumable product. */
export function productOwned(game: GameState, p: IapProduct): boolean {
  return M.productOwned(game, p);
}

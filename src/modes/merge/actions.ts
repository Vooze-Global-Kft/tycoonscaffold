/**
 * The merge mode's store actions (AGENTS.md: every state change goes through an action), one per
 * player action of spec 2.5. Each calls the rules' public interface (src/engine/merge.ts), stores the
 * result in the shared store, plays its fx key (src/services/fx/catalog.merge.ts), hands the events
 * the rules reported to the mode's listeners (src/state/modeEvents.ts), and is null-safe: outside a
 * merge game, when the rules refuse (they return the same object) or throw (a bug: recorded with
 * `crash.record`), it plays `ui_denied` and returns false.
 *
 * What is bought for money and used up (docs/design/market-round2.md 1.5, Decision M59: the six
 * packs of Moonstones, the Moon Pack, the Moon Card) is sold here through the shared store's quote
 * route (`buyQuoted`) with the rules' closures (src/engine/merge/paid.ts): the rules are asked
 * before the store is, a purchase is granted once by its transaction's id, and an action answers
 * with what ITS OWN purchase gave. The six products kept for good stay on the store's plain
 * `purchase()`, which the screens call themselves.
 *
 * Screens call `mergeActions.<name>(...)`; they never call the rules to change state.
 * Owned by the rules lead (it knows which result plays which key; the sound package may move keys).
 */
import * as R from '../../engine/merge';
import { grantCash } from '../../engine/economy';
import type { GameState } from '../../engine/types';
import { ads } from '../../services/ads';
import { analytics, crash } from '../../services/firebase';
import { fx } from '../../services/fx';
import type { MergeFxName } from '../../services/fx/catalog.merge';
import { modeEvents } from '../../state/modeEvents';
import { useGame, type QuotedOutcome } from '../../state/store';

/** The current merge config and game, or null outside a merge game. */
export function mergeNow(): { cfg: R.MergeConfig; g: R.MergeGame } | null {
  const { cfg, game } = useGame.getState();
  const g = game as R.MergeGame;
  return R.isMerge(cfg) && g.merge ? { cfg, g } : null;
}

/** One transition: rules call, store, sound, events. `key` may depend on the result; `step` picks the ladder file. */
function act(where: string, fn: (cfg: R.MergeConfig, g: R.MergeGame, events: R.MergeEvent[]) => R.MergeGame, key: MergeFxName | ((before: R.MergeGame, after: R.MergeGame, events: readonly R.MergeEvent[]) => MergeFxName | null) | null): boolean {
  const now = mergeNow();
  if (!now) {
    fx.play('ui_denied');
    return false;
  }
  const events: R.MergeEvent[] = [];
  let next: R.MergeGame;
  try {
    next = fn(now.cfg, now.g, events);
  } catch (e) {
    crash.record(e, `merge.${where}`);
    next = now.g;
  }
  if (next === now.g) {
    fx.play('ui_denied');
    return false;
  }
  useGame.setState({ game: next as GameState });
  const k = typeof key === 'function' ? key(now.g, next, events) : key;
  if (k) fx.play(k);
  if (events.length) modeEvents.emit(events);
  return true;
}

/** The fx key of a drop's result (spec 6.2); a merge plays the ladder file of the tier made. */
function playDrop(result: R.DropResult): void {
  switch (result.kind) {
    case 'merge':
      fx.play('merge', { step: result.made.k - 1 });
      if (result.lucky || result.spark) fx.play('lucky');
      if (result.discovered.length) fx.play('discovery');
      break;
    case 'move':
      fx.play('move');
      break;
    case 'swap':
      fx.play('swap');
      break;
    case 'lineFill':
      fx.play(result.paid === null ? 'line_fill' : 'ticket_filled');
      break;
    case 'festivalFill':
      fx.play(result.done ? 'festival_done' : 'festival_line');
      break;
    case 'basket':
      fx.play('basket_sell');
      break;
    case 'ticketShake':
    case 'return':
      fx.play('return');
      break;
    default: {
      const unplaced: never = result;
      void unplaced;
    }
  }
}

/**
 * Decision M49: away coins waiting to be collected are paid into the purse before a season closes,
 * so they reset with it (the base amount, rounded as the away sheet prints it; the +50 % ad is not
 * offered for coins about to reset). Only when the close will happen (the Festival is filled).
 */
function payPendingAway(cfg: R.MergeConfig, g: R.MergeGame): void {
  const { offline } = useGame.getState();
  if (!offline || !(offline.earnings > 0)) return;
  let ok = false;
  try {
    ok = R.canCloseSeason(cfg, g);
  } catch (e) {
    crash.record(e, 'merge.canCloseSeason');
  }
  if (!ok) return;
  useGame.setState({ game: grantCash(g as GameState, R.roundCoins(cfg, offline.earnings)), offline: null });
}

/** A rewarded ad is open (double taps). */
let adOpen = false;

/**
 * The fx key of an ad's reward (a video's or one taken for Moonstones): only what no event of the
 * reward already sounds (src/modes/merge/fx.ts: drop, paradeArrive).
 */
function adRewardKey(kind: R.MergeAdKind, ev: readonly R.MergeEvent[]): MergeFxName | null {
  switch (kind) {
    case 'fillLine':
      return 'line_fill';
    case 'gearRush':
      return ev.some((e) => e.type === 'drop') ? null : 'upgrade';
    case 'callDragon':
      return ev.some((e) => e.type === 'paradeArrive') ? null : 'parade_arrive';
    default:
      // Free Moonstones, and the bag's coins once more: the pouch sound.
      return 'coins';
  }
}

/** Moonstones are the player's for good: the game saves at once after every action that moves them (as after a gift box, 5.5). */
function saved(ok: boolean): boolean {
  if (ok) useGame.getState().save();
  return ok;
}

/** The Moonstones held now (0 outside a merge game). */
const stonesNow = (): number => {
  const now = mergeNow();
  return now ? R.stonesOf(now.g) : 0;
};

/** The Moonstones spent so far by the mode's own ledger (a positive number; 0 outside a merge game). */
const stonesSpent = (): number => {
  const now = mergeNow();
  return now ? -(now.g.merge.mstats.stones?.spend ?? 0) : 0;
};

/**
 * One action that spends Moonstones: the rules call, then (when it went through) the save and one
 * analytics event, `stones_spend` { what, item, stones }, so the share of Moonstones that goes to
 * pouches, Lucky Sparks and ad rewards can be read after launch (docs/design/market-monetization.md 5).
 */
function spend(what: 'pouch' | 'sparks' | 'ad_reward', item: string | number, run: () => boolean): boolean {
  // Read from the ledger, not from the holding: a reward that lit a lantern also gave Moonstones in the same step.
  const before = stonesSpent();
  const ok = saved(run());
  if (ok) analytics.log('stones_spend', { what, item, stones: stonesSpent() - before });
  return ok;
}

// ----------------------------------------------------------------------------- what is bought by quote (docs/design/market-round2.md 1.5)

/**
 * What a Buy of a pack, the Moon Pack or the Moon Card came to (market-round2.md 1.5, 5.5).
 * `outcome` is the shared store's word for it (src/state/store.ts `QuotedOutcome`):
 * - `granted`: paid and given. `gave` is what THIS purchase gave, frozen at its grant (the rules'
 *   `PaidGave`): the screen animates and names it; null only when the ledger holds no entry of this
 *   Buy's quote, and the screen then says no more than that the purchase arrived. `txId` is that
 *   entry's transaction id (null with `gave` null, and for every other outcome): a screen that had
 *   gone when the Buy answered shows nothing and hands it to `tellPaidLater`, so the purchase's
 *   receipt tells it (5.6).
 * - `refused`: no sheet was shown. When the rules refused, `refusal` says why (their
 *   `paidRefusal`), and nothing was asked of the store. `refusal` null: a Buy is already running,
 *   or the player started the next card while the store was being asked for a Moon Card; nothing
 *   is to be said. `ui_denied` has sounded either way.
 * - `pending`, `unconfirmed`, `failed`: the shared store has queued its own notice.
 * - `cancelled`: the player left the store's sheet; nothing is said.
 * - `unsaved`: the game could not be saved, so no sheet was shown and nothing was charged; the
 *   store says nothing, the screen does.
 */
export interface BuyResult {
  outcome: QuotedOutcome;
  gave: R.PaidGave | null;
  refusal: R.PaidRefusal | null;
  /** The transaction id of the purchase this Buy was granted (its ledger entry's); null for every outcome but `granted`. */
  txId: string | null;
}

/** One reading of the rules that must not throw into an action: a bug is recorded and the fallback stands. */
function asked<T>(where: string, read: () => T, fallback: T): T {
  try {
    return read();
  } catch (e) {
    crash.record(e, `merge.${where}`);
    return fallback;
  }
}

/** Why the rules would make no quote for `productId` now, or null. Rules that cannot be asked sell nothing: never a sheet they did not allow. */
const whyNot = (cfg: R.MergeConfig, g: R.MergeGame, productId: string): R.PaidRefusal | null =>
  asked<R.PaidRefusal | null>('paidRefusal', () => R.paidRefusal(cfg, g, productId, Date.now()), 'notOnSale');

/**
 * The analytics event of one granted purchase, read from its ledger entry's frozen figures (1.5):
 * `stones_earn` { from: 'pack' | 'moonPack', stones } for Moonstones that were bought, and
 * `moon_card` { card, at_once, banked, stones, sparks } for a Moon Card (`card`: the card it went
 * to, or the card it was bought on when it is kept for a next one; `at_once`: the card had been
 * left, so its whole Moon side was paid at the grant; `stones`, `sparks`: what entered the purse at
 * once with that purchase, the entry's `gave.stones` and `gave.sparks`: that Moon side when
 * `at_once`, else 0, so the sum never has to be known from the content of the day). The Loyalty
 * Card's Moonstones are read from `card_claim` and `moon_card`, never from `stones_earn`. `late`:
 * the purchase is logged by its receipt, when that is closed: it arrived after its Buy had ended
 * (an approval, a start after the app was closed at the sheet), or its Buy could not record it
 * (the save after its grant did not reach the disk).
 *
 * A purchase is logged ONCE: by its own Buy when the save that holds its grant is on disk, else by
 * its receipt (the ledger entry's `late`; `markPaidSeen` below logs only such an entry). The disk
 * decides because a grant that is not on disk is undone when the app is closed: the next start
 * grants the transaction again from the store's list, as a later arrival that its receipt logs.
 */
function logPaid(entry: R.PaidEntry, late: boolean): void {
  const when = late ? { late: true } : {};
  const { gave, what } = entry;
  if (what.kind === 'moonCard') {
    analytics.log('moon_card', { card: gave.card ?? what.card, at_once: gave.stones > 0 || gave.sparks > 0, banked: gave.banked, stones: gave.stones, sparks: gave.sparks, ...when });
  } else {
    analytics.log('stones_earn', { from: what.kind, stones: gave.stones, ...when });
  }
}

/** `card_claim` { card, free, moon, stones, sparks } for each Claim among an action's events (the event's own figures; "Next card" claims what is left first). */
function logClaims(card: number, events: readonly R.MergeEvent[]): void {
  for (const e of events) if (e.type === 'cardClaimed') analytics.log('card_claim', { card, free: e.free, moon: e.moon, stones: e.stones, sparks: e.sparks });
}

/** A Buy that shows no sheet: the denied sound, and the rules' reason logged when there is one. */
function refuseBuy(productId: string | null, refusal: R.PaidRefusal | null): BuyResult {
  fx.play('ui_denied');
  if (productId !== null && refusal !== null) analytics.log('paid_refused', { product: productId, reason: refusal });
  return { outcome: 'refused', gave: null, refusal, txId: null };
}

/** One change of the marks of `merge.paid` that sounds nothing and hands no events over: true when the rules changed the game. */
function markPaid(where: string, fn: (cfg: R.MergeConfig, g: R.MergeGame) => R.MergeGame): boolean {
  const now = mergeNow();
  if (!now) return false;
  const next = asked(where, () => fn(now.cfg, now.g), now.g);
  if (next === now.g) return false;
  useGame.setState({ game: next as GameState });
  return true;
}

/**
 * A Buy is running, from its press to the store's answer. One at a time, whatever the product: a
 * phone shows one store sheet, and a second purchase started under it comes back as a store error
 * that does not prove nothing was charged, which would leave that product waiting for a day.
 */
let buyRunning = false;

/**
 * One Buy of a consumable (1.5): `what` says which thing the button sells, `packId` which pack.
 * 1. The rules are asked FIRST (`paidRefusal`): a Buy they refuse reads no listing of the store and
 *    shows no sheet; the action answers at once with the reason and logs `paid_refused`.
 * 2. The shared `buyQuoted` with the rules' closures of this Buy (`paidClosures`): the quote is
 *    saved before the store's sheet, the transaction is granted once by its id (the mode's
 *    `grantProduct`), and the store sounds the purchase and says what went wrong.
 * 3. After `granted` the action reads what was given from the ledger entry of ITS OWN quote (the
 *    closure kept the quote's id), never from the ledger's end: the store hands over the held
 *    arrivals of the same product before this resumes, so the last entry can be another
 *    purchase's. A grant has no events: the screen animates from `gave`.
 * 4. Then it saves and WAITS for that save, and logs the purchase only when it is on disk. When it
 *    is not (a full disk), nothing is logged now: the entry is handed to its receipt
 *    (`markPaidUntold`, late), which tells the purchase again and logs it once when it is closed;
 *    and should the app be closed before any save lands, the next start grants the transaction
 *    again from the store's list as a later arrival, which its receipt logs once all the same. The
 *    Buy answers `granted` with what it gave either way: the purse holds it.
 */
async function buyByQuote(what: 'pack' | 'moonPack' | 'moonCard', packId?: string): Promise<BuyResult> {
  const now = mergeNow();
  if (!now) return refuseBuy(null, null);
  const named = now.cfg.merge.products;
  const productId = what === 'pack' ? (packId ?? '') : what === 'moonPack' ? named.moonPack : named.moonCard;
  const product = now.cfg.monetization.iap.products.find((p) => p.id === productId);
  // A pack's button sells packs only: any other id (another thing's, one kept for good, an unknown one) is not for sale here.
  const isThat = asked('quotedKind', () => R.quotedKind(now.cfg, productId) === what, false);
  const refusal = isThat && product ? whyNot(now.cfg, now.g, productId) : 'notOnSale';
  if (refusal !== null || !product) return refuseBuy(productId, refusal);
  if (buyRunning) return refuseBuy(productId, null);
  buyRunning = true;
  try {
    const mine = R.paidClosures(productId);
    // The Moon Card is bought for the card its sentence described (3.2). The store's list is read between the
    // press and the quote (up to 8 s, with the game running): if the player has started the next card by then,
    // no quote is made and no sheet is shown, and the button's sentence is the new card's from then on.
    const pressedOn = now.g.merge.card?.n;
    const quote: R.PaidClosures['quote'] =
      what === 'moonCard' ? (cfg, game, at, known, askedMs) => ((game as Partial<R.MergeGame>).merge?.card?.n === pressedOn ? mine.quote(cfg, game, at, known, askedMs) : game) : mine.quote;
    const outcome = await useGame.getState().buyQuoted(product, quote, mine.settle);
    const after = mergeNow();
    if (outcome === 'refused') {
      // The store refused (it has sounded `ui_denied`): a purchase of this product is already running, or no
      // quote was made after all, because the game changed while the store's list was being read.
      const why = after ? whyNot(after.cfg, after.g, productId) : null;
      if (why !== null) analytics.log('paid_refused', { product: productId, reason: why });
      return { outcome, gave: null, refusal: why, txId: null };
    }
    if (outcome !== 'granted') return { outcome, gave: null, refusal: null, txId: null };
    const entry = after ? asked('paidEntry', () => R.paidEntry(after.g, mine.quoteId()), null) : null;
    // The store wrote the grant before it answered, but does not say whether that write reached the disk. This save does,
    // and it holds what the store handed over since (held arrivals) too.
    const onDisk = await useGame.getState().save();
    if (entry && onDisk) logPaid(entry, false);
    else if (entry) {
      // Not on disk: nothing is logged for a grant that a kill would undo. The receipt tells this purchase again and logs
      // it once when it is closed (and the next start's, should no save ever land). One more save, not waited for.
      markPaid('markPaidUntold', (cfg, g) => R.markPaidUntold(cfg, g, entry.txId, true));
      void useGame.getState().save();
    }
    return { outcome, gave: entry ? entry.gave : null, refusal: null, txId: entry ? entry.txId : null };
  } catch (e) {
    // The store's own call failed (a bug: the purchase service answers every sheet). The quote, if one was made, stays and is
    // matched when its transaction arrives (open for the rest of this run; the next start reads it as a sheet that was left).
    crash.record(e, 'merge.buyQuoted');
    return { outcome: 'unconfirmed', gave: null, refusal: null, txId: null };
  } finally {
    buyRunning = false;
  }
}

export const mergeActions = {
  /**
   * A drag or a tap-tap ends: the good of `fromCell` dropped on the target the hit test found
   * (`target`: a TargetCode, types.ts). Returns what happened (the screens shake a ticket, outline,
   * fly a lantern), or null when refused by the store (no merge game, the rules threw).
   */
  dropAt: (fromCell: number, target: R.TargetCode): R.DropResult | null => {
    const now = mergeNow();
    if (!now) return null;
    const events: R.MergeEvent[] = [];
    let out: R.DropOutcome;
    try {
      out = R.dropAt(now.cfg, now.g, fromCell, R.decodeTarget(target), events);
    } catch (e) {
      crash.record(e, 'merge.dropAt');
      fx.play('ui_denied');
      return null;
    }
    if (out.game !== now.g) useGame.setState({ game: out.game as GameState });
    playDrop(out.result);
    if (events.length) modeEvents.emit(events);
    return out.result;
  },
  openStall: (c: number) => act('openStall', (cfg, g, ev) => R.openStall(cfg, g, c, ev), 'stall_open'),
  levelGear: (c: number) => act('levelGear', (cfg, g, ev) => R.levelGear(cfg, g, c, ev), 'upgrade'),
  levelStall: (c: number) => act('levelStall', (cfg, g, ev) => R.levelStall(cfg, g, c, ev), 'upgrade'),
  hireMinder: (c: number) => act('hireMinder', (cfg, g, ev) => R.hireMinder(cfg, g, c, ev), 'minder_hire'),
  levelMinder: (c: number) => act('levelMinder', (cfg, g, ev) => R.levelMinder(cfg, g, c, ev), 'upgrade'),
  openShutter: (group: number) => act('openShutter', (cfg, g, ev) => R.openShutter(cfg, g, group, ev), 'shutter_open'),
  // No key of its own: "Not tonight" is pressed in the ticket sheet, which closes with its own ui_close (one sound, not two).
  notTonight: (counter: number) => act('notTonight', (cfg, g, ev) => R.notTonight(cfg, g, counter, ev), null),
  undoBasket: () => act('undoBasket', (cfg, g, ev) => R.undoBasket(cfg, g, ev), 'undo'),
  /** Opens the oldest gift box; the game saves at once after it (5.5, as the shared openChestNow). */
  openGiftBox: (): boolean => {
    const ok = act('openGiftBox', (cfg, g, ev) => R.openGiftBox(cfg, g, ev), 'giftbox_open');
    if (ok) useGame.getState().save();
    return ok;
  },
  /**
   * Closes the season (2.11) through the shared prestige (the engine mode's `prestige`); refused
   * until the Festival is filled. The store's gate is the engine mode's `canPrestige` (a merge game
   * earns no prestige points), so the close reaches the rules (src/modes/merge/wiring.test.ts).
   * Decision M49: an away report still waiting (the "Close the season?" sheet was open when the app
   * came back) is paid first, without the ad, so its coins reset with the purse instead of opening
   * the next season's stalls.
   */
  closeSeason: (): boolean => {
    const before = mergeNow();
    if (!before) return false;
    payPendingAway(before.cfg, before.g);
    useGame.getState().prestige();
    const after = mergeNow();
    return !!after && after.g.merge.season > before.g.merge.season;
  },
  /**
   * A rewarded ad (5.7): "Fill one line" on `counter`'s ticket, "Gear rush", "Call the dragon"
   * (M14), "free Moonstones" (`stones`) or "the bag's coins once more" (`giftDouble`). With Quiet
   * Evening (kind skipAds, M13) or the Night Owl Bundle the shared ads service returns at once with
   * no video (`ads.skipRewarded`, set by the shared store from the entitlement); nothing here checks it.
   */
  watchAd: async (kind: R.MergeAdKind, counter?: number): Promise<boolean> => {
    if (adOpen) return false;
    const now = mergeNow();
    let can = false;
    try {
      can = !!now && R.canWatchAd(now.cfg, now.g, kind, counter);
    } catch (e) {
      crash.record(e, 'merge.canWatchAd');
    }
    if (!can) {
      fx.play('ui_denied');
      return false;
    }
    adOpen = true;
    try {
      if (!(await ads.showRewarded(`merge_${kind}`))) return false;
      // The ad took a while: granted against the latest state (the rules check the cooldown again).
      // The events' own sounds play once (src/modes/merge/fx.ts: drop, paradeArrive); the key covers only what no event sounds.
      const before = stonesNow();
      const ok = act('grantAd', (cfg, g, ev) => R.grantAd(cfg, g, kind, counter, ev), (_b, _a, ev) => adRewardKey(kind, ev));
      if (ok && kind === 'stones') analytics.log('stones_earn', { from: 'ad', stones: stonesNow() - before });
      // Free Moonstones and the bag's coins are saved at once, like every Moonstone and gift-box change.
      return kind === 'stones' || kind === 'giftDouble' ? saved(ok) : ok;
    } finally {
      adOpen = false;
    }
  },
  /**
   * docs/design/market-monetization.md: Moonstones (the shared `gems`) and what they buy. Each is
   * one rules call; refused (no Moonstones, nothing to buy) plays `ui_denied` and returns false.
   */
  /** A coin pouch for Moonstones: its coins join the purse (the card showed `R.pouchCoins`, the same figure). */
  buyPouch: (index: number): boolean => spend('pouch', index, () => act('buyPouch', (cfg, g, ev) => R.buyPouch(cfg, g, index, ev), 'coins')),
  /** Lucky Sparks for Moonstones. */
  buySparks: (index: number): boolean => spend('sparks', index, () => act('buySparks', (cfg, g, ev) => R.buySparks(cfg, g, index, ev), 'upgrade')),
  /** An ad's reward at once for Moonstones: no video, the ad's cooldown untouched ("Fill one line" on `counter`'s ticket). */
  takeAdWithStones: (kind: R.MergeAdKind, counter?: number): boolean =>
    spend('ad_reward', kind, () => act('takeAdWithStones', (cfg, g, ev) => R.takeAdWithStones(cfg, g, kind, counter, ev), (_b, _a, ev) => adRewardKey(kind, ev))),
  /**
   * Claims the daily gift; `withAd`: a rewarded ad first, then twice the row (with the ad skip owned
   * the shared ads service returns at once). A video that did not finish claims nothing: the plain
   * claim is still there. The day is the device's wall clock in UTC (`Date.now()`), read here, never
   * in the rules.
   */
  claimDaily: async (withAd: boolean): Promise<boolean> => {
    const before = mergeNow();
    let ready = false;
    try {
      ready = !!before && R.dailyGift(before.cfg, before.g, Date.now()).ready;
    } catch (e) {
      crash.record(e, 'merge.dailyGift');
    }
    if (!ready) {
      fx.play('ui_denied');
      return false;
    }
    if (withAd) {
      if (adOpen) return false;
      adOpen = true;
      try {
        if (!(await ads.showRewarded('merge_daily'))) return false;
      } finally {
        adOpen = false;
      }
    }
    const held = stonesNow();
    const ok = saved(act('claimDaily', (cfg, g, ev) => R.claimDaily(cfg, g, Date.now(), withAd, ev), 'coins'));
    if (ok) analytics.log('stones_earn', { from: 'daily', stones: stonesNow() - held, doubled: withAd });
    return ok;
  },
  /**
   * docs/design/market-round2.md 1.5: what is bought for money and used up. Each Buy goes through
   * the store's quote route (`buyByQuote` above) and resolves to a `BuyResult`; it never rejects.
   */
  /** A pack of Moonstones (an id of `merge.products.packs`): the Moonstones its product lists, given once by the transaction's id. */
  buyPack: (productId: string): Promise<BuyResult> => buyByQuote('pack', productId),
  /** The Moon Pack: everything in it at the price shown, never less than its button showed; the next one starts empty (4.1). */
  buyMoonPack: (): Promise<BuyResult> => buyByQuote('moonPack'),
  /**
   * The Moon Card for the card the player is on (3.2). After `granted`, `gave.readyStones` and
   * `gave.readySparks` say what it made ready: when either is above 0 the screen calls `claimCard`
   * at once and shows that claim (5.3); with nothing ready it calls nothing (a Claim that gives
   * nothing is refused, with the denied sound).
   */
  buyMoonCard: (): Promise<BuyResult> => buyByQuote('moonCard'),
  /**
   * The player closed the receipt of a purchase (5.6): its ledger entry is marked seen and the game
   * saved at once, so the receipt never comes back. A purchase its receipt must log (the entry's
   * `late`: it arrived after its Buy had ended, whose grant ran in the shared store, which logs
   * nothing; or its Buy could not record it) is logged here, once, with `late: true`. The receipt of
   * a purchase its own Buy logged (`tellPaidLater`) logs nothing more. False, with `ui_denied`, for
   * an id the ledger has not or a receipt already closed.
   */
  markPaidSeen: (txId: string): boolean => {
    const entry = mergeNow()?.g.merge.paid?.ledger.find((e) => e.txId === txId && !e.seen) ?? null;
    const ok = saved(act('markPaidSeen', (cfg, g) => R.markPaidSeen(cfg, g, txId), null));
    if (ok && entry?.late) logPaid(entry, true);
    return ok;
  },
  /**
   * A Buy was granted after the screen that pressed it had gone (5.6): nobody showed that purchase,
   * so its receipt tells it at the next calm moment. `txId` is the Buy's own (`BuyResult.txId`). The
   * entry becomes untold (the rules' `markPaidUntold`; the Buy has logged the purchase, so closing
   * the receipt logs nothing more) and the game is saved at once. It sounds nothing. True when the
   * receipt will tell the purchase (also when it was untold already). False, with nothing changed,
   * for an id the ledger has not (null included), and for a purchase whose receipt was already
   * closed and has logged it (seen and `late`): that one has been told, and a second receipt would
   * log it a second time.
   */
  tellPaidLater: (txId: string | null): boolean => {
    const entry = txId ? (mergeNow()?.g.merge.paid?.ledger.find((e) => e.txId === txId) ?? null) : null;
    if (!txId || !entry || (entry.seen && entry.late)) return false;
    if (markPaid('markPaidUntold', (cfg, g) => R.markPaidUntold(cfg, g, txId, false))) useGame.getState().save();
    return !!mergeNow()?.g.merge.paid?.ledger.some((e) => e.txId === txId && !e.seen);
  },
  /** The player closed the one line "a purchase that was waiting has not arrived" of a product (5.6). Its quotes stay and are matched all the same. False, with `ui_denied`, when no line was showing. */
  markLapsedTold: (productId: string): boolean => saved(act('markLapsedTold', (cfg, g) => R.markLapsedTold(cfg, g, productId), null)),
  /**
   * The Loyalty Card's Claim (3.1): every reward reached and not yet claimed, on the sides the
   * player holds. The rules' events (`cardClaimed`, then one `stones` for each side that gave
   * Moonstones) reach the screens like every action's; the game is saved at once. False, with
   * `ui_denied`, when there is nothing to claim.
   */
  claimCard: (): boolean => {
    const card = mergeNow()?.g.merge.card?.n ?? 1;
    let events: readonly R.MergeEvent[] = [];
    const ok = saved(act('claimCard', (cfg, g, ev) => ((events = ev), R.claimCard(cfg, g, ev)), 'stones'));
    if (ok) logClaims(card, events);
    return ok;
  },
  /**
   * "Next card" (3.1): claims what is left to claim, then starts the next card (`cardNext`). It
   * cannot be undone, so the screen arms its button first (5.3); the action itself takes one call.
   * No sound beyond the press. False, with `ui_denied`, while the card is not full.
   */
  nextCard: (): boolean => {
    const left = mergeNow()?.g.merge.card;
    let events: readonly R.MergeEvent[] = [];
    const ok = saved(act('nextCard', (cfg, g, ev) => ((events = ev), R.nextCard(cfg, g, ev)), null));
    if (ok && left) {
      logClaims(left.n, events);
      analytics.log('card_next', { card: left.n, moon: left.moon });
    }
    return ok;
  },
  /** The starter offer was shown by itself once: it lives in the shop from now on. Silent; false when it was marked already. */
  markWelcomeShown: (): boolean => {
    const now = mergeNow();
    if (!now) return false;
    let next = now.g;
    try {
      next = R.markWelcomeShown(now.cfg, now.g);
    } catch (e) {
      crash.record(e, 'merge.markWelcomeShown');
    }
    if (next === now.g) return false;
    useGame.setState({ game: next as GameState });
    // Saved at once: an app closed right after the offer must not show it again.
    useGame.getState().save();
    analytics.log('welcome_offer_shown', { tickets: next.merge.feats.tickets });
    return true;
  },
  /** Collect the away report (+50 % with the ad, Decision M8): the shared offline collect. */
  collectAway: async (withAd: boolean): Promise<void> => {
    await useGame.getState().collectOffline(withAd);
  },
};

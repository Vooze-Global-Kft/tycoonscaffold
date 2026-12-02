/**
 * The merge mode's store actions (AGENTS.md: every state change goes through an action), one per
 * player action of spec 2.5. Each calls the rules' public interface (src/engine/merge.ts), stores the
 * result in the shared store, plays its fx key (src/services/fx/catalog.merge.ts), hands the events
 * the rules reported to the mode's listeners (src/state/modeEvents.ts), and is null-safe: outside a
 * merge game, when the rules refuse (they return the same object) or throw (a bug: recorded with
 * `crash.record`), it plays `ui_denied` and returns false.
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
import { useGame } from '../../state/store';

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

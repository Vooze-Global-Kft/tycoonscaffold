/**
 * The sheets' switches in the web preview (web only: Metro takes ./dev.ts, which does nothing, for
 * iOS and Android), applied once the preset is in the store (`devParamsApplied`):
 *   &sheet=stall:<c>|shutter:<group>|ticket:<counter>|gift|welcome|settings|purchases   open that sheet
 *   &sheet=shop[:offers|stones|boosts|forGood]   open the Shop (a full screen), at that tab
 *   &gifts=<n>        put n gift boxes in the bag, as the rules would earn them now (giftBoxAt)
 *   &lines=<c>-<k>,<c>-<k>,...   give counter 0's ticket these unfilled lines (to look at a long ticket, M34's note, the ad)
 *   &fs=1.3           size the bars' and sheets' text as at that system font scale (hud/fontScale.web.ts)
 *   &offer=0          the starter offer does not come up by itself (it is marked as shown; a preset past ticket 12 shows it otherwise)
 *
 * The second round of what the game sells (docs/design/market-round2.md 5.10). Every state below is
 * one the rules themselves make: the card and the Moon Pack are read by the rules' own readers of a
 * save (`readCard`, `readMoonPack`: counters held to the rewards reached, the Moon side's counter 0
 * without the Moon Card, contents held to the cap), purchases are made with the rules' own quote,
 * settle, grant and listing functions (`quotePaid`, `settlePaid`, `grantPaid`, `afterListingPaid`),
 * so a receipt's figures and the purse are exactly what that purchase would have given. A switch
 * that shows the card or the Moon Pack also sees to it that it has started (at least
 * `shop.startAfterTickets` filled tickets), as the 30th ticket would.
 *   &marks=<n>        the current Loyalty Card's marks (it starts the card)
 *   &card=<n>         the card's number
 *   &claimed=<n>      rewards already claimed: both counters, the Moon side's only with &moon=1
 *   &moon=1           this card has its Moon Card (&moon=0: it has none)
 *   &banked=<n>       Moon Cards kept for a next card (it implies &moon=1: one is kept only beside one in use)
 *   &moonpack=<n>     what the Moon Pack holds, 0 to its cap (it starts it; under what the first one
 *                     starts with, it is a later one: one was bought before)
 *   &paid=<what>[,<what>...]   purchases by quote, in this order:
 *       waiting[:<product>]    a purchase made now that waits for the store's answer (default: the Moon Pack)
 *       standing[:<product>]   one that waits since 30 hours and more: its button works again, and a quiet
 *                              line says that buying again is a second purchase (default: the Moon Pack);
 *                              three of one product: the rules refuse a fourth Buy, and a press says why
 *       old[:<product>]        one that waited four days and "has not arrived" (default: the Moon Pack)
 *       earlier[:standing]     a Moon Card bought on this card whose answer is still out, and the card
 *                              then left with "Next card" (it is filled first where it is not full): on
 *                              the card that began, the Moon Card's block says that the purchase that
 *                              waits is an earlier card's (`earlier:standing`: it waits since 30 hours,
 *                              so the new card's button works again, with the quiet line)
 *       late[:pack|moonPack|moonCard|moonCardLeft|moonCardKept]
 *                              one that arrived after its sheet: an unseen receipt (default `pack`, the
 *                              largest pack; `moonCardLeft`: the card was full and left before it arrived;
 *                              `moonCardKept`: a second payment for one card)
 *       done[:pack|moonPack|moonCard|<product>]   one answered at once, days ago (it only fills the list)
 *     <product> is a product id, or `moonPack`, `moonCard`, `pack` (the largest pack). A Buy the rules
 *     would refuse is made possible first where the switch can (a Moon Pack below its minimum is
 *     filled to it; a card that is not full is filled for `moonCardLeft`), else it is skipped with a
 *     line in the console.
 *   &currency=<CODE>[:<factor>]   the simulated store's prices in that currency (the listed numbers
 *                     times the factor: &currency=EUR, &currency=JPY:150); &currency=none: a store that
 *                     has given no price yet (no percentage, no money line, no purchase)
 *   &buy=pending|unconfirmed|failed|unavailable|cancelled|slow|unreachable|unsaved
 *                     how the simulated store answers a purchase pressed in the preview (it grants at
 *                     once otherwise): `slow` reads its list for 4 s first ("Asking the store..."),
 *                     `unreachable` never answers that read (8 s, then "Store not reachable"),
 *                     `unsaved`: the phone cannot write the save, so no sheet opens ("Could not save...")
 *   &say=<text>       a sentence in a notice plate, as a screen says one (&say=unsaved: "Could not save...")
 *   &support=1        the game has a support address (`store.supportUrl`; the shipped file has none yet):
 *                     Settings shows "Help with a purchase"
 * Owned by the bars package (BARS, 7a); the second round's switches by the Shop's.
 */
import { Platform } from 'react-native';
import { devOncePerPageLoad, devParamsApplied } from '../../../dev/devtools';
import * as R from '../../../engine/merge';
import type { GameState } from '../../../engine/types';
import { iap, type PurchaseResult } from '../../../services/iap';
import { useGame } from '../../../state/store';
import { say } from '../overlays/say';
import { S } from '../strings';
import { useMergeUi, type MergeSheet } from '../uiState';

function params(): URLSearchParams | null {
  if (Platform.OS !== 'web' || typeof location === 'undefined') return null;
  return new URLSearchParams(location.search);
}

export function applySheetDevParams(): void {
  if (!params() || !devOncePerPageLoad('merge-sheets')) return;
  void devParamsApplied().then(() => setTimeout(applyNow, 300));
}

const HOUR_MS = 3_600_000;

/** The merge config and game in the store, or null outside a merge game. */
function current(): { cfg: R.MergeConfig; g: R.MergeGame } | null {
  const { cfg, game } = useGame.getState();
  const g = game as R.MergeGame;
  return R.isMerge(cfg) && g.merge ? { cfg, g } : null;
}

const put = (g: R.MergeGame) => useGame.setState({ game: g as GameState });

/** A whole number from the address, or null when the switch is not given. */
function num(q: URLSearchParams, key: string): number | null {
  const raw = q.get(key);
  const v = raw === null || raw === '' ? NaN : Number(raw);
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/** The game with at least the filled tickets from which the card and the Moon Pack show (the 30th ticket's doing). */
function started(cfg: R.MergeConfig, g: R.MergeGame): R.MergeGame {
  const need = cfg.merge.shop.startAfterTickets;
  return g.merge.feats.tickets >= need ? g : { ...g, merge: { ...g.merge, feats: { ...g.merge.feats, tickets: need } } };
}

/** &marks, &card, &claimed, &moon, &banked: the card as the rules' reader of a save reads these values. */
function applyCard(q: URLSearchParams): void {
  const now = current();
  const marks = num(q, 'marks');
  const n = num(q, 'card');
  const claimed = num(q, 'claimed');
  const banked = num(q, 'banked');
  const moon = q.get('moon');
  if (!now || (marks === null && n === null && claimed === null && banked === null && moon === null)) return;
  const { cfg, g } = now;
  const cur = g.merge.card;
  const raw = {
    n: n !== null && n >= 1 ? n : cur.n,
    marks: marks ?? cur.marks,
    moon: (banked ?? 0) > 0 || (moon === null ? cur.moon : moon === '1'),
    banked: banked ?? cur.banked,
    claimedFree: claimed ?? cur.claimedFree,
    claimedMoon: claimed ?? cur.claimedMoon,
  };
  put(started(cfg, { ...g, merge: { ...g.merge, card: R.readCard(cfg, raw, g.merge.paid) } }));
}

/** The game with `stones` in its Moon Pack, as the rules' reader of a save reads it. */
function withMoonPack(cfg: R.MergeConfig, g: R.MergeGame, stones: number): R.MergeGame {
  const cur = g.merge.moonPack;
  // Under what the first one starts with, it can only be a later one.
  const bought = stones < cfg.merge.shop.moonPack.start ? Math.max(1, cur.bought) : cur.bought;
  return started(cfg, { ...g, merge: { ...g.merge, moonPack: R.readMoonPack(cfg, { stones, bought }) } });
}

function applyMoonPack(q: URLSearchParams): void {
  const now = current();
  const stones = num(q, 'moonpack');
  if (now && stones !== null) put(withMoonPack(now.cfg, now.g, stones));
}

// ----------------------------------------------------------------------------- purchases by quote

let txSeq = 0;
const skip = (what: string, why: string) => console.warn(`[dev] &paid=${what} skipped: ${why}`);

/** A product named in the address: an id, or `moonPack`, `moonCard`, `pack` (the largest pack). */
function productOf(cfg: R.MergeConfig, name: string | undefined, fallback: string): string {
  const p = cfg.merge.products;
  if (!name) return fallback;
  if (name === 'moonPack') return p.moonPack;
  if (name === 'moonCard' || name === 'moonCardLeft' || name === 'moonCardKept') return p.moonCard;
  if (name === 'pack') return p.packs[p.packs.length - 1] ?? fallback;
  return name;
}

/** The game in which the rules would quote `product` at `at`, or null: a Moon Pack below its minimum is filled to it, a card that has not started is started. */
function buyable(cfg: R.MergeConfig, g: R.MergeGame, product: string, at: number): R.MergeGame | null {
  let next = g;
  if (R.paidRefusal(cfg, next, product, at) === 'moonPackBelowMin') next = withMoonPack(cfg, next, Math.max(cfg.merge.shop.moonPack.min, next.merge.moonPack.stones));
  if (R.paidRefusal(cfg, next, product, at) === 'cardOff') next = started(cfg, next);
  return R.paidRefusal(cfg, next, product, at) === null ? next : null;
}

/** A Buy of `product` at `at` whose sheet ended without an answer: the rules' quote, left waiting. */
function unanswered(cfg: R.MergeConfig, g: R.MergeGame, product: string, at: number): R.MergeGame | null {
  const ready = buyable(cfg, g, product, at);
  if (!ready) return null;
  const quoted = R.quotePaid(cfg, ready, product, at, [], at);
  return quoted === ready ? null : R.settlePaid(cfg, quoted, 'pending', { product, atMs: at });
}

/** The store delivers a transaction of `product`, dated `at`, while no sheet is up: the rules grant it to the newest quote that waits or waited for the store and can take it (market-round2.md 1.4, "Grant"). */
function arrive(cfg: R.MergeConfig, g: R.MergeGame, product: string, at: number): { g: R.MergeGame; txId: string } {
  const txId = `dev:${product}:${++txSeq}`;
  return { g: R.grantPaid(cfg, g, { productId: product, txId, purchasedMs: at, own: null }), txId };
}

/** The game with its card full (filled to its last reward where it is not), so that "Next card" can leave it. */
function withFullCard(cfg: R.MergeConfig, g: R.MergeGame): R.MergeGame {
  const tiers = cfg.merge.shop.card.tiers;
  const lastAt = tiers.length ? tiers[tiers.length - 1].at : 0;
  return g.merge.card.marks >= lastAt ? g : started(cfg, { ...g, merge: { ...g.merge, card: R.readCard(cfg, { ...g.merge.card, marks: lastAt }, g.merge.paid) } });
}

/** One item of &paid= applied to the game (`left`: how many items follow it); the same game when the rules would not have it. */
function paidItem(cfg: R.MergeConfig, g: R.MergeGame, item: string, left: number): R.MergeGame {
  const [kind, arg] = item.split(':');
  const now = Date.now();
  const P = cfg.merge.products;
  if (kind === 'waiting') {
    const product = productOf(cfg, arg, P.moonPack);
    return unanswered(cfg, g, product, now) ?? (skip(item, `the rules refuse a Buy of ${product} (${R.paidRefusal(cfg, g, product, now)})`), g);
  }
  if (kind === 'standing') {
    const product = productOf(cfg, arg, P.moonPack);
    // An earlier item longer ago, a day and more apart: three of one product then stand together (the rules refuse a fourth Buy).
    const asked = now - (30 + 25 * left) * HOUR_MS;
    return unanswered(cfg, g, product, asked) ?? (skip(item, `the rules refuse a Buy of ${product} (${R.paidRefusal(cfg, g, product, asked)})`), g);
  }
  if (kind === 'old') {
    const product = productOf(cfg, arg, P.moonPack);
    const asked = now - 96 * HOUR_MS;
    const waited = unanswered(cfg, g, product, asked);
    if (!waited) return skip(item, `the rules refuse a Buy of ${product} (${R.paidRefusal(cfg, g, product, asked)})`), g;
    // A fresh listing with the store's own time, more than 72 hours after the quote was asked: it turns old.
    return R.afterListingPaid(cfg, waited, { txs: [], fresh: true, requestMs: now }, now);
  }
  if (kind === 'earlier') {
    // A Moon Card bought on a full card whose answer is still out, and the card left meanwhile: the purchase is the earlier card's, not the new one's.
    const asked = arg === 'standing' ? now - 30 * HOUR_MS : now;
    const waited = unanswered(cfg, withFullCard(cfg, g), P.moonCard, asked);
    const moved = waited ? R.nextCard(cfg, waited) : null;
    if (!waited || !moved || moved === waited) return skip(item, 'the rules refuse a Moon Card here, or the card cannot be left'), g;
    return moved;
  }
  if (kind === 'done') {
    const product = productOf(cfg, arg, P.packs[P.packs.length - 1] ?? '');
    // Days ago, an earlier item longer ago than a later one (the ledger is in the order of the grants).
    const at = now - (left + 2) * 50 * HOUR_MS;
    const ready = buyable(cfg, g, product, at);
    const quoted = ready ? R.quotePaid(cfg, ready, product, at, [], at) : null;
    if (!ready || !quoted || quoted === ready) return skip(item, `the rules refuse a Buy of ${product}`), g;
    // The sheet's own result: granted at once, and told where it was bought (no receipt).
    return R.grantPaid(cfg, quoted, { productId: product, txId: `dev:${product}:${++txSeq}`, purchasedMs: at + 20_000, own: { atMs: at } });
  }
  if (kind !== 'late') return skip(item, 'not one of waiting, standing, old, earlier, late, done'), g;
  const asked = now - 2 * HOUR_MS;
  const which = arg ?? 'pack';
  const product = productOf(cfg, which, '');
  if (which === 'moonCardKept') {
    // Two payments for one card, both answered late: the first goes onto the card, the second is kept. Only the second's receipt is left unseen.
    const first = unanswered(cfg, g, product, now - 30 * HOUR_MS);
    const second = first ? unanswered(cfg, first, product, asked) : null;
    if (!second) return skip(item, 'the rules refuse a Moon Card here (the card already has one, or is off)'), g;
    const a = arrive(cfg, second, product, now - 29 * HOUR_MS);
    const b = arrive(cfg, a.g, product, asked + 60_000);
    return R.markPaidSeen(cfg, b.g, a.txId);
  }
  if (which === 'moonCardLeft') {
    // Bought on a full card, which was left ("Next card") before the purchase arrived: its whole Moon side is paid at once.
    const waited = unanswered(cfg, withFullCard(cfg, g), product, asked);
    const moved = waited ? R.nextCard(cfg, waited) : null;
    if (!waited || !moved || moved === waited) return skip(item, 'the rules refuse a Moon Card here, or the card cannot be left'), g;
    return arrive(cfg, moved, product, asked + 60_000).g;
  }
  const waited = unanswered(cfg, g, product, asked);
  if (!waited) return skip(item, `the rules refuse a Buy of ${product} (${R.paidRefusal(cfg, g, product, asked)})`), g;
  return arrive(cfg, waited, product, asked + 60_000).g;
}

function applyPaid(q: URLSearchParams): void {
  const items = (q.get('paid') ?? '').split(',').filter(Boolean);
  const now = current();
  if (!now || items.length === 0) return;
  let g = now.g;
  items.forEach((item, i) => {
    try {
      g = paidItem(now.cfg, g, item, items.length - 1 - i);
    } catch (e) {
      skip(item, String(e));
    }
  });
  if (g !== now.g) put(g);
}

// ----------------------------------------------------------------------------- the simulated store

/** &currency=: the simulated store's prices in another currency, or none at all. */
function applyCurrency(q: URLSearchParams): void {
  const [code, by] = (q.get('currency') ?? '').split(':');
  if (!code) return;
  const none = code === 'none';
  const factor = Number(by) > 0 ? Number(by) : 1;
  // The simulated store's own answer: the listed price, as US dollars (services/iap).
  const listed = iap.priceNumber;
  iap.priceNumber = (p) => {
    const v = none ? null : listed(p);
    return v ? { amount: v.amount * factor, currency: code.toUpperCase() } : null;
  };
  iap.priceOrNull = (p) => {
    const v = iap.priceNumber(p);
    if (!v) return null;
    try {
      return new Intl.NumberFormat(undefined, { style: 'currency', currency: v.currency }).format(v.amount);
    } catch {
      return `${v.amount} ${v.currency}`;
    }
  };
  if (none) iap.available = () => false;
  // Prices "arrived": every card that shows one renders again.
  (iap as unknown as { emit(): void }).emit();
}

/** &buy=: how the simulated store answers a purchase pressed in the preview. */
function applyBuy(q: URLSearchParams): void {
  const how = q.get('buy');
  if (!how) return;
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  if (how === 'unsaved') {
    // The page's storage refuses every write from now on: the quote cannot be saved, so the store opens no sheet.
    if (typeof Storage !== 'undefined') {
      Storage.prototype.setItem = () => {
        throw new Error('dev: the save cannot be written');
      };
    }
    return;
  }
  if (how === 'slow' || how === 'unreachable') {
    const listing = iap.listing.bind(iap);
    iap.listing = async () => {
      await wait(how === 'slow' ? 4000 : 3_600_000);
      return listing();
    };
    return;
  }
  const refuse = (failure: 'failed' | 'unavailable' | null): PurchaseResult => {
    iap.lastFailure = failure;
    return { ok: false };
  };
  const answers: Record<string, () => PurchaseResult> = {
    pending: () => ({ ok: false, pending: true }),
    unconfirmed: () => ({ ok: false, unconfirmed: true }),
    failed: () => refuse('failed'),
    unavailable: () => refuse('unavailable'),
    cancelled: () => refuse(null),
  };
  const answer = answers[how];
  if (!answer) return;
  iap.purchase = async () => {
    iap.lastFailure = null;
    await wait(700);
    return answer();
  };
}

function applyNow(): void {
  const q = params();
  if (!q) return;
  const gifts = Number(q.get('gifts') ?? 0);
  if (gifts > 0) {
    const { cfg, game } = useGame.getState();
    const g = game as R.MergeGame;
    if (R.isMerge(cfg) && g.merge) {
      const boxes = Array.from({ length: gifts }, (_, i) => R.giftBoxAt(cfg, g, g.merge.draws.gift + i));
      useGame.setState({ game: { ...g, merge: { ...g.merge, gift: { ...g.merge.gift, boxes: [...g.merge.gift.boxes, ...boxes] }, draws: { ...g.merge.draws, gift: g.merge.draws.gift + gifts } } } as GameState });
    }
  }
  if (q.get('offer') === '0') {
    const { cfg, game } = useGame.getState();
    const g = game as R.MergeGame;
    if (R.isMerge(cfg) && g.merge) useGame.setState({ game: R.markWelcomeShown(cfg, g) as GameState });
  }
  const lines = q.get('lines');
  if (lines) {
    const { cfg, game } = useGame.getState();
    const g = game as R.MergeGame;
    const ct = R.isMerge(cfg) && g.merge ? g.merge.counters[0] : null;
    if (ct?.ticket) {
      const ls = lines.split(',').map((x) => x.split('-').map(Number)).map(([c, k]) => ({ c, k, filled: false }));
      const counters = g.merge.counters.map((x, i) => (i === 0 ? { ...x, ticket: { ...ct.ticket!, lines: ls } } : x));
      useGame.setState({ game: { ...g, merge: { ...g.merge, counters } } as GameState });
    }
  }
  // The second round (5.10): the card and the Moon Pack first, then the purchases made on them, then the simulated store.
  applyCard(q);
  applyMoonPack(q);
  applyPaid(q);
  applyCurrency(q);
  applyBuy(q);
  if (q.get('support') === '1') {
    const { cfg } = useGame.getState();
    if (!cfg.store.supportUrl) useGame.setState({ cfg: { ...cfg, store: { ...cfg.store, supportUrl: 'https://example.com/help' } } });
  }
  const said = q.get('say');
  if (said) say(said === 'unsaved' ? S.paid.unsaved : said);
  const [type, arg] = (q.get('sheet') ?? '').split(':');
  const n = Number(arg ?? 0);
  let sheet: MergeSheet | null = null;
  if (type === 'stall') sheet = { type, chain: n };
  else if (type === 'shutter') sheet = { type, group: n };
  else if (type === 'ticket') sheet = { type, counter: n };
  else if (type === 'gift' || type === 'settings' || type === 'welcome' || type === 'purchases') sheet = { type };
  // The Shop is a full screen (M57): `&sheet=shop` or `&sheet=shop:<tab>` (offers, stones, boosts, forGood) opens it.
  if (type === 'shop') useMergeUi.getState().openShop(arg === 'stones' || arg === 'boosts' || arg === 'forGood' || arg === 'offers' ? arg : undefined);
  if (sheet) useMergeUi.getState().openSheet(sheet);
}

/**
 * A new merge game and a loaded save (spec 2.3, the scripted start of 2.7).
 *
 * Package MECHANICS (docs/design/market-build-plan.md). Seam: reads ORDERS's `openingBoard`
 * (./season.ts), `festivalFor` (./festival.ts), `scriptedTicket` (./draw.ts) and `currentMods`
 * (./lanterns.ts).
 *
 * Seam: `startSeason` is what ORDERS's `closeSeason` calls to build the next season.
 *
 * A fresh state by 2.3 with the scripted start (30 open cells, the opening board of META's
 * `openingBoard`: 6 Pepper Skewers by the drop-cell rule, Decision M18; the fox's Twin Skewer
 * ticket at counter 1, counter 2 waiting for the first merge). `reconcileMerge` repairs a save
 * field by field and never throws.
 */
import type { GameState } from '../types';
import { rngMix } from '../rng';
import { isGood, placeGood } from './board';
import { scriptedTicket } from './draw';
import { festivalFor } from './festival';
import { currentMods } from './lanterns';
import { baseTier, maxPopAt, RECENT_BUCKET, RECENT_BUCKETS, withBank } from './params';
import { commitStones, perksFor } from './perks';
import { freshKept, readKept } from './repairKept';
import { openingBoard, seasonedStartLevel } from './season';
import { BOARD_CELLS, CHAINS, TIERS, type Cell, type ChainState, type Counter, type MergeConfig, type MergeGame, type MergeState, type MergeStats, type TicketLine } from './types';

const zeroStats = (): MergeStats => ({
  coins: { ticket: 0, gift: 0, till: 0, basket: 0, away: 0, pouch: 0, undo: 0, spend: 0 },
  drops: 0,
  luckies: 0,
  basketSales: 0,
  ticketsDrawn: 0,
  setups: 0,
  notTonights: 0,
  giftBoxesOpened: 0,
  ticketsThisSeason: 0,
  adsWatched: 0,
  stones: { start: 0, daily: 0, lantern: 0, season: 0, ad: 0, pack: 0, moonPack: 0, card: 0, moon: 0, spend: 0 },
});

/**
 * The start of season `season` at game clock `clock` (spec 2.11), on top of a state whose kept
 * parts are already right: resets exactly 2.11's "Resets" list (goods on the board, gear, stall
 * and minder levels, stalls, best tiers, shelves, tickets, the till) and the season's own clocks
 * and counters; keeps its "Stays" list (board space and opened shutters, lanterns, the Ladder Book,
 * goods from gift boxes waiting for room (the close opened every box first, M36), Lucky Sparks,
 * seasoned gear; purchases and coins are
 * on the shared state, not here). The new season's shape (`openingBoard`'s blocks), opening goods,
 * Festival and the modifiers of its character and the lit lanterns (`currentMods`) apply.
 * `basketUndo` is cleared. `script` becomes 'done' (the scripted start is the first game's only:
 * createMerge sets it). Coins are the caller's: ORDERS's `closeSeason` resets `cash` with
 * the shared state, counts `seasonsClosed` and the seasoned steps first, then calls this.
 * MECHANICS. Built (create() uses it for season 0).
 */
export function startSeason(cfg: MergeConfig, prev: MergeState, season: number, clock: number): MergeState {
  const m = cfg.merge;
  let state: MergeState = { ...prev, season, seasonStartedAt: clock };
  const mods = currentMods(cfg, state);
  const open = (c: number) => c === 0 || (mods.startOpen.includes(c) && season >= m.chains[c].fromSeason);
  const chains: ChainState[] = prev.chains.map((ch, c) => {
    const gear = seasonedStartLevel(cfg, Math.min(ch.seasoned, mods.seasonedMax));
    const isOpen = open(c);
    return {
      open: isOpen,
      gear,
      stall: 1,
      minder: isOpen && mods.mindersStartHired ? 1 : 0,
      shelf: [],
      waiting: false,
      nextPopAt: clock + m.gear.interval,
      releaseAt: null,
      blockedAt: null,
      nextSaleAt: clock + m.minders.interval * mods.minderIntervalMult,
      // best_c of an open chain is its maxPop (its own drops count as made, 2.3).
      best: isOpen ? maxPopAt(cfg, mods, gear) : 0,
      seasoned: ch.seasoned,
    };
  });
  // The shape's blocks of the season before go; shutters stay as they are (opened ones are cells).
  const board = prev.board.map((cell) => (cell === 'shutter' ? cell : null));
  const counters: Counter[] = Array.from({ length: mods.counters }, () => ({ ticket: null, refillAt: clock + m.tickets.refillDelay, blockedAt: null, notTonightAt: clock }));
  state = {
    ...state,
    till: 0,
    tillAt: clock + m.minders.tillRoll,
    board,
    chains,
    counters,
    script: 'done',
    festival: { lines: festivalFor(cfg, season).map((g) => ({ c: g.c, k: g.k, filled: false })), filledAt: null },
    // A banked "Call the dragon" left at the close: the new season's first Parade is due at once.
    paradeAt: (prev.paradeBanked ?? 0) > 0 ? 0 : m.parade.first,
    // `bonus` (the coins "double the bag's coins" would pay) is cleared: no coins of the season before reach this one.
    gift: { ...prev.gift, nextAt: prev.gift.pendingGoods.length ? clock + m.gear.release : null, blockedAt: null, bonus: 0 },
    basketUndo: null,
    feats: { ...prev.feats, tier8sThisSeason: 0 },
    recent: { at: Math.floor(clock / RECENT_BUCKET), coins: Array.from({ length: CHAINS }, () => Array.from({ length: RECENT_BUCKETS }, () => 0)) },
    freedAt: clock,
    changedAt: clock,
    mstats: { ...prev.mstats, ticketsThisSeason: 0 },
  };
  if ((prev.paradeBanked ?? 0) > 0) state = withBank(state, (prev.paradeBanked ?? 0) - 1);
  // An open chain's own drops count as made (2.3): the tiers b to maxPop are stamped in the Ladder Book.
  const book = state.book.map((row) => row.slice());
  chains.forEach((ch, c) => {
    if (ch.open) for (let k = baseTier(cfg, ch.gear); k <= ch.best; k++) book[c][k - 1] = true;
  });
  state = { ...state, book };
  const opening = openingBoard(cfg, state, season);
  if (opening.blocks.length) {
    const b = state.board.slice();
    for (const i of opening.blocks) if (b[i] === null) b[i] = 'block';
    state = { ...state, board: b };
  }
  for (const good of opening.goods) {
    const placed = placeGood(state, good, clock);
    if (placed) state = placed.m;
  }
  return state;
}

/**
 * A fresh merge state for a game whose clock reads `clock` (stats.playSeconds) and whose shared
 * seed is `seed`: the kept parts empty, then `startSeason(…, 0, clock)`, then the scripted start
 * of 2.7 (the fox's Twin Skewer ticket at counter 1; counter 2 waits for the first merge, when the
 * hedgehog steps up). Built.
 */
export function createMerge(cfg: MergeConfig, clock: number, seed: number): MergeState {
  const m = cfg.merge;
  const shutterCells = new Set(m.board.shutterGroups.flatMap((g) => g.cells));
  const empty: MergeState = {
    seed: rngMix(seed >>> 0, 0x6d657267),
    draws: { drop: Array.from({ length: CHAINS }, () => 0), ticket: 0, gift: 0, shutter: 0, parade: 0 },
    season: 0,
    seasonStartedAt: clock,
    till: 0,
    tillAt: clock,
    board: Array.from({ length: BOARD_CELLS }, (_, i) => (shutterCells.has(i) ? ('shutter' as const) : null)),
    shuttersOpened: m.board.shutterGroups.map(() => 0),
    chains: Array.from({ length: CHAINS }, () => ({ open: false, gear: 1, stall: 1, minder: 0, shelf: [], waiting: false, nextPopAt: clock, releaseAt: null, blockedAt: null, nextSaleAt: clock, best: 0, seasoned: 0 })),
    counters: [],
    nextTicketId: 1,
    script: 'fox',
    festival: { lines: [], filledAt: null },
    paradeAt: m.parade.first,
    gift: { boxes: [], ticketsToBox: m.gift.every, pendingGoods: [], nextAt: null, blockedAt: null, bonus: 0 },
    luckySparks: 0,
    basketUndo: null,
    book: Array.from({ length: CHAINS }, () => Array.from({ length: TIERS }, () => false)),
    lanterns: [],
    feats: { tickets: 0, threeLineTickets: 0, parades: 0, merges: 0, seasonsClosed: 0, tier8sThisSeason: 0 },
    ads: { fillLine: clock, gearRush: clock, callDragon: clock, stones: clock, giftDouble: clock },
    recent: { at: Math.floor(clock / RECENT_BUCKET), coins: [] },
    freedAt: clock,
    changedAt: clock,
    mstats: zeroStats(),
    daily: { day: 0, streak: 0 },
    perks: { pay: 1 },
    welcomeShown: false,
    // docs/design/market-round2.md: a new card, a first Moon Pack (`shop.moonPack.start` in it), no quote and no transaction.
    ...freshKept(cfg),
  };
  let state = startSeason(cfg, empty, 0, clock);
  state = { ...state, gift: { ...state.gift, ticketsToBox: currentMods(cfg, state).giftEvery } };
  // 2.7: the fox at counter 1 holds a Twin Skewer ticket; counter 2's hedgehog steps up at the first merge.
  const counters = state.counters.map((ct) => ({ ...ct, refillAt: null }));
  counters[0] = { ...counters[0], ticket: scriptedTicket(cfg, 'fox', 0) };
  return { ...state, counters, script: 'fox' };
}

/** A fresh `merge` on the shared state `base`, with the perks of the products `base` already owns (./perks.ts). No Moonstones are given. */
function freshFields(cfg: MergeConfig, base: GameState): MergeGame {
  return { ...base, merge: { ...createMerge(cfg, base.stats.playSeconds ?? 0, base.rng ?? 0), perks: perksFor(cfg, base.entitlements?.products) } };
}

/**
 * EngineMode.create: the shared fresh state (economy.createInitialState) with `merge` added, and a
 * new game's Moonstones (`shop.startStones`, booked as 'start'; docs/design/market-monetization.md).
 * A loaded save never passes here with its own numbers: the shared reconcile keeps the saved `gems`
 * and `reconcileMerge` repairs the saved `merge` (or, for a save it cannot read, starts the merge
 * state afresh WITHOUT giving the start Moonstones again).
 */
export function withMergeFields(cfg: MergeConfig, base: GameState): MergeGame {
  return commitStones(freshFields(cfg, base), cfg.merge.shop.startStones, 'start');
}

// ----------------------------------------------------------------------------- reconcile (repair a save)

type Raw = Record<string, unknown>;
const obj = (x: unknown): Raw | null => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Raw) : null);
const fin = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
/** A finite number in [lo, hi], else `def`. */
const num = (x: unknown, def: number, lo = -Infinity, hi = Infinity) => (fin(x) ? Math.min(hi, Math.max(lo, x)) : def);
/** A whole number in [lo, hi], else `def`. */
const whole = (x: unknown, def: number, lo = 0, hi = Number.MAX_SAFE_INTEGER) => (fin(x) ? Math.min(hi, Math.max(lo, Math.floor(x))) : def);
const timeOrNull = (x: unknown) => (fin(x) ? x : null);
const isGoodRaw = (x: unknown): x is { c: number; k: number } => !!obj(x) && Number.isInteger((x as Raw).c) && Number.isInteger((x as Raw).k) && ((x as Raw).c as number) >= 0 && ((x as Raw).c as number) < CHAINS && ((x as Raw).k as number) >= 1 && ((x as Raw).k as number) <= TIERS;

/**
 * A saved `merge` repaired field by field on top of a fresh state of the same clock (never throws
 * for any input; null when the save has no usable board or chains, which starts afresh). Every
 * number is clamped to its range, every list to its shape; cells follow `shuttersOpened`; goods
 * of closed chains go; a season's block stays on any open cell (opened shutter cells included); the
 * saved best stays (M32, M51: only merges and drops raise it; maxPop only for a chain saved without
 * one; the Ladder Book is the saved one, with each best tier and every good on the board stamped); counters follow the lit lanterns; a ticket whose lines are not
 * possible now (bound (a)) or that a base drop would fill (bound (d1)) goes, and its counter draws
 * again; the Basket's undo chip is cleared (2.5). The Loyalty Card, the Moon Pack and `merge.paid`
 * are NOT read here (they come out as a new game's): `reconcileMerge` reads them on top, so they
 * outlive a board this repair cannot use.
 */
function repairMerge(cfg: MergeConfig, raw: unknown, clock: number, seed: number): MergeState | null {
  const s = obj(raw);
  if (!s || !Array.isArray(s.board) || s.board.length !== BOARD_CELLS || !Array.isArray(s.chains) || s.chains.length !== CHAINS) return null;
  const k = cfg.merge;
  const fresh = createMerge(cfg, clock, seed);
  const T = k.gear.interval;
  const groups = k.board.shutterGroups;
  const shuttersOpened = groups.map((grp, i) => whole((s.shuttersOpened as unknown[] | undefined)?.[i], 0, 0, grp.cells.length));
  const lanterns = Array.isArray(s.lanterns) ? [...new Set((s.lanterns as unknown[]).filter((n): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 20))] : [];
  const rawChains = s.chains as unknown[];
  const chains: ChainState[] = fresh.chains.map((def, c) => {
    const ch = obj(rawChains[c]);
    if (!ch) return c === 0 ? def : { ...def, open: false, best: 0 };
    const open = c === 0 ? true : ch.open === true;
    const gear = whole(ch.gear, 1, 1, k.costs.gearMaxLevel);
    const shelf = open && Array.isArray(ch.shelf) ? (ch.shelf as unknown[]).filter((x): x is number => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= TIERS).slice(0, 8) : [];
    return {
      open,
      gear,
      stall: whole(ch.stall, 1, 1, k.costs.stallMaxLevel),
      minder: open ? whole(ch.minder, 0, 0, k.costs.minderMaxLevel) : 0,
      shelf,
      waiting: open && ch.waiting === true,
      nextPopAt: num(ch.nextPopAt, clock + T),
      releaseAt: shelf.length ? timeOrNull(ch.releaseAt) : null,
      blockedAt: shelf.length ? timeOrNull(ch.blockedAt) : null,
      nextSaleAt: num(ch.nextSaleAt, clock + k.minders.interval),
      // M32, M51: a reload keeps the saved best (only merges and drops raise it in play; a good on the
      // board does not raise it here); maxPop is only the floor of an open chain whose save has no best.
      best: open ? (fin(ch.best) && ch.best >= 1 ? whole(ch.best, 0, 0, TIERS) : maxPopAt(cfg, currentMods(cfg, fresh), gear)) : 0,
      seasoned: whole(ch.seasoned, 0, 0, 10),
    };
  });
  // A shelf with no release time and no block would never release: due now.
  chains.forEach((ch) => {
    if (ch.shelf.length && ch.releaseAt === null && ch.blockedAt === null) ch.releaseAt = clock;
  });
  const shutterOf = new Map<number, [number, number]>();
  groups.forEach((grp, gi) => grp.cells.forEach((cell, n) => shutterOf.set(cell, [gi, n])));
  const board: Cell[] = (s.board as unknown[]).map((cell, i) => {
    const sh = shutterOf.get(i);
    if (sh && sh[1] >= shuttersOpened[sh[0]]) return 'shutter';
    // A season's block stays wherever the cell is open now, an opened shutter cell included (the
    // hearth's corner braziers stand on shutter cells once their group is open).
    if (cell === 'block') return 'block';
    // M51: a good on the board does not raise best_c (a gift box's, a shutter's or a returned good may lie above it).
    if (isGoodRaw(cell) && chains[cell.c].open) return { c: cell.c, k: cell.k };
    return null;
  });
  const rawBook = Array.isArray(s.book) ? (s.book as unknown[]) : [];
  // The Book from the save (M32: nothing stamps a tier that was not made); a save without one keeps the fresh Book. Each best tier and every good on the board are stamped.
  const savedBook = (c: number, i: number) => (Array.isArray(rawBook[c]) ? (rawBook[c] as unknown[])[i] === true : fresh.book[c][i]);
  const book = fresh.book.map((row, c) => row.map((_, i) => savedBook(c, i) || i + 1 === chains[c].best || board.some((cell) => isGood(cell) && cell.c === c && cell.k === i + 1)));
  const feats0 = obj(s.feats) ?? {};
  const feats = Object.fromEntries(Object.entries(fresh.feats).map(([key, v]) => [key, whole(feats0[key], v)])) as unknown as MergeState['feats'];
  const draws0 = obj(s.draws) ?? {};
  const draws = {
    drop: fresh.draws.drop.map((v, c) => whole((draws0.drop as unknown[] | undefined)?.[c], v)),
    ticket: whole(draws0.ticket, 0),
    gift: whole(draws0.gift, 0),
    shutter: whole(draws0.shutter, 0),
    parade: whole(draws0.parade, 0),
  };
  const season = whole(s.season, 0, 0, 10_000);
  const script = s.script === 'fox' || s.script === 'hedgehog' || s.script === 'done' ? s.script : 'done';
  let state: MergeState = {
    ...fresh,
    seed: fin(s.seed) ? s.seed >>> 0 : fresh.seed,
    draws,
    season,
    seasonStartedAt: num(s.seasonStartedAt, clock, -Infinity, clock),
    till: num(s.till, 0, 0),
    board,
    shuttersOpened,
    chains,
    script,
    lanterns,
    feats,
    book,
    luckySparks: whole(s.luckySparks, 0),
    basketUndo: null,
    freedAt: num(s.freedAt, clock, -Infinity, clock),
    changedAt: num(s.changedAt, clock, -Infinity, clock),
  };
  state.tillAt = num(s.tillAt, clock + k.minders.tillRoll);
  if (state.tillAt < clock - k.minders.tillRoll) state.tillAt = state.seasonStartedAt + k.minders.tillRoll * (Math.floor((clock - state.seasonStartedAt) / k.minders.tillRoll) + 1);
  const mods = currentMods(cfg, state);
  // A gear waits only with a full shelf (2.4 event 1): a saved wait with room on the shelf would never end, as only a release restarts it.
  for (const ch of state.chains) if (ch.waiting && ch.shelf.length < mods.shelfCap) ch.waiting = false;
  // Counters: as many as the lit lanterns allow; a ticket only if its lines are possible now and no base drop fills them.
  const rawCounters = Array.isArray(s.counters) ? (s.counters as unknown[]) : [];
  let maxId = 0;
  let gold = false;
  const counters: Counter[] = Array.from({ length: mods.counters }, (_, j) => {
    const ct = obj(rawCounters[j]);
    const t = obj(ct?.ticket);
    let ticket: Counter['ticket'] = null;
    if (t && Array.isArray(t.lines) && t.lines.length >= 1 && t.lines.length <= 3) {
      const lines = (t.lines as unknown[]).map((l) => (isGoodRaw(l) ? { c: l.c, k: l.k, filled: (l as Raw).filled === true, ...((l as Raw).stretch === true ? { stretch: true } : {}) } : null));
      const scripted = t.scripted === true;
      // Bound (a) holds for the rest of a season (best never falls); (d1) is a draw-time bound that a later gear level may lift, so it is not re-checked here.
      const ok = lines.every((l) => l && chains[l.c].open && (l.filled || l.k <= Math.min(TIERS, chains[l.c].best + 1)));
      const isGold = t.gold === true && !gold;
      if (ok && lines.some((l) => !l!.filled)) {
        const id = whole(t.id, 0);
        maxId = Math.max(maxId, id);
        ticket = { id, lines: lines as TicketLine[], gold: isGold, customer: whole(t.customer, 0, 0, k.tickets.customers.length - 1), coat: whole(t.coat, 0, 0, k.tickets.coats - 1), ...(scripted ? { scripted: true } : {}) };
        if (isGold) gold = true;
      }
    }
    const refill = ticket ? null : timeOrNull(ct?.refillAt);
    const blocked = ticket ? null : timeOrNull(ct?.blockedAt);
    // M42: while the opening script waits, an empty counter is held (no ordinary draw).
    const held = !ticket && script !== 'done';
    if (held) return { ticket, refillAt: null, blockedAt: null, notTonightAt: num(ct?.notTonightAt, clock) };
    return { ticket, refillAt: ticket || blocked !== null ? refill : refill ?? clock + k.tickets.refillDelay, blockedAt: blocked, notTonightAt: num(ct?.notTonightAt, clock) };
  });
  const fest = obj(s.festival);
  const festLines = fest && Array.isArray(fest.lines) && fest.lines.length >= 1 && (fest.lines as unknown[]).every(isGoodRaw) ? (fest.lines as Raw[]).map((l) => ({ c: l.c as number, k: l.k as number, filled: l.filled === true })) : festivalFor(cfg, season).map((gd) => ({ c: gd.c, k: gd.k, filled: false }));
  const filledAt = fest && fin(fest.filledAt) && festLines.every((l) => l.filled) ? fest.filledAt : null;
  const gift0 = obj(s.gift) ?? {};
  const boxes = Array.isArray(gift0.boxes)
    ? (gift0.boxes as unknown[]).flatMap((b) => {
        const box = obj(b);
        if (!box || !Array.isArray(box.slots)) return [];
        const slots = (box.slots as unknown[]).flatMap((sl): MergeState['gift']['boxes'][number]['slots'] => {
          const o = obj(sl);
          if (o?.kind === 'coins' || o?.kind === 'spark') return [{ kind: o.kind }];
          if (o?.kind === 'good' && isGoodRaw(o.good)) return [{ kind: 'good', good: { c: o.good.c, k: o.good.k } }];
          return [];
        });
        return slots.length ? [{ coins: num(box.coins, 0, 0), slots }] : [];
      })
    : [];
  const pendingGoods = Array.isArray(gift0.pendingGoods) ? (gift0.pendingGoods as unknown[]).filter(isGoodRaw).map((gd) => ({ c: gd.c, k: gd.k })) : [];
  const recent0 = obj(s.recent);
  const recentOk = recent0 && fin(recent0.at) && Array.isArray(recent0.coins) && recent0.coins.length === CHAINS && (recent0.coins as unknown[]).every((row) => Array.isArray(row) && row.length === RECENT_BUCKETS && row.every((v) => fin(v) && v >= 0));
  const ads0 = obj(s.ads) ?? {};
  const mstats0 = obj(s.mstats) ?? {};
  const coins0 = obj(mstats0.coins) ?? {};
  const stones0 = obj(mstats0.stones) ?? {};
  const daily0 = obj(s.daily) ?? {};
  state = {
    ...state,
    counters,
    nextTicketId: Math.max(whole(s.nextTicketId, 1, 1), maxId + 1),
    festival: { lines: festLines, filledAt },
    paradeAt: num(s.paradeAt, k.parade.first, 0),
    ...(whole(s.paradeBanked, 0, 0, 10) > 0 ? { paradeBanked: whole(s.paradeBanked, 0, 0, 10) } : {}),
    gift: {
      boxes,
      ticketsToBox: whole(gift0.ticketsToBox, mods.giftEvery, 1, Math.max(1, mods.giftEvery)),
      pendingGoods,
      nextAt: pendingGoods.length ? (timeOrNull(gift0.nextAt) ?? (fin(gift0.blockedAt) ? null : clock)) : null,
      blockedAt: pendingGoods.length ? timeOrNull(gift0.blockedAt) : null,
      bonus: num(gift0.bonus, 0, 0),
    },
    ads: { fillLine: num(ads0.fillLine, clock), gearRush: num(ads0.gearRush, clock), callDragon: num(ads0.callDragon, clock), stones: num(ads0.stones, clock), giftDouble: num(ads0.giftDouble, clock) },
    recent: recentOk ? { at: recent0.at as number, coins: (recent0.coins as number[][]).map((row) => row.slice()) } : { at: Math.floor(clock / RECENT_BUCKET), coins: Array.from({ length: CHAINS }, () => Array.from({ length: RECENT_BUCKETS }, () => 0)) },
    mstats: {
      ...(Object.fromEntries(Object.entries(fresh.mstats).filter(([key]) => key !== 'coins' && key !== 'stones').map(([key, v]) => [key, whole(mstats0[key], v as number)])) as Omit<MergeStats, 'coins' | 'stones'>),
      coins: Object.fromEntries(Object.entries(fresh.mstats.coins).map(([key, v]) => [key, num(coins0[key], v)])) as MergeStats['coins'],
      // A save from before Moonstones has no ledger: zeros (nothing is given afterwards for what happened before).
      stones: Object.fromEntries(Object.entries(fresh.mstats.stones).map(([key, v]) => [key, Math.trunc(num(stones0[key], v))])) as MergeStats['stones'],
    },
    daily: { day: whole(daily0.day, 0), streak: whole(daily0.streak, 0) },
    welcomeShown: s.welcomeShown === true,
  };
  return state;
}

/**
 * EngineMode.reconcile: a loaded save on top of the reconciled shared fields (`base`). Never
 * throws: a save the repair cannot use (no board or chains of this shape, or anything that throws)
 * starts the board afresh; otherwise it is repaired field by field (`repairMerge`), the Basket's
 * undo chip cleared (2.5).
 *
 * The Loyalty Card, the Moon Pack and `merge.paid` (docs/design/market-round2.md 1.4, "Repair") are
 * not the board's: each is read by its own reader in its own guard (./repairKept.ts `readKept`) and
 * laid over whatever board came out, the fresh one included. So a save whose board cannot be used
 * keeps all three (what a purchase paid for, the quotes still waiting and every granted id), and a
 * fault in one of them never resets the board or the others.
 */
export function reconcileMerge(cfg: MergeConfig, base: GameState, raw: unknown): MergeGame {
  let saved: unknown;
  let out: MergeGame | null = null;
  try {
    saved = (raw as { merge?: unknown } | null)?.merge;
    const clock = fin(base.stats?.playSeconds) ? base.stats.playSeconds : 0;
    const merge = repairMerge(cfg, saved, clock, base.rng ?? 0);
    // The perks are never read from the save: they follow the products the shared state owns now (a restore, an old save).
    if (merge) out = { ...base, merge: { ...merge, perks: perksFor(cfg, base.entitlements?.products) } };
  } catch {
    // fall through to a fresh board
  }
  // A save the repair cannot use: the board starts afresh on the kept shared fields (the saved
  // Moonstones among them); the start Moonstones are a new game's and are not given again.
  if (!out) out = freshFields(cfg, base);
  return { ...out, merge: { ...out.merge, ...readKept(cfg, saved) } };
}

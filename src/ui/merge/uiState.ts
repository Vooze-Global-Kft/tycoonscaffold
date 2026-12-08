/**
 * The merge screens' own UI state (spec 4.3, 4.4, 4.5): not saved, not shared with other modes, and
 * changed only through its own actions below (screens never `setState` it directly).
 * - `armed`: the tap-tap armed cell (a ring; matches glow), or null;
 * - `chip`: the long-press chip's cell (a good's name and value), or null;
 * - `undoHidden`: the Basket undo chip that Android back put away (it does not undo, 4.5), by its
 *   `until` time, so a new sale shows a new chip;
 * - `sheet` / `spoke`: the one dialog open (4.4: one at a time; the kit Sheet also registers with
 *   src/state/overlays.ts);
 * - `fingerDown`: a finger is on the play canvas (a drag or a press): nothing opens by itself and no
 *   firefly shows meanwhile (3.1);
 * - `touchedAt`: when the player last touched anything (Date.now() ms; 0 = not yet), for the idle
 *   firefly's 20 s (3.1).
 * `closeTop()` closes the top layer in 4.5's order (armed, chip, undo chip, sheet, spoke) and says
 * whether it closed one (Android back leaves the app only when it returns false).
 *
 * Who calls what (docs/design/market-build-plan.md):
 * - the play canvas: `arm`, `disarm`, `showChip`, `hideChip`, `setFingerDown` (true when a pan or
 *   a press begins, false when it ends or is cancelled); `touched()` on every tap;
 * - the bars, sheets and spokes: `openSheet`, `closeSheet`, `openSpoke`, `openShop`, `setShopTab`, `closeSpoke`, `hideUndo`;
 *   `touched()` on every press (a Pressable's onPressIn);
 * - the platform package (./platform.tsx): Android back over `closeTop`; the away report.
 * Owned by the hints and platform package. Written first by the skeleton (spec 9.2 hour 0).
 */
import { create } from 'zustand';

/** The sheets of 4.4. */
export type MergeSheet =
  | { type: 'stall'; chain: number }
  | { type: 'shutter'; group: number }
  | { type: 'ticket'; counter: number }
  | { type: 'gift' }
  | { type: 'away' }
  | { type: 'seasonClose' }
  /** The Opening Night Pack, shown once by itself at a calm moment (market-monetization.md) and from the shop. */
  | { type: 'welcome' }
  | { type: 'settings' }
  /** "Purchases on this phone" (market-round2.md 5.6): the list of what was bought and what it gave, opened from Settings. */
  | { type: 'purchases' };
/**
 * The spokes of 4.4 (full screen, opened only by a tap), the Shop (M57: a full screen of its own,
 * with tabs) and the Loyalty Card's screen (M61, market-round2.md 5.3: opened by its chip and from
 * the Shop's Offers; one full screen at a time, so from the Shop it takes the Shop's place).
 */
export type MergeSpoke = 'book' | 'lanterns' | 'season' | 'shop' | 'card';
/** The Shop's tabs: offers and the daily gift; Moonstones and what they buy; rewarded ads; what is bought for good. */
export type ShopTab = 'offers' | 'stones' | 'boosts' | 'forGood';

/** What Android back closed (closeTop), or null when the board was bare. */
export type ClosedLayer = 'armed' | 'chip' | 'undo' | 'sheet' | 'spoke';

interface MergeUi {
  armed: number | null;
  chip: number | null;
  undoHidden: number | null;
  sheet: MergeSheet | null;
  spoke: MergeSpoke | null;
  /** The Shop's open tab (kept while it is closed, so it reopens where it was unless a caller names a tab). */
  shopTab: ShopTab;
  fingerDown: boolean;
  touchedAt: number;
  arm(cell: number): void;
  disarm(): void;
  showChip(cell: number): void;
  hideChip(): void;
  hideUndo(until: number): void;
  openSheet(sheet: MergeSheet): void;
  closeSheet(): void;
  openSpoke(spoke: MergeSpoke): void;
  /** Opens the Shop, at `tab` when given (a plus on the purse opens Moonstones' coin pouches, say). */
  openShop(tab?: ShopTab): void;
  setShopTab(tab: ShopTab): void;
  closeSpoke(): void;
  setFingerDown(down: boolean): void;
  touched(): void;
  /** Closes the top layer (4.5); `undoUntil` is the Basket undo chip's `until` while one shows, else null. True when it closed one. */
  closeTop(undoUntil: number | null): boolean;
  /** What closeTop would close now, without closing it (tests, the back handler's sound). */
  topLayer(undoUntil: number | null): ClosedLayer | null;
}

/** The layer closeTop closes first (4.5's order), or null on the bare board. */
function top(s: Pick<MergeUi, 'armed' | 'chip' | 'undoHidden' | 'sheet' | 'spoke'>, undoUntil: number | null): ClosedLayer | null {
  if (s.armed !== null) return 'armed';
  if (s.chip !== null) return 'chip';
  if (undoUntil !== null && s.undoHidden !== undoUntil) return 'undo';
  if (s.sheet) return 'sheet';
  if (s.spoke) return 'spoke';
  return null;
}

/** Wall clock for `touchedAt` (UI only: never reaches the rules). */
const wall = () => Date.now();

export const useMergeUi = create<MergeUi>((set, get) => ({
  armed: null,
  chip: null,
  undoHidden: null,
  sheet: null,
  spoke: null,
  shopTab: 'offers',
  fingerDown: false,
  touchedAt: 0,
  arm: (cell) => set({ armed: cell, chip: null, touchedAt: wall() }),
  disarm: () => {
    if (get().armed !== null) set({ armed: null });
  },
  showChip: (cell) => set({ chip: cell, touchedAt: wall() }),
  hideChip: () => {
    if (get().chip !== null) set({ chip: null });
  },
  hideUndo: (until) => set({ undoHidden: until }),
  // One dialog at a time (4.4); opening one disarms the board (no sheet opens over an armed good, 3.1).
  openSheet: (sheet) => set({ sheet, armed: null, chip: null, touchedAt: wall() }),
  closeSheet: () => {
    if (get().sheet !== null) set({ sheet: null, touchedAt: wall() });
  },
  openSpoke: (spoke) => set({ spoke, sheet: null, armed: null, chip: null, touchedAt: wall() }),
  openShop: (tab) => set({ spoke: 'shop', shopTab: tab ?? get().shopTab, sheet: null, armed: null, chip: null, touchedAt: wall() }),
  setShopTab: (tab) => {
    if (get().shopTab !== tab) set({ shopTab: tab, touchedAt: wall() });
  },
  closeSpoke: () => {
    if (get().spoke !== null) set({ spoke: null, touchedAt: wall() });
  },
  setFingerDown: (down) => {
    if (get().fingerDown !== down) set({ fingerDown: down, touchedAt: wall() });
    else if (down) set({ touchedAt: wall() });
  },
  touched: () => set({ touchedAt: wall() }),
  topLayer: (undoUntil) => top(get(), undoUntil),
  closeTop: (undoUntil) => {
    const s = get();
    const layer = top(s, undoUntil);
    if (layer === null) return false;
    const now = wall();
    if (layer === 'armed') set({ armed: null, touchedAt: now });
    else if (layer === 'chip') set({ chip: null, touchedAt: now });
    else if (layer === 'undo') set({ undoHidden: undoUntil, touchedAt: now });
    else if (layer === 'sheet') set({ sheet: null, touchedAt: now });
    else set({ spoke: null, touchedAt: now });
    return true;
  },
}));

/** Nothing may open by itself now (3.1): a finger is down, a good is armed, or a chip shows. */
export function busyHand(s: Pick<MergeUi, 'fingerDown' | 'armed' | 'chip'>): boolean {
  return s.fingerDown || s.armed !== null || s.chip !== null;
}

const touchNow = () => useMergeUi.getState().touched();
/**
 * A ScrollView's props that count a scroll as a touch (its start, its end and the end of its
 * glide): what waits for a calm moment (a receipt, the firefly) does not come in under a finger
 * that scrolls. Every full screen's list takes them.
 */
export const SCROLL_TOUCH = { onScrollBeginDrag: touchNow, onScrollEndDrag: touchNow, onMomentumScrollEnd: touchNow } as const;

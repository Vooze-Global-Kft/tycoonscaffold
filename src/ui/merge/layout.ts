/**
 * The merge screen's fixed zones (spec 4.1 with Decision M56): every rectangle of the main screen
 * comes from the pure `mergeLayout(width, height, insets, fontScale)`, so the play canvas, the bars,
 * the hit test (a worklet reading these plain numbers, spec 4.3) and the hints agree to the point.
 *
 * Top to bottom: top inset, top bar, goal line, the street (the stall fronts' band, then the lane
 * where the customers stand at their counters), the board 8 cells tall (7 wide), a spare, the
 * bottom row, bottom inset. The board's cell never pays for anything else:
 *   cell = min(64, floor((W − 32)/7), floor((H − insets − 108 − 156)/8))     (4.1, unchanged)
 *
 * Two profiles (M56: "the stalls and the characters are small"):
 * - ROOMY, a tall phone (most phones since 2018): when the larger bars (46 + 26 + 58) cost no cell
 *   size and still leave the street 210 pt or more. The street then holds TALL stall fronts (the
 *   art kit's 60 × 66 design, about 60 pt wide and 65 tall where the classic front was 40 tall) and
 *   customers at 1.35 to 1.5 times their bust (72 to 80 pt where they were 44).
 * - COMPACT, a 16:9 phone: 4.1's original bars (40 + 20 + 48) and the classic 60 × 40 fronts; the
 *   street takes every spare point (it was left under the board), and the customers are as large
 *   as their lane allows (about 56 pt at 375 × 667).
 * In both, a ticket is as tall as its lines need (`ticketHeight`: one line 57 pt, three 105; it was
 * always 96), so a customer with a short order stands in full view.
 * - overflow (never expected): cells shrink first, to a 44 pt floor; then the street, to 140; then
 *   the play canvas scales (`scale` < 1: everything inside street and board is drawn scaled about
 *   the play area's top left, and the hit test divides by it).
 * The bars' text is sized by hand from `fontScale` in hud/barMetrics.ts; the zones here do not
 * change with it (4.1's table).
 *
 * Written by the skeleton; owned afterwards by the play canvas package (docs/design/market-build-plan.md).
 * Pure: no React, no react-native.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Insets {
  top: number;
  bottom: number;
  left?: number;
  right?: number;
}

export interface MergeLayout {
  width: number;
  height: number;
  insets: Insets;
  fontScale: number;
  /** The roomy profile (a tall phone): larger bars, tall stall fronts, larger customers. */
  roomy: boolean;
  topBar: Rect;
  goalLine: Rect;
  street: Rect;
  /** Always 0 since M56 (the street takes the room that was left between it and the board); kept for its readers. */
  spareAbove: number;
  board: Rect & { cell: number };
  spareBelow: number;
  bottomRow: Rect;
  /** The play canvas (street and board, one Skia canvas) and the scale of what is drawn in it (1 unless the overflow rule's last step ran). */
  play: Rect & { scale: number };
  /** Street parts: the backdrop band of stall fronts at the street's top, six fronts, the Festival banner and the counters' columns for 2, 3 and 4 counters (each column is the drop rectangle). */
  backdrop: Rect;
  fronts: Rect[];
  /** Which stall front the art kit draws ('tall': its 60 × 66 design; 'classic': 60 × 40). */
  frontKit: 'classic' | 'tall';
  banner: Rect;
  counters: Record<2 | 3 | 4, Rect[]>;
  /** The lane under the stall fronts, where the customers stand (the counters' columns span it). */
  lane: Rect;
  /** How a customer and a ticket are drawn in a counter column: the bust's scale (of its 53 pt box), a ticket line's height, and how far a bust may rise over the stall fronts when a three-line ticket leaves it no room. */
  customer: { scale: number; row: number; over: number };
  /** The bottom row: the Basket and the Book, Lanterns, Season and Shop buttons, in that order. */
  basket: Rect;
  buttons: Rect[];
}

/** Compact bars (4.1) and roomy bars (M56). */
export const TOP_BAR = 40;
export const GOAL_LINE = 20;
export const BOTTOM_ROW = 48;
export const BARS = TOP_BAR + GOAL_LINE + BOTTOM_ROW;
export const TOP_BAR_ROOMY = 46;
export const GOAL_LINE_ROOMY = 26;
export const BOTTOM_ROW_ROOMY = 58;
export const BARS_ROOMY = TOP_BAR_ROOMY + GOAL_LINE_ROOMY + BOTTOM_ROW_ROOMY;
/** The compact street: 156 by 4.1's cell rule, as much as 200 with spare room, 140 in the overflow. */
export const STREET = 156;
export const STREET_MAX = 200;
export const STREET_MIN = 140;
/** The roomy street: at least this much, or the phone is compact. */
export const STREET_ROOMY = 210;
export const CELL_MAX = 64;
export const CELL_MIN = 44;
export const COLS = 7;
export const ROWS = 8;
/** Board gutters: 16 each side (the W − 32 of the cell rule). */
export const BOARD_GUTTER = 16;
/** The street's horizontal parts (4.1, 4.2). */
export const STREET_GUTTER = 8;
export const BANNER_W = 52;
export const STREET_GAP = 4;
export const COUNTER_W = 68;
export const COUNTER_W_WIDE = 72;
/** A stall front: at least 52 pt wide (4.1), at most 66; 3 pt apart. */
export const FRONT_MIN = 52;
export const FRONT_MAX = 66;
export const FRONT_GAP = 3;
/** The fronts' design boxes (the art kit's stalls.draw.ts: 60 × 40 classic, 60 × 66 tall). */
export const FRONT_DESIGN_W = 60;
export const FRONT_CLASSIC_H = 40;
export const FRONT_TALL_H = 66;
/** Sky above the fronts in the backdrop band (the wire of lanterns hangs there). */
export const SKY_COMPACT = 6;
export const SKY_ROOMY = 10;
/** A customer's lane: what a three-line ticket and a head need, and where more room stops helping. */
export const LANE_ROOMY = 150;
export const LANE_ROOMY_MAX = 178;
export const LANE_COMPACT_MAX = 150;
/** From the top of a customer's bust box down to its chin, in the bust's own points (animals.draw.ts: a 53.3 pt box, the head's centre 7 above its middle). */
export const BUST_REACH = 36.7;
/** Air kept under the board on a roomy phone. */
export const BOARD_AIR = 4;
/** The bottom row: gutters 8; the Basket is a little wider than the four buttons. */
export const ROW_GUTTER = 8;
export const ROW_GAP = 4;
export const ROW_GAP_ROOMY = 5;
export const BUTTON_MAX = 96;
export const BASKET_EXTRA = 8;

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
const clamp = (lo: number, hi: number, x: number) => Math.min(hi, Math.max(lo, x));

/** The counters' width: 72 when four of 72 fit beside the banner, else 68, else what fits. */
function counterWidth(W: number): number {
  const fixed = 2 * STREET_GUTTER + BANNER_W + STREET_GAP + 3 * STREET_GAP;
  if (fixed + 4 * COUNTER_W_WIDE <= W) return COUNTER_W_WIDE;
  if (fixed + 4 * COUNTER_W <= W) return COUNTER_W;
  return Math.max(1, Math.floor((W - fixed) / 4));
}

/** A ticket's height for its number of lines (1 to 3) at a line height: the clip and the torn hem, the lines, the price plate. */
export function ticketHeight(lines: number, row: number): number {
  'worklet';
  const n = Math.min(3, Math.max(1, Math.round(lines) || 1));
  return (row >= 24 ? 33 : 30) + n * row;
}

export function mergeLayout(width: number, height: number, insets: Insets, fontScale = 1): MergeLayout {
  const W = Math.max(1, width);
  const H = Math.max(1, height);
  const top = Math.max(0, insets.top);
  const bottom = Math.max(0, insets.bottom);
  const cellW = Math.min(CELL_MAX, Math.floor((W - 2 * BOARD_GUTTER) / COLS));

  // The compact cell is 4.1's rule. The roomy profile is taken only when its larger bars cost no cell size.
  const availCompact = H - top - bottom - BARS;
  const cellCompact = Math.min(cellW, Math.floor((availCompact - STREET) / ROWS));
  const availRoomy = H - top - bottom - BARS_ROOMY;
  const roomy = cellCompact >= CELL_MIN && availRoomy - ROWS * cellCompact >= STREET_ROOMY;

  const avail = roomy ? availRoomy : availCompact;
  let cell = cellCompact;
  let scale = 1;
  let room = avail - ROWS * cell;
  if (cell < CELL_MIN) {
    // Overflow: cells to their floor first, then the street down to 140, then scale the play canvas.
    cell = CELL_MIN;
    room = Math.max(STREET_MIN, Math.min(STREET, avail - ROWS * cell));
    const need = room + ROWS * cell;
    const fitsW = COLS * cell + 2 * BOARD_GUTTER <= W;
    if (need > avail || !fitsW) scale = Math.max(0.1, Math.min(avail / need, W / (COLS * cell + 2 * BOARD_GUTTER)));
  }
  const boardH = ROWS * cell;
  const streetW = W / scale;

  // The stall fronts' band.
  const frontW = clamp(1, FRONT_MAX, Math.floor((streetW - 2 * STREET_GUTTER - 5 * FRONT_GAP) / 6));
  const frontKit: 'classic' | 'tall' = roomy ? 'tall' : 'classic';
  const frontH = Math.round((frontW * (roomy ? FRONT_TALL_H : FRONT_CLASSIC_H)) / FRONT_DESIGN_W);
  const sky = roomy ? SKY_ROOMY : SKY_COMPACT;

  // The lane takes what the band leaves, up to where more room stops helping; the band takes a little more sky; the rest stays under the board.
  let band = sky + frontH;
  // A roomy phone keeps a few points of air between the board and the bottom row's tiles.
  const air = roomy ? BOARD_AIR : 0;
  let lane = Math.min(roomy ? LANE_ROOMY_MAX : LANE_COMPACT_MAX, room - band - air);
  if (scale === 1) band = Math.min(band + 16, room - lane - air);
  const street = scale === 1 ? band + lane : room;
  if (scale !== 1) lane = street - band;
  const spareBelow = scale === 1 ? room - street : Math.max(0, avail - (street + boardH) * scale);

  const topBarH = roomy ? TOP_BAR_ROOMY : TOP_BAR;
  const goalH = roomy ? GOAL_LINE_ROOMY : GOAL_LINE;
  const bottomH = roomy ? BOTTOM_ROW_ROOMY : BOTTOM_ROW;
  const topBar = rect(0, top, W, topBarH);
  const goalLine = rect(0, top + topBarH, W, goalH);
  const playY = top + topBarH + goalH;
  const play = { ...rect(0, playY, W, (street + boardH) * scale), scale };
  // Inside the play canvas, in unscaled points from its top left.
  const streetR = rect(0, playY, streetW, street);
  const boardW = COLS * cell;
  const board = { ...rect(Math.round((streetW - boardW) / 2), playY + street, boardW, boardH), cell };
  const bottomRow = rect(0, H - bottom - bottomH, W, bottomH);

  const backdrop = rect(0, streetR.y, streetW, band);
  const frontsW = 6 * frontW + 5 * FRONT_GAP;
  const frontsX = Math.round((streetW - frontsW) / 2);
  const fronts = Array.from({ length: 6 }, (_, i) => rect(frontsX + i * (frontW + FRONT_GAP), streetR.y + band - frontH, frontW, frontH));

  // The lane stands on the board's edge: the banner and every counter column end where the board begins.
  const laneY = streetR.y + band;
  const laneR = rect(0, laneY, streetW, lane);
  const bannerH = Math.min(lane, 132);
  const banner = rect(STREET_GUTTER, laneY + lane - bannerH, BANNER_W, bannerH);
  const cw = counterWidth(streetW);
  const areaX = STREET_GUTTER + BANNER_W + STREET_GAP;
  const areaW = streetW - areaX - STREET_GUTTER;
  const columns = (n: number) => {
    const total = n * cw + (n - 1) * STREET_GAP;
    const x0 = areaX + Math.max(0, Math.round((areaW - total) / 2));
    return Array.from({ length: n }, (_, i) => rect(x0 + i * (cw + STREET_GAP), laneY, cw, lane));
  };
  const counters = { 2: columns(2), 3: columns(3), 4: columns(4) };
  // A customer: as large as the lane lets a whole head stand over a three-line ticket (BUST_REACH: from
  // the top of the bust's box down to its chin, at scale 1), within the profile's bounds.
  const over = roomy ? 8 : 14;
  const row = roomy ? (lane >= 146 ? 24 : 22) : 21;
  const fit = (lane - ticketHeight(3, row) - 2 + over + 3) / BUST_REACH;
  const customer = { scale: Math.round(clamp(roomy ? 1.2 : 0.9, roomy ? 1.5 : 1.3, fit) * 100) / 100, row, over };

  const gap = roomy ? ROW_GAP_ROOMY : ROW_GAP;
  const inner = W - 2 * ROW_GUTTER - 4 * gap;
  const button = Math.max(1, Math.min(BUTTON_MAX, Math.floor((inner - BASKET_EXTRA) / 5)));
  const basketW = Math.min(button + 2 * BASKET_EXTRA, inner - 4 * button);
  const rowW = basketW + 4 * button + 4 * gap;
  const rowX = Math.max(ROW_GUTTER, Math.round((W - rowW) / 2));
  const basket = rect(rowX, bottomRow.y, basketW, bottomH);
  const buttons = Array.from({ length: 4 }, (_, i) => rect(rowX + basketW + gap + i * (button + gap), bottomRow.y, button, bottomH));

  return { width: W, height: H, insets: { ...insets }, fontScale, roomy, topBar, goalLine, street: streetR, spareAbove: 0, board, spareBelow, bottomRow, play, backdrop, fronts, frontKit, banner, counters, lane: laneR, customer, basket, buttons };
}

/**
 * The play canvas's scale (4.1's last overflow step, `play.scale` < 1, small Androids such as 360 ×
 * 640 with a 48 pt button bar): everything inside the street and the board is laid out in unscaled
 * points and drawn scaled about the play area's top left (0, play.y). These map a screen point or
 * rectangle into those points (the hit test, the touch input, a target outside the canvas such as
 * the Basket) and back (views laid over the canvas, the hint targets). The identity at scale 1.
 */
export function toPlay(l: MergeLayout, x: number, y: number): { x: number; y: number } {
  const s = l.play.scale;
  return s === 1 ? { x, y } : { x: x / s, y: l.play.y + (y - l.play.y) / s };
}

export function fromPlay(l: MergeLayout, x: number, y: number): { x: number; y: number } {
  const s = l.play.scale;
  return s === 1 ? { x, y } : { x: x * s, y: l.play.y + (y - l.play.y) * s };
}

export function rectToPlay(l: MergeLayout, r: Rect): Rect {
  const s = l.play.scale;
  if (s === 1) return r;
  const p = toPlay(l, r.x, r.y);
  return rect(p.x, p.y, r.w / s, r.h / s);
}

export function rectFromPlay(l: MergeLayout, r: Rect): Rect {
  const s = l.play.scale;
  if (s === 1) return r;
  const p = fromPlay(l, r.x, r.y);
  return rect(p.x, p.y, r.w * s, r.h * s);
}

/** The board cell's rectangle (cell i = row × 7 + col), in the play canvas's unscaled points. */
export function cellRect(l: MergeLayout, i: number): Rect {
  const row = Math.floor(i / COLS);
  const col = i % COLS;
  return rect(l.board.x + col * l.board.cell, l.board.y + row * l.board.cell, l.board.cell, l.board.cell);
}

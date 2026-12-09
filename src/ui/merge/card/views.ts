/**
 * What the Loyalty Card's screen and its chip in the top bar show (docs/design/market-round2.md 3,
 * 5.1, 5.3, 5.9), built from the rules' own views (`cardView`, `cardRows`) and the words of
 * ../strings.ts. No figure is worked out here: a count, a reward or what a Claim gives is the
 * rules', printed (the one number made here is the next card's, the rules' own "n + 1", held to
 * `nextCard` by the test). Every amount goes through the one formatter that knows one Lucky Spark
 * from two (`S.card.amount`).
 *
 * Pure: no React. Tested in views.test.ts, each printed figure against the rule that pays it.
 */
import * as R from '../../../engine/merge';
import type { BuyResult } from '../../../modes/merge/actions';
import { grouped, standsQuietly } from '../shop/views';
import { S } from '../strings';

/** An amount of the card in words ("12 Moonstones", "1 Lucky Spark", "45 Moonstones and 2 Lucky Sparks"); '' for nothing. */
export function amountText(stones: number, sparks: number): string {
  return S.card.amount(Math.max(0, stones), grouped(Math.max(0, stones)), Math.max(0, sparks));
}

// ----------------------------------------------------------------------------- the chip in the top bar (5.1)

/** The chip's three states: marks are counting; rewards wait for a Claim; the card is full and everything is claimed. */
export type ChipState = 'marking' | 'waiting' | 'full';

export interface CardChip {
  /** The card is on and has started (until then no chip is on the bar). */
  show: boolean;
  state: ChipState;
  /** The full form's words: the marks since the last reward over the step ("34/60"), or "Next" on a full, claimed card. */
  text: string;
  /** What its badge counts: the rewards that wait ("3", "9+"); '' with none. */
  badge: string;
  /** A full, claimed card: its badge wears an arrow (the way on is "Next card"). */
  arrow: boolean;
  /** What a screen reader is told (5.9). */
  label: string;
}

/** The chip from the rules' `cardView`: a shape for each state, never a tone alone. */
export function cardChip(v: R.CardView): CardChip {
  const show = v.on && v.started;
  if (v.waiting > 0) return { show, state: 'waiting', text: S.card.chip(v.stepDone, v.stepSize), badge: v.waiting > 9 ? '9+' : String(v.waiting), arrow: false, label: S.card.chipWaitLabel(v.waiting) };
  if (v.full) return { show, state: 'full', text: S.card.chipNext, badge: '', arrow: true, label: S.card.chipFullLabel };
  return { show, state: 'marking', text: S.card.chip(v.stepDone, v.stepSize), badge: '', arrow: false, label: S.card.chipLabel(v.stepDone, v.stepSize) };
}

// ----------------------------------------------------------------------------- the summary plate (5.3, 2)

export interface CardSummary {
  /** "Card 3". */
  title: string;
  /** The marks on the card ("1,234 marks"). */
  marks: string;
  /** The meter: the marks since the last reward, of the marks from it to the next; its count ("34/60"). */
  stepDone: number;
  stepSize: number;
  count: string;
  /** Under the meter: how many marks the next reward needs, or that the card is full. */
  toNext: string;
  /**
   * On a full card, what "Next card" does (`nextSentence`): it stands under the meter from the moment
   * the card is full, before any press and whichever button the plate shows then (Claim first, Next
   * card in the same place after it), so the step that cannot be undone is never read for the first
   * time under a finger. '' while the card is not full.
   */
  next: string;
  /** The plate's ONE button: Claim while a Claim would pay something; Next card on a full card with nothing left to claim; else none. */
  button: 'claim' | 'next' | 'none';
  /** What the Claim gives ("8 Moonstones and 1 Lucky Spark"), '' without one. */
  gives: string;
  /** Accessibility: the Claim button ("Claim 8 Moonstones and 1 Lucky Spark."). */
  claimLabel: string;
  /** Accessibility: the plate's top reads its meter's figures ("Card 3. 1,234 marks. 26 marks to the next reward."). */
  label: string;
}

export function cardSummary(v: R.CardView): CardSummary {
  const title = S.card.number(v.n);
  const marks = S.card.marks(grouped(v.marks));
  const toNext = v.full ? S.card.full : S.card.toNext(v.toNext);
  const claim = v.waiting > 0;
  const gives = claim ? amountText(v.claimStones, v.claimSparks) : '';
  return {
    title,
    marks,
    stepDone: v.stepDone,
    stepSize: v.stepSize,
    count: S.card.chip(v.stepDone, v.stepSize),
    toNext,
    next: v.full ? nextSentence(v) : '',
    button: claim ? 'claim' : v.full ? 'next' : 'none',
    gives,
    claimLabel: claim ? S.card.claimLabel(gives) : '',
    label: `${title}. ${marks}. ${toNext}${toNext.endsWith('.') ? '' : '.'}`,
  };
}

// ----------------------------------------------------------------------------- Next card (5.3)

/**
 * What "Next card" does, said in plain text in the summary whenever the card is full, before any
 * press (3.1; while rewards still wait the button under it is Claim, and Next card takes its place
 * after the claim): a Moon Card bought for THIS card and on its way (`cardView.standing`: one bought
 * for an earlier card is not this card's) pays this card's whole Moon side when it arrives; without
 * the Moon Card the step closes this card's Moon side; else it simply begins the next card. The
 * next card's number is the rules' own (`nextCard`: this card's number and one).
 */
export function nextSentence(v: R.CardView): string {
  const next = Math.min(R.COUNT_MAX, v.n + 1);
  if (!v.moon && v.standing > 0) return S.card.nextOnItsWay;
  if (v.nextLeavesMoon) return S.card.nextCloses(next);
  return S.card.nextPlain(next);
}

/** Accessibility: the Next card button holds its sentence ("Next card. Next card closes this card's Moon side. Card 4 has its own."). */
export function nextLabel(v: R.CardView): string {
  return `${S.card.next}. ${nextSentence(v)}`;
}

/** What is said once the next card has begun ("Card 4 begins"), from the rules' event. */
export function nextBegan(n: number): string {
  return S.card.nextBegins(n);
}

// ----------------------------------------------------------------------------- the Moon Card's block (3.2; 5.3, 4)

/** How the Moon Card's block stands: nothing (not sold, and this card has none); for sale; a purchase waits for the store; this card has it. */
export type MoonForm = 'none' | 'sale' | 'waiting' | 'held';

export interface MoonBlock {
  form: MoonForm;
  /** The sentence of 3.2 in its three parts: what the Moon Card is, what a purchase gives now and later (the rules' figures), and that it is for this card only. */
  what: string;
  figures: string;
  only: string;
  /** With its Moon Card: "This card has its Moon Card."; and Moon Cards kept for next cards, or ''. */
  held: string;
  kept: string;
  /**
   * The waiting form's sentence, in the button's place: the purchase made for this card waits for the
   * store; or, where the one that waits was made for an EARLIER card and none for this one, that its
   * arrival pays that card and this card's own can be bought later. '' in every other form.
   */
  waits: string;
  /**
   * An earlier purchase stands, no longer waits, and the button works: buying again is a second
   * purchase (said beside the button). Never where the rules would refuse the Buy (`standsQuietly`:
   * the line would promise a purchase that cannot be made).
   */
  standing: boolean;
}

/**
 * The figures of the Moon Card's sentence, from the rules: what the purchase makes ready at once and
 * what follows as the card fills, with the marks still to go; all of it at once on a full card; none
 * of it yet before the first reward.
 */
export function moonFigures(v: R.CardView): string {
  const now = amountText(v.moonNowStones, v.moonNowSparks);
  const later = amountText(v.moonLaterStones, v.moonLaterSparks);
  // "795 and 11 more" reads right only after "405 Moonstones and 4 Lucky Sparks now": where `now` has not
  // named both currencies, what follows names its own.
  const short = v.moonNowStones > 0 && v.moonNowSparks > 0;
  if (now && later) return S.card.moonNowLater(now, short ? S.card.amountShort(v.moonLaterStones, grouped(v.moonLaterStones), v.moonLaterSparks) : later, grouped(v.toLast));
  if (now) return S.card.moonAllNow(now);
  return S.card.moonAllLater(later, grouped(v.toLast));
}

/**
 * The Moon Card's block from the rules' view of the card and of its product's purchases (`paidView`,
 * whole: the waiting, the count that stands and why a Buy would be refused).
 */
export function moonBlock(v: R.CardView, paid: Pick<R.PaidView, 'standing' | 'waiting' | 'refusal'>): MoonBlock {
  const form: MoonForm = v.moon ? 'held' : !v.moonSold ? 'none' : paid.waiting ? 'waiting' : 'sale';
  // The rules refuse a Buy per product, so a purchase made for an earlier card holds this card's button
  // back too; the sentence in its place then says whose purchase waits (`standing` counts this card's only).
  const earlier = v.standing === 0 && v.standingEarlier > 0;
  return {
    form,
    what: S.card.moonWhat,
    figures: v.moon ? '' : moonFigures(v),
    only: S.card.moonOnly,
    held: v.moon ? S.card.moonHeld : '',
    kept: v.banked > 0 ? S.card.moonKept(v.banked) : '',
    waits: form !== 'waiting' ? '' : earlier ? S.card.moonWaitsEarlier : S.paid.waitingLong,
    standing: form === 'sale' && standsQuietly(paid),
  };
}

/**
 * What the card's screen does the moment its Moon Card is bought (5.3):
 * - `claim`: what the purchase made ready is claimed at once and shown as that claim (the sentence
 *   beside the price said "now");
 * - `say`: it made nothing ready yet (bought before the first reward): one line names the Moon Card;
 * - `nothing`: no grant; or a Moon Card kept for a next card, or paid whole for a card already left
 *   (the Buy's own telling has said those: shop/views.ts `buyTold`); or the screen HAS GONE: a
 *   screen that is not there shows nothing and claims nothing for the player, and the purchase's
 *   receipt says what it made ready to claim (5.6).
 * `here`: the card's screen still stands when the Buy answers.
 */
export type MoonBought = 'claim' | 'say' | 'nothing';

export function moonBought(r: BuyResult, here: boolean): MoonBought {
  if (!here) return 'nothing';
  const g = r.outcome === 'granted' ? r.gave : null;
  if (!g || g.card === null || g.banked || g.stones > 0 || g.sparks > 0) return 'nothing';
  return g.readyStones > 0 || g.readySparks > 0 ? 'claim' : 'say';
}

// ----------------------------------------------------------------------------- the rows (5.3, 5; 5.9)

/** A side of a reward: not reached yet, ready for a Claim, claimed; or locked (the Moon side of a card without its Moon Card, whatever the marks). */
export type SideState = 'notReached' | 'ready' | 'claimed' | 'locked';

export interface SideView {
  state: SideState;
  /** Its amounts, a line each ("45 Moonstones", "2 Lucky Sparks"), each with its picture. */
  lines: readonly { icon: string; text: string }[];
  /** Its word: nothing until it is reached, then "Ready", then "Claimed"; a locked side has its lock and no word. */
  word: string;
}

export interface RowView {
  /** The reward's number, from 1, and the marks it stands at ("270"). */
  i: number;
  at: string;
  reached: boolean;
  free: SideView;
  moon: SideView;
  /** Accessibility: the whole row with each side's state (5.9). */
  label: string;
}

function side(stones: number, sparks: number, state: SideState): SideView {
  const lines: { icon: string; text: string }[] = [];
  if (stones > 0) lines.push({ icon: 'art:moonstone', text: amountText(stones, 0) });
  if (sparks > 0) lines.push({ icon: 'art:spark', text: amountText(0, sparks) });
  return { state, lines, word: state === 'ready' ? S.card.ready : state === 'claimed' ? S.card.claimedMark : '' };
}

/**
 * One reward as its row shows it. `moon`: this card has its Moon Card (the rules' `cardView.moon`);
 * without it the Moon side has ONE look whatever the marks: its amounts and the lock, never
 * "Ready", never counted.
 */
export function rowView(row: R.CardRow, moon: boolean): RowView {
  const freeState: SideState = row.freeTaken ? 'claimed' : row.reached ? 'ready' : 'notReached';
  const moonState: SideState = !moon ? 'locked' : row.moonTaken ? 'claimed' : row.reached ? 'ready' : 'notReached';
  const at = grouped(row.at);
  const words = (stones: number, sparks: number) => amountText(stones, sparks) || grouped(0);
  return {
    i: row.i,
    at,
    reached: row.reached,
    free: side(row.freeStones, row.freeSparks, freeState),
    moon: side(row.moonStones, row.moonSparks, moonState),
    label: S.card.rowLabel(row.i, at, words(row.freeStones, row.freeSparks), S.card.rowStates[freeState], words(row.moonStones, row.moonSparks), S.card.rowStates[moonState]),
  };
}

/** The next three rewards (those not reached yet, the nearest first): none on a full card. */
export function nextRows(rows: readonly R.CardRow[]): R.CardRow[] {
  return rows.filter((r) => !r.reached).slice(0, 3);
}

/** A row's sizes, in points: its text, the pictures beside it, and what each column needs. */
export interface RowMetrics {
  font: number;
  icon: number;
  lock: number;
  /** The marks' column (fixed), and what the free and the Moon column need at least (they share the room that is left in that proportion). */
  left: number;
  free: number;
  moon: number;
}

/** Inside a side's cell, left and right of its content; between the columns; between a picture and its words. */
export const CELL_PAD = 5;
export const COL_GAP = 4;
export const ICON_GAP = 3;
/** The rows' text: 12 pt at font scale 1, and never under this. */
export const ROW_FONT = 12;
export const ROW_FONT_MIN = 10;

/**
 * The sizes at which every row of the card fits `inner` points side by side: the marks, the free
 * side and the Moon side with its lock. The text is as large as the font scale asks (`k`) and
 * shrinks by half points until the longest amount of each column fits on one line (measured with
 * the bars' generous estimate, hud/barMetrics.ts `textWidth`): a row never wraps inside an amount,
 * on a narrow phone at a large font scale either.
 */
export function rowMetrics(inner: number, k: number, rows: readonly R.CardRow[], measure: (text: string, font: number) => number): RowMetrics {
  const views = rows.map((r) => rowView(r, false));
  const widest = (texts: readonly string[], font: number) => texts.reduce((w, t) => Math.max(w, measure(t, font)), 0);
  const ats = views.map((v) => v.at);
  const frees = views.flatMap((v) => v.free.lines.map((l) => l.text));
  const moons = views.flatMap((v) => v.moon.lines.map((l) => l.text));
  const want = Math.max(ROW_FONT_MIN, Math.round(ROW_FONT * k * 2) / 2);
  for (let font = want; ; font -= 0.5) {
    const icon = Math.round(font * 1.25);
    const lock = Math.round(font * 1.05);
    const left = icon + ICON_GAP + widest(ats, font) + 2;
    const free = 2 * CELL_PAD + icon + ICON_GAP + widest(frees, font);
    const moon = 2 * CELL_PAD + icon + ICON_GAP + widest(moons, font) + ICON_GAP + lock;
    if (left + free + moon + 2 * COL_GAP <= inner || font <= ROW_FONT_MIN) return { font, icon, lock, left, free, moon };
  }
}

// ----------------------------------------------------------------------------- what a Claim gave (5.3)

/**
 * What a Claim gave, as the toast's lines: one line ("+405 Moonstones and 4 Lucky Sparks") where
 * the screen is wide enough for it (`fits` measures a line at the toast's size); else a line for the
 * Moonstones and a line for the Lucky Sparks (a toast is one short line and does not wrap).
 */
export function claimToasts(stones: number, sparks: number, fits: (text: string) => boolean): { text: string; icon: string }[] {
  return claimGives(stones, sparks, (text) => fits(S.card.claimed(text))).map((line) => ({ text: S.card.claimed(line.text), icon: line.icon }));
}

/**
 * What a Claim gives, as the lines above its button, each beside its picture: one line ("405
 * Moonstones and 4 Lucky Sparks") where the plate holds it (`fits` measures a line at its size);
 * else a line for the Moonstones and a line for the Lucky Sparks, so a long amount never wraps away
 * from its picture. Nothing for nothing.
 */
export function claimGives(stones: number, sparks: number, fits: (text: string) => boolean): { text: string; icon: string }[] {
  const all = amountText(stones, sparks);
  if (!all) return [];
  if (!(stones > 0 && sparks > 0) || fits(all)) return [{ text: all, icon: stones > 0 ? 'art:moonstone' : 'art:spark' }];
  return [
    { text: amountText(stones, 0), icon: 'art:moonstone' },
    { text: amountText(0, sparks), icon: 'art:spark' },
  ];
}

/** The calm line at the foot of the screen: no clock; on a full card, also where the next card's rewards start. */
export function calmLine(v: R.CardView): string {
  return v.full ? S.card.calmFull : S.card.calm;
}

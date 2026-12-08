/**
 * The play canvas (spec 4.1 to 4.3, 2.5, 3.1; Decisions M56 and M58): the street (dusk backdrop and
 * wire, the six stall fronts, the Festival banner, the counters with their customers and paper
 * tickets) and the 7 × 8 board (cells, shutters, the season's blocks, goods, the gear rail) in ONE
 * Skia canvas drawn from the art kit's atlases, with the drag, tap-tap and the long press
 * (./input.ts) and the beats of the rules' events (./beats.ts, ./usePlayAnim.ts).
 *
 * Built for a steady frame rate: each still layer is a picture re-recorded only when what it shows
 * changes (a signature selected from the store, ./vm.ts); what moves is written by one frame
 * callback on the UI thread; the finger's position lives in a shared value. React renders on a
 * state change, never per frame or per tick. Nothing animates under a spoke.
 *
 * What moves (M58): each stall front squashes and stretches by itself (a picture a front, in a group
 * of its own); a customer bobs, sways, hops when a line of its ticket is filled, and when its ticket
 * is paid a glad twin of it hops and steps away; merges burst into stars of the chain's colour; a
 * run of quick merges is counted and called out (./floats.tsx: words over the canvas); coins leap
 * from a paid ticket to the purse, which bumps as they land (../pop/feel.ts).
 * A filled ticket marks the Loyalty Card (docs/design/market-round2.md 5.2): its mark leaves the
 * FILLED stamp once the stamp has landed and flies to the card's chip in the top bar (the kit's
 * flying icons: nothing new runs in the canvas). Nothing flies to the Moon Pack, ever.
 * Sets the hint targets of its drawn parts (cell:<i>, counter:<j>, banner, front:<c>, shutter:<g>).
 */
import { Atlas, Canvas, Fill, Group, Picture } from '@shopify/react-native-skia';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { makeMutable, useDerivedValue, useSharedValue } from 'react-native-reanimated';
import * as R from '../../../engine/merge';
import { fx } from '../../../services/fx';
import { modeEvents } from '../../../state/modeEvents';
import { useGame } from '../../../state/store';
import { targets } from '../../hints/targets';
import { goodSprite } from '../art/atlas';
import { GOOD_BOX } from '../art/goods.draw';
import { NIGHT } from '../art/palette';
import { filledStampPicture } from '../art/street.draw';
import { holdCard, releaseCard } from '../card/held';
import { cellRect, fromPlay, rectFromPlay, toPlay, type MergeLayout, type Rect } from '../layout';
import { holdPurse, pulse } from '../pop/feel';
import { flyTo } from '../pop/FlyLayer';
import { POP } from '../pop/tokens';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { useMerge } from '../useMerge';
import { spriteTable, usePlayAtlases, type PlayAtlases } from './atlases';
import { beatsFor, setBeatLookups } from './beats';
import { ChipView } from './ChipView';
import { fxSlow } from './devSlow';
import { sprite, TweenQueue, NO_TWEENS, type Tween } from './effects';
import { FloatLayer, floatText } from './floats';
import { centreOf, counterCount, counterParts, hitGeo, FLOAT_LIFT } from './geometry';
import { dropContext, onReturned, usePlayInput } from './input';
import { armedPicture, backdropPicture, bannerPicture, boardsPicture, letterText, bustPicture, cellsPicture, EMPTY_TICKET, floatingPicture, frontBadge, frontPicture, glowPicture, goodsPicture, happyPicture, outlinePicture, paidTicketPicture, ticketLitPicture, ticketPicture, type TicketVM } from './pictures';
import { LEAVE_SLOTS, NO_DRAG, PAID_SLOTS, usePlayAnim, type DragState, type Mark, type PlayAnim } from './usePlayAnim';
import { backdropSig, bannerSig, bannerVM, cellKinds, cellsSig, coins, frontsSig, frontsVM, railColumns, shutterTags, ticketSig, ticketVM } from './vm';

const NO_BOARD: R.Cell[] = [];
const NO_ARR: number[] = [];
const NO_XF: { translateY: number }[] = [];
/** A merge within this long of the last one carries the streak on (M58). */
const STREAK_MS = 2800;
/**
 * A filled ticket's mark (5.2): it leaves the FILLED stamp once the stamp has landed, this long after
 * the drop, flies this long, and so is on the chip 0.80 s after the drop: before the coins leave the
 * ticket (0.86 s). The dragon's second and third marks follow at the kit's stagger. A landing nobody
 * announced is taken as made this long after the mark left (0.86 s after the drop at the latest).
 */
const MARK_LEAVES_MS = 300;
const MARK_FLIGHT_MS = 500;
const MARK_LANDED_MS = 560;
/** The one line that introduces the card rises after the ticket's pay figure has gone, ms after the drop. */
const CARD_BEGINS_MS = 1500;

/** The merge config and game right now, or null. */
function now(): { cfg: R.MergeConfig; g: R.MergeGame } | null {
  const { cfg, game } = useGame.getState();
  const g = game as R.MergeGame;
  return R.isMerge(cfg) && g.merge ? { cfg, g } : null;
}

/** Where things fly to on a counter of the bars: its icon, at the left of its rectangle. */
function pointOf(key: string, fallback: { x: number; y: number }): { x: number; y: number } {
  const r = targets.get(key);
  return r ? { x: r.x + Math.min(r.width / 2, 18), y: r.y + r.height / 2 } : fallback;
}

type Snap = { pic: ReturnType<typeof paidTicketPicture>; key: number } | null;

export function PlayCanvas({ layout }: { layout: MergeLayout }) {
  const L = layout;
  const A = usePlayAtlases(L.frontKit);
  const spoke = useMergeUi((s) => s.spoke);
  const armed = useMergeUi((s) => s.armed);
  const chip = useMergeUi((s) => s.chip);
  const active = spoke === null;

  // --- what the rules say, as signatures (strings compare by value; the layers re-record on a change)
  const board = useMerge((_c, g) => g.merge.board, NO_BOARD);
  const nCounters = useMerge((_c, g) => g.merge.counters.length, 2);
  const sigFronts = useMerge((c, g) => frontsSig(c, g), '');
  const sigBanner = useMerge((_c, g) => bannerSig(g), '');
  const sigCells = useMerge((c, g) => cellsSig(c, g), '');
  const sigBack = useMerge((_c, g) => backdropSig(g), '');
  const sigT0 = useMerge((c, g) => ticketSig(c, g, 0), '-');
  const sigT1 = useMerge((c, g) => ticketSig(c, g, 1), '-');
  const sigT2 = useMerge((c, g) => ticketSig(c, g, 2), '-');
  const sigT3 = useMerge((c, g) => ticketSig(c, g, 3), '-');
  // The Master's Seal: the FILLED stamp is gold (market-monetization.md).
  const gold = useMerge((c, g) => R.owns(c, g, 'seal'), false);
  const n = counterCount(nCounters);
  const columns = L.counters[n];
  const geo = useMemo(() => hitGeo(L, n), [L, n]);

  // --- the held good (dragged) and the cells a good is flying into
  const [held, setHeld] = useState<number | null>(null);
  const hiddenRef = useRef(new Map<number, number>());
  const [hideVer, setHideVer] = useState(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hide = useCallback((list: { cell: number; ms: number }[]) => {
    if (!list.length) return;
    const t = Date.now();
    for (const h of list) hiddenRef.current.set(h.cell, Math.max(hiddenRef.current.get(h.cell) ?? 0, t + h.ms));
    setHideVer((v) => v + 1);
    const next = Math.min(...[...hiddenRef.current.values()]) - t;
    if (hideTimer.current) clearTimeout(hideTimer.current);
    const sweep = () => {
      const at = Date.now();
      for (const [cell, until] of hiddenRef.current) if (until <= at + 8) hiddenRef.current.delete(cell);
      setHideVer((v) => v + 1);
      if (hiddenRef.current.size) hideTimer.current = setTimeout(sweep, Math.max(16, Math.min(...[...hiddenRef.current.values()]) - Date.now()));
      else hideTimer.current = null;
    };
    hideTimer.current = setTimeout(sweep, Math.max(16, next));
  }, []);
  useEffect(() => () => void (hideTimer.current && clearTimeout(hideTimer.current)), []);

  // --- shared values: the finger and the moments queue
  const drag = useSharedValue<DragState>(NO_DRAG);
  const tweenSv = useMemo(() => makeMutable<Tween[]>(NO_TWEENS), []);
  const queue = useMemo(() => new TweenQueue((list) => (tweenSv.value = list)), [tweenSv]);
  const itemsTable = useMemo(() => (A ? spriteTable(A.items) : {}), [A]);
  const fxTable = useMemo(() => (A ? spriteTable(A.fx) : {}), [A]);
  const anim = usePlayAnim(tweenSv, drag, itemsTable, A?.items.density ?? 1, fxTable, A?.fx.density ?? 1, active);

  // --- paid tickets: their snapshot under the FILLED stamp, and their customers' glad send-off (two slots each)
  const [paid, setPaid] = useState<Snap[]>([null, null]);
  const [leaving, setLeaving] = useState<Snap[]>([null, null]);
  const paidSlot = useRef(0);
  const streak = useRef({ n: 0, at: 0 });
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  const later = useCallback((ms: number, fn: () => void) => {
    const id = setTimeout(() => {
      timers.current.delete(id);
      fn();
    }, ms * fxSlow);
    timers.current.add(id);
  }, []);
  useEffect(() => {
    const all = timers.current;
    return () => all.forEach((id) => clearTimeout(id));
  }, []);

  // --- the beats of the rules' events
  const layoutRef = useRef(L);
  layoutRef.current = L;
  const nRef = useRef(n);
  nRef.current = n;
  const atlasRef = useRef(A);
  atlasRef.current = A;
  useEffect(() => {
    const off = modeEvents.subscribe((raw) => {
      const st = now();
      if (!st) return;
      const events = raw as R.MergeEvent[];
      const lay = layoutRef.current;
      const m = st.g.merge;
      setBeatLookups(
        (cell) => (R.isGood(m.board[cell]) ? (m.board[cell] as R.Good) : null),
        (j, line) => m.counters[j]?.ticket?.lines[line] ?? null,
        (line) => m.festival.lines[line] ?? null,
        (j) => m.counters[j]?.ticket?.lines.length ?? 3,
      );
      // The purse and the Book button are screen points; the beats fly in the canvas's own points.
      const ps = pointOf('purse', { x: lay.topBar.x + 26, y: lay.topBar.y + lay.topBar.h / 2 });
      const bs = pointOf('button:book', centreOf(lay.buttons[0]));
      const purse = toPlay(lay, ps.x, ps.y);
      const book = toPlay(lay, bs.x, bs.y);
      const b = beatsFor(events, {
        L: lay,
        counters: nRef.current,
        purse,
        book,
        from: dropContext.from,
        fromCell: dropContext.fromCell,
        bannerLines: !!m.chains[2]?.open,
        paidSlot: paidSlot.current,
      });
      const screen = (p: { x: number; y: number }) => fromPlay(lay, p.x, p.y);
      if (b.paid.length) {
        const cols = lay.counters[counterCount(m.counters.length)];
        const atlases = atlasRef.current;
        const customers = st.cfg.merge.tickets.customers;
        const snaps: { slot: number; ticket: Snap; bust: Snap }[] = [];
        for (const p of b.paid) {
          const r = cols[p.counter];
          if (!r) continue;
          const vm: TicketVM = {
            kind: 'ticket',
            gold: p.ticket.gold,
            lines: p.ticket.lines.map((l) => ({ c: l.c, k: l.k, filled: true, stretch: false })),
            price: coins(st.cfg, p.coins),
            species: customers[p.ticket.customer % Math.max(1, customers.length)] ?? customers[0],
            coat: p.ticket.coat,
          };
          const key = Date.now() + p.slot;
          snaps.push({ slot: p.slot, ticket: { pic: paidTicketPicture(r, lay.customer, vm, S.play.newLine), key }, bust: atlases ? { pic: happyPicture(atlases, lay.customer, vm), key } : null });
          paidSlot.current = (p.slot + 1) % PAID_SLOTS;
          // What it paid rises from the ticket as the stamp lands.
          const at = screen(p.at);
          floatText({ text: S.play.payGain(vm.price), x: at.x, y: at.y - 4, size: p.ticket.gold ? 24 : 20, color: POP.gold, rise: 46, hold: 700, delay: 260 });
        }
        setPaid((prev) => {
          const next = prev.slice();
          for (const s of snaps) next[s.slot] = s.ticket;
          return next;
        });
        setLeaving((prev) => {
          const next = prev.slice();
          for (const s of snaps) next[s.slot % LEAVE_SLOTS] = s.bust;
          return next;
        });
      }
      // A run of quick merges: counted beside each merge, called out at its landmarks.
      for (const mg of b.merges) {
        const t = Date.now();
        streak.current = { n: t - streak.current.at <= STREAK_MS * fxSlow ? streak.current.n + 1 : 1, at: t };
        const run = streak.current.n;
        const at = screen(mg.at);
        if (mg.lucky) floatText({ text: S.play.lucky, x: at.x, y: at.y - lay.board.cell * 0.55, size: 17, color: POP.gold, rise: 30 });
        else if (run >= 2) floatText({ text: S.play.streakCount(run), x: at.x + lay.board.cell * 0.3, y: at.y - lay.board.cell * 0.5, size: Math.min(20, 13 + run * 0.5), color: run >= 8 ? POP.gold : POP.white, rise: 26, hold: 320 });
        const call = S.play.streakCalls.find(([len]) => len === run);
        if (call) {
          const mid = screen({ x: lay.board.x + lay.board.w / 2, y: lay.board.y + lay.board.cell * 1.6 });
          floatText({ text: call[1], x: mid.x, y: mid.y, size: Math.min(40, 28 + run * 0.6), color: POP.gold, rise: 40, big: true });
          fx.play('combo');
        }
      }
      for (const e of events) {
        if (e.type === 'discovery') {
          // A good made for the first time is named where it was made (its stamp flies to the Book, beats.ts).
          const name = st.cfg.merge.chains[e.good.c]?.tiers[e.good.k - 1];
          const last = b.merges[b.merges.length - 1];
          if (name && last) {
            const at = screen(last.at);
            floatText({ text: S.play.newGood(name), x: Math.max(110, Math.min(lay.width - 110, at.x)), y: at.y + lay.board.cell * 0.62, size: 14, color: POP.moon, rise: -6, hold: 900, delay: 180 });
          }
        } else if (e.type === 'lanternLit') {
          const mid = screen({ x: lay.street.x + lay.street.w / 2, y: lay.lane.y + 10 });
          floatText({ text: S.play.lanternLit(e.n), x: mid.x, y: mid.y, size: 22, color: POP.gold, rise: 26, big: true, hold: 1100 });
        } else if (e.type === 'stones' && (e.from === 'lantern' || e.from === 'season' || e.from === 'start') && e.amount > 0) {
          // Moonstones earned on the street fly to their pill.
          flyTo({ icon: 'art:moonstone', from: screen({ x: lay.street.x + lay.street.w / 2, y: lay.lane.y + 30 }), to: ['stones'], count: Math.min(8, e.amount), pulse: 'stones' });
        } else if (e.type === 'cardMark') {
          // The ticket marked the Loyalty Card (5.2): its mark leaves the FILLED stamp (the middle of the
          // paid ticket) once the stamp has landed, one mark for each it made (three for the dragon's).
          const p = b.paid[b.paid.length - 1];
          const col = p ? lay.counters[counterCount(m.counters.length)][p.counter] : undefined;
          const from = screen(p && col ? centreOf(counterParts(col, lay.customer, p.ticket.lines.length).ticket) : { x: lay.street.x + lay.street.w / 2, y: lay.lane.y + 30 });
          const { marks, reward } = e;
          // Until it lands the chip and the Shop tile's badge show the card as it was (../card/held.ts).
          holdCard(MARK_LEAVES_MS * fxSlow + MARK_LANDED_MS);
          later(MARK_LEAVES_MS, () => {
            // Where it lands is decided as it leaves: the card's chip; with the chip absent, the Shop
            // tile, and then only for a mark that reached a reward (the tile bumps once, then wears its
            // badge). Nothing flies while a sheet or a full screen is open.
            const ui = useMergeUi.getState();
            const to = ui.sheet !== null || ui.spoke !== null ? null : targets.get('loyalty') ? 'loyalty' : reward > 0 ? 'button:shop' : null;
            if (to === null) {
              releaseCard();
              return;
            }
            const key = to === 'loyalty' ? 'loyalty' : 'shop';
            flyTo({ icon: 'art:mark', from, to: [to], count: to === 'loyalty' ? marks : 1, pulse: key, duration: MARK_FLIGHT_MS });
            // As the first mark lands (the fly layer bumps the control then): the bars show the card as it
            // is now, and a mark that reached a reward chimes, with no haptic (it is not the finger's).
            let landed = false;
            const land = () => {
              if (landed) return;
              landed = true;
              off();
              releaseCard();
              if (reward > 0) fx.play('combo', { haptic: false });
            };
            const off = pulse.subscribe(key, land);
            // A landing nobody announced (the piece was taken for another flight): by the clock.
            later(MARK_LANDED_MS / fxSlow, land);
          });
        } else if (e.type === 'cardBegan') {
          // The ticket that starts the card (once in a game): one line leaves it after its pay figure.
          const p = b.paid[b.paid.length - 1];
          const at = p ? screen(p.at) : screen({ x: lay.street.x + lay.street.w / 2, y: lay.lane.y + 30 });
          floatText({ text: S.card.begins, x: Math.max(134, Math.min(lay.width - 134, at.x)), y: at.y - 4, size: 16, color: POP.white, rise: 44, hold: 2400, delay: CARD_BEGINS_MS });
        }
        // `moonPackAdd`: nothing flies to the Moon Pack and nothing sounds for it, on purpose (5.2: a flying
        // Moonstone means "you just received Moonstones"; what is in the Moon Pack is not the player's).
      }
      hide(b.hide);
      queue.push(b.tweens);
      for (const snd of b.sounds) later(snd.ms, () => fx.play(snd.key, { haptic: false }));
      for (const ld of b.lands) later(ld.ms, () => pulse.emit('purse', ld.strength));
      // The purse's figure waits for the first coin to land, then counts up (the purse itself has the coins already).
      if (b.paid.length && b.lands.length) holdPurse(b.paid.reduce((a, p) => a + p.coins, 0), Math.min(...b.lands.map((ld) => ld.ms)) * fxSlow);
    });
    onReturned((cell, at) => {
      const st = now();
      const g = st?.g.merge.board[cell] ?? null;
      const lay = layoutRef.current;
      if (!st || !R.isGood(g)) return;
      const cs = lay.board.cell / (GOOD_BOX * 2);
      const to = { x: lay.board.x + (cell % 7) * lay.board.cell + lay.board.cell / 2, y: lay.board.y + Math.floor(cell / 7) * lay.board.cell + lay.board.cell / 2 };
      queue.push([sprite(0, goodSprite(g.c, g.k), at, to, 0.2, { a0: cs * 1.12, a1: cs })]);
      hide([{ cell, ms: 200 }]);
    });
    return () => {
      off();
      onReturned(() => {});
    };
  }, [queue, hide, later]);

  const input = usePlayInput(L, geo, drag, setHeld);

  // --- the still layers
  const back = useMemo(() => {
    const st = now();
    return backdropPicture(L, st ? railColumns(st.g) : NO_ARR, st?.g.merge.lanterns.length ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, sigBack]);
  const banner = useMemo(() => {
    const st = now();
    return bannerPicture(L, A, st ? bannerVM(st.g) : { lines: [], showLines: false, lit: false, count: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, A, sigBanner]);
  const boards = useMemo(() => boardsPicture(L, columns), [L, columns]);
  const cells = useMemo(() => {
    const st = now();
    return cellsPicture(L, A, st ? cellKinds(st.cfg, st.g) : [], st ? shutterTags(st.cfg, st.g) : []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, A, sigCells]);
  const goods = useMemo(() => {
    const hidden = new Set(hiddenRef.current.keys());
    if (held !== null) hidden.add(held);
    return goodsPicture(L, A, board, hidden);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, A, board, held, hideVer]);
  // Matches glow while a good is held or armed (4.2).
  const focus = held ?? armed;
  const glows = useMemo(() => {
    const st = now();
    if (focus === null || !st) return null;
    const codes = R.targetsFor(st.cfg, st.g, focus);
    const cellsLit = codes.filter((c) => c >= 0 && c < R.BOARD_CELLS);
    const cols = codes
      .filter((c) => c >= R.TARGET_COUNTER && c < R.TARGET_COUNTER + 4)
      .map((c) => ({ r: columns[c - R.TARGET_COUNTER], lines: st.g.merge.counters[c - R.TARGET_COUNTER]?.ticket?.lines.length ?? 3 }))
      .filter((x): x is { r: Rect; lines: number } => !!x.r);
    return glowPicture(L, A, cellsLit, cols, codes.includes(R.TARGET_FESTIVAL));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, A, focus, board, sigT0, sigT1, sigT2, sigT3, sigBanner, columns]);
  const ring = useMemo(() => (armed !== null && held === null ? armedPicture(L, A, armed) : null), [L, A, armed, held]);
  const floating = useMemo(() => {
    const st = now();
    const g = (held !== null ? st?.g.merge.board[held] : null) ?? null;
    return A && R.isGood(g) ? floatingPicture(A, g.c, g.k, L.board.cell) : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [A, held, L]);
  const outlines = useMemo(() => {
    return [outlinePicture(L.board.cell, L.board.cell), outlinePicture(columns[0].w, columns[0].h), outlinePicture(L.banner.w, L.banner.h), outlinePicture(L.basket.w, L.basket.h)];
  }, [L, columns]);
  const stampPic = useMemo(() => filledStampPicture(letterText(S.play.filled), 22, gold), [gold]);

  // --- the standing marks: an arrow on every stall front that sells something the purse covers now (M56)
  useEffect(() => {
    const st = now();
    if (!st || !A) {
      anim.marks.value = [];
      return;
    }
    const marks: Mark[] = [];
    frontsVM(st.cfg, st.g).forEach((f, c) => {
      const at = f.up ? frontBadge(L, A.kit, c) : null;
      if (at) marks.push({ s: 'badge-up', x: at.x, y: at.y, a: at.a });
    });
    anim.marks.value = marks;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, A, sigFronts, anim]);

  // --- hint targets of the drawn parts (src/ui/hints/targets.ts)
  useEffect(() => {
    const keys: string[] = [];
    const set = (k: string, r: Rect) => {
      keys.push(k);
      const q = rectFromPlay(L, r);
      targets.set(k, { x: q.x, y: q.y, width: q.w, height: q.h });
    };
    for (let i = 0; i < R.BOARD_CELLS; i++) set(`cell:${i}`, cellRect(L, i));
    columns.forEach((r, j) => set(`counter:${j}`, r));
    set('banner', L.banner);
    L.fronts.forEach((r, c) => set(`front:${c}`, r));
    const st = now();
    if (st) R.mergeParams(st.cfg, st.g).shutters.forEach((s, gi) => s && set(`shutter:${gi}`, cellRect(L, s.cell)));
    return () => keys.forEach((k) => targets.set(k, null));
  }, [L, columns, sigCells]);

  // The floating good (it leans into its move) and the outline under the finger: off screen when no drag runs
  // (a Group's opacity does not hide a Picture on the web).
  const tilt = anim.tilt;
  const floatXf = useDerivedValue(() => (drag.value.on ? [{ translateX: drag.value.x }, { translateY: drag.value.y - FLOAT_LIFT }, { rotate: tilt.value }] : [{ translateX: -9999 }, { translateY: -9999 }]));
  const outXf1 = useDerivedValue(() => outlineAt(drag.value, 1));
  const outXf2 = useDerivedValue(() => outlineAt(drag.value, 2));
  const outXf3 = useDerivedValue(() => outlineAt(drag.value, 3));
  const outXf4 = useDerivedValue(() => outlineAt(drag.value, 4));
  const outXfs = [outXf1, outXf2, outXf3, outXf4];

  const playXf = useMemo(() => (L.play.scale === 1 ? NO_XF : [{ translateY: L.play.y }, { scale: L.play.scale }, { translateY: -L.play.y }]), [L]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Fill color={NIGHT.indigo} />
        {/* 4.1's last overflow step: the street and the board drawn scaled about the play area's top left (identity at scale 1). */}
        <Group transform={playXf}>
          <Picture picture={back} />
          <Fronts L={L} A={A} sig={sigFronts} anim={anim} />
          <Picture picture={boards} />
          <Counters L={L} A={A} columns={columns} sigs={[sigT0, sigT1, sigT2, sigT3]} anim={anim} />
          {[0, 1].map((s) =>
            leaving[s] ? (
              <Group key={`l${leaving[s]!.key}`} transform={anim.leaveXf[s]} opacity={anim.leaveOp[s]} layer>
                <Picture picture={leaving[s]!.pic} />
              </Group>
            ) : null,
          )}
          <Picture picture={banner} />
          <Picture picture={cells} />
          {glows ? (
            <Group opacity={anim.glow} layer>
              <Picture picture={glows} />
            </Group>
          ) : null}
          <Picture picture={goods} />
          {ring ? (
            <Group opacity={anim.glow} layer>
              <Picture picture={ring} />
            </Group>
          ) : null}
          {[0, 1].map((s) =>
            paid[s] ? (
              <Group key={paid[s]!.key} transform={anim.paidXf[s]} opacity={anim.paidOp[s]} layer>
                <Picture picture={paid[s]!.pic} />
                <Group transform={anim.stamp[s]} opacity={anim.stampOp[s]} layer>
                  <Picture picture={stampPic} />
                </Group>
              </Group>
            ) : null,
          )}
          {A ? <Atlas image={A.items.image} sprites={anim.rcI} transforms={anim.xfI} colors={anim.colI} colorBlendMode="modulate" /> : null}
          {A ? <Atlas image={A.fx.image} sprites={anim.rcF} transforms={anim.xfF} colors={anim.colF} colorBlendMode="modulate" /> : null}
          {outXfs.map((xf, i) => (
            <Group key={i} transform={xf}>
              <Picture picture={outlines[i]} />
            </Group>
          ))}
          {floating ? (
            <Group transform={floatXf}>
              <Picture picture={floating} />
            </Group>
          ) : null}
        </Group>
      </Canvas>
      <View style={[styles.touch, { left: L.play.x, top: L.play.y, width: L.play.w, height: L.play.h }]} {...input.responder} />
      <FloatLayer />
      {chip !== null ? <ChipView layout={L} cell={chip} /> : null}
    </View>
  );
}

/** The outline of kind `k` at the target under the finger, or off screen. */
function outlineAt(d: DragState, k: number): { translateX: number }[] | { translateY: number }[] | any[] {
  'worklet';
  return d.on && d.tk === k ? [{ translateX: d.tx }, { translateY: d.ty }] : [{ translateX: -9999 }, { translateY: -9999 }];
}

/** The six stall fronts: a picture each (one stall's change re-records one front), each in a group that squashes and stretches about its foot. */
const Fronts = memo(function Fronts({ L, A, sig, anim }: { L: MergeLayout; A: PlayAtlases | null; sig: string; anim: PlayAnim }) {
  const sigs = sig.split('|');
  return (
    <>
      {L.fronts.map((_r, c) => (
        <FrontLayer key={c} L={L} A={A} c={c} sig={sigs[c] ?? ''} anim={anim} />
      ))}
    </>
  );
});

const FrontLayer = memo(function FrontLayer({ L, A, c, sig, anim }: { L: MergeLayout; A: PlayAtlases | null; c: number; sig: string; anim: PlayAnim }) {
  const pic = useMemo(() => {
    const st = now();
    return frontPicture(L, A, c, st ? frontsVM(st.cfg, st.g)[c] : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [L, A, c, sig]);
  const r = L.fronts[c];
  const origin = useMemo(() => ({ x: r.x + r.w / 2, y: r.y + r.h }), [r]);
  return (
    <Group transform={anim.front[c]} origin={origin}>
      <Picture picture={pic} />
    </Group>
  );
});

/** The counters: a customer (or the paper dragon) alive behind each ticket; the ticket shakes and lights its rows on a wrong good. */
const Counters = memo(function Counters({ L, A, columns, sigs, anim }: { L: MergeLayout; A: PlayAtlases | null; columns: Rect[]; sigs: string[]; anim: PlayAnim }) {
  return (
    <>
      {columns.map((r, j) => (
        <CounterLayer key={j} L={L} r={r} j={j} A={A} sig={sigs[j]} anim={anim} />
      ))}
    </>
  );
});

const CounterLayer = memo(function CounterLayer({ L, r, j, A, sig, anim }: { L: MergeLayout; r: Rect; j: number; A: PlayAtlases | null; sig: string; anim: PlayAnim }) {
  const vm = useMemo(() => {
    const st = now();
    return st ? ticketVM(st.cfg, st.g, j) : EMPTY_TICKET;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, j]);
  const K = L.customer;
  const lines = vm.kind === 'ticket' ? vm.lines.length : 2;
  const bust = useMemo(() => bustPicture(r, K, A, vm), [r, K, A, vm]);
  const ticket = useMemo(() => ticketPicture(r, K, vm, { settingUp: S.play.settingUp, newLine: S.play.newLine }), [r, K, vm]);
  const lit = useMemo(() => ticketLitPicture(r, K, vm.lines.length), [r, K, vm.lines.length]);
  // The customer turns about the foot of its bust (where the ticket covers it); the ticket swells about its middle.
  const parts = useMemo(() => counterParts(r, K, lines), [r, K, lines]);
  const bustAt = useMemo(() => ({ x: parts.bust.x, y: parts.ticket.y + 6 }), [parts]);
  const ticketAt = useMemo(() => centreOf(parts.ticket), [parts]);
  return (
    <Group>
      <Group transform={anim.bust[j]} origin={bustAt}>
        <Picture picture={bust} />
      </Group>
      <Group transform={anim.ticket[j]} origin={ticketAt}>
        <Picture picture={ticket} />
        <Group transform={anim.litXf[j]}>
          <Group opacity={anim.lit[j]} layer>
            <Picture picture={lit} />
          </Group>
        </Group>
      </Group>
    </Group>
  );
});

const styles = StyleSheet.create({
  touch: { position: 'absolute' },
});

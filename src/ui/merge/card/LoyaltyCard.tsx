/**
 * The Loyalty Card's screen (Decision M61; docs/design/market-round2.md 3, 5.3): a full screen of
 * its own (uiState spoke `card`), opened by the card's chip in the top bar and from the Shop's
 * Offers. The Shop's header pattern (the red back square, the title fitted to its room) with a
 * Moonstone pill of its own, `loyalty:stones`, where what a Claim gives flies to.
 *
 * ONE scroll that opens at its top, in this order:
 * 1. what marks the card (no purchase does);
 * 2. the summary plate: the card's number, its marks, the meter to the next reward and how many
 *    marks it needs, the Lucky Sparks held, and its ONE button: a jade Claim (what it gives stands
 *    in plain words above it) while a Claim would pay something; "Next card" on a full card with
 *    nothing left to claim. Both stand in one place, so what Next card does is said under the
 *    meter from the moment the card is full (already above Claim), and Next card is quiet for a
 *    moment after it appears;
 * 3. "Next": the next three rewards;
 * 4. the Moon Card's block: what it adds, in the rules' figures, beside the store's price; the
 *    waiting sentence instead of the button while a purchase waits for the store; a purchase that
 *    "has not arrived" in a row of its own above it;
 * 5. "The whole card": the thirty rewards, a free side and a Moon side each;
 * 6. one calm line: no clock.
 *
 * Section 5.0 for the Moon Card: its button's label is the store's price and nothing else; no
 * pulse, no shine, no bump, no sound, nothing that opens by itself. Its button and "Next card" are
 * the same size: neither is the larger.
 *
 * No figure of its own: every count and reward is the rules' (`cardView`, `cardRows` through
 * ./views.ts), what a Claim gave is the rules' own event, the price is the store's string. State
 * changes only through the store's actions (mergeActions).
 */
import { memo, useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as R from '../../../engine/merge';
import { mergeActions, type BuyResult } from '../../../modes/merge/actions';
import { modeEvents } from '../../../state/modeEvents';
import { useOverlay } from '../../kit';
import { MergeIcon } from '../art/MergeIcon';
import { textWidth } from '../hud/barMetrics';
import { say } from '../overlays/say';
import { PopBackdrop } from '../pop/Backdrop';
import { flyTo } from '../pop/FlyLayer';
import { ArmButton, PopButton, PopSquare, usePopScale, type PressPoint } from '../pop/PopButton';
import { Badge, Heading, Meter, Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { EDGE, POP, fade } from '../pop/tokens';
import { NO_SELECT } from '../sheets/parts';
import { CountPill } from '../shop/parts';
import { QuotedPrice, ShopScope, quotedProduct, sz, toastFits, useShop, type QuotedThing } from '../shop/scope';
import { closeSpoke } from '../spokes/SpokeFrame';
import { S } from '../strings';
import { SCROLL_TOUCH } from '../uiState';
import { useCardRows, useCardView, useMerge, usePaid, useStones } from '../useMerge';
import { CELL_PAD, COL_GAP, ICON_GAP, amountText, calmLine, cardSummary, claimGives, claimToasts, moonBlock, moonBought, nextBegan, nextLabel, nextRows, rowMetrics, rowView, type RowMetrics, type SideView } from './views';

/** Where the Moonstones of a Claim fly to: this screen's own pill, then the top bar's. */
const LOYALTY_STONES = ['loyalty:stones', 'stones'] as const;
const MOON_CARD: QuotedThing = { kind: 'moonCard' };
/** The body's side padding and a plate's inner padding, in points (the rows' room is worked out from them). */
const BODY_PAD = 12;
const TABLE_PAD = 6;
/** The summary plate's inner padding (less on a short phone), and the gap between a line of what a Claim gives and its picture. */
const SUMMARY_PAD = 10;
const SUMMARY_PAD_DENSE = 8;
const GIVES_GAP = 5;
/** How long "Next card" stays armed for its second press, ms (counted from the press that armed it). */
const NEXT_HOLD_MS = 8000;
/**
 * The quiet time of "Next card", ms: it stands where Claim stood a moment ago, so a press this soon
 * after it appeared, or after it armed, does nothing (the kit's rule, ../pop/arm.ts). The taps meant
 * for Claim, and a double tap, never begin the next card.
 */
const NEXT_QUIET_MS = 700;

/** A short phone (360 x 640, 375 x 667): the plates take less air, so that Claim, the next three rewards and the Moon Card's price stand on the first screen. */
function useDense(): boolean {
  return useWindowDimensions().height < 700;
}

// ----------------------------------------------------------------------------- claiming

/** What the rules' events of one action say a Claim gave, and the card that began. */
function listen(act: () => boolean): { ok: boolean; stones: number; sparks: number; claimed: boolean; began: number | null } {
  const out = { ok: false, stones: 0, sparks: 0, claimed: false, began: null as number | null };
  const off = modeEvents.subscribe((events) => {
    for (const e of events as readonly R.MergeEvent[]) {
      if (e.type === 'cardClaimed') {
        out.claimed = true;
        out.stones += e.stones;
        out.sparks += e.sparks;
      } else if (e.type === 'cardNext') out.began = e.n;
    }
  });
  try {
    out.ok = act();
  } finally {
    off();
  }
  return out;
}

/**
 * Says what was claimed where it was pressed: the Moonstones fly to this screen's pill, and the
 * toast names the amount (the Lucky Sparks are named there only: nothing flies for them).
 */
function useTold(): { claimed(stones: number, sparks: number, at: PressPoint): void; line(text: string, icon?: string): void } {
  const { k, toast, stonesTo } = useShop();
  const { width } = useWindowDimensions();
  return useMemo(() => {
    const fits = (text: string) => toastFits(text, k, width);
    return {
      claimed(stones: number, sparks: number, at: PressPoint) {
        if (stones > 0) flyTo({ icon: 'art:moonstone', from: at, to: stonesTo, count: Math.min(10, stones), pulse: 'stones' });
        for (const t of claimToasts(stones, sparks, fits)) toast(t.text, t.icon);
      },
      // A short line is a toast; one the screen cannot hold on a line is said in a notice plate, which wraps.
      line(text: string, icon?: string) {
        if (fits(text)) toast(text, icon);
        else say(text, icon);
      },
    };
  }, [k, toast, stonesTo, width]);
}

// ----------------------------------------------------------------------------- Next card
// "Next card" cannot be undone, so it is the kit's ArmButton: the first press arms it ("Tap again",
// for 8 s), the second acts, and without one it goes back by itself. It takes Claim's place in the
// plate once the claim is taken, so (5.3):
// - what it does stands in plain text under the meter from the moment the card is full, while the
//   button under it is still Claim (`cardSummary().next`), never on the button's second line;
// - a press in its quiet time (700 ms after it appeared, and after it armed) does nothing: three fast
//   taps on Claim take the claim and nothing more;
// - armed it keeps its own gold: jade is Claim's tone in this very place (M56: jade is free, collect).
//   The label "Tap again" and what a screen reader is told say that it is armed.
// Arming changes nothing but this button (no pulse, nothing else moves); its label holds what the
// step does in both states (`nextLabel`).

// ----------------------------------------------------------------------------- the summary plate

function Summary({ v }: { v: R.CardView }) {
  const { k } = useShop();
  const told = useTold();
  const s = cardSummary(v);
  const sparks = useMerge((_c, g) => g.merge.luckySparks, 0);
  const kk = Math.min(1.1, k);
  const dense = useDense();
  const { width } = useWindowDimensions();
  // What a Claim gives: one line beside its picture where the plate holds it, else a line for each currency with its own picture.
  const givesFont = sz(13, k);
  const givesIcon = sz(18, kk);
  const givesRoom = width - 2 * BODY_PAD - 2 * EDGE - 2 * (dense ? SUMMARY_PAD_DENSE : SUMMARY_PAD) - givesIcon - GIVES_GAP;
  const gives = claimGives(v.claimStones, v.claimSparks, (text) => textWidth(text, givesFont, true) <= givesRoom);
  const claim = (at: PressPoint) => {
    const got = listen(() => mergeActions.claimCard());
    if (got.ok) told.claimed(got.stones, got.sparks, at);
  };
  const next = (at: PressPoint) => {
    const got = listen(() => mergeActions.nextCard());
    if (!got.ok) return;
    if (got.claimed) told.claimed(got.stones, got.sparks, at);
    if (got.began !== null) told.line(nextBegan(got.began), 'art:loyalty');
  };
  return (
    <Plate color={POP.panel} lip={POP.panelDeep} depth={5} radius={18} inner={[styles.summary, dense ? styles.summaryDense : null]}>
      <View style={styles.sumTop}>
        <MergeIcon icon="art:loyalty" size={sz(54, kk)} />
        <View style={styles.sumWords}>
          <View style={styles.sumHead}>
            <View style={styles.flex} accessible accessibilityRole="progressbar" accessibilityLabel={s.label} accessibilityValue={{ min: 0, max: s.stepSize, now: s.stepDone }}>
              <PopText size={sz(19, k)} align="left">
                {s.title}
              </PopText>
              <Body size={sz(12.5, k)} color={POP.paperSoft} strong lines={1}>
                {s.marks}
              </Body>
            </View>
            <View style={styles.sparks} accessible accessibilityLabel={`${S.shop.sparksTitle}. ${S.shop.sparksHeld(sparks)}`}>
              <MergeIcon icon="art:spark" size={sz(18, kk)} />
              <Body size={sz(11.5, k)} color={POP.paperSoft} strong lines={1}>
                {S.shop.sparksHeld(sparks)}
              </Body>
            </View>
          </View>
          <View style={styles.meterRow} aria-hidden importantForAccessibility="no-hide-descendants">
            <Meter value={s.stepDone} of={s.stepSize} tone={v.full ? 'jade' : 'gold'} height={14} style={styles.flex} />
            <PopText size={sz(13, k)} stroke={1} drop={1}>
              {s.count}
            </PopText>
          </View>
        </View>
      </View>
      {s.next ? (
        // A full card: that it is full, and in the same paragraph what Next card does, from the moment the
        // card is full and whichever button stands under it (5.3). Read as the sentence alone: the plate's
        // top has said that the card is full.
        <View accessible accessibilityLabel={s.next}>
          <Body size={sz(dense ? 11.5 : 12, k)} color={POP.paper} center>
            <Text style={styles.fullWord}>{s.toNext}</Text> {s.next}
          </Body>
        </View>
      ) : (
        // Read with the plate's top (its label holds this figure).
        <View aria-hidden importantForAccessibility="no-hide-descendants">
          <Body size={sz(12, k)} color={POP.paper} strong center>
            {s.toNext}
          </Body>
        </View>
      )}
      {s.button === 'claim' ? (
        <View style={styles.act}>
          <View>
            {gives.map((line) => (
              <View key={line.icon} style={styles.gives}>
                <MergeIcon icon={line.icon} size={givesIcon} />
                <Body size={givesFont} color={POP.white} strong center style={styles.shrink}>
                  {line.text}
                </Body>
              </View>
            ))}
          </View>
          <PopButton tone="jade" size="md" label={S.card.claim} onPress={claim} pulse accessibilityLabel={s.claimLabel} />
        </View>
      ) : s.button === 'next' ? (
        <View style={styles.act}>
          <ArmButton tone="gold" armedTone="gold" size="md" label={S.card.next} armedLabel={S.card.nextAgain} hold={NEXT_HOLD_MS} quiet={NEXT_QUIET_MS} onConfirm={next} accessibilityLabel={nextLabel(v)} />
        </View>
      ) : null}
    </Plate>
  );
}

// ----------------------------------------------------------------------------- the rows

/** One side of a reward: its amounts, a line each with its picture, and its word; a locked side wears the lock and says nothing. */
const Side = memo(function Side({ s, m, grow }: { s: SideView; m: RowMetrics; grow: number }) {
  const locked = s.state === 'locked';
  const dim = s.state === 'claimed';
  const color = s.state === 'ready' ? POP.white : dim ? POP.paperDim : locked ? POP.paperSoft : POP.paper;
  return (
    <View style={[styles.side, { flexGrow: grow, flexBasis: grow }, s.state === 'ready' ? styles.sideReady : dim ? styles.sideClaimed : null]}>
      <View style={styles.sideLines}>
        {s.lines.map((l) => (
          <View key={l.icon} style={styles.line}>
            <MergeIcon icon={l.icon} size={m.icon} style={dim ? styles.faded : undefined} />
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.amount, { fontSize: m.font, lineHeight: Math.round(m.font * 1.3), color }]}>
              {l.text}
            </Text>
          </View>
        ))}
        {s.word ? (
          <Text allowFontScaling={false} numberOfLines={1} style={[styles.word, { fontSize: m.font - 1, lineHeight: Math.round((m.font - 1) * 1.3), color: s.state === 'ready' ? POP.jade : POP.paperDim }]}>
            {s.word}
          </Text>
        ) : null}
      </View>
      {locked ? <MergeIcon icon="art:lock" size={m.lock} /> : null}
    </View>
  );
});

/** A reward's row: the marks it stands at, its free side, its Moon side (plain views, cached pictures, plain text). */
const RewardRow = memo(function RewardRow({ row, moon, m }: { row: R.CardRow; moon: boolean; m: RowMetrics }) {
  const r = rowView(row, moon);
  return (
    <View style={styles.row} accessible accessibilityLabel={r.label}>
      <View style={[styles.at, { width: m.left }]}>
        <MergeIcon icon="art:mark" size={m.icon} style={r.reached ? undefined : styles.faded} />
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.atText, { fontSize: m.font, lineHeight: Math.round(m.font * 1.3), color: r.reached ? POP.white : POP.paperSoft }]}>
          {r.at}
        </Text>
      </View>
      <Side s={r.free} m={m} grow={m.free} />
      <Side s={r.moon} m={m} grow={m.moon} />
    </View>
  );
});

/** The two column heads over the rows; `title` (a list's heading) stands over the marks' column. */
function ColumnHeads({ m, title }: { m: RowMetrics; title?: string }) {
  const { k } = useShop();
  return (
    <View style={styles.heads}>
      <View style={{ width: m.left }}>
        {title ? (
          <PopText size={sz(14, k)} align="left" fit={Math.max(20, m.left - 4)}>
            {title}
          </PopText>
        ) : null}
      </View>
      <Text allowFontScaling={false} numberOfLines={2} style={[styles.head, { flexGrow: m.free, flexBasis: m.free, fontSize: m.font - 1, lineHeight: Math.round((m.font - 1) * 1.25) }]}>
        {S.card.headFree}
      </Text>
      <Text allowFontScaling={false} numberOfLines={2} style={[styles.head, { flexGrow: m.moon, flexBasis: m.moon, fontSize: m.font - 1, lineHeight: Math.round((m.font - 1) * 1.25) }]}>
        {S.card.headMoon}
      </Text>
    </View>
  );
}

function Rows({ rows, moon, m }: { rows: readonly R.CardRow[]; moon: boolean; m: RowMetrics }) {
  return (
    <Plate color={POP.card} lip={POP.cardDeep} depth={4} radius={14} inner={styles.table}>
      {rows.map((row) => (
        <RewardRow key={row.i} row={row} moon={moon} m={m} />
      ))}
    </Plate>
  );
}

// ----------------------------------------------------------------------------- the Moon Card's block

/** A purchase of the Moon Card that waited three days with no answer: said once, until the player closes it (5.6). */
function Lapsed({ productId, title }: { productId: string; title: string }) {
  const { k } = useShop();
  return (
    <Plate color={POP.card} lip={POP.cardDeep} depth={4} radius={15} inner={styles.lapsed}>
      <Badge count="!" tone="ember" size={22} />
      <Body size={sz(12, k)} color={POP.paper} style={styles.flex}>
        {S.paid.lapsed(title)}
      </Body>
      <PopButton size="sm" tone="night" label={S.paid.lapsedClose} hug onPress={() => void mergeActions.markLapsedTold(productId)} />
    </Plate>
  );
}

function MoonCard({ v }: { v: R.CardView }) {
  const { cfg, k, busy, here } = useShop();
  const told = useTold();
  const p = quotedProduct(cfg, MOON_CARD);
  const paid = usePaid(p?.id ?? null);
  const m = moonBlock(v, paid);
  const kk = Math.min(1.1, k);
  const dense = useDense();
  // The moment it is bought (5.3): what its sentence said "now" is claimed at once, and shown as that claim.
  // Only by a screen that still stands: one that has gone claims nothing for the player (the scope has
  // handed the purchase to its receipt, which says what it made ready to claim; 5.6).
  const bought = useCallback(
    (r: BuyResult, at: PressPoint) => {
      const does = moonBought(r, here());
      if (does === 'claim') {
        const got = listen(() => mergeActions.claimCard());
        if (got.ok) told.claimed(got.stones, got.sparks, at);
      } else if (does === 'say') told.line(S.paid.gotMoonCard, 'art:mooncard');
    },
    [told, here],
  );
  if (m.form === 'none' && !m.kept && !(p && paid.lapsed)) return null;
  return (
    <>
      {p && paid.lapsed ? <Lapsed productId={p.id} title={p.title} /> : null}
      {m.form === 'none' && !m.kept ? null : (
        <Plate color={POP.card} lip={POP.cardDeep} depth={4} radius={16} inner={[styles.moon, dense ? styles.moonDense : null]}>
          <View style={styles.moonHead}>
            <MergeIcon icon="art:mooncard" size={sz(36, kk)} />
            <View style={styles.flex}>
              <PopText size={sz(16, k)} align="left">
                {S.card.moonTitle}
              </PopText>
              {m.held ? (
                <Body size={sz(12.5, k)} color={POP.paper} strong>
                  {m.held}
                </Body>
              ) : null}
            </View>
          </View>
          {m.form === 'sale' || m.form === 'waiting' ? (
            <Body size={sz(12, k)} color={POP.paperSoft}>
              {m.what} <Text style={styles.figures}>{m.figures}</Text> {m.only}
            </Body>
          ) : null}
          {m.kept ? (
            <Body size={sz(12, k)} color={POP.paperSoft}>
              {m.kept}
            </Body>
          ) : null}
          {m.form === 'waiting' ? (
            <Body size={sz(12, k)} color={POP.paper} strong>
              {m.waits}
            </Body>
          ) : m.form === 'sale' ? (
            <View style={styles.buy}>
              <QuotedPrice thing={MOON_CARD} size="md" onResult={bought} />
              {m.standing && p && busy !== p.id ? (
                <Body size={sz(11, k)} color={POP.paperSoft} center>
                  {S.paid.standingNote}
                </Body>
              ) : null}
            </View>
          ) : null}
          {m.form === 'sale' || m.form === 'waiting' ? (
            <Body size={sz(10.5, k)} color={POP.paperDim}>
              {S.moonPack.kept}
            </Body>
          ) : null}
        </Plate>
      )}
    </>
  );
}

// ----------------------------------------------------------------------------- the screen

function CardBody() {
  const { k } = useShop();
  const { width } = useWindowDimensions();
  const v = useCardView();
  const rows = useCardRows();
  // The rows' room: the screen less the body's padding and the table's edges and padding.
  const inner = width - 2 * BODY_PAD - 2 * EDGE - 2 * TABLE_PAD;
  const m = useMemo(() => rowMetrics(inner, k, rows, (text, font) => textWidth(text, font, true)), [inner, k, rows]);
  const soon = useMemo(() => nextRows(rows), [rows]);
  if (!v.on || !v.started) {
    // Not started yet (its chip is on no bar either): only what will mark it.
    return (
      <Body size={sz(12, k)} color={POP.paperSoft} center>
        {S.card.lead}
      </Body>
    );
  }
  return (
    <>
      <Body size={sz(11.5, k)} color={POP.paperSoft} center>
        {S.card.lead}
      </Body>
      <Summary v={v} />
      {soon.length > 0 ? (
        <View style={styles.list}>
          <ColumnHeads m={m} title={S.card.headNext} />
          <Rows rows={soon} moon={v.moon} m={m} />
        </View>
      ) : null}
      <MoonCard v={v} />
      <View style={styles.list}>
        <Heading label={S.card.headWhole} size={sz(15, k)} />
        <ColumnHeads m={m} />
        <Rows rows={rows} moon={v.moon} m={m} />
      </View>
      <Body size={sz(11.5, k)} color={POP.paperDim} center>
        {calmLine(v)}
      </Body>
    </>
  );
}

export function LoyaltyCard() {
  useOverlay(true);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = usePopScale();
  const stones = useStones();
  const dense = useDense();
  const font = sz(15, Math.min(1.15, k));
  // The title's room, measured: the header less the back square and this screen's pill.
  const [room, setRoom] = useState(0);
  const onTitle = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w !== room) setRoom(w);
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.screen, NO_SELECT]}>
      <PopBackdrop width={width} height={height} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <PopSquare label={S.shop.back} tone="ember" size={40} onPress={closeSpoke}>
          <View style={styles.chevron} />
        </PopSquare>
        <View style={styles.title} onLayout={onTitle}>
          <PopText size={sz(24, Math.min(1.15, k))} align="left" fit={Math.max(60, (room > 0 ? room : width - 190) - 6)}>
            {S.card.title}
          </PopText>
        </View>
        <CountPill icon="art:moonstone" value={stones} color={POP.moon} target="loyalty:stones" pulseKey="stones" font={font} label={amountText(stones, 0) || S.shop.stonesPrice(0)} />
      </View>
      <ShopScope toastTop={insets.top + 64} stonesTo={LOYALTY_STONES}>
        <ScrollView style={styles.flex} contentContainerStyle={[styles.body, dense ? styles.bodyDense : null, { paddingBottom: insets.bottom + 28 }]} showsVerticalScrollIndicator={false} bounces={false} {...SCROLL_TOUCH}>
          <CardBody />
        </ScrollView>
      </ShopScope>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: POP.night },
  flex: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingBottom: 8, borderBottomWidth: EDGE, borderBottomColor: POP.ink },
  title: { flex: 1, minWidth: 0 },
  chevron: { width: 11, height: 11, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: POP.white, transform: [{ translateX: 2 }, { rotate: '45deg' }] },
  body: { paddingHorizontal: BODY_PAD, paddingTop: 10, gap: 10 },
  bodyDense: { paddingTop: 8, gap: 8 },
  summary: { padding: SUMMARY_PAD, gap: 7 },
  summaryDense: { padding: SUMMARY_PAD_DENSE, gap: 5 },
  sumTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sumWords: { flex: 1, minWidth: 0, gap: 4 },
  sumHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  sparks: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingTop: 2 },
  meterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  act: { gap: 6, paddingTop: 1 },
  gives: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: GIVES_GAP },
  list: { gap: 5 },
  heads: { flexDirection: 'row', alignItems: 'flex-end', gap: COL_GAP, paddingHorizontal: TABLE_PAD + EDGE },
  head: { color: POP.paperSoft, fontWeight: '800', paddingHorizontal: CELL_PAD, minWidth: 0 },
  table: { padding: TABLE_PAD, gap: 3 },
  row: { flexDirection: 'row', alignItems: 'stretch', gap: COL_GAP },
  at: { flexDirection: 'row', alignItems: 'center', gap: ICON_GAP },
  atText: { fontWeight: '800' },
  side: { flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: ICON_GAP, paddingHorizontal: CELL_PAD, paddingVertical: 3, borderRadius: 8, backgroundColor: fade(POP.well, 0.55), borderWidth: 1.5, borderColor: fade(POP.ink, 0.55) },
  sideReady: { backgroundColor: fade(POP.jade, 0.2), borderColor: POP.jade },
  sideClaimed: { backgroundColor: fade(POP.well, 0.25), borderColor: fade(POP.ink, 0.3) },
  sideLines: { flex: 1, minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', gap: ICON_GAP },
  amount: { flexShrink: 1, fontWeight: '600' },
  word: { fontWeight: '800' },
  faded: { opacity: 0.45 },
  lapsed: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  moon: { padding: 10, gap: 7 },
  moonDense: { padding: 8, gap: 6 },
  moonHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  fullWord: { color: POP.white, fontWeight: '800' },
  figures: { color: POP.white, fontWeight: '800' },
  buy: { gap: 4 },
});

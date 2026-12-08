/**
 * The Shop's Stones tab (docs/design/market-round2.md 2, 4.1, 5.4, 5.5), top to bottom:
 * - the Moon Pack: on no screen until it has started; a ROW while it is not for sale (its picture,
 *   what it holds of what it can hold with the meter and its mark, the first sentence of 4.1, "For
 *   sale from 300", no button); the FULL card once it is for sale (the sentences of 4.1 in their
 *   order, the store's price with what a purchase gives now beside it, the line that it cannot be
 *   restored); the waiting sentence instead of the button while a purchase waits for the store;
 * - a row for each product whose purchase "has not arrived" (5.6), with OK;
 * - the Moonstone packs: three small, two wide, the largest alone across the tab;
 * - what "+ %" is measured against, what Moonstones buy, that they are kept on this phone;
 * - the free-Moonstones video, and what else gives Moonstones.
 *
 * Section 5.0 for everything that costs money here: a price button's label is the store's price and
 * nothing else; no pulse, no shine, no bump and no sound on a card, a button or a picture; nothing
 * opens by itself; the ribbons ("+N %", "Most stones") are the quiet night tone. The Moon Pack's
 * card is a plain panel: what is in it is the Shop's until it is bought, and nothing flies to it.
 *
 * No figure of its own: counts come from the rules' views (`moonPackView`, `paidView`), percentages
 * from ./views.ts at the store's own prices (none while the store has not given them), prices are
 * the store's strings. On the shortest phones the cards take less air (`useAir`), so that all six
 * packs and their prices stand on the first screen while the Moon Pack is a row.
 */
import { useMemo } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as R from '../../../engine/merge';
import { mergeActions } from '../../../modes/merge/actions';
import { moonPackIcon } from '../art/icons';
import { MergeIcon } from '../art/MergeIcon';
import { PopButton } from '../pop/PopButton';
import { Badge, Flag, Meter, Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { EDGE, POP, fade } from '../pop/tokens';
import { S } from '../strings';
import { useLapsed, useMerge, useMergeShallow, useMoonPackView, usePaid } from '../useMerge';
import { FreeStonesRow, NO_BOOSTS } from './common';
import { useStorePrices } from './money';
import { LOOKS, OfferCard, Rise, Tile, type CardLook } from './parts';
import { QuotedPrice, group, sz, useShop } from './scope';
import { PCT_SHOWN_FROM, boostsView, moonPackCard, packRows, productOf, standsQuietly, stonePacks, type MoonPackCard, type StonePack } from './views';

/** The Shop's header and tab row above the list, at font scale 1 (Shop.tsx's styles), in points. */
const ABOVE = 100;
/** The list's side padding (Shop.tsx `body`). */
const GUTTER = 12;
/** The Moon Pack's price column, beside what a purchase gives. */
const BUY_WIDTH = 118;
/** The list's height from which every card has its full size, and under which it has its smallest. */
const ROOMY = 612;
const TIGHT = 541;

/**
 * How much air the tab's cards take: 0 on the shortest phones (360 x 640: the smallest pictures,
 * the least padding), 1 where the list is tall enough for the full sizes, in between otherwise.
 */
function useAir(): number {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const room = height - insets.top - ABOVE;
  return Math.max(0, Math.min(1, (room - TIGHT) / (ROOMY - TIGHT)));
}

/** The products with an earlier purchase that stands and no longer waits, whose button works (5.5: buying again is a second purchase), as ids joined by '|'. */
function useStanding(ids: readonly string[]): string {
  return useMerge((c, g) => {
    const now = Date.now();
    // Almost always no quote stands: the cheap question first.
    return ids.filter((id) => R.standingQuotes(g, id) > 0 && standsQuietly(R.paidView(c, g, id, now))).join('|');
  }, '');
}

// ----------------------------------------------------------------------------- the Moon Pack

/** What it holds of what it can hold, and the meter with its mark where it is for sale. */
function Held({ m, size, height }: { m: MoonPackCard; size: number; height: number }) {
  return (
    <View style={styles.held} accessible accessibilityLabel={S.moonPack.holds(group(m.held), group(m.cap))}>
      <PopText size={size} color={POP.moon} align="left" stroke={1} drop={1}>
        {S.moonPack.holds(group(m.held), group(m.cap))}
      </PopText>
      <Meter value={m.held} of={m.cap} mark={m.min} tone="plum" height={height} style={styles.flex} />
    </View>
  );
}

/** Not for sale yet: a row, and no button (a slate one would look like a way somewhere). */
function MoonPackRow({ m }: { m: MoonPackCard }) {
  const { k } = useShop();
  return (
    <Plate color={POP.card} lip={POP.cardDeep} depth={4} radius={15} inner={styles.packRow}>
      <MergeIcon icon={moonPackIcon(m.step)} size={sz(46, Math.min(1.1, k))} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <PopText size={sz(15, k)} align="left" stroke={1} drop={1}>
            {S.moonPack.title}
          </PopText>
          <Flag label={S.moonPack.fromMin(group(m.min))} tone="night" size={sz(10.5, k)} style={styles.titleFlag} />
        </View>
        <Held m={m} size={sz(13, k)} height={12} />
        <Body size={sz(11.5, k)} color={POP.paperSoft}>
          {S.moonPack.what}
        </Body>
        {m.buy === 'waiting' ? (
          <Body size={sz(11.5, k)} color={POP.paper} strong>
            {S.paid.waitingLong}
          </Body>
        ) : null}
      </View>
    </Plate>
  );
}

/** For sale: the full card. The sentences of 4.1 stand in their order, before the price. */
function MoonPackFull({ m, productId }: { m: MoonPackCard; productId: string }) {
  const { k, busy } = useShop();
  const { width } = useWindowDimensions();
  const stone = sz(24, Math.min(1.1, k));
  // What a purchase gives stands on one line beside the price; at a large font scale above it, across the card.
  const stacked = k >= 1.2;
  // Its room: the card's width less its gutters, edges and padding, the well's, the Moonstone, and (beside the price) the price's column.
  const givesRoom = width - 2 * GUTTER - 2 * EDGE - 24 - 23 - stone - 6 - 6 - (stacked ? 0 : BUY_WIDTH + 10);
  return (
    <Plate color={POP.panel} lip={POP.panelDeep} depth={5} radius={18} inner={styles.packCard}>
      <View style={styles.packTop}>
        <MergeIcon icon={moonPackIcon(m.step)} size={sz(96, Math.min(1.1, k))} />
        <View style={styles.body}>
          <PopText size={sz(20, k)} align="left">
            {S.moonPack.title}
          </PopText>
          <Held m={m} size={sz(15, k)} height={14} />
          {m.full ? (
            <Body size={sz(12, k)} color={POP.paper} strong>
              {S.moonPack.full(group(m.cap))}
            </Body>
          ) : null}
        </View>
      </View>
      <View style={styles.sentences}>
        <Body size={sz(12, k)} color={POP.paper}>
          {S.moonPack.what}
        </Body>
        <Body size={sz(12, k)} color={POP.paperSoft}>
          {S.moonPack.grows(m.ticket, m.gold, group(m.cap))}
        </Body>
        <Body size={sz(12, k)} color={POP.paperSoft}>
          {S.moonPack.sale(group(m.min))}
        </Body>
        <Body size={sz(12, k)} color={POP.paperSoft}>
          {m.cameWith > 0 ? `${S.moonPack.after} ${S.moonPack.first(group(m.cameWith))}` : S.moonPack.after}
        </Body>
      </View>
      {m.buy === 'waiting' ? (
        <View style={styles.well}>
          <Body size={sz(12, k)} color={POP.paper} strong>
            {S.paid.waitingLong}
          </Body>
        </View>
      ) : (
        <View style={[styles.well, stacked ? styles.buyStack : styles.buyRow]}>
          <View style={stacked ? styles.givesStack : styles.gives}>
            <MergeIcon icon="art:moonstone" size={stone} />
            <PopText size={sz(16, k)} color={POP.moon} align="left" stroke={1} drop={1} fit={Math.max(60, givesRoom)}>
              {S.moonPack.gives(group(m.held))}
            </PopText>
          </View>
          <View style={stacked ? styles.buyWide : styles.buyCol}>
            <QuotedPrice thing={{ kind: 'moonPack' }} size="md" />
          </View>
        </View>
      )}
      {m.standing && busy !== productId ? (
        <Body size={sz(11.5, k)} color={POP.paperSoft}>
          {S.paid.standingNote}
        </Body>
      ) : null}
      <Body size={sz(10.5, k)} color={POP.paperDim}>
        {S.moonPack.kept}
      </Body>
    </Plate>
  );
}

// ----------------------------------------------------------------------------- a purchase that has not arrived

/** A purchase that waited three days with no answer: said once, with the product's name, until the player closes it. */
function LapsedRow({ productId }: { productId: string }) {
  const { cfg, k } = useShop();
  const title = cfg.monetization.iap.products.find((p) => p.id === productId)?.title ?? productId;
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

// ----------------------------------------------------------------------------- the packs

/** One look a heap picture (art:stones-1 to -6). */
const PACK_LOOKS: readonly CardLook[] = [LOOKS.indigo, LOOKS.azure, LOOKS.teal, LOOKS.violet, LOOKS.rose, LOOKS.plum];
const lookOf = (p: StonePack): CardLook => PACK_LOOKS[Math.min(p.heap, PACK_LOOKS.length) - 1] ?? LOOKS.indigo;

/** A pack's "+N %" for its ribbon, or nothing: under a whole few per cent, and while the store has not given the prices. */
const bonusOf = (p: StonePack): string | undefined => (p.bonusPct !== null && p.bonusPct >= PCT_SHOWN_FROM ? S.shop.bonus(p.bonusPct) : undefined);

function Pack({ p, wide, air }: { p: StonePack; wide?: boolean; air: number }) {
  const { k } = useShop();
  const kk = Math.min(1.1, k);
  const dense = air < 0.5;
  const picture = Math.round((wide ? 54 + 24 * air : 46 + 16 * air) * kk);
  return (
    <Tile look={lookOf(p)} icon={`art:stones-${p.heap}`} iconSize={picture} flag={bonusOf(p)} flagTone="night" style={styles.flex} dense={dense}>
      <View style={styles.amount}>
        <MergeIcon icon="art:moonstone" size={sz(wide ? 22 : 18, kk)} />
        <PopText size={sz(wide ? 19 + 2 * air : 17, k)} color={POP.moon}>
          {group(p.stones)}
        </PopText>
      </View>
      <QuotedPrice thing={{ kind: 'pack', productId: p.product.id }} size="sm" />
    </Tile>
  );
}

/**
 * The largest pack: one card across the tab, its own picture, "Most stones" alone on its ribbon
 * (over the picture's corner: the picture's column is as wide as the ribbon), its "+N %" a second
 * small ribbon in the words column beside the amount, and its price under them.
 */
function LargestPack({ p, air }: { p: StonePack; air: number }) {
  const { k } = useShop();
  const { width } = useWindowDimensions();
  const kk = Math.min(1.1, k);
  const bonus = bonusOf(p);
  const picture = Math.round((88 + 12 * air) * kk);
  // The words column: the tab's width less its gutters, the card's edges and padding, and the picture's column;
  // the title keeps a little air in it (its outline, and a font that runs wider than its advances).
  const words = width - 2 * GUTTER - 2 * EDGE - 18 - (picture + 8) - 12;
  return (
    <OfferCard look={lookOf(p)} icon={`art:stones-${p.heap}`} iconSize={picture} title={p.product.title} titleSize={sz(15 + 2 * air, k)} titleFit={words} flag={S.shop.best} flagTone="night" dense={air < 0.5}>
      <View style={styles.amountLeft}>
        <MergeIcon icon="art:moonstone" size={sz(20, kk)} />
        <PopText size={sz(19 + 2 * air, k)} color={POP.moon} align="left">
          {group(p.stones)}
        </PopText>
        {bonus ? <Flag label={bonus} tone="night" size={sz(10, k)} style={styles.bonusFlag} /> : null}
      </View>
      <QuotedPrice thing={{ kind: 'pack', productId: p.product.id }} size="sm" />
    </OfferCard>
  );
}

/** Under a row of packs: the quiet line for each pack of it whose earlier purchase stands and no longer waits. */
function StandingNotes({ packs, standing }: { packs: readonly StonePack[]; standing: readonly string[] }) {
  const { k, busy } = useShop();
  const told = packs.filter((p) => standing.includes(p.product.id) && busy !== p.product.id);
  if (told.length === 0) return null;
  return (
    <View style={styles.notes}>
      {told.map((p) => (
        <Body key={p.product.id} size={sz(11.5, k)} color={POP.paperSoft} center>
          {S.paid.standingFor(p.product.title)}
        </Body>
      ))}
    </View>
  );
}

// ----------------------------------------------------------------------------- the tab

export function StonesTab() {
  const { cfg, k } = useShop();
  const air = useAir();
  const priceOf = useStorePrices(cfg);
  const packs = useMemo(() => stonePacks(cfg, priceOf), [cfg, priceOf]);
  const b = useMergeShallow((c, g) => boostsView(c, g), NO_BOOSTS);
  // The Moon Pack: the rules' own view of it and of its purchases.
  const moonProduct = productOf(cfg, 'moonPack');
  const moon = moonPackCard(cfg, useMoonPackView(), usePaid(moonProduct?.id ?? null));
  // A row for each product whose purchase has not arrived (the Moon Card's row stands on the card's own screen).
  const lapsed = useLapsed()
    .split('|')
    .filter((id) => id && id !== cfg.merge.products.moonCard);
  const standing = useStanding(cfg.merge.products.packs).split('|');
  // Three small packs, two wide ones, the largest alone across the tab.
  const { small: smallRows, wide, largest } = useMemo(() => packRows(packs), [packs]);
  const basis = packs.some((p) => bonusOf(p)) && packs[0] ? S.shop.bonusBasis(packs[0].product.title) : null;
  const gap = air < 0.5 ? styles.tight : null;
  return (
    <View style={[styles.tab, gap]}>
      {moon.form !== 'none' && moonProduct ? <Rise index={0}>{moon.form === 'card' ? <MoonPackFull m={moon} productId={moonProduct.id} /> : <MoonPackRow m={moon} />}</Rise> : null}
      {lapsed.map((id) => (
        <Rise key={id} index={1}>
          <LapsedRow productId={id} />
        </Rise>
      ))}
      {smallRows.map((row, r) => (
        <Rise key={r} index={1 + r}>
          <View style={styles.grid}>
            {row.map((p) => (
              <Pack key={p.product.id} p={p} air={air} />
            ))}
          </View>
          <StandingNotes packs={row} standing={standing} />
        </Rise>
      ))}
      {wide.length > 0 ? (
        <Rise index={2}>
          <View style={styles.grid}>
            {wide.map((p) => (
              <Pack key={p.product.id} p={p} wide air={air} />
            ))}
          </View>
          <StandingNotes packs={wide} standing={standing} />
        </Rise>
      ) : null}
      {largest ? (
        <Rise index={3}>
          <LargestPack p={largest} air={air} />
          <StandingNotes packs={[largest]} standing={standing} />
        </Rise>
      ) : null}
      <Rise index={4} style={styles.words}>
        {basis ? (
          <Body size={sz(11.5, k)} color={POP.paperDim} center>
            {basis}
          </Body>
        ) : null}
        <Body size={sz(12.5, k)} color={POP.paperSoft} center>
          {S.shop.stonesWhat}
        </Body>
        <Body size={sz(11.5, k)} color={POP.paperDim} center>
          {S.shop.stonesKept}
        </Body>
      </Rise>
      {cfg.merge.shop.freeStones > 0 ? (
        <Rise index={5}>
          <FreeStonesRow b={b} />
        </Rise>
      ) : null}
      <Rise index={6}>
        <Body size={sz(11.5, k)} color={POP.paperDim} center>
          {S.shop.stonesEarn}
        </Body>
      </Rise>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  tab: { gap: 12 },
  tight: { gap: 9 },
  grid: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  body: { flex: 1, gap: 3, minWidth: 0 },
  held: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  packRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 8, rowGap: 2 },
  titleFlag: { alignSelf: 'center' },
  packCard: { padding: 12, gap: 9 },
  packTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sentences: { gap: 5 },
  well: { backgroundColor: fade(POP.well, 0.75), borderRadius: 13, borderWidth: 1.5, borderColor: POP.ink, paddingVertical: 8, paddingHorizontal: 10 },
  buyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  buyStack: { gap: 6 },
  gives: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  givesStack: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  buyWide: { gap: 3 },
  buyCol: { width: BUY_WIDTH, gap: 3 },
  lapsed: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  amount: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  amountLeft: { flexDirection: 'row', alignItems: 'center', gap: 3, flexWrap: 'wrap' },
  bonusFlag: { alignSelf: 'center', marginLeft: 5 },
  notes: { gap: 3, paddingTop: 6, paddingHorizontal: 6 },
  words: { gap: 7, paddingHorizontal: 4 },
});

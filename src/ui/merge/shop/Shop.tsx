/**
 * The Shop (Decision M57; docs/design/market-monetization.md; the second round of what it sells,
 * docs/design/market-round2.md 2 and 5): a full screen of its own, opened from the bottom row, the
 * purse's plus or the Moonstones' plus (uiState `openShop(tab)`), with both currencies in its
 * header (what is bought lands there) and four tabs:
 * - Offers: the daily gift (a row of seven days), the Loyalty Card's line once the card has started
 *   (./CardLine.tsx: its marks or the rewards that wait, a Claim in place, the way to its screen),
 *   the Opening Night Pack while it is not owned, the Night Owl Bundle while it saves anything,
 *   and the free Moonstones video;
 * - Boosts: what Moonstones buy (coin pouches, Lucky Sparks) and the rewarded videos, each also
 *   takeable for Moonstones without the video; every price in Moonstones says what it is in money;
 * - Stones (./Stones.tsx): the Moon Pack, the six Moonstone packs, and what a buyer should know;
 * - For good: what is bought once and kept (the bundle, the Master's Seal, Quiet Evening, Late
 *   Hours, the Blue Silk Awnings), and "Restore purchases" with what Restore does under it.
 * The Offers tab wears its "!" while something free waits there (the daily gift, rewards of the
 * card); nothing for sale ever lights it.
 * Nothing random is sold, nothing counts down, and no price is typed here: money prices are the
 * store's own strings (services/iap), Moonstone prices and every amount of coins come from the
 * rules (./views.ts over src/engine/merge.ts), a percentage is computed from the store's own prices
 * (./money.ts) and absent without them, so what a card shows is what is paid and given.
 * Spending Moonstones asks first (parts.tsx `StoneButton`). All state changes go through the store's
 * actions (mergeActions, useGame.purchase); what every purchase answers is in ./scope.tsx.
 */
import { useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as R from '../../../engine/merge';
import { mergeActions } from '../../../modes/merge/actions';
import { useGame } from '../../../state/store';
import { useOverlay, useRewardedReady } from '../../kit';
import { MergeIcon } from '../art/MergeIcon';
import { PopBackdrop } from '../pop/Backdrop';
import { flyTo } from '../pop/FlyLayer';
import { PopButton, PopSquare, usePopScale, type PressPoint } from '../pop/PopButton';
import { Badge, Flag, Heading, Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { EDGE, POP, fade } from '../pop/tokens';
import { NO_SELECT } from '../sheets/parts';
import { coins } from '../sheets/views';
import { closeSpoke } from '../spokes/SpokeFrame';
import { S } from '../strings';
import { useMergeUi, type ShopTab } from '../uiState';
import { useAdFree, useCardView, useMerge, useMergeShallow, usePurse, useStones } from '../useMerge';
import { LoyaltyLine } from './CardLine';
import { FreeStonesRow, NO_BOOSTS, wait } from './common';
import { useStorePrices } from './money';
import { CountPill, Holds, LOOKS, OfferCard, Rise, Row, StoneButton, Tile, type CardLook } from './parts';
import { PriceButton, ShopScope, group, sz, useShop } from './scope';
import { StonesTab } from './Stones';
import { BUNDLE_PARTS, PCT_SHOWN_FROM, boostsView, bundleOffered, bundleSaving, cardLine, dailyView, pouchView, productOf, welcomeContents, type DailyView } from './views';

// The Shop's shared values, its price button and its toasts live in ./scope.tsx (the Loyalty Card's screen uses them too).
export { ShopScope, group } from './scope';

// ----------------------------------------------------------------------------- the daily gift

const NO_DAILY: DailyView = { ready: false, index: 0, stones: 0, sparks: 0, done: 0, hours: 0, minutes: 0 };

function DailyCard() {
  const { cfg, k, toast } = useShop();
  const d = useMergeShallow((c, g) => dailyView(c, g, Date.now()), NO_DAILY);
  const adReady = useRewardedReady();
  const free = useAdFree();
  const [busy, setBusy] = useState(false);
  const rows = cfg.merge.shop.daily;
  const claim = (withAd: boolean) => async (at: PressPoint) => {
    if (busy) return;
    setBusy(true);
    const times = withAd ? 2 : 1;
    const ok = await mergeActions.claimDaily(withAd);
    setBusy(false);
    if (!ok) return;
    flyTo({ icon: 'art:moonstone', from: at, to: ['shop:stones', 'stones'], count: Math.min(10, d.stones * times), pulse: 'stones' });
    toast(S.shop.stonesGot(group(d.stones * times)), 'art:moonstone');
    if (d.sparks > 0) toast(S.shop.sparksGot(d.sparks * times), 'art:spark');
  };
  return (
    <Plate color={POP.panel} lip={POP.panelDeep} depth={5} radius={18} inner={styles.daily}>
      <Heading label={S.shop.dailyTitle} size={sz(16, k)} right={d.ready ? <Flag label={S.shop.free} tone="jade" /> : null} />
      <View style={styles.days}>
        {rows.map((row, i) => {
          const done = i < d.done;
          const today = d.ready && i === d.index;
          return (
            <View key={i} style={[styles.day, done ? styles.dayDone : today ? styles.dayToday : null]}>
              <Body size={sz(9.5, k)} color={today ? POP.ink : POP.paperDim} strong lines={1}>
                {S.shop.dailyDay(i + 1)}
              </Body>
              <MergeIcon icon={row.sparks > 0 ? 'art:spark' : 'art:moonstone'} size={sz(22, Math.min(1.1, k))} />
              <PopText size={sz(12.5, k)} stroke={1} drop={1} color={done ? POP.paperDim : POP.white}>
                {row.stones}
              </PopText>
              {done ? (
                <View style={styles.dayTick}>
                  <View style={styles.tickA} />
                  <View style={styles.tickB} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
      {d.ready ? (
        // Side by side; at a large font scale one under the other (the video's words need the width).
        <View style={k >= 1.2 ? styles.twoStacked : styles.two}>
          <View style={k >= 1.2 ? null : styles.flex}>
            <PopButton tone="jade" label={S.shop.dailyClaim} price={{ icon: 'art:moonstone', text: String(d.stones) }} onPress={claim(false)} enabled={!busy} pulse />
          </View>
          <View style={k >= 1.2 ? null : styles.flex}>
            <PopButton tone="sky" icon={free ? undefined : 'art:video'} label={free ? S.shop.times(2) : S.shop.watch} price={{ icon: 'art:moonstone', text: String(d.stones * 2) }} onPress={claim(true)} enabled={!busy && adReady} sub={!adReady ? S.sheets.adNotLoaded : undefined} accessibilityLabel={free ? S.shop.dailyDoubleFree : S.shop.dailyDouble} />
          </View>
        </View>
      ) : (
        <View style={styles.dailyWait}>
          <Flag label={S.shop.dailyClaimed} tone="night" />
          <Body size={sz(12.5, k)} color={POP.paperSoft} strong>
            {S.shop.dailyNext(d.hours, d.minutes)}
          </Body>
        </View>
      )}
      <Body size={sz(11, k)} color={POP.paperDim} center>
        {S.shop.dailyNote}
      </Body>
    </Plate>
  );
}

// ----------------------------------------------------------------------------- offers

/** The Opening Night Pack's card (also the body of the offer shown once by itself, ./WelcomeSheet.tsx). */
export function WelcomeCard({ note }: { note?: string }) {
  const { cfg, k } = useShop();
  const state = useMerge((c, g) => R.welcomeOffer(c, g), 'owned');
  const p = productOf(cfg, 'welcome');
  const holds = welcomeContents(cfg);
  if (!p || !holds || state === 'owned') return null;
  return (
    <OfferCard look={LOOKS.violet} icon="art:welcome" iconSize={sz(96, Math.min(1.1, k))} title={p.title} titleSize={sz(20, k)} flag={S.shop.oneTime} flagTone="ember" footer={<PriceButton p={p} size="lg" shine />}>
      <Holds icon="art:moonstone" text={group(holds.stones)} size={sz(17, k)} />
      <Holds icon="art:spark" text={S.shop.times(holds.sparks)} size={sz(17, k)} />
      <Body size={sz(11, k)} color={fade(POP.white, 0.8)}>
        {note ?? S.shop.welcomeNote}
      </Body>
    </OfferCard>
  );
}

function BundleCard() {
  const { cfg, k } = useShop();
  // The store's own prices: no saving is claimed while the store has not given them all (section 2).
  const priceOf = useStorePrices(cfg);
  const show = useMerge((c, g) => bundleOffered(c, g, priceOf), false);
  const owned = useMerge((c, g) => BUNDLE_PARTS.map((role) => (R.owns(c, g, role) ? '1' : '0')).join(''), '0000');
  // Against the parts this player still lacks (an owned part is never counted as a saving).
  const pct = useMerge((c, g) => bundleSaving(c, g, priceOf), null);
  const p = productOf(cfg, 'bundle');
  if (!p || !show) return null;
  const saves = pct !== null && pct >= PCT_SHOWN_FROM ? pct : null;
  return (
    <OfferCard look={LOOKS.teal} icon="art:bundle" iconSize={sz(92, Math.min(1.1, k))} title={p.title} titleSize={sz(19, k)} flag={saves !== null ? S.shop.bundleSaves(saves) : undefined} flagTone="jade" footer={<PriceButton p={p} size="lg" />}>
      <Body size={sz(11.5, k)} color={fade(POP.white, 0.85)} strong>
        {S.shop.bundleHolds}
      </Body>
      {BUNDLE_PARTS.map((role, i) => {
        const part = productOf(cfg, role);
        return part ? (
          <View key={role} style={styles.part}>
            <View style={[styles.dot, owned[i] === '1' ? styles.dotOwned : null]} />
            <Body size={sz(12.5, k)} color={POP.white} strong lines={1} style={styles.flex}>
              {part.title}
            </Body>
          </View>
        ) : null;
      })}
      {saves !== null ? (
        <Body size={sz(11, k)} color={fade(POP.white, 0.8)}>
          {S.shop.bundleSavesNote(saves, owned === '0000')}
        </Body>
      ) : null}
    </OfferCard>
  );
}

function OffersTab() {
  const { cfg } = useShop();
  const b = useMergeShallow((c, g) => boostsView(c, g), NO_BOOSTS);
  const priceOf = useStorePrices(cfg);
  // A card that shows nothing gets no place in the list (an empty row would still take its gap).
  const card = cardLine(useCardView());
  const welcome = useMerge((c, g) => R.welcomeOffer(c, g) !== 'owned', false) && !!productOf(cfg, 'welcome') && !!welcomeContents(cfg);
  const bundle = useMerge((c, g) => bundleOffered(c, g, priceOf), false);
  return (
    <>
      <Rise index={0}>
        <DailyCard />
      </Rise>
      {card.show ? (
        <Rise index={1}>
          <LoyaltyLine line={card} />
        </Rise>
      ) : null}
      {welcome ? (
        <Rise index={2}>
          <WelcomeCard />
        </Rise>
      ) : null}
      {bundle ? (
        <Rise index={3}>
          <BundleCard />
        </Rise>
      ) : null}
      {cfg.merge.shop.freeStones > 0 ? (
        <Rise index={4}>
          <FreeStonesRow b={b} />
        </Rise>
      ) : null}
    </>
  );
}

// ----------------------------------------------------------------------------- boosts

const POUCH_LOOKS: CardLook[] = [LOOKS.indigo, LOOKS.teal, LOOKS.gold];

function Pouch({ index }: { index: number }) {
  const { k, toast, go } = useShop();
  const v = useMergeShallow((c, g) => pouchView(c, g, index), { stones: 0, text: '', can: false });
  if (!v.stones) return null;
  const spend = (at: PressPoint) => {
    // The amount the card shows is read again by the rules as they pay it (pouchCoins): shown = paid.
    const text = v.text;
    if (!mergeActions.buyPouch(index)) return;
    flyTo({ icon: 'art:coin', from: at, to: ['shop:purse', 'purse'], count: 6 + index * 2, pulse: 'purse' });
    toast(S.shop.coinsGot(text), 'art:coin');
  };
  return (
    <Tile look={POUCH_LOOKS[Math.min(index, POUCH_LOOKS.length - 1)]} icon={`art:pouch-${Math.min(3, index + 1)}`} iconSize={sz(58, Math.min(1.1, k))} style={styles.flex}>
      <PopText size={sz(17, k)} color={POP.gold} fit={96}>
        {v.text}
      </PopText>
      <StoneButton stones={v.stones} can={v.can} onSpend={spend} onShort={() => go('stones')} />
    </Tile>
  );
}

function Sparks({ index }: { index: number }) {
  const { cfg, k, toast, go } = useShop();
  const row = cfg.merge.shop.sparks[index];
  const can = useMerge((_c, g) => !!row && R.stonesOf(g) >= row.stones, false);
  if (!row) return null;
  const spend = (at: PressPoint) => {
    if (!mergeActions.buySparks(index)) return;
    flyTo({ icon: 'art:spark', from: at, to: ['shop:stones', 'stones'], count: Math.min(6, row.sparks), pulse: 'sparks' });
    toast(S.shop.sparksGot(row.sparks), 'art:spark');
  };
  return (
    <Tile look={LOOKS.rose} icon="art:spark" iconSize={sz(56, Math.min(1.1, k))} style={styles.flex}>
      <PopText size={sz(17, k)}>{S.shop.times(row.sparks)}</PopText>
      <StoneButton stones={row.stones} can={can} onSpend={spend} onShort={() => go('stones')} />
    </Tile>
  );
}

/** One rewarded boost: the video, or its reward at once for Moonstones (the same reward, the cooldown untouched). */
function BoostRow({ kind, icon, title, what, ok, take, waitS, counter, held }: { kind: R.MergeAdKind; icon: string; title: string; what: string; ok: boolean; take: boolean; waitS: number; counter?: number; held?: string }) {
  const { cfg, go } = useShop();
  const adReady = useRewardedReady();
  const free = useAdFree();
  const cost = R.adStonesCost(cfg, kind);
  const can = useMerge((_c, g) => cost !== null && R.stonesOf(g) >= cost, false);
  const close = () => useMergeUi.getState().closeSpoke();
  const watch = async () => {
    // The reward plays on the street: the Shop steps aside so it is seen.
    if (await mergeActions.watchAd(kind, counter)) close();
  };
  const spend = () => {
    if (mergeActions.takeAdWithStones(kind, counter)) close();
  };
  const note = held ?? (waitS > 0 ? S.sheets.adReadyAfter(wait(waitS)) : !ok && !take ? S.sheets.adNotNow : undefined);
  return (
    <Row icon={icon} title={title} what={what} note={note}>
      {held ? null : (
        <>
          <PopButton size="sm" tone="sky" icon={free ? undefined : 'art:video'} label={free ? S.shop.take : S.shop.watch} enabled={ok && adReady} onPress={() => void watch()} />
          {cost !== null ? <StoneButton stones={cost} can={can} enabled={take} onSpend={spend} onShort={() => go('stones')} /> : null}
        </>
      )}
    </Row>
  );
}

function BoostsTab() {
  const { cfg, k, go } = useShop();
  const b = useMergeShallow((c, g) => boostsView(c, g), NO_BOOSTS);
  const held = useMerge((_c, g) => g.merge.luckySparks, 0);
  const tiers = useMerge((c, g) => R.currentMods(c, g.merge).sparkTiers, 1);
  const adReady = useRewardedReady();
  const free = useAdFree();
  const { toast } = useShop();
  const double = async (at: PressPoint) => {
    const text = S.shop.coinsGot(coins(cfg, b.giftBonus));
    if (await mergeActions.watchAd('giftDouble')) {
      flyTo({ icon: 'art:coin', from: at, to: ['shop:purse', 'purse'], count: 8, pulse: 'purse' });
      toast(text, 'art:coin');
    }
  };
  return (
    <>
      <Rise index={0}>
        <Heading label={S.shop.pouchesTitle} size={sz(15, k)} />
      </Rise>
      <Rise index={1} style={styles.grid}>
        {cfg.merge.shop.pouches.map((_p, i) => (
          <Pouch key={i} index={i} />
        ))}
      </Rise>
      <Rise index={2}>
        <Body size={sz(11.5, k)} color={POP.paperDim} center>
          {S.shop.pouchNote}
        </Body>
      </Rise>
      <Rise index={3}>
        <Heading label={S.shop.sparksTitle} size={sz(15, k)} right={<Body size={sz(11.5, k)} color={POP.paperSoft} strong>{S.shop.sparksHeld(held)}</Body>} />
      </Rise>
      <Rise index={4} style={styles.grid}>
        {cfg.merge.shop.sparks.map((_s, i) => (
          <Sparks key={i} index={i} />
        ))}
        <View style={[styles.flex, styles.sparkNote]}>
          <Body size={sz(12, k)} color={POP.paperSoft}>
            {S.shop.sparksWhat(tiers)}
          </Body>
        </View>
      </Rise>
      <Rise index={5}>
        <Heading label={S.shop.videosTitle} size={sz(15, k)} />
      </Rise>
      {b.giftBonus > 0 ? (
        <Rise index={6}>
          <Row icon="art:giftbag-3" title={S.shop.giftDouble} what={S.shop.giftDoubleWhat(coins(cfg, b.giftBonus))} look={LOOKS.gold}>
            <PopButton size="sm" tone="sky" icon={free ? undefined : 'art:video'} label={free ? S.shop.take : S.shop.watch} enabled={adReady} onPress={(at) => void double(at)} hug />
          </Row>
        </Rise>
      ) : null}
      <Rise index={6}>
        <BoostRow kind="fillLine" icon="art:ticket" title={S.sheets.adFillLine} what={S.sheets.fillLineWhat} ok={b.fillOk && b.fillWait <= 0} take={b.fillOk} waitS={b.fillOk ? b.fillWait : 0} counter={b.fillCounter >= 0 ? b.fillCounter : undefined} />
      </Rise>
      <Rise index={7}>
        <BoostRow kind="gearRush" icon="art:gear-grill" title={S.sheets.adGearRush} what={S.sheets.gearRushWhat(cfg.merge.ads.gearRushGoods)} ok={b.rushOk} take={b.rushTake} waitS={b.rushWait} />
      </Rise>
      <Rise index={8}>
        <BoostRow kind="callDragon" icon="beast:dragon" title={S.sheets.adDragon} what={S.sheets.adDragonWhat} ok={b.dragonOk} take={b.dragonTake} waitS={b.dragonWait} held={b.dragonOut ? S.sheets.adDragonOut : b.dragonDue ? S.sheets.adDragonComing : undefined} />
      </Rise>
      {b.skipHint && !free ? (
        <Rise index={9}>
          <Row icon="art:quiet-evening" title={productOf(cfg, 'quietEvening')?.title ?? ''} what={S.shop.adSkipHint} look={LOOKS.indigo}>
            <PopButton size="sm" tone="gold" label={S.shop.adSkipSee} onPress={() => go('forGood')} hug />
          </Row>
        </Rise>
      ) : null}
    </>
  );
}

// ----------------------------------------------------------------------------- for good

const FOR_GOOD: { role: 'seal' | 'quietEvening' | 'lateHours' | 'awnings'; icon: string; look: CardLook }[] = [
  { role: 'seal', icon: 'art:seal', look: LOOKS.gold },
  { role: 'quietEvening', icon: 'art:quiet-evening', look: LOOKS.indigo },
  { role: 'lateHours', icon: 'art:late-hours', look: LOOKS.indigo },
  { role: 'awnings', icon: 'art:awnings', look: LOOKS.indigo },
];

function ForGoodTab() {
  const { cfg, k, toast } = useShop();
  const owned = useMerge((c, g) => FOR_GOOD.map((x) => (R.owns(c, g, x.role) ? '1' : '0')).join(''), '0000');
  const restore = useGame((s) => s.restorePurchases);
  const priceOf = useStorePrices(cfg);
  const bundle = useMerge((c, g) => bundleOffered(c, g, priceOf), false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      {bundle ? (
        <Rise index={0}>
          <BundleCard />
        </Rise>
      ) : null}
      {FOR_GOOD.map((x, i) => {
        const p = productOf(cfg, x.role);
        if (!p) return null;
        const has = owned[i] === '1';
        return (
          <Rise key={x.role} index={i + 1}>
            <Row icon={x.icon} iconSize={sz(54, Math.min(1.1, k))} title={p.title} what={p.description} note={x.role === 'seal' && !has ? S.shop.sealStamp : undefined} look={has ? LOOKS.night : x.look}>
              {has ? <Flag label={S.shop.yours} tone="jade" size={12} /> : <PriceButton p={p} size="sm" hug />}
            </Row>
          </Rise>
        );
      })}
      <Rise index={6} style={styles.restore}>
        <PopButton
          tone="night"
          label={busy ? S.shop.restoring : S.shop.restore}
          enabled={!busy}
          onPress={async () => {
            if (busy) return;
            setBusy(true);
            const n = await restore();
            setBusy(false);
            toast(n > 0 ? S.shop.restored(n) : S.shop.restoredNone);
          }}
        />
        {/* What Restore does is read before the press, not after: it stands here at all times. */}
        <Body size={sz(11, k)} color={POP.paperDim} center>
          {S.shop.restoreNote}
        </Body>
      </Rise>
    </>
  );
}

// ----------------------------------------------------------------------------- the screen

/** A finger scrolling the list is a touch too: nothing that waits for a calm moment (a receipt) lands under it. */
const touched = () => useMergeUi.getState().touched();

const TABS: ShopTab[] = ['offers', 'boosts', 'stones', 'forGood'];
/** Under this room the title is left out, never cut (a long purse at a large font scale on a narrow phone: the tab row still says where this is). */
const TITLE_MIN = 52;
export function Shop() {
  useOverlay(true);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = usePopScale();
  const tab = useMergeUi((s) => s.shopTab);
  const cash = usePurse();
  const stones = useStones();
  // Something free waits in Offers: the daily gift, or rewards of the Loyalty Card (never a thing for sale: 5.6).
  const gift = useMerge((c, g) => R.dailyGift(c, g, Date.now()).ready || R.cardView(c, g).waiting > 0, false);
  const font = sz(15, Math.min(1.15, k));
  const [titleRoom, setTitleRoom] = useState(0);
  return (
    <View style={[StyleSheet.absoluteFill, styles.screen, NO_SELECT]}>
      <PopBackdrop width={width} height={height} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <PopSquare label={S.shop.back} tone="ember" size={40} onPress={closeSpoke}>
          <View style={styles.chevron} />
        </PopSquare>
        {/* The title takes what the pills leave, and is fitted to it (a long purse at a large font scale leaves little). */}
        <View style={styles.title} onLayout={(e) => setTitleRoom(Math.floor(e.nativeEvent.layout.width))}>
          {titleRoom === 0 || titleRoom >= TITLE_MIN ? (
            <PopText size={sz(24, Math.min(1.15, k))} align="left" fit={titleRoom > 0 ? titleRoom - 8 : undefined}>
              {S.shop.title}
            </PopText>
          ) : null}
        </View>
        <CountPill icon="art:coin" value={cash} color={POP.gold} target="shop:purse" pulseKey="purse" font={font} label={S.hud.purseLabel(String(Math.round(cash)))} />
        <CountPill icon="art:moonstone" value={stones} color={POP.moon} target="shop:stones" pulseKey="stones" font={font} label={S.hud.stonesLabel(String(stones))} />
      </View>
      <View style={styles.tabs}>
        {TABS.map((t) => (
          <View key={t} style={styles.flex}>
            <PopButton size="sm" tone={t === tab ? 'gold' : 'night'} label={S.shop.tabs[t]} onPress={() => useMergeUi.getState().setShopTab(t)} />
            {t === 'offers' && gift && tab !== 'offers' ? <Badge count="!" style={styles.tabBadge} /> : null}
          </View>
        ))}
      </View>
      <ShopScope toastTop={insets.top + 110}>
        {/* A new key per tab: the list scrolls back to its top and its cards rise in again. */}
        <ScrollView key={tab} style={styles.flex} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]} showsVerticalScrollIndicator={false} bounces={false} onScrollBeginDrag={touched} onScrollEndDrag={touched} onMomentumScrollEnd={touched}>
          {tab === 'offers' ? <OffersTab /> : tab === 'boosts' ? <BoostsTab /> : tab === 'stones' ? <StonesTab /> : <ForGoodTab />}
        </ScrollView>
      </ShopScope>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: POP.night },
  flex: { flex: 1, minWidth: 0 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingBottom: 6 },
  title: { flex: 1, minWidth: 0 },
  chevron: { width: 11, height: 11, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: POP.white, transform: [{ translateX: 2 }, { rotate: '45deg' }] },
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingBottom: 8, borderBottomWidth: EDGE, borderBottomColor: POP.ink },
  tabBadge: { position: 'absolute', right: -2, top: -5 },
  body: { paddingHorizontal: 12, paddingTop: 12, gap: 12 },
  daily: { padding: 12, gap: 10 },
  days: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 10, backgroundColor: POP.well, borderWidth: 1.5, borderColor: POP.ink, gap: 1 },
  dayDone: { backgroundColor: fade(POP.well, 0.6) },
  dayToday: { backgroundColor: POP.gold, borderColor: POP.ink, borderWidth: EDGE, transform: [{ scale: 1.08 }] },
  dayTick: { position: 'absolute', right: 2, top: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: POP.jade, borderWidth: 1.5, borderColor: POP.ink, alignItems: 'center', justifyContent: 'center' },
  tickA: { position: 'absolute', width: 3.5, height: 2, left: 2.6, top: 6, backgroundColor: POP.white, transform: [{ rotate: '45deg' }] },
  tickB: { position: 'absolute', width: 6.5, height: 2, left: 4, top: 5, backgroundColor: POP.white, transform: [{ rotate: '-48deg' }] },
  two: { flexDirection: 'row', gap: 8 },
  twoStacked: { gap: 8 },
  dailyWait: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: POP.gold, borderWidth: 1.5, borderColor: POP.ink },
  dotOwned: { backgroundColor: POP.jade },
  grid: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  sparkNote: { justifyContent: 'center', paddingHorizontal: 4 },
  restore: { gap: 7 },
});

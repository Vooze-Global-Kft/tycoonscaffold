/**
 * The Shop (Decision M57; docs/design/market-monetization.md): a full screen of its own, opened from
 * the bottom row, the purse's plus or the Moonstones' plus (uiState `openShop(tab)`), with both
 * currencies in its header (what is bought lands there) and four tabs:
 * - Offers: the daily gift (a row of seven days), the Opening Night Pack while it is not owned, the
 *   Night Owl Bundle while it saves anything, and the free Moonstones video;
 * - Boosts: what Moonstones buy (coin pouches, Lucky Sparks) and the rewarded videos, each also
 *   takeable for Moonstones without the video;
 * - Stones: the Moonstone packs;
 * - For good: what is bought once and kept (the bundle, the Master's Seal, Quiet Evening, Late
 *   Hours, the Blue Silk Awnings), and "Restore purchases".
 * Nothing random is sold, nothing counts down, and no price is typed here: money prices are the
 * store's own strings (services/iap), Moonstone prices and every amount of coins come from the
 * rules (./views.ts over src/engine/merge.ts), so what a card shows is what is paid and given.
 * Spending Moonstones asks first (parts.tsx `StoneButton`). All state changes go through the store's
 * actions (mergeActions, useGame.purchase).
 */
import { createContext, useCallback, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { IapProduct } from '../../../config/schema';
import * as R from '../../../engine/merge';
import { mergeActions } from '../../../modes/merge/actions';
import { iap } from '../../../services/iap';
import { useGame } from '../../../state/store';
import { useOverlay, useRewardedReady } from '../../kit';
import { MergeIcon } from '../art/MergeIcon';
import { PopBackdrop } from '../pop/Backdrop';
import { pulse } from '../pop/feel';
import { flyTo } from '../pop/FlyLayer';
import { PopButton, PopSquare, usePopScale, type PressPoint } from '../pop/PopButton';
import { Badge, Flag, Heading, Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { EDGE, POP, fade } from '../pop/tokens';
import { NO_SELECT } from '../sheets/parts';
import { coins, cooldownParts } from '../sheets/views';
import { closeSpoke } from '../spokes/SpokeFrame';
import { S } from '../strings';
import { useMergeUi, type ShopTab } from '../uiState';
import { useAdFree, useMerge, useMergeCfg, useMergeShallow, usePurse, useStones } from '../useMerge';
import { CountPill, LOOKS, OfferCard, Rise, StoneButton, Tile, Toast, type CardLook, type ToastItem } from './parts';
import { BUNDLE_PARTS, boostsView, bundleOffered, bundleSaving, dailyView, pouchView, productOf, stonePacks, welcomeContents, type BoostsView, type DailyView } from './views';

// ----------------------------------------------------------------------------- shared by the tabs

interface Ctx {
  cfg: R.MergeConfig;
  /** The kit's text scale. */
  k: number;
  toast(text: string, icon?: string): void;
  go(tab: ShopTab): void;
  /** Buys a product with money; says thanks when it lands. */
  buy(p: IapProduct, at: PressPoint): void;
  busy: string | null;
}
const ShopCtx = createContext<Ctx | null>(null);
const useShop = () => useContext(ShopCtx) as Ctx;

/** A whole number with its thousands apart ("1,050"). */
export function group(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

let priceTick = 0;
iap.onChange(() => {
  priceTick++;
});
/** Re-renders when the store returns prices. */
function usePrices(): number {
  return useSyncExternalStore(
    (fn) => iap.onChange(fn),
    () => priceTick,
    () => priceTick,
  );
}

function wait(seconds: number): string {
  const p = cooldownParts(seconds);
  return p.unit === 'min' ? S.sheets.minutes(p.n) : S.sheets.seconds(p.n);
}

const sz = (n: number, k: number) => Math.round(n * k * 2) / 2;

/** A product's price button (the store's own price string; dimmed while the store has not returned it). */
function PriceButton({ p, size = 'md', shine, hug }: { p: IapProduct; size?: 'sm' | 'md' | 'lg'; shine?: boolean; hug?: boolean }) {
  const { buy, busy } = useShop();
  usePrices();
  return <PopButton size={size} tone="gold" label={iap.price(p)} enabled={iap.available(p) && busy === null} onPress={(at) => buy(p, at)} shine={shine} hug={hug} accessibilityLabel={`${p.title}, ${iap.price(p)}`} />;
}

/** A line of what an offer holds: a small picture and a figure. */
function Holds({ icon, text, size }: { icon: string; text: string; size: number }) {
  return (
    <View style={styles.holds}>
      <MergeIcon icon={icon} size={Math.round(size * 1.5)} />
      <PopText size={size} align="left" stroke={1} drop={1}>
        {text}
      </PopText>
    </View>
  );
}

/** A row card: a picture, a title and a sentence, and its buttons on the right. */
function Row({ icon, iconSize = 46, title, what, note, look = LOOKS.night, children }: { icon: string; iconSize?: number; title: string; what?: string; note?: string; look?: CardLook; children?: ReactNode }) {
  const { k } = useShop();
  return (
    <Plate color={look.face} lip={look.lip} depth={4} radius={15} inner={styles.rowInner}>
      <MergeIcon icon={icon} size={iconSize} />
      <View style={styles.rowBody}>
        <PopText size={sz(15, k)} align="left" stroke={1} drop={1}>
          {title}
        </PopText>
        {what ? (
          <Body size={sz(12, k)} color={look === LOOKS.night ? POP.paperSoft : fade(POP.white, 0.92)} strong={look !== LOOKS.night}>
            {what}
          </Body>
        ) : null}
        {note ? (
          <Body size={sz(11, k)} color={look === LOOKS.night ? POP.gold : POP.white} strong>
            {note}
          </Body>
        ) : null}
      </View>
      {children ? <View style={styles.rowButtons}>{children}</View> : null}
    </Plate>
  );
}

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
        <View style={styles.two}>
          <View style={styles.flex}>
            <PopButton tone="jade" label={S.shop.dailyClaim} price={{ icon: 'art:moonstone', text: String(d.stones) }} onPress={claim(false)} enabled={!busy} pulse />
          </View>
          <View style={styles.flex}>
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
  const show = useMerge((c, g) => bundleOffered(c, g), false);
  const owned = useMerge((c, g) => BUNDLE_PARTS.map((role) => (R.owns(c, g, role) ? '1' : '0')).join(''), '0000');
  // Against the parts this player still lacks (an owned part is never counted as a saving).
  const pct = useMerge((c, g) => bundleSaving(c, g), 0);
  const p = productOf(cfg, 'bundle');
  if (!p || !show) return null;
  return (
    <OfferCard look={LOOKS.teal} icon="art:bundle" iconSize={sz(92, Math.min(1.1, k))} title={p.title} titleSize={sz(19, k)} flag={pct >= 5 ? S.shop.bundleSaves(pct) : undefined} flagTone="jade" footer={<PriceButton p={p} size="lg" />}>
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
      {pct >= 5 ? (
        <Body size={sz(11, k)} color={fade(POP.white, 0.8)}>
          {S.shop.bundleSavesNote(pct, owned === '0000')}
        </Body>
      ) : null}
    </OfferCard>
  );
}

function FreeStonesRow({ b }: { b: BoostsView }) {
  const { cfg, toast } = useShop();
  const adReady = useRewardedReady();
  const free = useAdFree();
  const n = cfg.merge.shop.freeStones;
  if (n <= 0) return null;
  const onPress = async (at: PressPoint) => {
    if (await mergeActions.watchAd('stones')) {
      flyTo({ icon: 'art:moonstone', from: at, to: ['shop:stones', 'stones'], count: Math.min(8, n), pulse: 'stones' });
      toast(S.shop.stonesGot(String(n)), 'art:moonstone');
    }
  };
  return (
    <Row icon="art:moonstone" title={S.shop.freeStones} what={S.shop.freeStonesWhat(n)} note={b.stonesWait > 0 ? S.sheets.adReadyAfter(wait(b.stonesWait)) : undefined}>
      <PopButton size="sm" tone="sky" icon={free ? undefined : 'art:video'} label={free ? S.shop.take : S.shop.watch} enabled={b.stonesOk && adReady} sub={!adReady ? S.sheets.adNotLoaded : undefined} onPress={onPress} hug />
    </Row>
  );
}

const NO_BOOSTS: BoostsView = { fillOk: false, fillWait: 0, fillCounter: -1, rushOk: false, rushTake: false, rushWait: 0, dragonOk: false, dragonTake: false, dragonWait: 0, dragonOut: false, dragonDue: false, stonesOk: false, stonesWait: 0, giftBonus: 0, skipHint: false };

function OffersTab() {
  const b = useMergeShallow((c, g) => boostsView(c, g), NO_BOOSTS);
  return (
    <>
      <Rise index={0}>
        <DailyCard />
      </Rise>
      <Rise index={1}>
        <WelcomeCard />
      </Rise>
      <Rise index={2}>
        <BundleCard />
      </Rise>
      <Rise index={3}>
        <FreeStonesRow b={b} />
      </Rise>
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

// ----------------------------------------------------------------------------- Moonstones

const PACK_LOOKS: CardLook[] = [LOOKS.indigo, LOOKS.indigo, LOOKS.teal, LOOKS.violet, LOOKS.rose];

function Pack({ index, wide }: { index: number; wide?: boolean }) {
  const { cfg, k } = useShop();
  const packs = useMemo(() => stonePacks(cfg), [cfg]);
  const p = packs[index];
  if (!p) return null;
  const last = index === packs.length - 1 && packs.length > 1;
  return (
    <Tile look={PACK_LOOKS[Math.min(p.heap - 1, PACK_LOOKS.length - 1)]} icon={`art:stones-${p.heap}`} iconSize={sz(wide ? 78 : 62, Math.min(1.1, k))} flag={last ? (p.bonusPct >= 5 ? S.shop.bestBonus(p.bonusPct) : S.shop.best) : p.bonusPct >= 5 ? S.shop.bonus(p.bonusPct) : undefined} flagTone={last ? 'ember' : 'jade'} style={styles.flex}>
      <View style={styles.packAmount}>
        <MergeIcon icon="art:moonstone" size={sz(wide ? 22 : 18, k)} />
        <PopText size={sz(wide ? 21 : 17, k)} color={POP.moon}>
          {group(p.stones)}
        </PopText>
      </View>
      <PriceButton p={p.product} size="sm" />
    </Tile>
  );
}

function StonesTab() {
  const { cfg, k } = useShop();
  const packs = useMemo(() => stonePacks(cfg), [cfg]);
  const b = useMergeShallow((c, g) => boostsView(c, g), NO_BOOSTS);
  // Three to a row for the small packs, two to a row (larger) for the last two.
  const small = Math.max(0, packs.length - 2);
  return (
    <>
      <Rise index={0}>
        <Body size={sz(12.5, k)} color={POP.paperSoft} center>
          {S.shop.stonesWhat}
        </Body>
      </Rise>
      {small > 0 ? (
        <Rise index={1} style={styles.grid}>
          {packs.slice(0, small).map((_p, i) => (
            <Pack key={i} index={i} />
          ))}
        </Rise>
      ) : null}
      <Rise index={2} style={styles.grid}>
        {packs.slice(small).map((_p, i) => (
          <Pack key={i} index={small + i} wide />
        ))}
      </Rise>
      <Rise index={3}>
        <FreeStonesRow b={b} />
      </Rise>
      <Rise index={4}>
        <Body size={sz(11.5, k)} color={POP.paperDim} center>
          {S.shop.stonesEarn}
        </Body>
      </Rise>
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
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Rise index={0}>
        <BundleCard />
      </Rise>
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
      <Rise index={6}>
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
      </Rise>
    </>
  );
}

// ----------------------------------------------------------------------------- the screen

const TABS: ShopTab[] = ['offers', 'boosts', 'stones', 'forGood'];
let toastSeq = 0;

/** The Shop's shared values and the toasts over it, for whatever shows a Shop card (the screen, the offer sheet). */
export function ShopScope({ children, toastTop }: { children: ReactNode; toastTop: number }) {
  const cfg = useMergeCfg();
  const k = usePopScale();
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useCallback((text: string, icon?: string) => setToasts((t) => [...t.slice(-2), { key: ++toastSeq, text, icon }]), []);
  const done = useCallback((key: number) => setToasts((t) => t.filter((x) => x.key !== key)), []);
  const go = useCallback((tab: ShopTab) => useMergeUi.getState().openShop(tab), []);
  const buy = useCallback(
    (p: IapProduct, at: PressPoint) => {
      if (busy !== null) return;
      setBusy(p.id);
      void useGame
        .getState()
        .purchase(p)
        .then((ok) => {
          if (!ok) return;
          // Moonstones fly to their pill (the store's own notice names the amount); anything kept for good is thanked.
          if (p.kind === 'gems' || p.kind === 'starterPack') flyTo({ icon: 'art:moonstone', from: at, to: ['shop:stones', 'stones'], count: 10, pulse: 'stones' });
          else toast(S.shop.thanks);
          pulse.emit('shop', 1);
        })
        .finally(() => setBusy(null));
    },
    [busy, toast],
  );
  const ctx = useMemo(() => (cfg ? { cfg, k, toast, go, buy, busy } : null), [cfg, k, toast, go, buy, busy]);
  if (!ctx) return null;
  return (
    <ShopCtx.Provider value={ctx}>
      {children}
      {toasts.map((t, i) => (
        <Toast key={t.key} item={t} top={toastTop + i * 40} onDone={done} size={sz(17, k)} />
      ))}
    </ShopCtx.Provider>
  );
}

export function Shop() {
  useOverlay(true);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = usePopScale();
  const tab = useMergeUi((s) => s.shopTab);
  const cash = usePurse();
  const stones = useStones();
  const gift = useMerge((c, g) => R.dailyGift(c, g, Date.now()).ready, false);
  const font = sz(15, Math.min(1.15, k));
  return (
    <View style={[StyleSheet.absoluteFill, styles.screen, NO_SELECT]}>
      <PopBackdrop width={width} height={height} />
      <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
        <PopSquare label={S.shop.back} tone="ember" size={40} onPress={closeSpoke}>
          <View style={styles.chevron} />
        </PopSquare>
        <PopText size={sz(24, Math.min(1.15, k))} align="left" style={styles.title}>
          {S.shop.title}
        </PopText>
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
        <ScrollView key={tab} style={styles.flex} contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 28 }]} showsVerticalScrollIndicator={false} bounces={false}>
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
  title: { flex: 1 },
  chevron: { width: 11, height: 11, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: POP.white, transform: [{ translateX: 2 }, { rotate: '45deg' }] },
  tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingBottom: 8, borderBottomWidth: EDGE, borderBottomColor: POP.ink },
  tabBadge: { position: 'absolute', right: -2, top: -5 },
  body: { paddingHorizontal: 12, paddingTop: 12, gap: 12 },
  holds: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowInner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  rowBody: { flex: 1, gap: 2, minWidth: 0 },
  rowButtons: { width: 104, gap: 5 },
  daily: { padding: 12, gap: 10 },
  days: { flexDirection: 'row', gap: 4 },
  day: { flex: 1, alignItems: 'center', paddingVertical: 5, borderRadius: 10, backgroundColor: POP.well, borderWidth: 1.5, borderColor: POP.ink, gap: 1 },
  dayDone: { backgroundColor: fade(POP.well, 0.6) },
  dayToday: { backgroundColor: POP.gold, borderColor: POP.ink, borderWidth: EDGE, transform: [{ scale: 1.08 }] },
  dayTick: { position: 'absolute', right: 2, top: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: POP.jade, borderWidth: 1.5, borderColor: POP.ink, alignItems: 'center', justifyContent: 'center' },
  tickA: { position: 'absolute', width: 3.5, height: 2, left: 2.6, top: 6, backgroundColor: POP.white, transform: [{ rotate: '45deg' }] },
  tickB: { position: 'absolute', width: 6.5, height: 2, left: 4, top: 5, backgroundColor: POP.white, transform: [{ rotate: '-48deg' }] },
  two: { flexDirection: 'row', gap: 8 },
  dailyWait: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44 },
  part: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: POP.gold, borderWidth: 1.5, borderColor: POP.ink },
  dotOwned: { backgroundColor: POP.jade },
  grid: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  sparkNote: { justifyContent: 'center', paddingHorizontal: 4 },
  packAmount: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
});

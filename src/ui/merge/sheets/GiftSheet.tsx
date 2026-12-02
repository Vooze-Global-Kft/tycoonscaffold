/**
 * The gift box (spec 4.4, 5.5, M24, M35), opened by the paper bag in the top bar: the bag with its 3
 * or 4 slots, and BEFORE the tap the odds of each slot (the rules' `giftOdds`) and the coins a coin
 * slot holds (the box's own amount, fixed when it was earned). "Open the bag" opens the oldest box
 * (`mergeActions.openGiftBox`, which plays `giftbox_open` and saves at once); then the slots are
 * revealed one by one, at least 120 ms apart, each with `slot_reveal` (6.2: a crinkle per slot, a
 * light haptic), its coins flying to the purse. Goods go to the board as room allows (they wait
 * otherwise). Once a bag that held coins is open, a rewarded video may pay those coins once more
 * (the rules' `giftDouble`: offered only while there is something to double, so it never pays for
 * nothing). Earned only, never sold. Owned by the bars package (BARS, 7a).
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import * as R from '../../../engine/merge';
import { mergeActions } from '../../../modes/merge/actions';
import { fx } from '../../../services/fx';
import { useGame } from '../../../state/store';
import { useRewardedReady } from '../../kit';
import { MergeIcon } from '../art/MergeIcon';
import { CHAIN_IDS } from '../art/palette';
import { flyTo } from '../pop/FlyLayer';
import { PopText } from '../pop/PopText';
import { POP } from '../pop/tokens';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { useAdFree, useMerge, useMergeCfg, useMergeShallow } from '../useMerge';
import { Btn, Card, INK, MergeSheet, Txt, useType } from './parts';
import { coins } from './views';

/** Between two slots' reveals (slot_reveal's own floor is 120 ms). */
const REVEAL_MS = 420;

export function GiftSheet() {
  const open = useMergeUi((s) => s.sheet?.type === 'gift');
  const close = () => useMergeUi.getState().closeSheet();
  const waiting = useMerge((_c, g) => g.merge.gift.boxes.length, 0);
  // The box being revealed (taken before it was opened) and how many of its slots are shown.
  const [shown, setShown] = useState<{ box: R.GiftBox; n: number } | null>(null);
  useEffect(() => {
    if (!open) setShown(null);
  }, [open]);
  const { width, height } = useWindowDimensions();
  useEffect(() => {
    if (!shown || shown.n >= shown.box.slots.length) return;
    const t = setTimeout(() => {
      fx.play('slot_reveal');
      // A coin slot's coins fly to the purse as it shows (they were paid when the bag opened).
      if (shown.box.slots[shown.n]?.kind === 'coins') flyTo({ icon: 'art:coin', from: { x: width / 2, y: height * 0.66 }, to: ['purse'], count: 5, pulse: 'purse' });
      setShown((s) => (s ? { ...s, n: s.n + 1 } : s));
    }, shown.n === 0 ? REVEAL_MS / 2 : REVEAL_MS);
    return () => clearTimeout(t);
  }, [shown, width, height]);
  // The coins a video would pay once more (the rules' own figure; 0: nothing to double).
  const bonus = useMerge((_c, g) => g.merge.gift.bonus ?? 0, 0);
  const cfg = useMergeCfg();
  const adReady = useRewardedReady();
  const free = useAdFree();
  const openBox = () => {
    const { game } = useGame.getState();
    const box = (game as R.MergeGame).merge?.gift.boxes[0];
    if (!box) return;
    if (mergeActions.openGiftBox()) setShown({ box, n: 0 });
  };
  const slots = shown ? shown.box.slots.length : 0;
  const revealing = !!shown && shown.n < slots;
  return (
    <MergeSheet
      visible={open}
      onClose={close}
      title={S.sheets.giftTitle}
      icon={`art:giftbag-${shown ? (shown.box.slots.length >= 4 ? 4 : 3) : 3}`}
      footer={
        shown ? (
          revealing ? null : (
            <>
              {bonus > 0 && cfg ? (
                <Btn
                  kind="ad"
                  noVideo={free}
                  label={S.sheets.giftDouble}
                  price={coins(cfg, bonus)}
                  sub={!adReady ? S.sheets.adNotLoaded : undefined}
                  enabled={adReady}
                  onPress={async (at) => {
                    if (await mergeActions.watchAd('giftDouble')) flyTo({ icon: 'art:coin', from: at, to: ['purse'], count: 8, pulse: 'purse' });
                  }}
                />
              ) : null}
              {waiting > 0 ? <Btn kind="go" label={S.sheets.giftNext} onPress={openBox} /> : <Btn kind="plain" label={S.sheets.giftDone} onPress={close} />}
            </>
          )
        ) : waiting > 0 ? (
          <Btn kind="go" size="lg" label={S.sheets.giftOpen} onPress={openBox} pulse />
        ) : null
      }
    >
      {shown ? <Reveal box={shown.box} n={shown.n} /> : <Before />}
    </MergeSheet>
  );
}

/** Before the tap (5.5): the bag, its slots, the odds and the coin amount. */
function Before() {
  const ty = useType();
  const cfg = useMergeCfg();
  const box = useMerge((_c, g) => g.merge.gift.boxes[0] ?? null, null);
  const waiting = useMerge((_c, g) => g.merge.gift.boxes.length, 0);
  const odds = useMergeShallow(
    (c, g) => {
      try {
        const o = R.giftOdds(c, g);
        return { coins: o.coins, good: o.good, spark: o.spark };
      } catch {
        return { coins: 0, good: 0, spark: 0 };
      }
    },
    { coins: 0, good: 0, spark: 0 },
  );
  if (!cfg) return null;
  if (!box) {
    return (
      <Txt size={ty.body} color={INK.soft}>
        {S.sheets.giftNone}
      </Txt>
    );
  }
  const n = box.slots.length;
  const pct = (x: number) => Math.round(x * 100);
  return (
    <>
      <View style={styles.bag}>
        <MergeIcon icon={`art:giftbag-${n >= 4 ? 4 : 3}`} size={112} />
        <Txt size={ty.small} color={INK.soft}>
          {S.sheets.giftWaiting(waiting)}
        </Txt>
      </View>
      <Card>
        <Txt size={ty.body} bold>
          {S.sheets.giftSlots(n)}
        </Txt>
        <OddsRow icon="art:coin" text={S.sheets.giftCoins(coins(cfg, box.coins))} odds={S.sheets.giftOdds(pct(odds.coins))} />
        <OddsRow icon={`art:good-${CHAIN_IDS[0]}-3`} text={S.sheets.giftGood} odds={S.sheets.giftOdds(pct(odds.good))} />
        <OddsRow icon="art:spark" text={S.sheets.giftSpark} odds={S.sheets.giftOdds(pct(odds.spark))} />
        <Txt size={ty.tiny} color={INK.faint}>
          {S.sheets.giftFixed}
        </Txt>
      </Card>
    </>
  );
}

function OddsRow({ icon, text, odds }: { icon: string; text: string; odds: string }) {
  const ty = useType();
  return (
    <View style={styles.oddsRow}>
      <MergeIcon icon={icon} size={24} />
      <Txt size={ty.small} style={styles.flex}>
        {text}
      </Txt>
      <Txt size={ty.small} bold color={INK.amber}>
        {odds}
      </Txt>
    </View>
  );
}

/** The reveal: the box's slots, `n` of them shown. */
function Reveal({ box, n }: { box: R.GiftBox; n: number }) {
  const ty = useType();
  const cfg = useMergeCfg();
  if (!cfg) return null;
  return (
    <View style={styles.slots}>
      {box.slots.map((s, i) => {
        if (i >= n)
          return (
            <View key={i} style={[styles.slot, box.slots.length >= 4 ? styles.slotNarrow : null, styles.slotHidden]}>
              <MergeIcon icon="art:giftbag-3" size={34} />
            </View>
          );
        const icon = s.kind === 'coins' ? 'art:coin' : s.kind === 'spark' ? 'art:spark' : `art:good-${CHAIN_IDS[s.good.c]}-${s.good.k}`;
        const label = s.kind === 'coins' ? coins(cfg, box.coins) : s.kind === 'spark' ? S.sheets.giftSparkGot : (cfg.merge.chains[s.good.c]?.tiers[s.good.k - 1] ?? '');
        return (
          <Animated.View key={i} entering={ZoomIn.springify().damping(9).stiffness(220)} style={[styles.slot, box.slots.length >= 4 ? styles.slotNarrow : null, s.kind === 'coins' ? styles.slotCoins : s.kind === 'spark' ? styles.slotSpark : null]}>
            <MergeIcon icon={icon} size={s.kind === 'coins' ? 40 : 48} />
            {s.kind === 'coins' ? (
              <PopText size={ty.body + 2} color={POP.gold} fit={80}>
                {label}
              </PopText>
            ) : (
              <Txt size={ty.small} bold center color={INK.text} lines={2}>
                {label}
              </Txt>
            )}
            {s.kind === 'good' ? (
              <Txt size={ty.tiny} center color={INK.faint} lines={2}>
                {S.sheets.giftGoodWaits}
              </Txt>
            ) : null}
          </Animated.View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bag: { alignItems: 'center', gap: 2 },
  oddsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 },
  flex: { flex: 1 },
  slots: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, paddingVertical: 6 },
  slot: { width: 96, minHeight: 124, alignItems: 'center', justifyContent: 'center', gap: 4, padding: 6, borderRadius: 15, backgroundColor: INK.card, borderWidth: 2, borderBottomWidth: 6, borderColor: INK.cardEdge },
  slotNarrow: { width: 78 },
  slotHidden: { opacity: 0.55 },
  slotCoins: { backgroundColor: '#7A5410' },
  slotSpark: { backgroundColor: '#7A2049' },
});

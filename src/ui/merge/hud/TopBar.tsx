/**
 * The top bar (spec 4.1, 4.2, M35, M56, M57): two currency pills, the season chip, the gift bag and
 * the menu, all from the tactile kit (../pop).
 * - The purse: the coin standing over a dark well, the figure rolling in the display face (it simply
 *   follows the shared cash: the till joins it with every paid ticket and each minute), and a green
 *   plus that opens the Shop at the coin pouches (its Boosts tab). Coins fly to it (hint key `purse`); it bumps when
 *   they land (../pop/feel.ts `pulse`).
 * - The Moonstones: the same pill for the premium currency (the shared `gems`), its plus opening the
 *   Shop at the Moonstone packs (hint key `stones`). While the Moon Pack is for sale (M62,
 *   docs/design/market-round2.md 5.1) the same square shows the Moon Pack's picture on a gold face
 *   instead of the plus on plum: in place, with no bump and no sound, and the plus is back when it
 *   is bought. The figure beside it never moves for the Moon Pack (what is in it is not the
 *   player's), and nothing flies to it. A tap is the pill's own.
 * - The season chip: a small lantern and, where the bar has room, the season's name over the
 *   Festival's count ("Autumn Moon" over "2/5"); else "Festival 2/5", else "2/5", and hidden when
 *   there is no room (the banner on the street shows the count too); a tap opens the Season scroll.
 * - The Loyalty Card's chip (M61, 5.1), left of the gift bag and the menu, once the card has
 *   started: its picture and, where the bar has room, its count ("34/60"). Each of its three states
 *   has a shape, never a tone alone: marks counting (a night face); rewards waiting (a jade face and
 *   a badge with how many); a full card with everything claimed (a jade face, a badge with an
 *   arrow, and "Next" where there is room). Marks land on it (flight key `loyalty`) and it bumps;
 *   a tap opens the card's screen.
 * - The gift bag with its count (only while boxes wait, M35), swaying a little; a tap opens the box.
 * - The menu (Settings).
 * Every font and box comes from barMetrics.ts (sized by hand from the font scale,
 * allowFontScaling={false}); the two figures have a box height and no lineHeight.
 * Owned by the bars package (BARS, 7a).
 */
import { useEffect, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { RollingNumber } from '../../components/RollingNumber';
import { rollNumber } from '../../components/rollFormat';
import * as R from '../../../engine/merge';
import { useTarget } from '../../hints/targets';
import { moonPackBarSize, moonPackIcon } from '../art/icons';
import { MergeIcon } from '../art/MergeIcon';
import { NIGHT } from '../art/palette';
import { useAsHeld } from '../card/held';
import { cardChip } from '../card/views';
import type { MergeLayout } from '../layout';
import { pressIn, usePulse, usePurseHeld, type PulseKey } from '../pop/feel';
import { PopSquare } from '../pop/PopButton';
import { Badge } from '../pop/PopPanel';
import { DISPLAY, PopText, displayWidth } from '../pop/PopText';
import { EDGE, POP, TONES, fade, type Tone } from '../pop/tokens';
import { NO_SELECT } from '../sheets/parts';
import { grouped } from '../shop/views';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { useCardView, useGiftCount, useMerge, useMoonPackView, usePurse, useSeasonChip, useStones } from '../useMerge';
import { CARD_BADGE_OUT, badgeWidth, cardBadgeRoom, topBarMetrics, type PillMetrics, type TopBarMetrics } from './barMetrics';
import { useFontScale } from './fontScale';

/**
 * One currency pill (barMetrics.ts `PillMetrics`): icon, rolling figure, plus. `sale`: a picture
 * that stands where the plus was, on a gold face (the Moon Pack while it is for sale): drawn smaller
 * than the square and centred on its face, so the gold shows on all four sides; it never moves.
 */
function CurrencyPill({ m, top, h, barH, icon, value, color, tone, target, pulseKey, label, onPress, sale = null }: { m: PillMetrics; top: number; h: number; barH: number; icon: string; value: number; color: string; tone: Tone; target: string; pulseKey: PulseKey; label: string; onPress: () => void; sale?: string | null }) {
  const ref = useTarget(target);
  const bump = usePulse(pulseKey);
  const t = TONES[sale ? 'gold' : tone];
  return (
    <Pressable {...ref} onPressIn={pressIn} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={[styles.abs, { left: m.x, top: 0, width: m.w, height: barH }]}>
      <View style={[styles.well, { left: m.wellX - m.x, top, width: m.wellW, height: h, borderRadius: h / 2 }]} />
      <View style={[styles.abs, { left: m.textX - m.x, top: top + Math.floor((h - m.box) / 2), width: m.textW, height: m.box }]}>
        <RollingNumber value={value} allowFontScaling={false} style={[styles.figure, DISPLAY, { color, fontSize: m.font, height: m.box, width: m.textW }]} />
      </View>
      <View style={[styles.plus, { left: m.plusX - m.x, top: top + Math.floor((h - m.plus) / 2), width: m.plus, height: m.plus, borderRadius: m.plus * 0.32, backgroundColor: t.face, borderBottomColor: t.lip }]}>
        {sale ? (
          <MergeIcon icon={sale} size={moonPackBarSize(m.plus)} />
        ) : (
          <>
            <View style={[styles.plusBar, { width: m.plus * 0.5, height: Math.max(2.5, m.plus * 0.16) }]} />
            <View style={[styles.plusBar, { width: Math.max(2.5, m.plus * 0.16), height: m.plus * 0.5 }]} />
          </>
        )}
      </View>
      <Animated.View pointerEvents="none" style={[styles.abs, { left: 0, top: Math.floor((barH - m.icon) / 2), width: m.icon, height: m.icon }, bump]}>
        <MergeIcon icon={icon} size={m.icon} />
      </Animated.View>
    </Pressable>
  );
}

/** The gift bag while boxes wait: it sways now and then so the eye finds it (stops with the component). */
function GiftBag({ x, size, barH, count, badgeFont }: { x: number; size: number; barH: number; count: number; badgeFont: number }) {
  const ref = useTarget('giftbox');
  const bump = usePulse('gift');
  const sway = useSharedValue(0);
  useEffect(() => {
    sway.value = withRepeat(withSequence(withDelay(1600, withTiming(1, { duration: 110, easing: Easing.out(Easing.quad) })), withTiming(-1, { duration: 160 }), withTiming(0.6, { duration: 130 }), withTiming(0, { duration: 120 })), -1);
    return () => cancelAnimation(sway);
  }, [sway]);
  const swayStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${sway.value * 9}deg` }, { translateY: -Math.abs(sway.value) * 2 }] }));
  return (
    <Pressable
      {...ref}
      onPressIn={pressIn}
      onPress={() => useMergeUi.getState().openSheet({ type: 'gift' })}
      accessibilityRole="button"
      accessibilityLabel={S.hud.giftLabel(count)}
      hitSlop={4}
      style={[styles.abs, styles.center, { left: x, top: Math.floor((barH - size) / 2), width: size, height: size }]}
    >
      <Animated.View style={bump}>
        <Animated.View style={swayStyle}>
          <MergeIcon icon="art:giftbag-3" size={size + 4} />
        </Animated.View>
      </Animated.View>
      <Badge count={count} size={Math.max(16, badgeFont + 6)} style={styles.badge} />
    </Pressable>
  );
}

/**
 * The Loyalty Card's chip (barMetrics.ts `loyalty`): the card's picture and, in its full form, its
 * count. A state is a shape, never a tone alone: a night face while marks count; a jade face and a
 * badge with the rewards that wait; a jade face and a badge with an arrow on a full, claimed card.
 * Its hit area is 44 pt by slop in both forms.
 */
function LoyaltyChip({ m, top, h, badgeFont }: { m: TopBarMetrics['loyalty']; top: number; h: number; badgeFont: number }) {
  const ref = useTarget('loyalty');
  const bump = usePulse('loyalty');
  // While a mark is on its way to the chip it shows the card as it was: the count moves when the mark lands (../card/held.ts).
  const c = cardChip(useAsHeld(useCardView()));
  const t = TONES[c.state === 'marking' ? 'night' : 'jade'];
  const badge = Math.max(16, badgeFont + 6);
  const slopX = Math.max(0, Math.ceil((44 - m.w) / 2));
  const slopY = Math.max(0, Math.ceil((44 - h) / 2));
  return (
    <Animated.View style={[styles.abs, { left: m.x, top, width: m.w, height: h }, bump]}>
      <Pressable
        {...ref}
        onPressIn={pressIn}
        onPress={() => useMergeUi.getState().openSpoke('card')}
        accessibilityRole="button"
        accessibilityLabel={c.label}
        hitSlop={{ top: slopY, bottom: slopY, left: slopX, right: slopX }}
        style={[styles.card, { height: h, borderRadius: h / 2, backgroundColor: t.face, borderBottomColor: t.lip }]}
      >
        <MergeIcon icon="art:loyalty" size={m.icon} />
        {m.form === 'full' ? (
          // The count in its fixed box. Under the badge of rewards that wait it keeps to the left of the box, clear of the badge.
          <PopText size={m.font} color={t.text} edge={t.textEdge} stroke={1} drop={1} align={c.badge ? 'left' : 'center'} fit={c.badge ? m.textW - cardBadgeRoom(badgeWidth(c.badge, badge, displayWidth)) : m.textW} style={{ width: m.textW + 2 }}>
            {c.text}
          </PopText>
        ) : null}
      </Pressable>
      {c.badge || c.arrow ? (
        // The badge takes no touch of its own: a press on it is the chip's.
        <View pointerEvents="none" style={[styles.cardBadge, styles.center]}>
          <Badge count={c.badge} tone={c.badge ? 'ember' : 'night'} size={badge} />
          {c.badge ? null : <View style={[styles.arrow, { width: badge * 0.34, height: badge * 0.34 }]} />}
        </View>
      ) : null}
    </Animated.View>
  );
}

export function TopBar({ layout }: { layout: MergeLayout }) {
  const fontScale = useFontScale();
  // Coins still flying from a paid ticket join the figure when the first one lands (pop/feel.ts `holdPurse`).
  const cash = Math.max(0, usePurse() - usePurseHeld());
  const stones = useStones();
  const chip = useSeasonChip();
  const gifts = useGiftCount();
  // The Loyalty Card's chip shows once the card has started; the Moon Pack's picture only while it is for sale.
  const card = useMerge((c, g) => R.cardStarted(c, g), false);
  const pack = useMoonPackView();
  const sale = pack.on && pack.started && pack.forSale;
  // What the RollingNumbers settle on (their own format), so each width fits the longest form;
  // re-measured only when a figure's shape or the chip changes (not on every coin).
  const purseShape = rollNumber(cash).replace(/[0-9]/g, '0');
  const stonesShape = rollNumber(stones).replace(/[0-9]/g, '0');
  const full = chip.done ? S.hud.festivalDone : S.hud.festivalCount(chip.filled, chip.lines);
  const count = S.hud.festivalShort(chip.filled, chip.lines);
  const r = layout.topBar;
  const m = useMemo(() => topBarMetrics(r.w, r.h, fontScale, purseShape, stonesShape, full, count, gifts > 0, displayWidth, chip.season, card), [r.w, r.h, fontScale, purseShape, stonesShape, full, count, gifts, chip.season, card]);
  const stonesLabel = sale ? S.hud.stonesPackSaleLabel(rollNumber(stones), grouped(pack.stones), grouped(pack.cap)) : S.hud.stonesLabel(rollNumber(stones));
  const ui = useMergeUi.getState;
  return (
    <View style={[styles.bar, { left: r.x, top: 0, width: r.w, height: r.y + r.h }]} pointerEvents="box-none">
      <View style={[styles.abs, { left: 0, top: r.y, width: r.w, height: r.h }]} pointerEvents="box-none">
        <CurrencyPill m={m.purse} top={m.pillTop} h={m.pillH} barH={r.h} icon="art:coin" value={cash} color={POP.gold} tone="jade" target="purse" pulseKey="purse" label={S.hud.purseLabel(rollNumber(cash))} onPress={() => ui().openShop('boosts')} />
        <CurrencyPill m={m.stones} top={m.pillTop} h={m.pillH} barH={r.h} icon="art:moonstone" value={stones} color={POP.moon} tone="plum" target="stones" pulseKey="stones" label={stonesLabel} onPress={() => ui().openShop('stones')} sale={sale ? moonPackIcon(pack.step) : null} />
        {m.chip.form !== 'none' ? (
          <Pressable
            onPressIn={pressIn}
            onPress={() => ui().openSpoke('season')}
            accessibilityRole="button"
            accessibilityLabel={S.hud.seasonLabel}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.chip, { left: m.chip.x, top: m.pillTop, width: m.chip.w, height: m.pillH, borderRadius: m.pillH / 2 }]}
          >
            <MergeIcon icon={chip.done ? 'art:lantern-lit' : 'art:lantern-unlit'} size={m.chip.icon} />
            {m.chip.form === 'named' ? (
              // The season's name over the Festival's count: two rows whose heights add up inside the well.
              <View style={styles.chipRows}>
                <Text allowFontScaling={false} numberOfLines={1} style={[styles.chipName, { fontSize: m.chip.nameFont, height: m.chip.nameH, lineHeight: m.chip.nameH }]}>
                  {m.chip.name}
                </Text>
                <PopText size={m.chip.font} color={chip.done ? POP.gold : POP.paper} stroke={1} drop={1}>
                  {m.chip.text}
                </PopText>
              </View>
            ) : (
              <PopText size={m.chip.font} color={chip.done ? POP.gold : POP.paper} stroke={1} drop={1}>
                {m.chip.text}
              </PopText>
            )}
          </Pressable>
        ) : null}
        {m.loyalty.form !== 'none' ? <LoyaltyChip m={m.loyalty} top={m.pillTop} h={m.pillH} badgeFont={m.badgeFont} /> : null}
        {m.bagX !== null ? <GiftBag x={m.bagX} size={m.button} barH={r.h} count={gifts} badgeFont={m.badgeFont} /> : null}
        <PopSquare label={S.hud.menuLabel} target="button:menu" size={m.button} depth={3} onPress={() => ui().openSheet({ type: 'settings' })} style={[styles.abs, { left: m.menuX, top: Math.floor((r.h - m.button - 3) / 2) }]}>
          <View style={styles.menuIcon}>
            {[0, 1, 2].map((i) => (
              <View key={i} style={styles.menuLine} />
            ))}
          </View>
        </PopSquare>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The bar's ground runs up under the status bar, so the notch area is the bar's own colour.
  bar: { position: 'absolute', ...NO_SELECT, backgroundColor: NIGHT.indigoDeep, borderBottomWidth: EDGE, borderColor: POP.ink },
  abs: { position: 'absolute' },
  center: { alignItems: 'center', justifyContent: 'center' },
  well: { position: 'absolute', backgroundColor: POP.well, borderWidth: EDGE, borderColor: POP.ink, borderBottomColor: POP.wellEdge },
  figure: { padding: 0, margin: 0, borderWidth: 0, textAlign: 'left', textShadowColor: POP.ink, textShadowOffset: { width: 0, height: 1.5 }, textShadowRadius: 0.6 },
  plus: { position: 'absolute', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: POP.ink, borderBottomWidth: 3 },
  plusBar: { position: 'absolute', borderRadius: 1.5, backgroundColor: POP.white },
  chip: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, backgroundColor: fade(POP.panel, 0.9), borderWidth: EDGE, borderColor: POP.ink },
  chipRows: { alignItems: 'center' },
  chipName: { color: POP.paperSoft, fontWeight: '700', textAlign: 'center' },
  badge: { position: 'absolute', right: -3, top: -3 },
  // The card's chip: a face with its lip as the lower edge (as the pills' squares); its badge stands over its corner, clear of the count
  // (its right padding and edge are barMetrics.ts `CARD_CHIP_END`, how far the badge hangs out `CARD_BADGE_OUT`: change them together).
  card: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, paddingLeft: 2, paddingRight: 3, borderWidth: 1.5, borderColor: POP.ink, borderBottomWidth: 3 },
  cardBadge: { position: 'absolute', right: -CARD_BADGE_OUT, top: -CARD_BADGE_OUT },
  // The arrow on the badge of a full, claimed card: two edges of a square, turned to point right (as the back square's chevron).
  arrow: { position: 'absolute', borderTopWidth: 2.5, borderRightWidth: 2.5, borderColor: POP.white, transform: [{ translateX: -1.5 }, { rotate: '45deg' }] },
  menuIcon: { width: 18, height: 14, justifyContent: 'space-between' },
  menuLine: { height: 3, borderRadius: 1.5, backgroundColor: POP.white, borderWidth: 0 },
});

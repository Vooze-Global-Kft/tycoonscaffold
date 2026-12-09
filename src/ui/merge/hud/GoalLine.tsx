/**
 * The goal line (spec 2.10, 4.2, M56), 20 pt on a compact phone and 26 on a roomy one: the one goal
 * the rules' `advice` names, as a pill of the tactile kit: the goal's own icon, its words, its price
 * beside a coin and the estimate ("about 20 s"), in one row fitted before it is drawn (barMetrics.ts
 * `goalMetrics`), never wrapped: the goal is read whole at a smaller size, the estimate goes first,
 * and only under the smallest size do the words end, after a whole word (a screen reader is always
 * told the whole goal with its estimate). When the purse covers the price the pill turns green and breathes:
 * "you can buy this now" is read without reading. A tap opens the sheet that buys it, or the place
 * it names (the Lantern Gate, the Season scroll, the ticket); a Basket goal arms the good to sell
 * (tap-tap, 2.5). Nothing is shown when the rules name nothing. Owned by the bars package (BARS, 7a).
 */
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useTarget } from '../../hints/targets';
import { CHAIN_IDS, NIGHT } from '../art/palette';
import { MergeIcon } from '../art/MergeIcon';
import type { MergeLayout } from '../layout';
import { pressIn } from '../pop/feel';
import { EDGE, POP, TONES, fade } from '../pop/tokens';
import type { GoalView } from '../sheets/views';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { useGoal, useMerge } from '../useMerge';
import { goalMetrics } from './barMetrics';
import { useFontScale } from './fontScale';
import { NO_SELECT } from '../sheets/parts';

/** The goal's words (strings.ts) from the view the rules gave. */
export function goalWords(v: GoalView): string {
  switch (v.kind) {
    case 'gear':
      return v.festivalGear ? S.hud.goalFestivalGear(v.name, v.level, v.tier) : S.hud.goalGear(v.name, v.level);
    case 'stall':
      return S.hud.goalStall(v.name, v.level);
    case 'minderHire':
      return S.hud.goalHire(v.name);
    case 'minderLevel':
      return S.hud.goalMinderLevel(v.name, v.level);
    case 'openStall':
      return S.hud.goalOpenStall(v.name);
    case 'shutter':
      return S.hud.goalShutter;
    case 'lantern':
      return S.hud.goalLantern(v.have, v.need);
    case 'festival':
      return S.hud.goalFestival(v.tier);
    case 'basket':
      return S.hud.goalBasket(v.tier);
    case 'fillTicket':
      return v.level === 1 ? S.hud.goalDragonTicket : S.hud.goalTicket(v.name);
    default:
      return '';
  }
}

/** What a tap on the goal opens (2.10: the sheet that buys it, or the place it names). */
export function openGoal(v: GoalView): void {
  const ui = useMergeUi.getState();
  switch (v.kind) {
    case 'gear':
    case 'stall':
    case 'minderHire':
    case 'minderLevel':
    case 'openStall':
      if (v.target >= 0) ui.openSheet({ type: 'stall', chain: v.target });
      break;
    case 'shutter':
      if (v.target >= 0) ui.openSheet({ type: 'shutter', group: v.target });
      break;
    case 'lantern':
      ui.openSpoke('lanterns');
      break;
    case 'festival':
      ui.openSpoke('season');
      break;
    case 'basket':
      // Arms the good to sell: the next tap on the Basket sells it (tap-tap, 2.5).
      if (v.target >= 0) ui.arm(v.target);
      break;
    case 'fillTicket':
      if (v.target >= 0) ui.openSheet({ type: 'ticket', counter: v.target });
      break;
    default:
      break;
  }
}

/** The goal's own picture: the stall's gear, its front, its minder, a shutter, a lantern, the Festival's lantern, the Basket, a ticket. */
export function goalIcon(v: GoalView): string {
  const chain = CHAIN_IDS[Math.max(0, Math.min(CHAIN_IDS.length - 1, v.target))];
  switch (v.kind) {
    case 'gear':
      return `art:gear-${chain}`;
    case 'stall':
    case 'openStall':
      return `art:stall-${chain}`;
    case 'minderHire':
    case 'minderLevel':
      return `beast:minder-${chain}`;
    case 'shutter':
      return 'art:shutter';
    case 'lantern':
      return 'art:lantern-unlit';
    case 'festival':
      return 'art:lantern-lit';
    case 'basket':
      return 'art:basket';
    default:
      return 'art:ticket';
  }
}

export function GoalLine({ layout }: { layout: MergeLayout }) {
  const fontScale = useFontScale();
  const v = useGoal();
  // Whether the purse covers the goal's price now (a boolean: it changes only when it is crossed).
  const can = useMerge((_c, g) => v.cost > 0 && g.cash + 1e-9 >= v.cost, false);
  const ref = useTarget(v.kind === 'none' ? null : 'goal');
  const r = layout.goalLine;
  const breath = useSharedValue(1);
  useEffect(() => {
    if (!can) {
      cancelAnimation(breath);
      breath.value = 1;
      return;
    }
    breath.value = withRepeat(withSequence(withTiming(1.035, { duration: 560, easing: Easing.inOut(Easing.quad) }), withTiming(1, { duration: 560, easing: Easing.inOut(Easing.quad) })), -1);
    return () => cancelAnimation(breath);
  }, [can, breath]);
  const breathStyle = useAnimatedStyle(() => ({ transform: [{ scale: breath.value }] }));
  if (v.kind === 'none') return <View style={[styles.line, { left: r.x, top: r.y, width: r.w, height: r.h }]} pointerEvents="none" />;
  const words = goalWords(v);
  const est = v.estN > 0 ? S.hud.about(v.estN, v.estUnit) : '';
  const chevron = 10;
  const m = goalMetrics(r.w, r.h, fontScale, words, v.costText, can ? '' : est, chevron);
  const tone = can ? TONES.jade : null;
  return (
    <Pressable
      onPressIn={pressIn}
      onPress={() => openGoal(v)}
      accessibilityRole="button"
      // The whole goal, whatever the line had room for: its words, its price, and "ready" or the estimate.
      accessibilityLabel={[words, v.costText, can ? S.hud.affordable : est].filter(Boolean).join(', ')}
      // Upward only: the stall fronts start right under the goal line and keep every point of their own
      // (on a phone native hit testing would hand a downward slop the top of every awning).
      hitSlop={{ top: 6, bottom: 0 }}
      style={[styles.line, { left: r.x, top: r.y, width: r.w, height: r.h }]}
    >
      <Animated.View style={[styles.pill, { top: m.pillTop, height: m.pillH, width: m.w, left: Math.round((r.w - m.w) / 2), borderRadius: m.pillH / 2, backgroundColor: tone ? tone.face : POP.panel, borderBottomColor: tone ? tone.lip : POP.panelEdge }, breathStyle]}>
        {/* The hint target is the pill's row itself (the firefly sits just after its end, off the purse). */}
        <View {...ref} style={styles.row}>
          <MergeIcon icon={goalIcon(v)} size={m.icon} style={styles.icon} />
          <Text allowFontScaling={false} numberOfLines={1} ellipsizeMode="tail" style={[styles.words, { fontSize: m.font, maxWidth: m.wordsW, color: tone ? tone.textEdge : POP.paper }]}>
            {m.words}
          </Text>
          {v.costText ? (
            <View style={styles.price}>
              <MergeIcon icon="art:coin" size={Math.round(m.icon * 0.8)} />
              <Text allowFontScaling={false} numberOfLines={1} style={[styles.figure, { fontSize: m.font, color: tone ? tone.textEdge : POP.gold }]}>
                {v.costText}
              </Text>
            </View>
          ) : null}
          {m.showEst ? (
            <Text allowFontScaling={false} numberOfLines={1} style={[styles.est, { fontSize: m.font }]}>
              {'\u00A0·\u00A0'}
              {est}
            </Text>
          ) : null}
          <Text allowFontScaling={false} style={[styles.chevron, { fontSize: m.font + 2, width: chevron, color: tone ? tone.textEdge : POP.gold }]}>
            ›
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { position: 'absolute', ...NO_SELECT, backgroundColor: fade(NIGHT.indigoDeep, 0.94) },
  pill: { position: 'absolute', justifyContent: 'center', paddingHorizontal: 9, borderWidth: EDGE, borderColor: POP.ink },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  icon: { marginRight: 4 },
  words: { fontWeight: '800', flexShrink: 1 },
  price: { flexDirection: 'row', alignItems: 'center', marginLeft: 7, gap: 2 },
  figure: { fontWeight: '900' },
  est: { color: POP.paperDim, fontWeight: '600' },
  chevron: { textAlign: 'right', fontWeight: '900', marginLeft: 2 },
});

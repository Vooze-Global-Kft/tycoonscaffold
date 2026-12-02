/**
 * The store's notices over the merge screens (Decision M57): what a purchase or a reward gave
 * ("+260 Moonstones"), or why a purchase did not go through ("Store not reachable. Nothing was
 * charged."). The shared store queues them (`celebrations`, src/state/store.ts: its words are the
 * same in every game); the tab games show them in their own banner, and until M57 this game showed
 * none, so a failed purchase said nothing.
 *
 * One at a time, at the top of the screen and above every sheet and the Shop: a plate of the kit
 * drops in, stays long enough to read (longer for a sentence), and leaves; a tap sends it away at
 * once. It never takes a touch meant for what is under it except on the plate itself, and it is not
 * a dialog (nothing waits for it).
 */
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGame } from '../../../state/store';
import { MergeIcon } from '../art/MergeIcon';
import { usePopScale } from '../pop/PopButton';
import { Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { POP } from '../pop/tokens';
import { devInsets } from '../devInsets';
import { useMergeCfg } from '../useMerge';

/** A notice stays this long, plus this much per character of its second line, ms. */
const STAY_MS = 1900;
const STAY_PER_CHAR = 28;
const LEAVE_MS = 220;

export function Notices() {
  const cfg = useMergeCfg();
  const c = useGame((s) => s.celebrations[0]);
  const safe = useSafeAreaInsets();
  const top = (devInsets?.top ?? safe.top) + 8;
  const { width } = useWindowDimensions();
  const k = usePopScale();
  const t = useSharedValue(0);
  const leaving = useRef(false);
  const id = c?.id ?? 0;
  const dismiss = () => {
    if (leaving.current) return;
    leaving.current = true;
    t.value = withTiming(0, { duration: LEAVE_MS, easing: Easing.in(Easing.quad) });
    setTimeout(() => useGame.getState().dismissCelebration(), LEAVE_MS);
  };
  useEffect(() => {
    if (!id) return;
    leaving.current = false;
    t.value = 0;
    t.value = withSpring(1, { damping: 13, stiffness: 240, mass: 0.7 });
    const stay = setTimeout(dismiss, STAY_MS + (c?.subtitle.length ?? 0) * STAY_PER_CHAR);
    return () => clearTimeout(stay);
    // one run per notice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, t.value * 2), transform: [{ translateY: (t.value - 1) * 70 }, { scale: 0.9 + 0.1 * Math.min(1, t.value) }] }));
  if (!c || !cfg) return null;
  // The store names the game's own icons (an emoji in this game's file); the kit draws its own.
  const icon = c.icon.startsWith('art:') ? c.icon : c.title.includes(cfg.strings.gemName) ? 'art:moonstone' : c.icon === cfg.strings.currencyIcon ? 'art:coin' : 'art:shop';
  const size = Math.round(15 * Math.min(1.2, k) * 2) / 2;
  return (
    <View style={[StyleSheet.absoluteFill, styles.host]} pointerEvents="box-none">
      <Animated.View style={[{ marginTop: top, maxWidth: Math.min(width - 24, 420) }, style]}>
        <Pressable onPress={dismiss} accessibilityRole="alert" accessibilityLabel={`${c.title}. ${c.subtitle}`}>
          <Plate color={POP.panel} lip={POP.ink} depth={4} radius={16} inner={styles.plate}>
            <MergeIcon icon={icon} size={Math.round(size * 2.4)} />
            <View style={styles.words}>
              <PopText size={size} align="left" lines={2} color={POP.gold}>
                {c.title}
              </PopText>
              <Body size={Math.round(size * 0.82 * 2) / 2} color={POP.paper} lines={3}>
                {c.subtitle}
              </Body>
            </View>
          </Plate>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { alignItems: 'center' },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingLeft: 10, paddingRight: 14 },
  words: { flexShrink: 1, gap: 1 },
});

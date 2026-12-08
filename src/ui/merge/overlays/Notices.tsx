/**
 * What the player is told at the top of the screen, above every sheet, the Shop and the card's
 * screen (Decision M57; docs/design/market-round2.md 5, 5.6). ONE plate at a time, in this order:
 * 1. the shared store's notices: what a purchase or a reward gave ("+260 Moonstones"), or why a
 *    purchase did not go through ("Store not reachable. Nothing was charged."). The store queues
 *    them (`celebrations`, src/state/store.ts: its words are the same in every game);
 * 2. the merge screens' own sentences (./say.ts): why a Buy opened no sheet, "Could not save.
 *    Nothing was charged." The Shop's toast is one short line for amounts; a sentence is said here,
 *    on a plate that wraps and stays longer for longer text;
 * 3. the receipt of a purchase that arrived later than its sheet (./Receipt.tsx): a plate of its
 *    own that waits for a calm moment and stays until it is tapped. A timed notice that arrives
 *    while it shows goes first, and the receipt comes back after it.
 *
 * A timed plate drops in, stays long enough to read, and leaves; a tap sends it away at once. No
 * plate takes a touch meant for what is under it except on the plate itself, and none is a dialog
 * (nothing waits for it). Never over the change of season: the receipt waits for the new street.
 */
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGame } from '../../../state/store';
import { MergeIcon } from '../art/MergeIcon';
import { devInsets } from '../devInsets';
import { usePopScale } from '../pop/PopButton';
import { Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { POP } from '../pop/tokens';
import { useSpokeLocal } from '../spokes/local';
import { useMergeCfg, usePaidUnseen } from '../useMerge';
import { ReceiptPlate, useReceiptMoment } from './Receipt';
import { unsay, useSaid } from './say';

/** A timed plate stays this long, plus this much per character of its running text, ms. */
const STAY_MS = 1900;
const STAY_PER_CHAR = 28;
const LEAVE_MS = 220;

/**
 * A plate that leaves by itself: an icon, an optional title in the display face, and running text
 * that wraps. Mounted with its notice's id as its key (one entrance and one timer a notice);
 * `onGone` takes the notice off its queue.
 */
function TimedPlate({ icon, title, text, lines, size, maxWidth, onGone }: { icon: string; title?: string; text: string; lines: number; size: number; maxWidth: number; onGone: () => void }) {
  const t = useSharedValue(0);
  const leaving = useRef(false);
  const dismiss = () => {
    if (leaving.current) return;
    leaving.current = true;
    t.value = withTiming(0, { duration: LEAVE_MS, easing: Easing.in(Easing.quad) });
    setTimeout(onGone, LEAVE_MS);
  };
  useEffect(() => {
    t.value = withSpring(1, { damping: 13, stiffness: 240, mass: 0.7 });
    const stay = setTimeout(dismiss, STAY_MS + text.length * STAY_PER_CHAR);
    return () => clearTimeout(stay);
    // one run per notice
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, t.value * 2), transform: [{ translateY: (t.value - 1) * 70 }, { scale: 0.9 + 0.1 * Math.min(1, t.value) }] }));
  return (
    <Animated.View style={[{ maxWidth }, style]}>
      <Pressable onPress={dismiss} accessibilityRole="alert" accessibilityLabel={title ? `${title}. ${text}` : text}>
        <Plate color={POP.panel} lip={POP.ink} depth={4} radius={16} inner={styles.plate}>
          <MergeIcon icon={icon} size={Math.round(size * 2.4)} />
          <View style={styles.words}>
            {title ? (
              <PopText size={size} align="left" lines={2} color={POP.gold}>
                {title}
              </PopText>
            ) : null}
            <Body size={Math.round(size * (title ? 0.82 : 0.9) * 2) / 2} color={POP.paper} strong={!title} lines={lines}>
              {text}
            </Body>
          </View>
        </Plate>
      </Pressable>
    </Animated.View>
  );
}

/** Takes the store's notice `id` off its queue, if it is still the one in front (the store drops old ones itself when many arrive). */
function dismissStore(id: number): void {
  const s = useGame.getState();
  if (s.celebrations[0]?.id === id) s.dismissCelebration();
}

export function Notices() {
  const cfg = useMergeCfg();
  const c = useGame((s) => s.celebrations[0]);
  const said = useSaid((s) => s.said[0]);
  const receipt = usePaidUnseen();
  const receiptUp = useReceiptMoment(receipt?.txId ?? null);
  const ceremony = useSpokeLocal((s) => s.ceremony !== null);
  const safe = useSafeAreaInsets();
  const top = (devInsets?.top ?? safe.top) + 8;
  const { width } = useWindowDimensions();
  const k = usePopScale();
  if (!cfg) return null;
  const size = Math.round(15 * Math.min(1.2, k) * 2) / 2;
  const maxWidth = Math.min(width - 24, 420);
  let plate = null;
  if (c) {
    // The store names the game's own icons (an emoji in this game's file); the kit draws its own.
    const icon = c.icon.startsWith('art:') ? c.icon : c.title.includes(cfg.strings.gemName) ? 'art:moonstone' : c.icon === cfg.strings.currencyIcon ? 'art:coin' : 'art:shop';
    plate = <TimedPlate key={`store:${c.id}`} icon={icon} title={c.title} text={c.subtitle} lines={3} size={size} maxWidth={maxWidth} onGone={() => dismissStore(c.id)} />;
  } else if (said) {
    plate = <TimedPlate key={`said:${said.id}`} icon={said.icon ?? 'art:shop'} text={said.text} lines={4} size={size} maxWidth={maxWidth} onGone={() => unsay(said.id)} />;
  } else if (receipt && receiptUp && !ceremony) {
    plate = <ReceiptPlate key={`paid:${receipt.txId}`} receipt={receipt} size={size} maxWidth={maxWidth} />;
  }
  if (!plate) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.host, { paddingTop: top }]} pointerEvents="box-none">
      {plate}
    </View>
  );
}

const styles = StyleSheet.create({
  host: { alignItems: 'center' },
  plate: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingLeft: 10, paddingRight: 14 },
  words: { flexShrink: 1, gap: 1 },
});

/**
 * The receipt of a purchase that arrived later than its sheet (docs/design/market-round2.md 5.6): an
 * approval that came hours after the Buy, a start after the app was closed at the store's sheet. A
 * purchase answered at once shows what it gave where it was bought; this one arrives while the
 * player does something else, so it gets a plate of its own at the top of the screen: the title
 * "Your purchase arrived" in the display face, what it gave in the plain face (up to four lines,
 * from the figures frozen in the ledger when it arrived: ../shop/views.ts `receiptBody`), and under
 * them "Tap to close".
 *
 * - It waits for a calm moment (`useReceiptMoment` over ./calm.ts): no finger down, nothing armed,
 *   no sheet open, the away report closed, 600 ms since the last touch. A plate that lands under a
 *   moving finger would be closed unread.
 * - It has no timer: it stays until the player taps it, and only that tap marks the purchase as
 *   told (`mergeActions.markPaidSeen`). The next one waits for its own calm moment.
 * - One plate at a time (./Notices.tsx): the store's timed notices and the screens' sentences go
 *   first, and the receipt comes back after one that arrived while it showed. It shows over the Shop
 *   and the card's screen, never over the change of season.
 * - It is an alert to a screen reader, and its label ends "Tap to close".
 * It is the one notice about a purchase (5.0), and it is of one already paid: it draws no eye to
 * anything for sale (no pulse, no shine, no sound of its own).
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import type * as R from '../../../engine/merge';
import { mergeActions } from '../../../modes/merge/actions';
import { useGame } from '../../../state/store';
import { MergeIcon } from '../art/MergeIcon';
import { pressIn } from '../pop/feel';
import { Plate } from '../pop/PopPanel';
import { Body, PopText } from '../pop/PopText';
import { POP } from '../pop/tokens';
import { paidIcon, receiptBody } from '../shop/views';
import { useSpokeLocal } from '../spokes/local';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { receiptCalm } from './calm';

/** How often a waiting receipt looks for its moment, ms. */
const LOOK_MS = 200;
const LEAVE_MS = 220;
/** A receipt cannot be closed in its first moment on screen (nobody has read it yet), ms. */
const UNREAD_MS = 450;

/** Whether this is a calm moment (./calm.ts), read from the screen's state now. */
function calmNow(): boolean {
  const u = useMergeUi.getState();
  return receiptCalm({ fingerDown: u.fingerDown, armed: u.armed, chip: u.chip, sheet: u.sheet, touchedAt: u.touchedAt, away: useGame.getState().offline != null, ceremony: useSpokeLocal.getState().ceremony !== null }, Date.now());
}

/**
 * Whether the receipt of transaction `txId` may be up: false until a calm moment was found for it,
 * true from then on (it stays until tapped: a sheet opened afterwards does not send it away).
 */
export function useReceiptMoment(txId: string | null): boolean {
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (!txId || found === txId) return;
    const id = setInterval(() => {
      if (calmNow()) setFound(txId);
    }, LOOK_MS);
    return () => clearInterval(id);
  }, [txId, found]);
  return txId !== null && found === txId;
}

/** The plate itself. Mounted with the receipt's transaction as its key: one run of its entrance a receipt. */
export function ReceiptPlate({ receipt, size, maxWidth }: { receipt: R.PaidReceipt; size: number; maxWidth: number }) {
  const t = useSharedValue(0);
  const leaving = useRef(false);
  const shownAt = useRef(0);
  const body = receiptBody(receipt);
  const label = S.paid.receiptLabel(body);
  useEffect(() => {
    shownAt.current = Date.now();
    t.value = withSpring(1, { damping: 13, stiffness: 240, mass: 0.7 });
    // A screen reader is told at once: the plate has no timer, but nothing else says that it came.
    AccessibilityInfo.announceForAccessibility?.(label);
    // one entrance per receipt
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const close = () => {
    // A tap that was already on its way when the plate dropped in closes nothing: it was meant for what stood there.
    if (leaving.current || Date.now() - shownAt.current < UNREAD_MS) return;
    leaving.current = true;
    t.value = withTiming(0, { duration: LEAVE_MS, easing: Easing.in(Easing.quad) });
    // Told by this tap, and by nothing else. Should the rules not take it (they answer false), the plate comes back.
    setTimeout(() => {
      if (mergeActions.markPaidSeen(receipt.txId)) return;
      leaving.current = false;
      t.value = withTiming(1, { duration: LEAVE_MS });
    }, LEAVE_MS);
  };
  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, t.value * 2), transform: [{ translateY: (t.value - 1) * 70 }, { scale: 0.9 + 0.1 * Math.min(1, t.value) }] }));
  return (
    <Animated.View style={[{ maxWidth }, style]}>
      <Pressable onPressIn={pressIn} onPress={close} accessibilityRole="alert" accessibilityLiveRegion="assertive" accessibilityLabel={label}>
        <Plate color={POP.panel} lip={POP.ink} depth={4} radius={16} inner={styles.plate}>
          <MergeIcon icon={paidIcon(receipt.kind)} size={Math.round(size * 2.6)} />
          <View style={styles.words}>
            <PopText size={size} align="left" lines={2} color={POP.gold}>
              {S.paid.receiptTitle}
            </PopText>
            <Body size={Math.round(size * 0.86 * 2) / 2} color={POP.paper} lines={4}>
              {body}
            </Body>
            <Body size={Math.round(size * 0.72 * 2) / 2} color={POP.paperDim} strong>
              {S.paid.receiptClose}
            </Body>
          </View>
        </Plate>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  plate: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingLeft: 10, paddingRight: 14 },
  words: { flexShrink: 1, gap: 2 },
});

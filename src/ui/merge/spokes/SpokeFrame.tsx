/**
 * The frame of every spoke (spec 4.4, restyled by Decision M56): a full-screen overlay registered
 * with useOverlay (so hints, popups and the firefly wait), opened only by a tap and closed by its
 * own back button (and by Android back, through uiState's closeTop). Its header is the kit's, the
 * same as the Shop's: the red back square, the spoke's name in the outlined display face, and room
 * on the right for one small button. Behind it the kit's still backdrop with a wire of lit lanterns
 * under the header. The play canvas stops its clocks while a spoke is open (it reads uiState's
 * `spoke`). Package SPOKES (7b).
 */
import { type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fx } from '../../../services/fx';
import { useOverlay } from '../../kit';
import { PopBackdrop } from '../pop/Backdrop';
import { PopSquare, usePopScale } from '../pop/PopButton';
import { PopText } from '../pop/PopText';
import { EDGE, POP, fade } from '../pop/tokens';
import { S } from '../strings';
import { SCROLL_TOUCH, useMergeUi } from '../uiState';
import { C, GUTTER, T } from './kit';

/** On the web a drag over text must not select it (phones never select). */
const NO_SELECT = (Platform.OS === 'web' ? { userSelect: 'none' } : {}) as ViewStyle;

/** The header's row (the back square and the title), and the strip under it where the lantern wire hangs. */
export const HEADER = 48;
const WIRE = 18;

/** Closes the open spoke with its paper slide. */
export function closeSpoke(): void {
  fx.play('ui_close');
  useMergeUi.getState().closeSpoke();
}

export function SpokeFrame({ title, right, children, footer, scroll = true }: { title: string; right?: ReactNode; children?: ReactNode; footer?: ReactNode; scroll?: boolean }) {
  useOverlay(true);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const k = usePopScale();
  const top = insets.top + 6;
  return (
    <View style={[StyleSheet.absoluteFill, styles.fill, NO_SELECT]}>
      <PopBackdrop width={width} height={height} wire={top + HEADER + 7} />
      <View style={[styles.header, { paddingTop: top, height: top + HEADER + WIRE }]}>
        <View style={styles.row}>
          <PopSquare label={S.spokes.back} tone="ember" size={40} onPress={closeSpoke}>
            <View style={styles.chevron} />
          </PopSquare>
          <PopText size={Math.round(22 * Math.min(1.15, k))} align="left" style={styles.title} fit={width - 2 * GUTTER - 40 - 20 - (right ? 96 : 0)}>
            {title}
          </PopText>
          {right ? <View style={styles.right}>{right}</View> : null}
        </View>
      </View>
      {scroll ? (
        <ScrollView style={styles.body} contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 8, paddingBottom: footer ? 16 : insets.bottom + 28 }} showsVerticalScrollIndicator={false} bounces={false} {...SCROLL_TOUCH}>
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.body, { paddingHorizontal: GUTTER }]}>{children}</View>
      )}
      {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + 10 }]}>{footer}</View> : null}
    </View>
  );
}

/** A line of small text under the title (counts), centred. */
export function Subtitle({ children }: { children: string }) {
  return (
    <T size={13} color={C.dim} align="center" lines={1} style={{ marginBottom: 4 }}>
      {children}
    </T>
  );
}

const styles = StyleSheet.create({
  fill: { backgroundColor: POP.night },
  header: { paddingHorizontal: GUTTER - 4 },
  row: { height: HEADER, flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { flex: 1 },
  chevron: { width: 11, height: 11, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: POP.white, transform: [{ translateX: 2 }, { rotate: '45deg' }] },
  right: { alignItems: 'flex-end' },
  body: { flex: 1 },
  footer: { paddingHorizontal: GUTTER, paddingTop: 10, borderTopWidth: EDGE, borderTopColor: POP.ink, backgroundColor: fade(POP.nightDeep, 0.96) },
});

/**
 * The kit's surfaces and small parts (./tokens.ts for the colours and the one way a control is built):
 * - `Plate`: any outlined surface with a lip under it (a card on a sheet, a tile in the shop);
 * - `Well`: where a number sits (a darker inset with a lighter lower edge);
 * - `Flag`: a slanted ribbon for one or two words (NEW, FREE);
 * - `Badge`: a small round count;
 * - `Meter`: a progress track;
 * - `Heading`: a section's title on a panel.
 * None of them animates by itself. Text is sized by the caller (never scaled by the system).
 */
import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PopText } from './PopText';
import { EDGE, POP, TONES, fade, type Tone } from './tokens';

/** An outlined surface: `color` face, `lip` under it (0: flat), an ink edge, a faint light along its top. */
export function Plate({ children, color = POP.card, lip = POP.cardDeep, depth = 4, radius = 14, style, inner }: { children?: ReactNode; color?: string; lip?: string; depth?: number; radius?: number; style?: StyleProp<ViewStyle>; inner?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ paddingBottom: depth }, style]}>
      {depth > 0 ? <View pointerEvents="none" style={[styles.lip, { top: depth, borderRadius: radius, backgroundColor: lip }]} /> : null}
      <View style={[styles.face, { borderRadius: radius, backgroundColor: color }, inner]}>
        <View pointerEvents="none" style={styles.glint} />
        {children}
      </View>
    </View>
  );
}

/** A number's well: dark, inset, with a lighter line along its lower edge (it sits IN the surface). */
export function Well({ children, radius = 10, style }: { children?: ReactNode; radius?: number; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.well, { borderRadius: radius }, style]}>{children}</View>;
}

/** A slanted ribbon for a word or two. */
export function Flag({ label, tone = 'ember', size = 11, style }: { label: string; tone?: Tone; size?: number; style?: StyleProp<ViewStyle> }) {
  const t = TONES[tone];
  return (
    <View style={[styles.flagWrap, style]}>
      <View pointerEvents="none" style={[styles.flag, { backgroundColor: t.face }]} />
      <PopText size={size} color={t.text} edge={t.textEdge} stroke={1} drop={1} style={styles.flagText}>
        {label}
      </PopText>
    </View>
  );
}

/** A small round count (boxes waiting, a gift ready). */
export function Badge({ count, tone = 'ember', size = 18, style }: { count: number | string; tone?: Tone; size?: number; style?: StyleProp<ViewStyle> }) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { minWidth: size, height: size, borderRadius: size / 2, backgroundColor: t.face }, style]}>
      <PopText size={Math.round(size * 0.62)} color={t.text} edge={t.textEdge} stroke={1} drop={0}>
        {count}
      </PopText>
    </View>
  );
}

/**
 * A progress track: `value` of `of`, in a tone. `mark` (on the same scale) draws one ink line across
 * the track at a threshold the words beside it name ("for sale from 300" of 600). The smallest
 * fill is the track's own height in points (a round dot), never a share of the track: 3 of 600 must
 * not be drawn as 36.
 */
export function Meter({ value, of, tone = 'gold', height = 14, style, mark }: { value: number; of: number; tone?: Tone; height?: number; style?: StyleProp<ViewStyle>; mark?: number }) {
  const t = TONES[tone];
  const share = of > 0 ? Math.max(0, Math.min(1, value / of)) : 0;
  const at = mark !== undefined && of > 0 ? Math.max(0, Math.min(1, mark / of)) : null;
  return (
    <View style={[styles.meter, { height, borderRadius: height / 2 }, style]}>
      {share > 0 ? (
        <View style={[styles.meterFill, { width: `${share * 100}%`, minWidth: height - 2 * EDGE, borderRadius: height / 2, backgroundColor: t.face }]}>
          <View pointerEvents="none" style={[styles.meterGloss, { backgroundColor: fade(t.lift, 0.8) }]} />
        </View>
      ) : null}
      {at !== null && at > 0 && at < 1 ? <View pointerEvents="none" style={[styles.meterMark, { left: `${at * 100}%` }]} /> : null}
    </View>
  );
}

/** A section's title on a panel: the display face, with a rule running out to the right. */
export function Heading({ label, size = 14, color = POP.paper, right, style }: { label: string; size?: number; color?: string; right?: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.heading, style]}>
      <PopText size={size} color={color} align="left">
        {label}
      </PopText>
      <View style={styles.rule} />
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  lip: { position: 'absolute', left: 0, right: 0, bottom: 0, borderWidth: EDGE, borderColor: POP.ink },
  face: { borderWidth: EDGE, borderColor: POP.ink, overflow: 'hidden' },
  glint: { position: 'absolute', left: 8, right: 8, top: 1, height: 2, borderRadius: 1, backgroundColor: fade('#FFFFFF', 0.16) },
  well: { backgroundColor: POP.well, borderWidth: EDGE, borderColor: POP.ink, borderBottomColor: POP.wellEdge },
  flagWrap: { alignSelf: 'flex-start', paddingHorizontal: 7, paddingVertical: 1, justifyContent: 'center' },
  flag: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderWidth: 1.5, borderColor: POP.ink, borderRadius: 4, transform: [{ skewX: '-12deg' }] },
  flagText: { paddingBottom: 1 },
  badge: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: POP.ink },
  meter: { backgroundColor: POP.well, borderWidth: EDGE, borderColor: POP.ink, overflow: 'hidden' },
  meterFill: { height: '100%', overflow: 'hidden' },
  meterGloss: { position: 'absolute', left: 0, right: 0, top: 0, height: '45%' },
  meterMark: { position: 'absolute', top: 0, bottom: 0, width: EDGE, marginLeft: -EDGE / 2, backgroundColor: POP.ink },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rule: { flex: 1, height: 2, borderRadius: 1, backgroundColor: fade(POP.panelEdge, 0.55) },
});

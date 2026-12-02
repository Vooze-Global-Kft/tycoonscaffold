/**
 * The spokes' small parts, built on the merge mode's tactile kit (../pop, Decision M56): text sized
 * by hand from the font scale (allowFontScaling off, so a row's height is known; spec 4.1), the
 * card (a plate with its lip), the button (a kit button, 44 pt at least), the progress track, a
 * section head, and the hook that re-reads the game only when what the spokes show changes. The
 * names are the ones the spokes have always used; what they draw is the kit's. Package SPOKES (7b).
 */
import { useMemo, type ReactNode } from 'react';
import { StyleSheet, Text, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import type * as R from '../../../engine/merge';
import { mergeNow } from '../../../modes/merge/actions';
import { PopButton } from '../pop/PopButton';
import { Heading, Meter, Plate } from '../pop/PopPanel';
import { POP, fade } from '../pop/tokens';
import { useMerge } from '../useMerge';
import { spokeFontScale } from './dev';
import { spokeKey } from './views';

/** The spokes' colours: the kit's (the names are older than the kit). */
export const C = {
  bg: POP.night,
  deep: POP.nightDeep,
  lift: POP.card,
  mid: POP.panel,
  text: POP.paper,
  dim: POP.paperSoft,
  faint: POP.paperDim,
  amber: POP.gold,
  amberSoft: '#FFE08A',
  brass: POP.gold,
  paper: POP.paper,
  ink: POP.ink,
  inkSoft: POP.inkSoft,
  line: fade(POP.panelEdge, 0.55),
  teal: POP.sky,
  good: POP.jade,
} as const;

export const GUTTER = 14;

/** The text scale of the spokes: the system font scale, kept between 1 and 1.4 (rows grow with it; checked at 1.3). */
export function useFs(): number {
  const { fontScale } = useWindowDimensions();
  return Math.min(1.4, Math.max(1, spokeFontScale(fontScale)));
}

export function T({
  size = 14,
  color = C.text,
  weight = '400',
  lines,
  align,
  style,
  children,
}: {
  size?: number;
  color?: string;
  weight?: TextStyle['fontWeight'];
  lines?: number;
  align?: TextStyle['textAlign'];
  style?: StyleProp<TextStyle>;
  children: ReactNode;
}) {
  const fs = useFs();
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={[{ fontSize: size * fs, lineHeight: Math.round(size * fs * 1.32), color, fontWeight: weight, textAlign: align }, style]}>
      {children}
    </Text>
  );
}

/** A section head: the display face with a rule running out to the right. */
export function Head({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const fs = useFs();
  return <Heading label={String(children)} size={Math.round(15 * Math.min(fs, 1.25))} color={POP.gold} right={right} style={styles.head} />;
}

/** A card: a plate of the kit on its lip; `glow` (done, lit, ready) is the lighter plate with a gold edge. */
export function Card({ children, style, glow }: { children: ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean }) {
  return (
    <Plate color={glow ? POP.cardLift : POP.card} lip={POP.cardDeep} depth={4} radius={15} style={style} inner={[styles.card, glow ? styles.cardGlow : null]}>
      {children}
    </Plate>
  );
}

/** A button of the kit, at least 44 pt tall; disabled it is slate and says so to a screen reader. `paper` is the quiet tone. */
export function PaperButton({ label, onPress, disabled, tone = 'amber', small }: { label: string; onPress: () => void; disabled?: boolean; tone?: 'amber' | 'paper'; small?: boolean }) {
  return <PopButton label={label} onPress={onPress} enabled={!disabled} tone={tone === 'amber' ? 'gold' : 'night'} size={small ? 'sm' : 'md'} hug={small} />;
}

/** A progress track of the kit. */
export function Cord({ have, need, tone = 'gold' }: { have: number; need: number; tone?: 'gold' | 'jade' | 'sky' }) {
  return <Meter value={have} of={need} tone={tone} height={12} />;
}

/**
 * The game, re-read only when what the spokes show changes (spokeKey: a short string the selector
 * returns, so the store's ten changes a second do not re-render a spoke). Null outside a merge game.
 */
export function useSpokeView<T>(build: (cfg: R.MergeConfig, g: R.MergeGame) => T): T | null {
  const key = useMerge((cfg, g) => spokeKey(cfg, g), '');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => {
    const now = mergeNow();
    return now ? build(now.cfg, now.g) : null;
  }, [key]);
}

const styles = StyleSheet.create({
  head: { marginTop: 18, marginBottom: 8 },
  card: { padding: 12 },
  cardGlow: { borderColor: POP.gold },
});

/**
 * The kit's display text: the game's own typeface (games/night-market/assets/fonts, registered by
 * App.tsx as DISPLAY_FONT) with a dark outline and a hard drop under it, so a word reads on any
 * tone, on the street and over the board.
 *
 * React Native has no text stroke, so the outline is the word itself laid eight times round the
 * letters in the edge colour, each with one hard shadow hanging below (the drop); the ninth copy on
 * top is the fill. Nine text nodes a label: for titles, buttons, badges and figures, never for a
 * paragraph or a long list (use `Body` there). Never scaled by the system: every size is given in
 * points by the caller, who sized it by hand (AGENTS.md, fixed-height bars).
 *
 * `displayWidth` and `fitDisplay` measure with the font's own advances (written into
 * src/generated/activeGame.ts from the font file), so a label is fitted before it is drawn, on a
 * phone and in the web preview alike.
 */
import { memo, type ReactNode } from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { baseGame, displayFontMetrics, gameAssets } from '../../../config/game';
import { DISPLAY_FONT } from '../../theme';
import { POP } from './tokens';

const HAS_FONT = Boolean(baseGame.theme.displayFont && gameAssets[baseGame.theme.displayFont]);
/** The display face (a custom font carries its own weight; without one, the system's heaviest). */
export const DISPLAY: TextStyle = HAS_FONT ? { fontFamily: DISPLAY_FONT, fontWeight: 'normal' } : { fontWeight: '900' };
/** A line of the display face, as a share of the font size. */
export const DISPLAY_LINE = Math.max(1.1, Math.min(1.3, displayFontMetrics?.line ?? 1.2));

const NO_SELECT = (Platform.OS === 'web' ? { userSelect: 'none' } : {}) as TextStyle;

/** The width of `text` at `size` pt in the display face (the font's advances; a generous guess for an unknown glyph). */
export function displayWidth(text: string, size: number, spacing = 0): number {
  const adv = displayFontMetrics?.advances;
  let em = 0;
  let n = 0;
  for (const ch of text) {
    em += adv?.[ch] ?? (ch === ' ' ? 0.26 : /[A-Z0-9]/.test(ch) ? 0.72 : 0.66);
    n++;
  }
  return Math.ceil(em * size + Math.max(0, n - 1) * spacing);
}

/** The largest size up to `size` (never under `min`) at which `text` is at most `width` wide. */
export function fitDisplay(text: string, width: number, size: number, min = 8, spacing = 0): number {
  const w = displayWidth(text, size, spacing);
  if (w <= width || w <= 0) return size;
  return Math.max(min, Math.floor(((size * width) / w) * 2) / 2);
}

export interface PopTextProps {
  children: string | number;
  /** Font size in points. */
  size: number;
  color?: string;
  /** The outline's colour. */
  edge?: string;
  /** Outline width in points (default from the size); 0 draws the fill alone. */
  stroke?: number;
  /** How far the outline hangs below the letters (default: the stroke); 0 for none. */
  drop?: number;
  align?: 'left' | 'center' | 'right';
  /** Lines at most (default 1, cut with an ellipsis). */
  lines?: number;
  /** Shrinks the font so the text fits this width (measured with the font's advances). */
  fit?: number;
  spacing?: number;
  style?: StyleProp<ViewStyle>;
}

const DIRS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.72, 0.72],
  [-0.72, 0.72],
  [0.72, -0.72],
  [-0.72, -0.72],
];

/** Outlined display text (see the file's note). */
export const PopText = memo(function PopText({ children, size, color = POP.white, edge = POP.ink, stroke, drop, align = 'center', lines = 1, fit, spacing = 0, style }: PopTextProps) {
  const text = String(children);
  const font = fit !== undefined ? fitDisplay(text, fit, size, 8, spacing) : size;
  const w = stroke ?? Math.max(1, Math.min(2.5, Math.round(font * 0.085 * 2) / 2));
  const d = drop ?? w;
  const base: TextStyle = { ...DISPLAY, fontSize: font, lineHeight: Math.ceil(font * DISPLAY_LINE), textAlign: align, letterSpacing: spacing, includeFontPadding: false, ...NO_SELECT };
  const shadow: TextStyle = d > 0 ? { textShadowColor: edge, textShadowOffset: { width: 0, height: d }, textShadowRadius: 0.6 } : {};
  return (
    // The padding holds the outline and the drop, so a caller's box is the whole drawn word.
    <View style={[{ paddingHorizontal: w, paddingTop: w, paddingBottom: w + d }, style]}>
      {w > 0
        ? DIRS.map(([dx, dy], i) => (
            <Text
              key={i}
              allowFontScaling={false}
              numberOfLines={lines}
              accessible={false}
              importantForAccessibility="no"
              aria-hidden
              style={[base, shadow, styles.copy, { left: w + dx * w, right: w - dx * w, top: w + dy * w, color: edge }]}
            >
              {text}
            </Text>
          ))
        : null}
      <Text allowFontScaling={false} numberOfLines={lines} style={[base, { color }]}>
        {text}
      </Text>
    </View>
  );
});

/**
 * Plain running text of the kit (sentences, notes): the system face, never scaled by the system,
 * sized by the caller. `strong` is the heavy weight for a short line that is not a headline.
 */
export function Body({ children, size, color = POP.paper, strong, lines, center, style }: { children: ReactNode; size: number; color?: string; strong?: boolean; lines?: number; center?: boolean; style?: StyleProp<TextStyle> }) {
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={[{ color, fontSize: size, lineHeight: Math.round(size * 1.32), fontWeight: strong ? '800' : '500' }, NO_SELECT, center ? styles.center : null, style]}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  copy: { position: 'absolute' },
  center: { textAlign: 'center' },
});

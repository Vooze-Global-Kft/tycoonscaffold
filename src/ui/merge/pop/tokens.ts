/**
 * The tokens of the merge mode's tactile kit ("pop": chunky, outlined, pressable). The street and the
 * board keep the art kit's lantern-night palette (../art/palette.ts); these are the brighter colours
 * of everything a finger presses or a number is read from: panels, buttons, pills, badges.
 *
 * Every control is built the same way, so the eye learns it once: a face in a tone, a lighter band
 * across its top (the light), a darker lip under it (its thickness), and one dark ink edge round the
 * lot. A press pushes the face down into the lip. Tones mean one thing each:
 *   gold   the main thing to do here, anything paid in coins, and a price in money
 *   jade   free, collect, confirm
 *   sky    a rewarded ad, and plain information
 *   plum   Moonstones: their plus, and a price in Moonstones
 *   ember  close, and small warnings (a small area only: spec 4.6 keeps red an accent)
 *   slate  not possible right now
 *   night  a quiet button on a panel
 *
 * Pure data: no React, no react-native.
 */

export const POP = {
  /** The one outline of every control (darker than the art kit's ink, so it holds on indigo). */
  ink: '#0B0D20',
  inkSoft: '#161936',
  /** Behind everything: the night. */
  night: '#1C2140',
  nightDeep: '#10132A',
  /** Panels (sheets, spokes) and the cards on them. */
  panel: '#2A3072',
  panelLift: '#373F96',
  panelDeep: '#1D2256',
  panelEdge: '#5B66D4',
  card: '#333A8A',
  cardLift: '#444DB0',
  cardDeep: '#232863',
  /** Wells: where a number sits (pills, price plates, progress tracks). */
  well: '#141733',
  wellEdge: '#3C4488',
  paper: '#F6F8FD',
  paperSoft: '#C8D1EA',
  paperDim: '#939DC6',
  white: '#FFFFFF',
  moon: '#CFE6FF',
  gold: '#FFC83A',
  jade: '#3FDB8C',
  sky: '#4FB6FF',
  plum: '#B682FF',
  ember: '#FF6459',
} as const;

export type Tone = 'gold' | 'jade' | 'sky' | 'plum' | 'ember' | 'slate' | 'night';

export interface ToneColors {
  /** The face, the lighter band across its top, the lip under it, and the text on it. */
  face: string;
  lift: string;
  lip: string;
  text: string;
  /** The text's outline on this face (a dark shade of the tone reads better than pure ink on light faces). */
  textEdge: string;
}

export const TONES: Record<Tone, ToneColors> = {
  gold: { face: '#FFC83A', lift: '#FFE27C', lip: '#B5680B', text: '#FFFFFF', textEdge: '#6B3A00' },
  jade: { face: '#3FDB8C', lift: '#8EF4C0', lip: '#14784A', text: '#FFFFFF', textEdge: '#0B4A2C' },
  sky: { face: '#4FB6FF', lift: '#9DD9FF', lip: '#1660AA', text: '#FFFFFF', textEdge: '#0B3A6B' },
  plum: { face: '#B682FF', lift: '#DABEFF', lip: '#6031AD', text: '#FFFFFF', textEdge: '#3A1670' },
  ember: { face: '#FF6459', lift: '#FF9F93', lip: '#A02622', text: '#FFFFFF', textEdge: '#5E0F0C' },
  slate: { face: '#5C638C', lift: '#7C84AF', lip: '#31365A', text: '#C8D1EA', textEdge: '#1D2040' },
  night: { face: '#3A4299', lift: '#5661C4', lip: '#1C2157', text: '#FFFFFF', textEdge: '#0B0D20' },
};

/** Sizes of the kit, in points. */
export const EDGE = 2;
/** How far a face sits above its lip (and travels when pressed), by control size. */
export const DEPTH = { lg: 5, md: 4, sm: 3 } as const;
export const RADIUS = { lg: 16, md: 13, sm: 10 } as const;
export type PopSize = keyof typeof DEPTH;

/** `hex` with opacity `a` (0..1) as #RRGGBBAA. */
export function fade(hex: string, a: number): string {
  const v = Math.max(0, Math.min(255, Math.round(a * 255)));
  return `${hex.slice(0, 7)}${v.toString(16).padStart(2, '0').toUpperCase()}`;
}

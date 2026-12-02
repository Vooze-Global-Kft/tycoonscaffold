/**
 * The still backdrop of the merge mode's full screens (the Shop, the Ladder Book, the Lantern Gate,
 * the Season scroll; Decisions M56 and M57): a night sky with a warm glow from above, as from a row
 * of lanterns just out of sight, slanted bands of light, and a faint pattern of paper lanterns.
 * With `wire` a wire of lit lanterns hangs across at that height (under a screen's header).
 *
 * One picture per window size and wire height, recorded once and kept for the app's life (a mounted
 * canvas may still draw it; AGENTS.md: never free a picture a canvas may draw). Nothing in it moves.
 */
import { Canvas, Picture, Skia, TileMode, type SkPicture } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { drawLantern } from '../art/lantern.draw';
import { drawWire } from '../art/street.draw';
import { fade } from './tokens';

const backdrops = new Map<string, SkPicture>();

function backdrop(w: number, h: number, wire: number | null): SkPicture {
  const key = `${Math.round(w)}x${Math.round(h)}:${wire === null ? '-' : Math.round(wire)}`;
  const hit = backdrops.get(key);
  if (hit) return hit;
  const rec = Skia.PictureRecorder();
  const c = rec.beginRecording(Skia.XYWHRect(0, 0, w, h));
  const sky = Skia.Paint();
  sky.setShader(Skia.Shader.MakeLinearGradient({ x: 0, y: 0 }, { x: 0, y: h }, [Skia.Color('#2B2F7E'), Skia.Color('#1F2360'), Skia.Color('#15183F')], [0, 0.45, 1], TileMode.Clamp));
  c.drawRect(Skia.XYWHRect(0, 0, w, h), sky);
  // A warm glow from the top.
  const glow = Skia.Paint();
  glow.setShader(Skia.Shader.MakeRadialGradient({ x: w / 2, y: -h * 0.05 }, h * 0.7, [Skia.Color(fade('#FFB84A', 0.34)), Skia.Color(fade('#FFB84A', 0.1)), Skia.Color(fade('#FFB84A', 0))], [0, 0.5, 1], TileMode.Clamp));
  c.drawRect(Skia.XYWHRect(0, 0, w, h), glow);
  // Slanted bands of light.
  const band = Skia.Paint();
  band.setAntiAlias(true);
  band.setColor(Skia.Color(fade('#FFFFFF', 0.035)));
  for (let x = -h; x < w; x += 92) {
    const p = Skia.PathBuilder.Make().moveTo(x, h).lineTo(x + 34, h).lineTo(x + 34 + h * 0.42, 0).lineTo(x + h * 0.42, 0).close().build();
    c.drawPath(p, band);
  }
  // A faint pattern of paper lanterns, row by row.
  const layer = Skia.Paint();
  layer.setAlphaf(0.07);
  c.saveLayer(layer);
  let row = 0;
  for (let y = 70; y < h + 40; y += 86) {
    for (let x = row % 2 ? 46 : 0; x < w + 40; x += 92) {
      c.save();
      c.translate(x, y);
      c.rotate(row % 2 ? 8 : -8, 0, 0);
      drawLantern(c, 13, { look: 'unlit', cord: 4, tassel: true });
      c.restore();
    }
    row++;
  }
  c.restore();
  if (wire !== null) {
    const n = Math.max(5, Math.round(w / 52));
    drawWire(c, -10, w + 10, wire, n, n, 3.4);
  }
  const p = rec.finishRecordingAsPicture();
  backdrops.set(key, p);
  return p;
}

export function PopBackdrop({ width, height, wire = null }: { width: number; height: number; wire?: number | null }) {
  const pic = useMemo(() => backdrop(width, height, wire), [width, height, wire]);
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Picture picture={pic} />
    </Canvas>
  );
}

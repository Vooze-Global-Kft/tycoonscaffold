/**
 * The art kit's checks (spec 4.5, 7.2, 9.2 P4): every good, gear, animal and name the schema and
 * game.json use has a drawing; the atlases fit in 2,048 px; no two goods share a picture; the red
 * accent stays a small share of the mock screen. Skia runs on CanvasKit (the library's own test
 * double, as scripts/art/headless.ts does).
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('@shopify/react-native-skia', async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');
  const CanvasKit = await CanvasKitInit({});
  (globalThis as Record<string, unknown>).CanvasKit = CanvasKit;
  // The test double requires react-native: give it the web build (as scripts/art/headless.ts does).
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Module = require('node:module');
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request: string, ...rest: unknown[]) {
    return resolve.call(this, request === 'react-native' ? 'react-native-web' : request, ...rest);
  };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@shopify/react-native-skia/lib/commonjs/mock').Mock(CanvasKit);
  } finally {
    Module._resolveFilename = resolve;
  }
});

type Kit = typeof import('./index');
let K: Kit;
let Skia: typeof import('@shopify/react-native-skia').Skia;

beforeAll(async () => {
  K = await import('./index');
  Skia = (await import('@shopify/react-native-skia')).Skia;
}, 60_000);

const ROOT = path.resolve(__dirname, '../../../..');
const game = JSON.parse(fs.readFileSync(path.join(ROOT, 'games/night-market/game.json'), 'utf8'));

function render(draw: (c: import('@shopify/react-native-skia').SkCanvas) => void, size = 48, scale = 2): Uint8Array {
  const px = size * scale;
  const s = Skia.Surface.Make(px, px)!;
  const c = s.getCanvas();
  c.clear(Skia.Color('#00000000'));
  c.scale(scale, scale);
  c.translate(size / 2, size / 2);
  draw(c);
  s.flush();
  return s.makeImageSnapshot().readPixels(0, 0, { width: px, height: px, colorType: 4, alphaType: 3 }) as Uint8Array;
}

function inked(px: Uint8Array): number {
  let n = 0;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 16) n++;
  return n / (px.length / 4);
}

/** The strongest alpha on the four edges of a square picture `n` pixels wide: over 8, something reaches the square's edge. */
function edgeAlpha(px: Uint8Array, n: number): number {
  let m = 0;
  for (let i = 0; i < n; i++) m = Math.max(m, px[i * 4 + 3], px[((n - 1) * n + i) * 4 + 3], px[i * n * 4 + 3], px[(i * n + n - 1) * 4 + 3]);
  return m;
}

/**
 * The sizes, in points, the Moon Pack's bar form is held to. In the top bar it is drawn at 13 pt in the 18 pt square
 * of the small bar and at 17 pt in the 22 pt square of the tall one (market-round2.md 5.1, `moonPackBarSize`), never at
 * the square's own size; 21 is what a 26 pt square would take. The others (14, 16, 18, 22, 26) hold the form to the
 * same rules at whatever size under BAR_FORM_UNDER a screen may ask for.
 */
const MOON_PACK_BAR = [13, 14, 16, 17, 18, 21, 22, 26];
/** The top bar's squares (points) the Moon Pack's picture sits in: the small bar's and the tall one's. */
const MOON_PACK_SQUARES = [18, 22];
/** The sizes it is drawn at in the Shop: 46 pt on its row while it is not for sale (5.4), 90 to 110 pt on its card. */
const MOON_PACK_CARD = [46, 90, 100, 110];

/**
 * The icons of the second round (market-round2.md) with the sizes, in points, each is shown at:
 * the wagonload on its card; the Moon Pack in the top bar's square and on its card; the Loyalty Card
 * in its chip and on its screen; the Moon Card; one mark as it flies; the lock on a reward's locked
 * side.
 */
const ROUND2_SIZES: Record<string, number[]> = {
  'stones-6': [48, 62, 78, 80, 96, 100],
  'moonpack-0': [...MOON_PACK_BAR, ...MOON_PACK_CARD],
  'moonpack-1': [...MOON_PACK_BAR, ...MOON_PACK_CARD],
  'moonpack-2': [...MOON_PACK_BAR, ...MOON_PACK_CARD],
  'moonpack-3': [...MOON_PACK_BAR, ...MOON_PACK_CARD],
  loyalty: [18, 20, 22, 40, 60],
  mooncard: [24, 40, 60],
  mark: [14, 16, 20],
  lock: [12, 14, 16],
};
const ROUND2 = Object.keys(ROUND2_SIZES);

describe('names used by the game have drawings', () => {
  it('every chain of game.json is a kit chain with eight tiers, in data order', () => {
    const chains = game.merge.chains as { id: string; tiers: string[]; minder: { beast: string } }[];
    expect(chains.map((c) => c.id)).toEqual([...K.CHAIN_IDS].slice(0, chains.length));
    for (const c of chains) expect(c.tiers).toHaveLength(8);
  });

  it('every minder beast, character portrait and customer has an icon', () => {
    const names = new Set<string>();
    for (const c of game.merge.chains) names.add(`beast:${c.minder.beast}`);
    for (const ch of game.characters ?? []) if (typeof ch.portrait === 'string' && ch.portrait.startsWith('beast:')) names.add(ch.portrait);
    const customers: string[] = game.merge.tickets?.customers ?? ['fox', 'hedgehog', 'badger', 'otter', 'bat', 'owl'];
    const coats: number = game.merge.tickets?.coats ?? 3;
    expect(coats).toBeLessThanOrEqual(K.COATS);
    for (const sp of customers) for (let k = 0; k < coats; k++) names.add(`beast:${sp}-${k}`);
    for (const n of names) expect(K.hasMergeIcon(n), n).toBe(true);
    for (const sp of customers) for (let k = 0; k < coats; k++) expect(K.hasMergeIcon(K.customerIcon(sp, k)), sp).toBe(true);
    for (let c = 0; c < 6; c++) expect(K.hasMergeIcon(K.minderIcon(c))).toBe(true);
  });

  it('every customer and minder of the schema is a kit species, and every atlas id exists', () => {
    const a = K.spriteIds('animals');
    for (const sp of K.CUSTOMER_SPECIES) for (let k = 0; k < K.COATS; k++) expect(a).toContain(K.customerSprite(sp, k));
    for (let c = 0; c < 6; c++) expect(a).toContain(K.minderSprite(c));
    expect(a).toContain('dragon');
    // A beast name of game.json is a kit species, or an old name the kit still answers to (M38: "raccoon" draws the hare).
    for (const c of game.merge.chains) expect(K.speciesOf(c.minder.beast), c.minder.beast).not.toBeNull();
    expect(K.speciesOf('raccoon')).toBe('hare');
    expect(K.MINDERS.find((m) => m.id === 'tansy')?.species).toBe('hare');
    const items = K.spriteIds('items');
    for (let c = 0; c < 6; c++) {
      expect(items).toContain(K.gearSprite(c));
      for (let k = 1; k <= 8; k++) expect(items).toContain(K.goodSprite(c, k));
    }
    const stalls = K.spriteIds('stalls');
    for (let c = 0; c < 6; c++) for (const aw of [0, 1, 2] as const) for (const silk of [false, true]) expect(stalls).toContain(K.stallSprite(c, aw, silk));
  });

  it('the tall fronts, the happy busts and the new moments have their atlas ids', () => {
    // The tall fronts answer to the same ids as the classic ones, in their own atlas.
    expect(K.spriteIds('stallsTall')).toEqual(K.spriteIds('stalls'));
    const a = K.spriteIds('animals');
    for (const sp of K.CUSTOMER_SPECIES) for (let k = 0; k < K.COATS; k++) expect(a).toContain(K.customerSprite(sp, k, true));
    expect(K.customerSprite('fox', 1)).toBe('customer-fox-1');
    expect(K.customerSprite('fox', 1, true)).toBe('customer-fox-1-happy');
    expect(a).toContain(K.dragonSprite(true));
    expect(K.dragonSprite()).toBe('dragon');
    // The calm busts keep their places: the first 25 ids are the first version's, in its order.
    expect(a.slice(0, 25)).toEqual([...K.CUSTOMER_SPECIES.flatMap((sp) => [0, 1, 2].map((k) => K.customerSprite(sp, k))), ...[0, 1, 2, 3, 4, 5].map((c) => K.minderSprite(c)), 'dragon']);
    const fx = K.spriteIds('fx');
    for (let c = 0; c < 6; c++) {
      expect(fx).toContain(K.minderBustSprite(c));
      expect(fx).toContain(K.stallCounterSprite(c));
      expect(fx).toContain(K.minderHeadSprite(c));
    }
    for (const id of ['fx-ring', 'fx-star', 'fx-dot', 'fx-bit', 'fx-glint', 'fx-heart', 'coin-big', 'moonstone', 'badge-up', 'badge-dot', 'stamp-gold', 'coin', 'stamp']) expect(fx, id).toContain(id);
    expect(K.spriteIds('items')).toContain('cell-alt');
  });

  it('the shop and the bars have their icons', () => {
    for (const n of ['moonstone', 'stones-1', 'stones-2', 'stones-3', 'stones-4', 'stones-5', 'stones-6', 'pouch-1', 'pouch-2', 'pouch-3', 'welcome', 'seal', 'bundle', 'daily', 'video', 'cog', 'coin-big', 'badge-up', 'badge-dot', 'heart', 'stamp-gold']) expect(K.hasMergeIcon(`art:${n}`), n).toBe(true);
    // The second round (market-round2.md): the Moon Pack at each of its steps, the Loyalty Card, the Moon Card, one mark, the lock.
    for (const n of ROUND2) expect(K.hasMergeIcon(`art:${n}`), n).toBe(true);
    // The Moon Pack has the four pictures the rules name by step (0 nearly empty, 1 some, 2 for sale, 3 full) and no more.
    expect(K.MOON_PACK_STEPS).toBe(4);
    expect(K.mergeIconNames().filter((n) => n.startsWith('art:moonpack'))).toEqual(['art:moonpack-0', 'art:moonpack-1', 'art:moonpack-2', 'art:moonpack-3']);
    // Its icon by the rules' step: a step outside 0..3 names the nearest picture, never a missing icon.
    expect([0, 1, 2, 3].map((k) => K.moonPackIcon(k))).toEqual(['art:moonpack-0', 'art:moonpack-1', 'art:moonpack-2', 'art:moonpack-3']);
    expect([-1, 1.4, 2.5, 9, Number.NaN].map((k) => K.moonPackIcon(k))).toEqual(['art:moonpack-0', 'art:moonpack-1', 'art:moonpack-3', 'art:moonpack-3', 'art:moonpack-0']);
  });

  it('every icon draws something', () => {
    for (const n of K.mergeIconNames()) expect(inked(render((c) => K.mergeIcons()[n](c, 40), 40, 1)), n).toBeGreaterThan(0.03);
  });

  it('the letters cover the app name', () => {
    expect(K.lettersCover(game.app.displayName)).toBe(true);
  });
});

describe('atlases', () => {
  it('fit in 2,048 px at their spec density and at 1x to 3x', () => {
    for (const kind of K.BAKE_KINDS)
      for (const d of [1, 2, 3, K.SPEC_DENSITY[kind]]) {
        const s = K.atlasSize(kind, d);
        expect(s.width, kind).toBeLessThanOrEqual(2048);
        expect(s.height, kind).toBeLessThanOrEqual(2048);
      }
  });

  it('have the specified sizes (spec cells plus a 2 px transparent border each)', () => {
    // items: 65 sprites (the checker's second tile is the 65th) in rows of 8.
    expect(K.atlasSize('items')).toEqual({ density: 3, width: 8 * 148, height: 9 * 148 });
    expect(K.spriteIds('items')).toHaveLength(65);
    // animals: 44 busts (18 customers calm and happy, 6 minders, the dragon calm and happy) at 4.5 px a point, for busts drawn at up to 1.5 times their box.
    expect(K.atlasSize('animals')).toEqual({ density: 4.5, width: 7 * 244, height: 7 * 244 });
    expect(K.spriteIds('animals')).toHaveLength(44);
    expect(K.atlasSize('stalls')).toEqual({ density: 4.8, width: 6 * 292, height: 7 * 196 });
    // The tall fronts: 60 x 66 pt at 3.6 px a point (a 66 pt front on a 3x phone is 198 px of 216).
    expect(K.atlasSize('stallsTall')).toEqual({ density: 3.6, width: 6 * 220, height: 7 * 242 });
    expect(K.spriteIds('stallsTall')).toHaveLength(42);
    // A 2x phone asks for the busts at 3 px a point (2 x 1.5) and gets them.
    expect(K.atlasSize('animals', 3)).toEqual({ density: 3, width: 7 * 164, height: 7 * 164 });
  });

  it('the four atlases of a play canvas are still the four; the tall fronts are baked in place of the classic ones', () => {
    expect([...K.ATLAS_KINDS]).toEqual(['items', 'animals', 'stalls', 'fx']);
    expect([...K.BAKE_KINDS].sort()).toEqual(['animals', 'fx', 'items', 'stalls', 'stallsTall']);
  });

  it('ids are unique', () => {
    for (const kind of K.BAKE_KINDS) {
      const ids = K.spriteIds(kind);
      expect(new Set(ids).size, kind).toBe(ids.length);
    }
  });

  it('no sprite is clipped: every rect edge is transparent (busts are cut at the bottom on purpose)', () => {
    for (const kind of K.BAKE_KINDS) {
      const a = K.bakeAtlas(kind)!;
      const px = a.image.readPixels(0, 0, { width: a.width, height: a.height, colorType: 4, alphaType: 3 }) as Uint8Array;
      const at = (x: number, y: number) => px[(y * a.width + x) * 4 + 3];
      const bad: string[] = [];
      for (const [name, sp] of Object.entries(a.sprites)) {
        const x0 = Math.round(sp.rect.x);
        const y0 = Math.round(sp.rect.y);
        const x1 = Math.round(sp.rect.x + sp.rect.width) - 1;
        const y1 = Math.round(sp.rect.y + sp.rect.height) - 1;
        // The busts of the animals atlas run off their box's bottom on purpose; the dragon (calm or happy) does not. The fx atlas's
        // minder busts are cut flat along their own box, inside the transparent border, so they need no exception.
        const cutBottom = kind === 'animals' && !name.startsWith('dragon');
        let m = 0;
        for (let x = x0; x <= x1; x++) m = Math.max(m, at(x, y0), cutBottom ? 0 : at(x, y1));
        for (let y = y0; y <= y1; y++) m = Math.max(m, at(x0, y), at(x1, y));
        if (m > 8) bad.push(`${name} ${m}`);
      }
      expect(bad, kind).toEqual([]);
    }
  }, 120_000);

  it('mergeAtlas bakes once per kind and density and hands out the same atlas', () => {
    const a = K.mergeAtlas('animals', 1);
    expect(a).not.toBeNull();
    expect(K.mergeAtlas('animals', 1)).toBe(a);
  }, 30_000);

  it('bake into an image with a rectangle per sprite', () => {
    const a = K.bakeAtlas('animals', 1)!;
    expect(a).not.toBeNull();
    expect(Object.keys(a.sprites)).toHaveLength(44);
    expect(a.image.width()).toBe(a.width);
  }, 30_000);
});

describe('the tall stall front', () => {
  it('is 60 x 66 with every anchor inside it (the upgrade badge may hang a little over the top right)', () => {
    const T = K.STALL_KITS.tall;
    expect([T.w, T.h]).toEqual([K.STALL_W, K.STALL_TALL_H]);
    expect(K.STALL_TALL_H).toBe(66);
    for (const p of [T.minder, T.till, T.badge, T.pip, T.up, T.counter!]) {
      expect(Math.abs(p.x)).toBeLessThanOrEqual(T.w / 2);
      expect(Math.abs(p.y)).toBeLessThanOrEqual(T.h / 2);
    }
    // The minder's bust ends under the counter's top edge, so the counter strip always covers its cut edge.
    const strip = K.STALL_COUNTER_BOX;
    expect(T.minder.y + T.minder.size / 2).toBeGreaterThan(T.counter!.y - strip.hh + 1);
    expect(T.minder.y + T.minder.size / 2).toBeLessThan(T.counter!.y + strip.hh);
  });

  it('the classic kit repeats the first version\'s anchors', () => {
    const C = K.STALL_KITS.classic;
    expect([C.w, C.h]).toEqual([K.STALL_W, K.STALL_H]);
    expect(C.minder).toEqual(K.STALL_MINDER);
    expect(C.till).toEqual({ ...K.STALL_TILL, scale: 0.8 });
    expect(C.badge).toEqual(K.STALL_BADGE);
    expect(C.pip).toEqual(K.STALL_PIP);
    expect(C.counter).toBeNull();
  });

  it('draws a different front from the classic one, and each awning, silk and closed differ', () => {
    const shot = (o: Parameters<typeof K.drawStallFront>[2]) => Buffer.from(render((c) => K.drawStallFront(c, 1, o), 66, 1)).toString('base64');
    const seen = new Set([shot({ tall: true, awning: 0 }), shot({ tall: true, awning: 1 }), shot({ tall: true, awning: 2 }), shot({ tall: true, awning: 1, silk: true }), shot({ tall: true, closed: true }), shot({ awning: 0 })]);
    expect(seen.size).toBe(6);
  });
});

describe('moods', () => {
  it('a happy customer is the same bust with another face: most of the picture stays, the face changes', () => {
    for (const sp of K.CUSTOMER_SPECIES) {
      const calm = render((c) => K.drawCustomer(c, sp, 0), 54, 2);
      const glad = render((c) => K.drawCustomer(c, sp, 0, 'happy'), 54, 2);
      let diff = 0;
      for (let i = 0; i < calm.length; i += 4) if (Math.abs(calm[i] - glad[i]) + Math.abs(calm[i + 1] - glad[i + 1]) + Math.abs(calm[i + 2] - glad[i + 2]) + Math.abs(calm[i + 3] - glad[i + 3]) > 40) diff++;
      const share = diff / (calm.length / 4);
      expect(share, sp).toBeGreaterThan(0.004);
      expect(share, sp).toBeLessThan(0.2);
    }
    // The default is calm: the first version's call draws the first version's bust.
    expect(Buffer.from(render((c) => K.drawCustomer(c, 'fox', 0), 54, 1)).equals(Buffer.from(render((c) => K.drawCustomer(c, 'fox', 0, 'calm'), 54, 1)))).toBe(true);
    expect(Buffer.from(render((c) => K.drawDragon(c), 54, 1)).equals(Buffer.from(render((c) => K.drawDragon(c, 'happy'), 54, 1)))).toBe(false);
  });

  it('a minder drawn after a happy customer is calm again (the mood never leaks)', () => {
    const before = Buffer.from(render((c) => K.drawMinder(c, 0), 54, 1));
    render((c) => K.drawCustomer(c, 'badger', 0, 'happy'), 54, 1);
    expect(Buffer.from(render((c) => K.drawMinder(c, 0), 54, 1)).equals(before)).toBe(true);
  });
});

describe('the ticket', () => {
  it('lays out one to three rows above its price tag, 24 pt rows in a full ticket and 21 pt in a small phone\'s', () => {
    for (const n of [1, 2, 3]) {
      const full = K.ticketLayout(64, 33 + 24 * n, n);
      expect(full.rows).toHaveLength(n);
      for (const r of full.rows) expect(r.h).toBeCloseTo(24, 6);
      expect(full.rows[0].y).toBe(8);
      expect(full.price.h).toBe(15);
      // The tag sits 3 pt under the last row and 7 pt over the torn hem.
      expect(full.price.y - (full.rows[n - 1].y + 24)).toBeCloseTo(3, 6);
      expect(33 + 24 * n - (full.price.y + full.price.h)).toBeCloseTo(7, 6);
      const tight = K.ticketLayout(64, 30 + 21 * n, n);
      expect(tight.rows).toHaveLength(n);
      for (const r of tight.rows) expect(r.h).toBeCloseTo(21, 6);
      expect(tight.price.h).toBe(14);
    }
    // The first version's call (three rows on 96 pt) still gives three rows that fit above the tag.
    const old = K.ticketLayout(64, 96);
    expect(old.rows).toHaveLength(3);
    expect(old.rows[2].y + old.rows[2].h).toBeLessThanOrEqual(old.price.y);
    expect(old.price.y + old.price.h).toBeLessThanOrEqual(96 - 7);
  });

  it('the price tag is a light, warm plate: ink text on it reads', () => {
    const w = 64;
    const h = 57;
    const px = Skia.Surface.Make(w * 2, h * 2 + 12)!;
    const c = px.getCanvas();
    c.scale(2, 2);
    c.translate(0, 4);
    K.drawTicket(c, w, h, { rows: 1 });
    px.flush();
    const L = K.ticketLayout(w, h, 1);
    const cx = Math.round((L.price.x + L.price.w / 2) * 2);
    const cy = Math.round((4 + L.price.y + L.price.h / 2) * 2);
    const d = px.makeImageSnapshot().readPixels(cx, cy, { width: 1, height: 1, colorType: 4, alphaType: 3 }) as Uint8Array;
    // Luminance at least 170 of 255 (the ink is under 25), and warmer than it is blue.
    expect(K.luma(d[0], d[1], d[2])).toBeGreaterThan(170);
    expect(d[0]).toBeGreaterThan(d[2] + 40);
  });
});

describe('the board, the coin and the Moonstone', () => {
  const mean = (px: Uint8Array) => {
    let s = 0;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 200) continue;
      s += K.luma(px[i], px[i + 1], px[i + 2]);
      n++;
    }
    return n ? s / n : 0;
  };

  it('the checker\'s second tile is clearly lighter than the first, and both stay darker than any good\'s paper', () => {
    const a = mean(render((c) => K.drawCellTile(c, 48), 48, 1));
    const b = mean(render((c) => K.drawCellTile(c, 48, true), 48, 1));
    expect(b - a).toBeGreaterThan(14);
    expect(b).toBeLessThan(110);
  });

  it('the Moonstone is never mistaken for the coin: paler, and bluer than it is red', () => {
    const tone = (px: Uint8Array) => {
      let r = 0;
      let b = 0;
      let n = 0;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 250) continue;
        r += px[i];
        b += px[i + 2];
        n++;
      }
      return { r: r / n, b: b / n };
    };
    const stone = render((c) => K.mergeIcons()['art:moonstone'](c, 18), 18, 3);
    const coin = render((c) => K.mergeIcons()['art:coin'](c, 18), 18, 3);
    expect(tone(stone).b).toBeGreaterThan(tone(stone).r);
    expect(tone(coin).r).toBeGreaterThan(tone(coin).b + 40);
    expect(mean(stone)).toBeGreaterThan(mean(coin));
  });

  it('the gold stamp is gold: the red stamp is red, the gold one is not', () => {
    const red = render((c) => K.drawFilledStamp(c, 18, '', 1), 48, 2);
    const gold = render((c) => K.drawFilledStamp(c, 18, '', 1, true), 48, 2);
    expect(K.redShare(red)).toBeGreaterThan(0.5);
    expect(K.redShare(gold)).toBeLessThan(0.02);
    expect(K.filledStampPicture('FILLED', 18, true)).not.toBe(K.filledStampPicture('FILLED', 18));
    expect(K.filledStampPicture('FILLED', 18)).toBe(K.filledStampPicture('FILLED', 18, false));
  });
});

describe('the second round: the wagonload, the Moon Pack, the Loyalty Card', () => {
  type Canvas = import('@shopify/react-native-skia').SkCanvas;
  /** Icon `art:<name>` at `size` points, `scale` pixels a point (3: what a phone shows). */
  const icon = (name: string, size: number, scale = 3) => render((c) => K.mergeIcons()[`art:${name}`](c, size), size, scale);
  /** The mean colour of the opaque pixels. */
  const tone = (px: Uint8Array) => {
    let r = 0;
    let g = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 250) continue;
      r += px[i];
      g += px[i + 1];
      b += px[i + 2];
      n++;
    }
    return { r: r / n, g: g / n, b: b / n, luma: K.luma(r / n, g / n, b / n) };
  };
  /** The share of pixels at least as light as `level` and no warmer than they are blue (brass and gold are warmer). */
  const light = (px: Uint8Array, level: number) => {
    let n = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 200 && px[i + 2] >= px[i] && K.luma(px[i], px[i + 1], px[i + 2]) > level) n++;
    return n / (px.length / 4);
  };
  /** Moonstone, lit or in the half shade of a heap (the Moon Pack's level behind its glass). */
  const stone = (px: Uint8Array) => light(px, 140);
  /** The paper white of a cut-out or a facet in full light. */
  const pale = (px: Uint8Array) => light(px, 185);
  const grey = (a: Uint8Array, b: Uint8Array) => K.greyDistance(K.lumaOf(a, 40), K.lumaOf(b, 40)).changed;
  /** Whether a pixel is cream paper: light, and a little warmer than it is blue (a Moonstone is bluer than it is red, gold far yellower). */
  const isCream = (px: Uint8Array, i: number) => px[i + 3] > 200 && K.luma(px[i], px[i + 1], px[i + 2]) > 200 && px[i] - px[i + 2] > 12 && px[i] - px[i + 2] < 70;
  /** The share of the opaque pixels that are greener than they are red and no bluer than green: jade, teal and green (a Moonstone's blue is not). */
  const greenShare = (px: Uint8Array) => {
    let n = 0;
    let all = 0;
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 128) continue;
      all++;
      if (px[i + 1] > px[i] + 20 && px[i + 1] >= px[i + 2] - 12) n++;
    }
    return all ? n / all : 0;
  };
  /** The share of pixels that are neither the picture nor nothing: the soft edge of every shape, and all of a glow. */
  const soft = (px: Uint8Array) => {
    let n = 0;
    for (let i = 3; i < px.length; i += 4) if (px[i] > 8 && px[i] < 200) n++;
    return n / (px.length / 4);
  };

  it('none reaches the edge of its square: at the 40 pt the ink test draws, and at every size it is shown at on a 2x and a 3x phone', () => {
    for (const n of ROUND2) {
      expect(edgeAlpha(icon(n, 40, 1), 40), `${n} at 40`).toBeLessThanOrEqual(8);
      for (const s of ROUND2_SIZES[n]) for (const scale of [2, 3]) expect(edgeAlpha(icon(n, s, scale), s * scale), `${n} at ${s} pt, ${scale} px a point`).toBeLessThanOrEqual(8);
    }
  });

  it('each is a pure function of the canvas: drawn twice, the same picture', () => {
    for (const n of ROUND2)
      for (const s of [ROUND2_SIZES[n][0], ROUND2_SIZES[n][ROUND2_SIZES[n].length - 1]]) expect(Buffer.from(icon(n, s)).equals(Buffer.from(icon(n, s))), `${n} at ${s}`).toBe(true);
  });

  it('the Moon Pack\'s four steps are told apart in the top bar: at the 13 and 17 pt of its two squares (and at 18, 22 and up to 26) on a 2x and a 3x phone each shows more stone behind the glass, and another picture', () => {
    // The sizes it is drawn at in the bar's two squares, and the 18 and 22 pt of the squares themselves.
    for (const s of [...MOON_PACK_SQUARES.map((q) => K.moonPackBarSize(q)), ...MOON_PACK_SQUARES]) expect(MOON_PACK_BAR).toContain(s);
    for (const s of MOON_PACK_BAR)
      for (const scale of [2, 3]) {
        const steps = [0, 1, 2, 3].map((k) => icon(`moonpack-${k}`, s, scale));
        const held = steps.map(stone);
        // Nearly empty shows a couple of stones and no more: nothing else in a bar's picture is as light and as blue.
        expect(held[0], `step 0 at ${s} pt, ${scale} px a point`).toBeLessThan(0.03);
        // Then every step lights at least 3 % of the whole picture more than the one before (the pane is a good quarter of
        // it), 2 % of it in a facet's full light, and changes 5 % of its pixels in greyscale.
        for (let k = 1; k < 4; k++) {
          const at = `step ${k} at ${s} pt, ${scale} px a point`;
          expect(held[k] - held[k - 1], at).toBeGreaterThan(0.03);
          expect(pale(steps[k]) - pale(steps[k - 1]), at).toBeGreaterThan(0.02);
          expect(grey(steps[k - 1], steps[k]), at).toBeGreaterThan(0.05);
        }
      }
    // In the Shop (its row, its card) the same holds.
    for (const s of MOON_PACK_CARD) {
      const card = [0, 1, 2, 3].map((k) => stone(icon(`moonpack-${k}`, s)));
      for (let k = 1; k < 4; k++) expect(card[k] - card[k - 1], `step ${k} at ${s} pt`).toBeGreaterThan(0.025);
    }
    // A step outside 0..3 draws the nearest picture and one that is no number step 0, in both forms: never nothing, never a throw.
    for (const small of [false, true]) {
      const shot = (step: number) => Buffer.from(render((c) => K.drawMoonPack(c, step, { small }), 48, 1));
      expect(shot(9).equals(shot(3))).toBe(true);
      expect(shot(-2).equals(shot(0))).toBe(true);
      expect(shot(Number.NaN).equals(shot(0))).toBe(true);
      expect(shot(1.4).equals(shot(1))).toBe(true);
      expect(new Set([0, 1, 2, 3].map((k) => shot(k).toString('base64'))).size).toBe(4);
    }
  });

  /**
   * The sizes (points) and densities (pixels a point) the Moon Pack's outline and its tag are held at: the 13 and 17 pt
   * of the top bar's two squares, the 14, 18, 22 and 26 pt beside them, the Shop's row and its card.
   */
  const MOON_PACK_HELD: readonly (readonly [number, number])[] = [[13, 2], [13, 3], [14, 2], [14, 3], [17, 2], [17, 3], [18, 2], [18, 3], [22, 2], [22, 3], [26, 3], [46, 3], [100, 3]];

  it('a full Moon Pack is a full case and nothing else: every step has the same outline, only what is behind the glass changes, and nothing glows', () => {
    for (const [s, scale] of MOON_PACK_HELD) {
      const n = s * scale;
      const steps = [0, 1, 2, 3].map((k) => icon(`moonpack-${k}`, s, scale));
      for (let k = 1; k < 4; k++) {
        const at = `step ${k} at ${s} pt, ${scale} px a point`;
        let sameOutline = true;
        let x0 = n;
        let y0 = n;
        let x1 = -1;
        let y1 = -1;
        for (let i = 0; i < steps[0].length; i += 4) {
          if (steps[k][i + 3] !== steps[0][i + 3]) sameOutline = false;
          if (steps[k][i] === steps[0][i] && steps[k][i + 1] === steps[0][i + 1] && steps[k][i + 2] === steps[0][i + 2]) continue;
          const x = (i / 4) % n;
          const y = Math.floor(i / 4 / n);
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
        // To the pixel the outline of step 0: no stone outside the case, no sparkle over it, no halo round it.
        expect(sameOutline, at).toBe(true);
        // What changes lies behind the glass (the pane is the middle of the picture): the case's top, its base and its
        // sides are one picture at every step.
        expect(x0 / n, at).toBeGreaterThan(0.15);
        expect((x1 + 1) / n, at).toBeLessThan(0.85);
        expect(y0 / n, at).toBeGreaterThan(0.22);
        expect((y1 + 1) / n, at).toBeLessThan(0.8);
      }
    }
    // No glow in either form, at any step: drawn large (96 pt, 3 px a point) every pixel is the picture or nothing but
    // for the soft edge of its shapes, under 2 % of them. The packs that glow (art:stones-1 to -5) hold 13 % and more.
    const large = (k: number, small: boolean) =>
      render(
        (c) => {
          c.scale(2, 2);
          K.drawMoonPack(c, k, { small });
        },
        96,
        3,
      );
    for (const small of [true, false]) for (let k = 0; k < 4; k++) expect(soft(large(k, small)), `step ${k}, ${small ? 'the bar form' : 'the full form'}`).toBeLessThan(0.02);
    expect(soft(icon('stones-3', 96))).toBeGreaterThan(0.1);
  });

  it('the Moon Pack wears its price tag at every step: cream paper in its upper right corner, still a visible speck at the 13 pt of the small bar\'s square (and at 18)', () => {
    for (const [s, scale] of MOON_PACK_HELD) {
      const n = s * scale;
      const tags: number[] = [];
      for (let k = 0; k < 4; k++) {
        const px = icon(`moonpack-${k}`, s, scale);
        let tag = 0;
        let elsewhere = 0;
        for (let i = 0; i < px.length; i += 4) {
          if (!isCream(px, i)) continue;
          if ((i / 4) % n >= n / 2 && Math.floor(i / 4 / n) < n / 2) tag++;
          else elsewhere++;
        }
        // The tag's paper is at least 2 % of the whole picture (at 18 pt on a 2x phone some 35 pixels, at 13 pt some 16), and nothing else in it is cream.
        expect(tag / (n * n), `step ${k} at ${s} pt, ${scale} px a point`).toBeGreaterThan(0.02);
        expect(elsewhere, `step ${k} at ${s} pt, ${scale} px a point`).toBe(0);
        tags.push(tag);
      }
      // The same tag whatever the case holds: a full one wears it as an empty one does.
      expect(new Set(tags).size, `at ${s} pt, ${scale} px a point`).toBe(1);
    }
  });

  it('in the top bar\'s square the Moon Pack is drawn 5 pt under the square\'s side (13 pt in the 18 pt one, 17 pt in the 22 pt one), so the square\'s face shows on all four sides; at the square\'s own size it would not', () => {
    expect([18, 22, 26].map((q) => K.moonPackBarSize(q))).toEqual([13, 17, 21]);
    // Whatever it is asked: a whole size, 5 pt or more under the square's, never nothing.
    for (const q of [0, 4, 12, 18.6, 20, 30, Number.NaN]) {
      const s = K.moonPackBarSize(q);
      expect(Number.isInteger(s) && s >= 1, `square ${q}`).toBe(true);
      if (q >= 6) expect(s, `square ${q}`).toBeLessThanOrEqual(q - 5);
    }
    /**
     * How far, in points, the square's face reaches past the solid part of the picture on each side, the picture centred
     * on the face. The face is what the top bar leaves of a square of side `square`: an ink edge of 1.5 round it and a
     * lip of 3 as its bottom edge, so it is 3 pt narrower and 4.5 pt lower than the square.
     */
    const room = (square: number, size: number, step: number, scale: number) => {
      const n = size * scale;
      const px = icon(`moonpack-${step}`, size, scale);
      let x0 = n;
      let y0 = n;
      let x1 = -1;
      let y1 = -1;
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 128) continue;
        const x = (i / 4) % n;
        const y = Math.floor(i / 4 / n);
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      const w = (square - 3 - size) / 2;
      const h = (square - 4.5 - size) / 2;
      return { left: w + x0 / scale, right: w + size - (x1 + 1) / scale, above: h + y0 / scale, below: h + size - (y1 + 1) / scale };
    };
    for (const square of MOON_PACK_SQUARES)
      for (const scale of [2, 3])
        for (const step of [2, 3]) {
          const at = `step ${step} in the ${square} pt square, ${scale} px a point`;
          // The face that says "for sale" on all four sides of the case: more than a point at each side, more than half a point above and below.
          const fits = room(square, K.moonPackBarSize(square), step, scale);
          expect(Math.min(fits.left, fits.right), at).toBeGreaterThan(1.2);
          expect(Math.min(fits.above, fits.below), at).toBeGreaterThan(0.5);
          // At the square's own size the case is wider and taller than the face: none of it is left on any side.
          const own = room(square, square, step, scale);
          expect(Math.max(own.left, own.right, own.above, own.below), at).toBeLessThan(0);
        }
  });

  it('the Moon Pack\'s top is a plain slab in both forms: every row of it is one tone from end to end (nothing on it has the shape of a slot)', () => {
    const scale = 8;
    const n = 48 * scale;
    for (const small of [false, true])
      for (const k of [0, 3]) {
        const px = render((c) => K.drawMoonPack(c, k, { small }), 48, scale);
        // The slab between its ink lines (in both forms 19.6 to 17.6 above the centre of the 48 pt drawing), from
        // inside its left end to short of the string that is tied round its right end.
        let rows = 0;
        for (let y = Math.ceil((24 - 19.6) * scale); y <= Math.floor((24 - 17.6) * scale); y++) {
          let lo = 255;
          let hi = 0;
          let lacquer = true;
          for (let x = Math.ceil((24 - 17.5) * scale); x <= Math.floor((24 + 11) * scale); x++) {
            const i = (y * n + x) * 4;
            const l = K.luma(px[i], px[i + 1], px[i + 2]);
            lo = Math.min(lo, l);
            hi = Math.max(hi, l);
            // Violet lacquer, lit or not: opaque, and bluer than it is red.
            if (px[i + 3] !== 255 || px[i + 2] <= px[i]) lacquer = false;
          }
          const at = `row ${y}, step ${k}, ${small ? 'the bar form' : 'the full form'}`;
          expect(lacquer, at).toBe(true);
          expect(hi - lo, at).toBeLessThanOrEqual(4);
          rows++;
        }
        expect(rows).toBeGreaterThan(12);
      }
  });

  it('under the wagon\'s tilt nothing is gold but the lantern: no trim that would show as two specks beside it', () => {
    const size = 96;
    const scale = 3;
    const n = size * scale;
    /** Pixels a unit of the 48 pt drawing. */
    const u = n / 48;
    const px = icon('stones-6', size, scale);
    let gold = 0;
    let beside = 0;
    // From the top of the tilt's inside down to the heap's shoulders (18.5 to 9 above the centre). The lantern hangs
    // 0.9 left of the middle and is 6 wide: whatever is gold here lies within 3.2 of its line.
    for (let y = Math.round((24 - 18.5) * u); y < Math.round((24 - 9) * u); y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        // Gold, brass and amber: opaque, light, and far warmer than they are blue (cloth, stones and sparkles are not).
        if (px[i + 3] < 200 || px[i] - px[i + 2] < 70 || K.luma(px[i], px[i + 1], px[i + 2]) < 140) continue;
        gold++;
        if (Math.abs((x + 0.5) / u - 24 + 0.9) > 3.2) beside++;
      }
    // The lantern is there (some 900 pixels of it), and nothing else.
    expect(gold).toBeGreaterThan(400);
    expect(beside).toBe(0);
  });

  it('the Moon Pack and the two cards draw their bar form under BAR_FORM_UNDER points (the 13 and 17 pt of the top bar\'s squares, and 18 pt, too) and their full form from there on', () => {
    const forms: [string, (c: Canvas, small: boolean) => void][] = [
      ['moonpack-2', (c, small) => K.drawMoonPack(c, 2, { small })],
      ['loyalty', (c, small) => K.drawLoyaltyCard(c, { small })],
      ['mooncard', (c, small) => K.drawMoonCard(c, { small })],
    ];
    const at = (size: number, draw: (c: Canvas) => void) =>
      render(
        (c) => {
          c.scale(size / 48, size / 48);
          draw(c);
        },
        size,
        2,
      );
    /** How much of two pictures' outlines is shared: the pixels both cover over the pixels either covers. */
    const overlap = (a: Uint8Array, b: Uint8Array) => {
      let both = 0;
      let either = 0;
      for (let i = 3; i < a.length; i += 4) {
        if (a[i] > 128 && b[i] > 128) both++;
        if (a[i] > 128 || b[i] > 128) either++;
      }
      return both / either;
    };
    expect(K.BAR_FORM_UNDER).toBeGreaterThan(26);
    for (const [n, draw] of forms) {
      for (const [size, small] of [[13, true], [17, true], [18, true], [22, true], [K.BAR_FORM_UNDER - 1, true], [K.BAR_FORM_UNDER, false], [46, false], [100, false]] as const) expect(Buffer.from(icon(n, size, 2)).equals(Buffer.from(at(size, (c) => draw(c, small)))), `${n} at ${size}`).toBe(true);
      // The two forms are two pictures of one thing: they differ, and they cover the same ground (two different icons of
      // the kit share about two thirds of it; the two forms more than four fifths).
      const bar = at(48, (c) => draw(c, true));
      const full = at(48, (c) => draw(c, false));
      expect(grey(bar, full), n).toBeGreaterThan(0.01);
      expect(overlap(bar, full), n).toBeGreaterThan(0.8);
      // The cards' forms are close in greyscale too. The Moon Pack's differ more: in a bar the case fills its square with
      // the tag over its corner and holds a few large stones; on a card the tag hangs beside it and the stones are many.
      if (n !== 'moonpack-2') expect(grey(bar, full), n).toBeLessThan(0.3);
    }
  });

  it('the Loyalty Card is paper with red marks, the Moon Card night without any, one mark is red, the lock and the Moon Pack are not', () => {
    for (const s of [20, 48]) {
      const card = icon('loyalty', s);
      const moon = icon('mooncard', s);
      // Red stays an accent on the card (4.6), and it is there: the marks are what the card is read by.
      expect(K.redShare(card), `loyalty at ${s}`).toBeGreaterThan(0.06);
      expect(K.redShare(card), `loyalty at ${s}`).toBeLessThan(0.3);
      expect(K.redShare(moon), `mooncard at ${s}`).toBeLessThan(0.01);
      // Paper is light; the Moon Card is dark, and bluer than it is red.
      expect(tone(card).luma).toBeGreaterThan(tone(moon).luma + 40);
      expect(tone(moon).b).toBeGreaterThan(tone(moon).r + 10);
      expect(grey(card, moon), `the two cards at ${s}`).toBeGreaterThan(0.2);
    }
    expect(K.redShare(icon('mark', 16))).toBeGreaterThan(0.6);
    // The mark is cut through to the paper: a lantern's worth of light pixels in the red.
    expect(pale(icon('mark', 16))).toBeGreaterThan(0.03);
    for (const n of ['lock', 'moonpack-0', 'moonpack-3', 'stones-6']) expect(K.redShare(icon(n, 48)), n).toBeLessThan(0.01);
    // The lock is brass: warmer than it is blue.
    expect(tone(icon('lock', 14)).r).toBeGreaterThan(tone(icon('lock', 14)).b + 15);
  });

  it('the Moon Pack is its own thing: violet-night lacquer, never jade, teal, green or red, and far in greyscale from the other packs\' vessels, the gifts and a till', () => {
    // Violet: over the whole case blue leads, and red stays above green (jade, teal and the indigo of art:stones-2 have green above red).
    const lacquer = tone(icon('moonpack-0', 48));
    expect(lacquer.b).toBeGreaterThan(lacquer.g + 15);
    expect(lacquer.r).toBeGreaterThan(lacquer.g);
    // No pixel of it is jade, teal or green (in this kit the colour of free things: art:badge-up is nearly half that), none the close button's red.
    expect(greenShare(icon('badge-up', 48))).toBeGreaterThan(0.3);
    for (const k of [0, 1, 2, 3])
      for (const s of [18, 48, 100]) {
        expect(greenShare(icon(`moonpack-${k}`, s)), `step ${k} at ${s}`).toBe(0);
        expect(K.redShare(icon(`moonpack-${k}`, s)), `step ${k} at ${s}`).toBe(0);
      }
    // Far from the vessels of the packs (art:stones-2 to -5), from the wrapped gifts and the gift bag (never for sale), and from a stall's till.
    const till = render((c) => {
      c.scale(2, 2);
      K.drawTill(c, 3);
    }, 40, 2);
    for (const k of [0, 3]) {
      for (const other of ['stones-2', 'stones-3', 'stones-4', 'stones-5', 'daily', 'welcome', 'giftbag-3', 'giftbag-4']) expect(grey(icon(`moonpack-${k}`, 40, 2), icon(other, 40, 2)), `step ${k} and ${other}`).toBeGreaterThan(0.25);
      expect(grey(icon(`moonpack-${k}`, 40, 2), till), `step ${k} and a till`).toBeGreaterThan(0.25);
    }
    // And the wagon is not the cart drawn again.
    expect(grey(icon('stones-6', 40, 2), icon('stones-5', 40, 2))).toBeGreaterThan(0.25);
  });
});

describe('goods', () => {
  it('no two goods share a picture', () => {
    const seen = new Map<string, string>();
    for (const [c, k] of K.allGoods()) {
      const px = render((q) => K.drawGood(q, c, k, { pip: false }), 48, 1);
      // A coarse fingerprint: 12 x 12 blocks of mean colour.
      const f: number[] = [];
      for (let by = 0; by < 12; by++)
        for (let bx = 0; bx < 12; bx++) {
          let s = 0;
          for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
            const i = ((by * 4 + y) * 48 + bx * 4 + x) * 4;
            s += px[i] + px[i + 1] * 3 + px[i + 2] * 7 + px[i + 3] * 11;
          }
          f.push(Math.round(s / 64));
        }
      const key = f.join(',');
      expect(seen.get(key), `${c}/${k}`).toBeUndefined();
      seen.set(key, `${c}/${k}`);
    }
    expect(seen.size).toBe(48);
  }, 60_000);

  it('neighbouring tiers differ in greyscale without the pip', () => {
    for (let c = 0; c < 6; c++)
      for (let k = 1; k < 8; k++) {
        const a = K.lumaOf(render((q) => K.drawGood(q, c, k, { pip: false })), 40);
        const b = K.lumaOf(render((q) => K.drawGood(q, c, k + 1, { pip: false })), 40);
        expect(K.greyDistance(a, b).changed, `${c} ${k}-${k + 1}`).toBeGreaterThan(0.08);
      }
  }, 60_000);

  it('the same tier of two chains differs in greyscale as much as neighbouring tiers must', () => {
    for (let k = 1; k <= 8; k++) {
      const L = [0, 1, 2, 3, 4, 5].map((c) => K.lumaOf(render((q) => K.drawGood(q, c, k, { pip: false })), 40));
      for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) expect(K.greyDistance(L[a], L[b]).changed, `tier ${k}: ${a}/${b}`).toBeGreaterThan(0.08);
    }
  }, 60_000);
});

describe('red accent', () => {
  it('isRed knows the accent and not the amber, brass or rose', () => {
    expect(K.isRed(0xc8, 0x42, 0x3b)).toBe(true);
    expect(K.isRed(0xf2, 0xa5, 0x41)).toBe(false);
    expect(K.isRed(0xc9, 0xa4, 0x5c)).toBe(false);
    expect(K.isRed(0xd6, 0x5c, 0x86)).toBe(false);
  });

  it('the mock screen is under 10 % red', async () => {
    const { drawMainMock } = await import('./mock.draw');
    for (const [w, h] of [
      [375, 667],
      [390, 844],
    ] as const) {
      const s = Skia.Surface.Make(w, h)!;
      drawMainMock(s.getCanvas(), w, h);
      s.flush();
      const px = s.makeImageSnapshot().readPixels(0, 0, { width: w, height: h, colorType: 4, alphaType: 3 }) as Uint8Array;
      expect(K.redShare(px)).toBeLessThan(0.1);
    }
  }, 60_000);
});

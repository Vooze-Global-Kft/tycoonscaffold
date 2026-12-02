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
    for (const n of ['moonstone', 'stones-1', 'stones-2', 'stones-3', 'stones-4', 'stones-5', 'pouch-1', 'pouch-2', 'pouch-3', 'welcome', 'seal', 'bundle', 'daily', 'video', 'cog', 'coin-big', 'badge-up', 'badge-dot', 'heart', 'stamp-gold']) expect(K.hasMergeIcon(`art:${n}`), n).toBe(true);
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

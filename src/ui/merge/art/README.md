# Lantern Row art kit (`src/ui/merge/art`)

Everything a player of the merge mode sees that is not text, drawn in code with Skia (spec 4.2,
4.5, 4.6, 7.2, 9.2 P4). Palette "lantern-night": indigo and deep teal for sky and board, lantern
amber for light, rice-paper blue-grey for tickets, brass for rims, red only as a small accent
(measured: 0.16 % of the mock screen at 375 x 667, 0.14 % at 390 x 844). Flat vector with soft
dark-indigo ink outlines (`INK`, 1.25 pt), one flat light per shape (`lit`), lantern glow as radial
gradients. No blur or mask filters, no image files, nothing from another mode's folders.

- Pure Skia (no React; run in the app and in Node): `palette.ts`, `pen.ts`, `letters.ts`,
  `*.draw.ts` (the shop's drawings are `shop.draw.ts`, the Loyalty Card's `card.draw.ts`),
  `atlas.ts`, `icons.ts`, `measure.ts`, `gallery.draw.ts`, `mock.draw.ts`.
- React: `MergeIcon.tsx` (parts.Icon), `Gallery.tsx` (dev view `merge-art`, via `devViews.ts`).
- `index.ts` re-exports the pure parts. Import the components by path.

Look at it: `npx tsx scripts/art/merge-sheets.ts <outDir> [goods sections mock grey real round2 atlas json]`
(contact sheets, mock screens, atlases, the red share and the greyscale distances, about 30 s;
`real` writes the true-size sheets `real-street.png`, `real-busts.png`, `real-icons.png` at 3 px a
point: what a phone shows; `round2` writes the second round's icons: `round2-96.png` (each at 96 pt
on the Shop's dark blue), `round2-small.png` (each at its small size, 3 px a point: the Moon Pack's
four steps on the gold and the plum of its square at the 13 and 17 pt it is drawn at in the top bar
and at 18 and 22 pt, the others beside `art:moonstone` and `art:stones-5` at their own size on the
bar's dark and the Shop's blue) and `round2-places.png` (the Moonstones' pill of both top bars with
its plus and, for sale, with the Moon Pack on gold at 13 pt in the 18 pt square and at 17 pt in the
22 pt one, those two squares four times larger, and what is never done: the picture at the square's
own size; the Moon Pack's four steps in squares of 18, 22 and 26 pt, plum and gold, the picture 5 pt
under the square's side; at 100 pt on the Shop's card faces and at 46 pt on its row; the Loyalty
Card in its chip, marking on the night face and with rewards waiting on jade under the kit's
badge; the mark on paper, the bar, the chip's two faces and the Shop tile's gold; the lock on a
reward's row; the wagon on the card faces));
`?view=merge-art` in the preview (port 8302).
App icons: `npx tsx scripts/art/icons/night.build.ts preview <outDir>` / `final`.

**Conventions.** Sizes are points. "Centred" pieces draw round the origin; pieces that take a
width and height draw from their top-left corner at the origin. Anchors in the atlases are the
design origin (the centre of the sprite's box).

## palette.ts
`NIGHT` (tokens: indigo, indigoDeep, indigoLift, indigoMid, dusk, teal, tealDeep, tealLift, tealCell,
amber, amberSoft, amberPale, amberDeep, flame, paper, paperLight, paperShade, paperEdge, brass,
brassLight, brassDeep, gold, goldLight, goldDeep (the coin's and gold leaf's: warmer and lighter than brass), red, redDeep, ink, inkSoft, white, wood…, bamboo…, stone…, leaf, leafDeep,
silk, silkLight, silkDeep, moon), `CHAIN_IDS` (grill, tea, steamer, sweets, noodles, puffs = data
order), `CHAIN` (per chain: main, shade, light, accent, awning, awningShade), `CUSTOMER_SPECIES`,
`SPECIES` (+ hare, a minder only; `BEAST_ALIASES` / `speciesOf`: the old name `raccoon` draws the hare, M38), `COATS` (3), `COAT`, `alpha`, `mix`, `shade`, `luma`, `GREY_MATRIX`.

## pen.ts
`INK`, `INK_W`, `fill`, `stroke`, `dashed`, `light`, `glowPaint`, `linearPaint`, `clip`, `glow`,
`shape`, `lit`, `coat` (paint a colour over a drawing only where it has paint: the tier-3 glaze), `gloss`, `sparkle`, `builder`, `poly`, `ngon`, `union`, `flat` (draw in one colour),
`grey` (draw in greyscale), `circle`, `oval`, `rrect`, `line`, `arc`, `blob`, `curve`, `scallops`,
`picture`, `around`, `at`, `seeded`, `TAU`, `DEG`.

## letters.ts (paper-cut letters, no font file)
`drawLetters(c, text, x, y, {size, color, style: 'paper' | 'plain', weight, align, edge, seed})`
(cap top at y, returns the width), `lettersWidth`, `lettersCover`. A to Z, 0 to 9, `+ - / · . , : % ( ) = < > ? ! × '`.
Words come from the caller (game.json or strings.ts); the kit holds shapes only.

## goods.draw.ts (48 pt square, centred)
- `GOOD_BOX` (24, half size), `TIERS`, `DRESSINGS` (glyph, pair, glaze, ribbon, plate, garnish, halo, lacquer).
- `drawGood(c, chain, tier, {pip = true, silhouette?: colour})`: chain id or index; tier 1..8. The
  drawing stays inside the 48 pt square (the atlas test checks it); the tier pip's bottom edge sits at
  `PIP_Y` + `PIP_H` / 2 (23.6) below the centre (`pipCentreY(tier)`; a two-plate pip grows upward). From tier 5 the three glyphs keep one large size (about 70 % of the
  cell) and each tier adds a frame round and behind them: plate (5), dark rimmed plate and a ring
  of leaves (6), a lantern halo behind (7), the indigo lacquer board round the cell (8). Tier 3 is
  the pair coated over its top half in the chain's `GLAZE` (honey, milk, soy, dark chocolate,
  golden broth, dark caramel), one drip and a gloss line. `silhouette` draws the glyph arrangement
  only (no plate, halo or board) in one colour: the Ladder Book's next good.
- `drawGlyph(c, chain, s)`: the chain's base glyph (about 20 pt at s = 1): diagonal skewer, cup with
  handle and leaf, pleated bun on a mat, berry with leaf cap, wide bowl with chopsticks, tall twisted
  puff knot (a cone: never round like the berry). `GLAZE` (tier-3 coat per chain).
- `drawTierPip(c, tier, x, y, scale)`: 1..8 paper dots of 3.5 pt on dark plates of up to four,
  centred on (x, y): tiers 1 to 4 one plate (6.4 x 8.9..21.5 pt), tiers 5 to 8 the plate of four with
  a plate of the rest under it, flush left (21.5 x 13.8 pt); the same plates a ticket line and the
  Festival banner draw (play/pictures.ts `drawSmallPip`), so a line and its good read alike.
  `tierPipWidth(tier)` (the widest plate), `tierPipHeight(tier)`, `PIP_H`, `PIP_GAP`.
- `allGoods()`: every [chain, tier].

## gear.draw.ts
- `drawGear(c, chain, s)`: Ember Grill, Copper Urn, Bamboo Steamer, Sugar Pan, Noodle Wok, Lantern
  Pan; centred in the 48 pt square (about 42 pt, steam as soft S-curls, all inside the square).
- `GEAR_FIT` (0.88, the factor `drawGear` applies) and `GEAR_FOOT` (per chain: where the drawing
  ends below its centre, in its own points): the tall stall front stands each gear on its counter with them.
- `RAIL_H` (7), `drawGearRail(c, w, slots[], lit[])` (left end at the origin, centre line y = 0; a
  slot notch at each anchor x, amber while a drop rises), `drawRailSlot(c, x, on)`.
- `drawShelfBadge(c, n)` ("+n", centred, 9 pt tall), `drawWaitingPip(c, r = 4.2)` (red dot, centred),
  `drawTill(c, level 0..4)` (centred, about 12 x 16 pt; 0 shows an empty dark inside, then 2, 3, 5, 6 coins), `TILL_LEVELS`, `drawFinial`.

## lantern.draw.ts
`drawLantern(c, r, {look: 'lit' | 'unlit' | 'moon' | 'gold', glow, cord, tassel})` (body centred,
r = half width, 1.15 r half height), `drawLanternWire(c, x0, x1, y, n, lit, r, sag)`.

## stalls.draw.ts (60 x 40 pt box, centred; drawn 52 to 60 pt wide)
`STALL_W`, `STALL_H`, `AWNINGS`, `awningFor(stallLevel)` (1 to 4 plain, 5 to 9 scalloped, 10 and up double: see notes),
`drawStallFront(c, chain, {awning: 0 | 1 | 2, silk?, closed?})`. Silk (M13): a deep night-blue
silk (no chain uses it) with sheen and a moon crest, a string of three moon lanterns in every
awning state, the valance and the counter band in the stall's own colour. Closed: a cloth curtain
in a dark shade of the stall's colour with a paper tag of its glyph, the awning furled and tied.
Where the play canvas draws the rest, from the centre: `STALL_MINDER` {13.5, 3.6, size 20} (the fx
sprite `minder-head-<chain>`, a head only), `STALL_TILL` {24.5, 11.5}, `STALL_BADGE` {-21, -1},
`STALL_PIP` {-24.5, -9}.

### The tall front (60 x 66 pt box, centred; drawn 60 to 66 pt wide)
`drawStallFront(c, chain, { awning, silk, closed, tall: true })`, `STALL_TALL_H` (66): the same booth
for a street with room. A deep awning that flares towards the street (plain with a valance band;
scalloped with one lit lantern in the left corner; double with a second scallop layer, tassels,
finials and a lantern in each corner), the chain's glyph on a round paper CREST hung on the
awning's front (the tall front's sign), the gear at 0.62 standing on the counter's left, the right
half left free for the minder's bust, and a counter 16 pt tall: a wooden slab over a front panel in
the stall's colour. Silk: night-blue cloth with two crescents, a moon-white crest, two moon lanterns
on a string, the valance in the stall's colour. Closed: the awning furled and tied, a curtain down
to the counter, the glyph on a paper tag hung on it, the counter's panel darkened.
`drawStallCounter(c, chain, { closed? })` draws that counter alone, in the front's coordinates.

`STALL_KITS: Record<'classic' | 'tall', StallKit>` says where the play canvas draws the rest on each
front (offsets from the front's centre, design points): `StallKit = { w, h, minder: { x, y, size },
counter: { x, y } | null, till: { x, y, scale }, badge: { x, y }, pip: { x, y }, up: { x, y } }`.

| | classic (60 x 40) | tall (60 x 66) |
|---|---|---|
| `minder` | {13.5, 3.6, size 20}: fx `minder-head-<chain>` | {13.5, 4, size 30}: fx `minder-bust-<chain>` (head and shoulders, cut flat at the box's bottom) |
| `counter` | null | {0, 23.6}: fx `stall-counter-<chain>` (60 x 18 pt, `STALL_COUNTER_BOX` half extents 30 x 9), drawn OVER the bust |
| `till` | {24.5, 11.5, scale 0.8} | {23, 9.7, scale 1}: it stands on the counter's top |
| `badge` ("+n") | {-21, -1} | {-16.5, 25}: on the counter's front panel (goods waiting on the shelf under it) |
| `pip` (waiting) | {-24.5, -9} | {-24, -15}: the awning's lower left corner |
| `up` (fx `badge-up`: an upgrade is affordable) | {22, -12.5} | {22, -25}: the top right corner |

Draw order on a tall front: the front, the minder's bust, the counter strip, the till, then the
badges (`gallery.draw.ts` `drawTallStallDressed` does exactly this for the sheets).

## animals.draw.ts (square of half size `BEAST_BOX` = 26.67 pt, centred; head centre at `HEAD_Y` -7)
Every head sits into its shoulders: a neck (or the bat's and owl's folded wings) under it, the
scarf or collar over its base. Ears stay inside the box (the atlas test checks it); the busts are
cut at the bottom edge on purpose.
Moods: `Mood` = `'calm' | 'happy'` (`MOODS`). `drawCustomer(c, species, coat, mood = 'calm')` and
`drawDragon(c, mood = 'calm')`: happy is the same bust laughing (eyes closed in arcs, an open
mouth with a tongue, lifted rosy cheeks, the head tilted 3 degrees; the badger's closed eyes are
pale arcs on its dark stripes, the owl closes its lids and opens its beak, the bat grins round its
fangs, the dragon drops its jaw): what the play canvas shows on a paid ticket. Minders are always
calm; the mood is set for the length of one drawing and never leaks into the next.
`drawCustomer(c, species, coat 0..2)` (fox with a white-tipped tail at the shoulder; hedgehog;
badger; otter with a long low head, a pale muzzle band and a sleek neck; bat with wings folded on
its shoulders, a pug nose and tiny fangs; owl with a feather facial disc and beak, no tufts; each
with a scarf), `drawMinder(c, chainIndex)` (`MINDERS`, each in different work clothes: Old Brindle
badger, waistcoat and spectacles; Pim owl, sash and a tea sprig; Nettle hedgehog, bib apron and a
headband; Juniper otter, cross-strap apron and a flower; Tansy hare (M38: long dark-tipped ears, one bent; no mask), a cook's neckerchief and a
ladle; Marlo bat, a short jacket with a lantern pin), `drawMinderHead(c, chain, size)` (head only,
centred, fitted to a size pt square: the stall front's minder), `drawDragon(c)` (an origami serpent
of folded facets, paper and amber, accordion body; no mane, whiskers, horns or mask),
`drawFirefly(c, k, wing)` (centred on its glowing tail, about 38 pt with glow), `FIREFLY_WINGS` (3),
`drawTrailPiece(c, k)` (12 pt), `FIREFLY_GLOW`.
On a counter the bust is drawn at about 0.82 behind the ticket's top.

## street.draw.ts
- Street (top-left): `drawStreet(c, w, h, {band = 40, lanterns, lit, seed})`, `drawWire(c, x0, x1, y, n, lit, r)`,
  `drawCounter(c, w)` (10 pt tall). A taller `band` (the tall fronts stand in one of 66 to 73 pt)
  draws the moon, the roofs, the windows and the wire's lanterns larger by band / 40 (at most 2), so
  nothing is stretched; at 40 the street is the first version's.
- Ticket (top-left): `ticketLayout(w, h, rows = 3)` → exactly `rows` line rows (`rows[i]`: x, y, w, h)
  and the `price` tag's box. The rows share the room above the tag, at most 24 pt each: a ticket of n
  lines is **33 + 24 n** pt tall (8 above the rows, 3 under them, the tag 15, the torn hem 7), or
  **30 + 21 n** on a small phone (7, 2, 14, 7: rows of 21). `drawTicket(c, w, h, {gold?, rows?})`
  draws it with a thick ink edge (1.5), a large brass clip that rises 3.2 pt above y = 0, a torn
  hem, guides between its rows and the price tag: a light amber plate (`amberSoft`, lit along its
  top) in an ink edge with a notch punched at each end; the play canvas writes the price on it in
  ink (`drawLetters`, NIGHT.ink). Gold = the Parade's: the same blue-grey paper with a brass-foil
  border and two studs, never cream. `drawTick(c, s)` (centred).
- Stamp: `drawFilledStamp(c, r, label?, k, gold = false)` (centred; the sheets only),
  `filledStampPicture(label, r, gold = false)` (the stamp with its word recorded ONCE per word,
  radius and colour and kept: what the play canvas draws). `gold`: the Master's Seal's stamp, the
  same stamp in gold leaf (the coin's gold with a dark edge, a pale wash inside the ring, two glints).
- Fold (centred): `FOLD_FRAMES` (6: flat, creased, pleated, paper lantern, lit, lifting off),
  `drawTicketFold(c, f, w, h)`, `foldExtent(f, w, h)` (half extents with glow), `drawFlyingLantern(c, r = 7)`.
- Moments (centred, within 26 pt): `EFFECTS` (puff, flash, burst, rise), `drawEffect(c, kind, k)`;
  `drawNewTag(c, w = 22, h = 10)` (the stretch line's NEW mark; the word comes from strings).
- Festival (top-left): `drawFestivalBanner(c, w, h, {lit?})` (52 x 116), `bannerGrid(w, h)` (6 slots of 22 pt),
  `drawFestivalLantern(c, lit, r)` (centred).
- Board: `drawBoardBase(c, cols, rows, cell)` (top-left: a deep teal tray in a chunky frame, a thick
  ink edge round a brass rim lit along its top; it still reaches exactly 3 pt beyond the cells),
  `drawCellTile(c, s, alt = false)` (`alt`: the checker's second tile, a clearly lighter teal
  (#205A61 against #174349): lay it where (row + col) is odd; items atlas `cell-alt`), `drawShutter(c, s, {next?})`
  (plain: an indigo cloth blind with a tie and a brass tag; next: a bamboo blind with the paper
  tag), `shutterTag(s)` (the next shutter's text box, centred coordinates), `drawMoonGate(c, s)`
  (ONE warm-stone arch over both gate cells: s wide, 2s tall, centred on the line between them),
  `drawMoonGateHalf(c, s, 'top' | 'bottom')`, `drawBrazier(c, s)` (all centred, side s).
- Props (centred): `drawBasket(c, s = 48)`, `drawUndoChip(c, w = 56, h = 22)`, `drawGiftBag(c, 3 | 4, s = 48)`,
  `drawLuckySpark(c, r = 14)`, `drawCoin(c, r = 6)` (gold, warmer and lighter than the brass
  fittings: a dark rim, a raised lit face, a lantern stamped on it, an ink edge of 0.16 r),
  `drawCoinBig(c, r = 8)` (the same with a glint: fx `coin-big`), `drawPurse(c, s = 24)`.
- Small moments and badges (centred; the fx atlas). WHITE, to be tinted by the play canvas (Atlas
  `colors`, blend mode modulate: white takes the tint, the thin ink edge stays dark): `drawRing(c, r = 21.5)`
  (`fx-ring`, a shockwave ring: a bright line in a soft halo), `drawStar(c, r = 7)` (`fx-star`, five
  points), `drawDot(c, r = 3)` (`fx-dot`), `drawBit(c)` (`fx-bit`, a folded paper slip for
  confetti), `drawGlint(c, r = 5.4)` (`fx-glint`, four points). In their own colours:
  `drawHeart(c, r = 6)` (`fx-heart` at r = 5.6, the kit's soft rose), `drawBadgeUp(c, r = 7.2)`
  (`badge-up`: a green disc in an ink edge with a white up arrow), `drawBadgeDot(c, r = 3.3)`
  (`badge-dot`: a red dot with a white rim).
- Drag marks (centred on a cell of side s): `drawMatchGlow(c, s, k)`, `drawTargetOutline(c, w, h)`,
  `drawArmedRing(c, s, k)` (a soft paper ring with six beads; no ticks, no cross).

## shop.draw.ts (each centred in a 48 pt square unless it takes a radius)
- `drawMoonstone(c, r = 7.5, { glow = 1, glint = true })`, `MOONSTONE` (its colours): the second
  currency. An eight-sided cut stone seen from above in the palette's moon and silk blues, its
  facets lit from the top left, a crescent glint on its table, a cool glow (radius 1.33 r) and an
  ink edge of 0.15 r. Its outline has corners and it is pale blue-white; the coin is a gold circle
  (art.test.ts holds the two apart). fx `moonstone` draws r = 6.4, the icon r = 9.
- The packs, clearly growing: `drawStonesHandful` (three loose stones), `drawStonesBowl` (a lacquer
  bowl with a brass rim), `drawStonesJar` (a glass jar under a brass lid), `drawStonesLantern` (a
  glass lantern in a brass frame, glowing), `drawStonesCart` (a hand cart heaped high),
  `drawStonesWagon` (a covered market wagon on two spoked wheels, the hind one larger: eleven
  stones heaped from rail to rail, wider than the cart's nine, up to the lit lantern that hangs
  under the tilt; the tilt, moon-white cloth striped in blue silk, stands rolled open behind the
  heap, its inside plain and in shade: no fringe or other trim there, which the heap would cut to
  two specks beside the lantern, and that is a face (art.test.ts: nothing under the tilt is gold
  but the lantern); a blue silk panel with a brass moon on its side. Made for 80 to 100 pt; it
  stays inside its box at every size).
- The Moon Pack: `drawMoonPack(c, step 0..3, { small? })`, `MOON_PACK_STEPS` (4, as the rules name
  them: 0 nearly empty, a couple of stones on the floor; 1 some, a row and a little more, well
  under the middle; 2 for sale, about two thirds; 3 full to the top of the glass). Goods on a
  shelf: a small display case of violet-night lacquer standing on its base, a glass front in a
  bright gold frame through which the Moonstones in it are seen, and a paper price tag at EVERY
  step (cream, on a string tied round the end of the case's top; blank but for a tiny dash on a
  card: never a letter or a digit). What is in it is the Shop's until it is bought, so the case
  has no slot, no lock, no clasp, no keyhole and no lid: its top is a flat, plain slab like its
  base (on a card one thin light runs along its whole upper edge; a bar's form has none; nothing
  short lies on it, light or dark, for that is the shape of a slot), and full is a full case and
  nothing else: all four steps have the same outline to the pixel, only what is behind the glass
  changes, and nothing glows or sparkles at any of them (art.test.ts pins each of these). Its
  colour is none of the kit's meanings: not jade, teal or green (free things), not ember (the
  close button), not the pale paper of the gift bag; and it is the vessel of no pack
  (`art:stones-2` is indigo lacquer under brass, the others glass or wood) and no stall's till.
  `small` is its **bar form** (see icons.ts): thicker ink (2.2), the case filling the picture from
  edge to edge, a larger pane, a few large stones (two small ones; one row; two rows; the pane full),
  no fine fittings, and a larger tag over the case's upper right corner (cream on the dark
  lacquer), so the steps and the tag are read at the 13 pt it is drawn at in the small bar
  (art.test.ts holds them apart from 13 to 26 pt on a 2x and a 3x phone). A step outside 0..3
  draws the nearest picture, one that is no number step 0. It is darker than the gold square it
  sits on in the top bar while it is for sale (market-round2.md 5.1), and than the plum one the
  plus keeps: it reads on both. On a dark ground without a square its sides are quiet and the
  gold frame, the stones and the tag carry it: its card may wear any face of the Shop, and it is
  strongest on the gold, the rose and the teal one.
- Coin pouches in the purse's blue cloth: `drawPouchSmall` (tied, one coin beside it),
  `drawPouchFull` (open on a heap of coins), `drawPouchHeap` (overflowing, a stack and loose coins).
- `drawWelcomePack` (a rice-paper parcel tied with an amber cord and bow, a lit lantern behind it,
  Moonstones at its foot, a Lucky Spark over it), `drawSeal` (a seal stamp by its wooden handle and
  the gold seal it leaves, with red ribbon tails: the kit's red as a small accent), `drawBundle` (a
  blue silk awning over the crescent moon of Late Hours, the night disc of Quiet Evening and the
  gold seal, on one cord), `drawDailyGift` (a small wrapped box under a paper calendar leaf with a
  lantern on it), `drawVideoMark` (a lit paper screen on wooden rails with a play triangle),
  `drawCog` (eight teeth, paper-pale).
What a pack is called comes from game.json and strings.ts; this file holds shapes only.

## card.draw.ts (the two cards centred in a 48 pt square; the mark takes a radius, the lock a side)
- `drawLoyaltyCard(c, { small? })`: the Loyalty Card: a paper card (38 x 28.5 pt, rounded corners,
  7 degrees askew, a shadow under it), a tiny lantern printed in its corner beside the lines of its
  name, and two rows of four round marks: five made (seals in the kit's red), three still empty rings.
  `small` (the bar form): thicker ink (2.3), one line for the name and two rows of three larger
  marks (four made, two empty): "a card with marks" at 18 pt.
- `drawMoonCard(c, { small? })`: the Moon Card: the same card in deep night blue running to plum, a
  crescent moon and one Moonstone, a few stars, a fine gold edge inside its ink outline. `small`:
  thicker ink and gold, no stars, one glint.
- `drawMark(c, r = 8)`: one mark as it flies from a paid ticket to the card: a round red seal as a
  hand presses it (12 degrees askew, an uneven edge with two nicks, the ink thicker along one side)
  with a lantern (body, caps, cord and tassel) cut out of it in the paper's colour. No ink outline
  and no white rim: it is an impression, never the badge dot or the waiting pip. Made for 14 to 20 pt.
- `drawLock(c, s = 24)`: a small padlock for a reward side that is locked: a brass body with its
  keyhole under a steel shackle, in a firm ink edge. Made for 12 to 16 pt.
What a card is called comes from game.json and strings.ts; this file holds shapes only.

## spokes.draw.ts
- Ladder Book: `drawBambooPole(c, h, w, node)` (from (0,0) down), `drawRung(c, w, 'found' | 'next' | 'unknown', {r, best})`
  (centred; the good or its silhouette goes in the window of radius r, drawn by the spoke),
  `drawLadder(c, w, h, states[])` (top-left; tier 1 at the bottom), `ladderRungY(h, i)`.
- Lantern Gate: `GATE_HOOKS` (20), `archHooks(w, h)` (hook points, top-left coordinates),
  `drawLanternArch(c, w, h)`, `drawGateLantern(c, lit, r)` (hangs below its hook point).
- Season scroll: `drawScroll(c, w, h)` (top-left), `drawSeasonBoard(c, 'rectangle' | 'moongate' | 'hearth', cell)`.
- `SEASON_PIECES`, `drawSeasonPiece(c, season 0..3, s = 48)` (blossom pot, firefly jar, a diamond
  paper kite with a moon, a lantern hung from a snowy branch; centred), `PARTICLES`, `drawParticle(c, 'petal' | 'firefly' | 'moon' | 'ember', k)` (about 6 to 10 pt).

## loading.draw.ts
`LOADING_LANTERNS` (7), `drawLoadingBackdrop(c, w, h, name)` (the static part: street, wire, name),
`loadingLanterns(w, h)` (each lantern's centre and radius), `drawLoadingScreen(c, w, h, progress 0..1, name)`
(one moment, for the sheets), `drawPaperName(c, text, x, y, size, maxW)` (paper-cut letters, centred on x).

## atlas.ts (baked once per app; never freed)
| Atlas | Grid | Size at spec density | Sprites (ids) |
|---|---|---|---|
| `items` | 8 wide, 9 rows of 48 pt (+2 px border) | 1,184 x 1,332 px at 3 | `good-<chain>-<1..8>` (48, with pip), `gear-<chain>` (6), `cell`, `shutter`, `shutter-next`, `block-gate-top`, `block-gate-bottom`, `block-brazier`, `basket`, `spark`, `giftbag-3`, `giftbag-4`, `cell-alt` (65) |
| `animals` | 7 x 7 of 53.3 pt (+2 px) | 1,708 x 1,708 px at 4.5 | `customer-<species>-<0..2>` (18), `minder-<chain>` (6), `dragon`, then `customer-<species>-<0..2>-happy` (18), `dragon-happy` (44; the first 25 keep the first version's order) |
| `stalls` | 6 x 7 of 60 x 40 pt (+2 px) | 1,752 x 1,372 px at 4.8 | `stall-<chain>-<0..2>`, `stall-<chain>-<0..2>-silk`, `stall-<chain>-closed` (42) |
| `stallsTall` | 6 x 7 of 60 x 66 pt (+2 px) | 1,320 x 1,694 px at 3.6 | the SAME 42 ids as `stalls`, the tall fronts |
| `fx` | shelf-packed (+2 px) | 1,964 x 701 px at 3 | `coin`, `lantern-fly`, `fold-0..5`, `firefly`, `firefly-0..2`, `trail`, `pip-1..8`, `particle-<kind>`, `waiting`, `till-0..4`, `match`, `armed`, `target` (48 pt), `festival-lit`, `festival-unlit`, `wire-lit`, `wire-unlit` (r = 12), `stamp` (no word), `fx-puff`, `fx-flash`, `fx-burst`, `fx-rise`, `new-tag`, `minder-head-<chain>` (20 pt), `minder-bust-<chain>` (30 pt), `stall-counter-<chain>` (60 x 18 pt), `fx-ring` (52 pt), `fx-star` (16), `fx-dot` (8), `fx-bit` (10), `fx-glint` (12), `fx-heart` (14), `coin-big` (20), `moonstone` (18), `badge-up` (18), `badge-dot` (10), `stamp-gold` (44) (73) |

`AtlasKind` and `ATLAS_KINDS` are still the four a play canvas draws from (`items`, `animals`,
`stalls`, `fx`); `BakeKind` = `AtlasKind | 'stallsTall'` and `BAKE_KINDS` add the tall fronts, which
a screen bakes IN PLACE OF `stalls` when its street has room (never both: 9 MB each). Every
function below takes a `BakeKind`. The animals are baked at 4.5 px a point so a bust drawn at up to
1.5 times its box is sharp on a 3x phone: pass `PixelRatio.get() * 1.5` as the density (a 2x phone
then bakes 1,148 px at 3 instead of 1,708 at 4.5).

Every sprite's rect holds its glow and a transparent 2 px border; the test "no sprite is clipped"
fails if any rect edge has alpha above 8 (the busts' bottom edge excepted), so nothing is cut flat
and linear sampling never bleeds a neighbour in. Anchor = the rect's centre = the design origin.

- `mergeAtlas(kind, density?)`: **what every consumer calls.** Baked on first call per (kind,
  density), cached in a module Map for the app's life, never evicted or freed: the play canvas,
  loading screen, spokes and firefly share one copy, and a remount bakes nothing. Call it in a
  `useMemo` or at module scope, never per frame. A bake costs about 0.3 to 1 s of JS thread per
  atlas (Node, CanvasKit: items 0.85 s, stalls 0.97 s), so warm them behind the loading screen.
- `bakeAtlas(kind, density?)` → `{kind, image, density, sprites: {rect, ax, ay}, width, height}`:
  bakes anew on every call (sheets and tests only); the surface is disposed after the snapshot.
- `ATLAS_KINDS`, `SPEC_DENSITY`, `atlasSize(kind, density?)` (density capped at the spec's, lowered
  by 0.25 until it fits 2,048), `spriteIds(kind)`, `ITEM_PROPS`.
- Id helpers, all **worklets** (the drag layer may call them on the UI thread): `goodSprite(c, k)`,
  `gearSprite(c)`, `customerSprite(species, coat, happy = false)`, `dragonSprite(happy = false)`,
  `minderSprite(c)`, `minderHeadSprite(c)`, `minderBustSprite(c)`, `stallCounterSprite(c)`,
  `stallSprite(c, awning, silk?, closed?)` (the same ids in `stalls` and `stallsTall`);
  `spriteXform(sprite, density, x, y, angle, size)`
  (worklet: [scos, ssin, tx, ty] for RSXform; `size` = drawn points / design points, e.g. cell / 48).
- Sampling: draw `<Atlas>` with linear sampling (its default). For the stall fronts pass
  `PixelRatio.get()` as density so a 52 to 60 pt front draws near 1:1 (at 4.8 px/pt on a 3x phone
  it would be a 0.54 to 0.63 downscale with no mipmaps, and thin ink lines would shimmer).

## Per frame (how each animated piece animates; never call a draw function per frame)
The draw functions allocate a Paint and a Path per shape: they are for RECORDING (a picture once,
an atlas once). Per frame only transforms, opacities and atlas sprites change.

| Piece | How it animates |
|---|---|
| Goods, gear, busts, stall fronts, shutters, blocks | atlas sprites; position and scale in the RSXform |
| A tall front's minder, counter, till and badges | fx sprites at `STALL_KITS.tall` (front, `minder-bust`, `stall-counter`, `till-<n>`, then `waiting`, `badge-up` and the "+n" badge), each scaled by front width / 60 |
| A paid ticket's customer | swap `customer-<species>-<coat>` for its `-happy` twin (the dragon: `dragon-happy`); the hop is the RSXform |
| Shockwave, stars, dots, confetti, glints | fx sprites `fx-ring`, `fx-star`, `fx-dot`, `fx-bit`, `fx-glint`: white, tinted through the Atlas `colors` (modulate), scaled and faded |
| Hearts, big coins, Moonstones | fx sprites `fx-heart`, `coin-big`, `moonstone`; position, spin and opacity |
| The gold FILLED stamp (Master's Seal) | `filledStampPicture(word, r, true)`, as the red one |
| Match glow, armed ring, target outline | fx sprites `match`, `armed`, `target`; the pulse is the sprite's opacity (Atlas `colors`) or a Group opacity |
| Merge puff, Lucky flash, tier-8 burst, drop rise | fx sprites `fx-*`, scaled and faded |
| FILLED stamp | `filledStampPicture(word)`, recorded once per word; Group scale 1.6 → 1 and opacity |
| Ticket fold, flying lantern | fx sprites `fold-0..5` (one frame every 60 to 80 ms), then `lantern-fly` moved along its path |
| Firefly | fx sprites `firefly-0..2` flipped for the wing beat; the glow pulse is opacity |
| Trail, particles, coins | fx sprites; position and opacity |
| Till fill | fx sprite `till-<level>`, swapped when the level changes |
| Loading screen | `drawLoadingBackdrop` recorded once; `wire-lit` / `wire-unlit` at `loadingLanterns` (scale r / 12); the flicker is the lit sprite's opacity |
| Street, gear rail, banner, tickets | pictures re-recorded on a STATE change (a lantern lit, a ticket drawn), never per frame |

## icons.ts and MergeIcon.tsx
`mergeIcons()` (name → `(c, size) => void`, centred), `mergeIconNames()`, `hasMergeIcon(name)`,
`moonPackIcon(step)` (→ `art:moonpack-<0..3>` for the rules' step, `moonPackView().step`; a step
outside 0..3 names the nearest picture), `moonPackBarSize(square)` (→ the size in points the Moon
Pack's picture is drawn at in the top bar's square of that side: 13 for the 18 pt square, 17 for
the 22 pt one), `BAR_FORM_UNDER`.
`<MergeIcon icon size fallback? />`, `mergeIconUri(name, size)`: cached PNG images, no canvas per row.
`warmMergeIcons(names, size)`: draws a sheet's icons before it opens (about 7 ms each the first time).
- **A customer is never a bare species name**: `customerIcon(species, coat)` → `beast:<species>-<coat>`
  (a ticket's customer). A minder: `minderIcon(chain)` → `beast:minder-<chain>`, or
  `beast:oldbrindle|pim|nettle|juniper|tansy|marlo`. Bare `beast:<species>` exists only for
  game.json's minder portraits (badger, owl, hedgehog, otter, hare and bat draw that MINDER;
  `beast:raccoon`, an old game.json's Tansy, draws the hare; `beast:fox` draws the coat-0 fox). `beast:dragon`, `beast:firefly`.
- `art:good-<chain>-<1..8>`, `art:gear-<chain>`, `art:stall-<chain>`, `art:coin`, `art:purse`,
  `art:basket`, `art:spark`, `art:giftbag-3|4`, `art:lantern-lit|unlit|moon`, `art:ticket`,
  `art:shutter`, `art:season-<0..3>`, `art:undo`, `art:new`, `art:stamp`, `art:book`, `art:gate`, `art:scroll`, `art:shop`,
  `art:awnings`, `art:late-hours`, `art:quiet-evening`.
- The shop and the bars (good from 18 to 96 pt): `art:moonstone` (the second currency), `art:stones-1`
  … `art:stones-6` (a handful, a bowl, a jar, a lantern-shaped vessel, a cart and a covered wagon of
  Moonstones; the wagon is made for 80 to 100 pt), `art:pouch-1` … `art:pouch-3` (a small, a full,
  an overflowing pouch of coins), `art:welcome` (the Opening Night Pack), `art:seal` (the Master's
  Seal), `art:bundle` (the Night Owl Bundle), `art:daily` (the daily gift), `art:video` (a rewarded
  video), `art:cog` (settings), `art:coin-big`, `art:badge-up`, `art:badge-dot`, `art:heart`,
  `art:stamp-gold` (the gold stamp on a slip of paper).
- The second round (market-round2.md): `art:moonpack-0` … `art:moonpack-3` (the Moon Pack at its
  four steps: nearly empty, some, for sale, full; 13 pt and 17 pt in the top bar's two squares,
  46 pt on its row in the Shop, 90 to 110 pt on its card), `art:loyalty` (the Loyalty Card; 18 to 22 pt in
  its chip, 40 to 60 pt on its screen), `art:mooncard` (the Moon Card; 24 to 60 pt), `art:mark`
  (one mark of the card; 14 to 20 pt), `art:lock` (a locked reward side; 12 to 16 pt). None of
  them is an atlas sprite: they are icons only.
- **Bar forms.** The Moon Pack and the two cards are drawn in their bar form (thicker ink, fewer
  details: `{ small: true }`) when the size asked for is under `BAR_FORM_UNDER` (32) points, and in
  full from there on: the same name serves the top bar and a 100 pt card. An icon drawn at 31 pt
  and one at 32 pt are therefore two pictures; ask for the size that is shown, never scale an
  image across that line.
- The new icons stay inside their square at every size they are shown at (art.test.ts: no edge
  pixel over alpha 8), glows included, so nothing is cut flat by the image.
- **The Moon Pack in the top bar's square: 13 pt in the 18 pt square, 17 pt in the 22 pt one**
  (`moonPackBarSize(square)`, 5 pt under the square's side; market-round2.md 5.1), centred on the
  square's face. The square at the Moonstones' right end is 18 pt on the 40 pt bar and 22 pt on
  the 46 pt one (hud/TopBar.tsx), and its face, inside the ink edge and above the lip, is
  15 x 13.5 pt and 19 x 17.5 pt. In the bar form the case reaches to within 2 pt in 48 of the
  picture's edge on every side, so at these two sizes it is 11.9 and 15.6 pt wide and tall and the gold
  that says "for sale" shows on all four sides of it: 1.5 pt and more at each side, 0.6 to 1.2 pt
  above and below, a quarter of the face in all (art.test.ts holds this on a 2x and a 3x phone).
  **The bar form is never drawn at the square's own size:** there the case is wider and taller
  than the face, and the gold shows only as the lip under it. A view centred in the square
  (inside its borders) is centred on the face. `round2-places.png` shows the pill as it is
  ruled, the two squares four times larger, and, apart, what is never done.

## measure.ts, gallery.draw.ts, mock.draw.ts
`isRed`, `redShare(rgba)`, `lumaOf`, `greyDistance` (mean and share of pixels changed > 24 levels),
`GREY_MIN_CHANGED` (0.08); `sectionPicture`, `drawGoodsBoard(c, cell, {greyscale, pip})`,
`gallerySections()` (with the sections "Tall stall fronts", "Moments and badges", "Shop" and "Moon
Pack and Loyalty Card": the Moon Pack's four steps, the two cards, a mark, the lock, and the bar
forms at the bars' sizes),
`drawTallStallDressed(c, chain, {awning, silk, closed, till, shelf, waiting, up, minder})` (a tall
front with everything the play canvas lays on it, in its order), `drawTallStreetPreview(c, w = 390, h = 236)`
(the tall street from the kit alone: the sheet `real-street.png`); `drawMainMock(c, w, h, insets)`
(it draws the board as a checker, and tall fronts as soon as `mergeLayout` gives the fronts room).

# Asset Showroom

A 3D showroom where you apply Poliigon textures and change the daylight. There are four rooms. See [docs/PRD.md](docs/PRD.md).

| Room | Key | Surfaces |
| --- | --- | --- |
| Living room | `living` | Floor, Walls, Feature wall, Slat wall, Upholstery, Accents, Rugs, Woodwork |
| Bedroom | `bedroom` | Floor, Walls, Feature wall, Bedding, Accents, Rugs, Woodwork |
| Bathroom | `bathroom` | Floor, Walls, Shower wall, Vanity, Countertop, Towels |
| Garden | `garden` | Ground, Path, Deck, Fence, Rocks, Cushions |

The rooms, their surfaces and their models are listed in `src/rooms.json`. Open one with `#v=2&room=<key>`.

## Commands

Needs Node 20.19 or newer.

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

`npm run dev` starts the dev server at http://localhost:5173. `npm run build` checks types and writes the site to `dist/`.

## Textures

Needs [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) 4.4 or newer. `toktx` must be on your PATH, or `TOKTX` must hold its full path. `npm run textures` and `npm run models` both need it. On Windows it installs to `C:\Program Files\KTX-Software\bin`, which is not added to PATH.

1. Put the raw 2K Poliigon download in `assets-src/<set>/<slug>/`. `<set>` is `free` or `premium`.
2. Add the texture to `src/textures/<set>.json`.
3. Build one texture, or the whole set:

```bash
npm run textures -- free walnut-planks
```

```bash
npm run textures -- free
```

The built files go to `textures-built/<set>/<slug>/`. Commit them with the manifest. A full set build also checks that every surface in every room has a texture it accepts and a valid default.

`npm run textures -- free` fails today with `garden/ground`. The free set has no ground texture yet. It waits for Ahmad's free grass and snow textures. Building one texture, as in the first command above, still works.

`VITE_ASSET_SET` picks the set for `npm run dev` and `npm run build`. It is `free` if not set. Only the built files of textures in that set's manifest are copied into `dist/textures/`. The build fails if one of them has no built files, or if `dist/textures/` holds anything else.

## Models

Decor models are CC0 glTF files from [Poly Haven](https://polyhaven.com/models). The ids a room uses are listed in `src/rooms.json`. The script needs KTX-Software (see Textures), because it turns the model textures into KTX2.

```
assets-src/models/<id>/<id>_1k.gltf   the raw 1K glTF download, with its .bin and textures/ folder. Gitignored.
models-built/<id>.glb                 the built model. Commit it.
```

Build one model, or every model listed in `src/rooms.json`:

```bash
npm run models -- potted_plant_04
```

```bash
npm run models
```

The script compresses the mesh with meshopt and the textures with KTX2, at 512 px. It takes a minute or two per model.

In dev, `/models/` is served from `models-built/`. `npm run build` copies the models listed in `src/rooms.json` to `dist/models/` and fails if one has no built file. A model that fails to load in the browser is skipped, and a toast says so.

## Uploads

Upload a `.zip` with the toolbar's Upload button, or drop it on the page. One upload runs at a time. See PRD section 16.

| The zip has | It becomes |
| --- | --- |
| A `.glb`, `.gltf` or `.fbx` file | A model you can place in any room, up to 10 per room |
| A `.blend`, `.max`, `.c4d` or `.ma` file and no model | Nothing. It says "Export it as .glb or .fbx first." |
| An image with `basecolor`, `albedo`, `diffuse` or `col` in its name | A texture for any surface |
| An `.exr` or `.hdr` file | A sky for the Garden |

Each upload is processed once in the browser. Only the result is kept, never the zip: textures as a 2K colour map, a 1K normal map and a 2K packed AO, roughness and metalness map; models as one `.glb` with 1K maps; skies as a 2048 × 1024 `.exr`. They are kept in this browser's IndexedDB (database `asset-showroom`), so they are not sent anywhere and a shared link shows the defaults in other browsers. Safari can clear them after 7 days without a visit.

Limits: the zip up to 250 MB, the unpacked files up to 1 GB, models up to 500,000 triangles, HDRIs up to 8192 × 4096.

The upload code loads on the first upload, so it adds nothing to the first load. `npm test` checks this (the build test "upload code is not in the start-up JavaScript").

## Furniture, looks and cinematic camera

See PRD section 17.

### Furniture

Every built piece of furniture can be moved, turned, removed and added again. The room shell stays fixed: the plinth, floor, walls and windows, and in the Garden the lawn, path, deck, step, fence and house wall. So do the Bathroom's wall-mounted shower, mirror, wall lamp, towel rail and towels.

- Drag a piece to move it over the floor, the lawn, the deck, the deck step or the path. Over a wall, the sky or another piece, it stays at its last good spot. Things that stand on a piece move with it, such as the plant on the coffee table.
- Click a piece to select it. The bar next to it turns it 15° left or right, or removes it. The slot panel lists the pieces, so Tab and Enter select one too.
- The Furniture tab in the tray adds a copy of one of the room's piece types. Its "Put furniture back" button puts every piece back where it was built, takes out the added copies and puts back the removed pieces, in one undo step.
- An uploaded model that stands on a piece drops to the floor when that piece moves or is removed.
- Each move, turn, removal and added copy is one undo step, and is in the share link (keys `f`, `fr` and `fa`).

Limits per room: 10 added pieces, and 4 lit lamps (`LAMP_POOL` in `src/daylight.ts`). Uploaded models keep their own limit of 10.

| Key | Does |
| --- | --- |
| Arrow keys | Move the selected piece or model 10 cm |
| `Q` `E` | Turn the selected piece or model 15° |
| `Delete` or `Backspace` | Remove the selected piece or model |
| `Esc` | Clear the selection |
| `C` | Start the cinematic camera |

These keys do nothing while you type in a field. The arrows, `Q`, `E`, `Delete` and `C` also do nothing while the time slider has focus.

### Looks and the mood meter

Each room has three looks: Cozy at 18:30, Bright at 12:00 and Moody at 21:00. A look sets the textures it lists and the time, in one undo step. It never changes furniture, uploaded models or snow. In the Garden it puts the drawn sky back if an HDRI was on.

The looks are written per set and per room under `recipes` in `src/textures/<set>.json`. A full set build (`npm run textures -- free`) checks that every look names a surface the room has, a texture in the set, and a texture that surface accepts.

The mood meter under the toolbar shows how cozy, bright and moody the room reads, as three percentages that add up to 100. It works this out from the textures on screen (weighted by their area), the time of day and the lamps. It is a rule of thumb. Each texture's `mood` values (lightness, warmth, softness) are in the same manifest. `npm run textures` works them out from the raw maps, `scripts/make-fixtures.mjs` does the same for the fixture set, and an uploaded texture gets them when it is processed. The constants are in `src/mood.ts`. PRD 17.6 has the reading of each look.

### Cinematic camera

Press the camera button in the toolbar, or `C`. The camera cuts between 5 views of the room, about 8 seconds each, and the time runs from 06:00 to 22:00 over about 60 seconds (under an HDRI, the sky turns instead). Any click, drag, touch or key stops it and puts back your view, time and sky. It writes nothing to the link or to undo, and Copy link and Save picture are off while it runs. With reduced motion, it cuts without moving and the time stays. Each room's views are set in `src/rooms/<room>.ts`.

The furniture editing code, the Furniture tab and the cinematic camera load on first use, so they add nothing to the start-up JavaScript. `npm test` checks this.

## First load

The first load of a room is the sum of these files. The loader waits for the room you open and not for the other rooms. The other rooms load in the background afterwards.

- `dist/assets` and `dist/basis`
- The default textures of the room, each one counted once (`color.ktx2`, `normal.ktx2` and `orm.ktx2`)
- All thumbnails
- The room's `.glb` files

Measured on the free set, in bytes, from the files in `dist/`, `textures-built/free/` and `models-built/` (not compressed). The limit is 15 MB.

| Room | Assets and basis | Textures | Thumbnails | Models | First load |
| --- | --- | --- | --- | --- | --- |
| Living room | 2,018,474 | 5,575,049 | 34,142 | 629,320 | 8,256,985 (8.3 MB) |
| Bedroom | 2,018,474 | 5,575,049 | 34,142 | 0 | 7,627,665 (7.6 MB) |
| Bathroom | 2,018,474 | 6,407,838 | 34,142 | 377,172 | 8,837,626 (8.8 MB) |
| Garden | 2,018,474 | 4,141,149 | 34,142 | 3,095,532 | 9,289,297 (9.3 MB) |

Measured on 20 Dec 2026 (v4), with 8 textures in the free set. Since v3, the assets grew by 325,970 bytes, the 3 new textures added 16,572 bytes of thumbnails, and the Garden's rock models are 970,644 bytes smaller.

The Garden has no ground default in the free set yet. One 2.2 MB ground texture would make it 11,489,297 bytes (11.5 MB).

In a real browser in v3 (18 Nov 2026), the Bathroom link downloaded 7,665,661 bytes, against 8,495,084 in v3's sum. The 7 models of the other rooms, which load after the room is done, are not counted. The difference comes from the preview server sending the JavaScript, CSS and transcoder compressed, and the page loading 1 of the 7 font files. Real figures depend on the host's compression. This has not been measured again for v4.

## Tests

The Playwright tests run the app with the `fixture` set: 10 plain-colour textures in `textures-built/fixture/`, made by `scripts/make-fixtures.mjs`. They also check the texture script and the set check.

```bash
npm test
```

The tests run on 2 workers and take about 12 minutes or more. Headless Chromium draws WebGL in software, so a busy machine can make a test time out. Run a test that timed out on its own again before you look for a bug. The tests start their own Vite server on port 5174, so keep that port free.

`tests/uploads.spec.ts` uploads small zips from `tests/fixtures/uploads/`, made by `scripts/make-upload-fixtures.mjs`. The Poliigon example zips are never committed.

`tests/units.spec.ts` tests plain modules such as `src/history.ts` and `src/state.ts`. It loads them in the browser through the Vite dev server, so it needs no extra setup.

They need Chromium build 1228. If it isn't installed, run `npx playwright install chromium`. Each room has a picture, compared against `tests/showroom.spec.ts-snapshots/<room>-fixture-win32.png` for `living`, `bedroom`, `bathroom` and `garden`. The four pictures only exist for Windows. To make new ones after an intended change, run `npx playwright test --update-snapshots`.

`public/basis/` holds the KTX2 transcoder from `node_modules/three/examples/jsm/libs/basis/`. Copy it again when you update three.js.

## Credits

The decor models are CC0 (public domain) from [Poly Haven](https://polyhaven.com/). Thank you to the Poly Haven artists. The ids are in `src/rooms.json`: `potted_plant_04`, `ornate_mirror_01`, `rock_07`, `rock_09`, `shrub_02`, `shrub_03`, `planter_box_01` and `outdoor_table_chair_set_01`. Textures are from [Poliigon](https://www.poliigon.com/).

## Cloudflare Pages

- Build command: `npm run build`
- Build output directory: `dist`
- Environment variable: `VITE_ASSET_SET` = `free` or `premium`

Turn on Cloudflare Web Analytics in the Cloudflare dashboard. No code change is needed.

## Search engines

The site is public but unlisted. It is blocked in three ways: a `noindex` meta tag in `index.html`, an `X-Robots-Tag: noindex` header in `public/_headers`, and `public/robots.txt`.

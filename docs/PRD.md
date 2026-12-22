# Asset Showroom PRD

As of 9 Oct 2026, v2 section added 17 Nov 2026, v3 section added 18 Nov 2026, v4 section added 25 Nov 2026 · Ahmad Fauzi · Status: v4 built on 20 Dec 2026. Its browser tests, first-visit timing, frame rate and device checks are still open (17.9, 17.13)

Reference: *Set the Mood (sael.net/interior) Replication Knowledge Base*, 7 Oct 2026. "The reference" below means that site.

## 1. Summary

Asset Showroom is a single-page 3D room where you apply Poliigon textures to surfaces and see them under changing daylight. Poliigon sales reps use it in live demos and send prospects a link to the room they built.

It follows the mechanics of the reference (materials on surface slots, daylight, share link in the URL), with three changes:

- Textures are real Poliigon PBR assets, not code-generated ones.
- The look and copy are our own, neutral, with no Poliigon branding.
- It ships in versions. v1 is textures, light and sharing. Furniture editing, presets, the mood meter and the cinematic camera come later.

## 2. Users and use cases

| User | Use case |
| --- | --- |
| Sales rep | Opens the showroom on a laptop during a call or meeting and changes surfaces and light while talking |
| Sales rep | Copies the link after the demo and sends it to the prospect |
| Prospect | Opens the link, sees the same room, tries other textures, follows "View asset" to poliigon.com |

## 3. Goals and non-goals

**Goals**

- A rep can show how a Poliigon texture looks on a real surface, in different light, within seconds of opening the page.
- A prospect can reopen the exact room from a link, with no login.
- Switching between a free and a premium texture set is one setting and a redeploy.

**Non-goals (all versions unless changed)**

- Accounts, login, backend or database
- Texture downloads from the showroom
- Poliigon API or live catalogue search
- CMS
- Poliigon 3D models or HDRIs bundled with the app (v3 lets people upload their own; see 5)
- Poliigon branding in the UI

CC0 decor models from Poly Haven are allowed from v2 (decision 25).

## 4. Decisions

Settled in the grilling session on 9 Oct 2026.

| # | Topic | Decision |
| --- | --- | --- |
| 1 | Purpose | Internal sales and demo tool |
| 2 | Poliigon assets | Textures only |
| 3 | Catalogue | 20 curated textures per set, bundled with the app |
| 4 | Scene | One cut-away flat (living room, dining corner, bedroom, study), improved each version |
| 5 | Usage | Live demos by reps, plus share links to prospects |
| 6 | Texture split | Wood 5, Stone and tiles 5, Fabric and leather 6, Wall finishes 4 |
| 7 | Asset picks | Ahmad or the content team fills in the asset IDs |
| 8 | Stack | Vite, TypeScript, plain three.js r183 |
| 9 | Branding | Neutral, no Poliigon branding |
| 10 | Versions | v1 textures and light, v2 furniture and presets, v3 mood meter and cinematic camera |
| 11 | Texture card | Name, category, real-world size, "View asset" link to poliigon.com |
| 12 | Texture quality | 2K colour and packed AO/roughness/metalness, 1K normal (changed 13 Nov 2026 to fit the 15 MB budget); KTX2; 256 px thumbnails |
| 13 | Asset sets | Free and premium sets, switched at build time |
| 14 | Raw downloads | Local folder synced from a shared drive, gitignored; built locally |
| 15 | Hosting | Public but unlisted (noindex) on a static host such as Cloudflare Pages |
| 16 | Repo | Stays public |
| 17 | Analytics | Cookieless page views only |
| 18 | Devices | Desktop-first; phones get a reduced layout |
| 19 | Name | "Asset Showroom" is a working title |
| 20 | Builders | Ahmad with Claude Code; milestones without dates |

Added on 17 Nov 2026. These change decisions 4 and 10 for v2 onwards. Section 15 has the detail.

| # | Topic | Decision |
| --- | --- | --- |
| 21 | Scene | Four separate rooms, shown one at a time, each a cut-away on its own plinth: Living room, Bedroom, Bathroom, Garden |
| 22 | Versions | v2 rooms and visual pass; v3 uploads (textures, models, HDRI); v4 furniture editing, room recipes, mood meter, cinematic camera |
| 23 | Garden | Ground category (grass, snow, soil, gravel), sky drawn by code, path lights and stars at night, snow switch with falling flakes |
| 24 | Old links | `v=1` links keep working and open in the Living room |
| 25 | Furniture | Code-built pieces for surfaces you retexture; Poly Haven CC0 models for decor (plants, rocks, shrubs, mirror, bench) |
| 26 | Look | The HUD's colours, fonts, panels and motion may change freely, as long as they stay neutral with no Poliigon branding |
| 27 | Model tooling | `@gltf-transform/cli` as a dev dependency to shrink and compress models at build time |

Added on 18 Nov 2026 for v3. Section 16 has the detail.

| # | Topic | Decision |
| --- | --- | --- |
| 28 | Uploads | Anyone can upload a .zip with a texture, a model or an HDRI. The app works out which it is. One zip at a time |
| 29 | Storage | Uploads are shrunk once and kept in the browser (IndexedDB). The original zip is not kept. Nothing leaves the browser |
| 30 | Uploaded textures | Fit every surface, ignoring the accept lists. Size starts at 100 × 100 cm and can be changed |
| 31 | Uploaded models | Placed on any upward-facing surface, moved by dragging, turned in 15° steps. Up to 10 per room. No resizing |
| 32 | HDRI | Garden only. It replaces the drawn sky and its light, and the clock is greyed out while it shows |
| 33 | Share link | Holds upload ids. The same browser restores them. Other browsers show the defaults and a toast |

Added on 25 Nov 2026 for v4. Section 17 has the detail.

| # | Topic | Decision |
| --- | --- | --- |
| 34 | Furniture editing | Every built piece moves, turns in 15° steps and can be removed, except the room shell and the Bathroom's wall-mounted items. Pieces stand on fixed ground only |
| 35 | Adding furniture | A Furniture tab in the tray adds copies of the room's own pieces. Up to 10 added copies per room |
| 36 | Recipes | 3 built-in recipes per room (Cozy, Bright, Moody), written in each set's manifest. A recipe sets textures and time only. Users can't save their own |
| 37 | Mood meter | Cozy, Bright and Moody as percentages, with one sentence. Lightness, warmth and softness are worked out from each texture's maps, not typed into the manifest |
| 38 | Cinematic camera | A toolbar button and `C`. Off at load. Cuts between set shots and cycles the time. Never changes textures or furniture, and adds no undo steps |
| 39 | Share link | Stays `v=2`. New optional keys `f`, `fr` and `fa` hold moved, removed and added pieces |
| 40 | Start-up budget | Start-up JavaScript may grow by no more than 30 KB over v3 (916,121 bytes). Furniture editing and cinematic mode load on first use |
| 41 | v2 leftovers | v4 also trims the rock models' unused textures, times each room's first visit against 600 ms, and adds 3 more textures to the free set |

## 5. Scope by version

| Version | Contents |
| --- | --- |
| v1 | Textures on 9 slots (click and drag to apply), texture card, fixed furniture layout, daylight slider and 4 time presets, orbit, zoom, reset view, undo and redo, share link, save picture, help, free/premium build switch |
| v2 | Four rooms (Living room, Bedroom, Bathroom, Garden); better furniture; snow; new look for the HUD and scene |
| v3 | Uploads: textures, models (placed and moved by drag and drop) and HDRIs, saved in the browser |
| v4 | Move, turn, add and remove built-in furniture; 3 room recipes (texture and time combinations); mood meter with explanation sentence; cinematic camera |

Sections 6 to 14 specify v1. Section 15 specifies v2. Section 16 specifies v3. Section 17 specifies v4.

## 6. v1 functional requirements

### 6.1 Scene

- A cut-away flat on a plinth: living room, dining corner, bedroom, study.
- Furniture built from simple geometry (rounded boxes and similar), placed in a fixed layout. Pieces can't be moved in v1.
- No text or branding in the scene.
- Geometry UVs are in metres, so a texture's real-world size sets its repeat (`repeat = 100 / sizeCm`).

### 6.2 Surface slots

| Key | Name | Accepts | Covers |
| --- | --- | --- | --- |
| `floor` | Floor | Wood, Stone and tiles | All floors |
| `featureWall` | Feature wall | Stone and tiles, Wall finishes | Living room back wall |
| `walls` | Walls | Stone and tiles, Wall finishes | All other walls |
| `slatWall` | Slat wall | Wood | Slatted panel |
| `upholstery` | Upholstery | Fabric and leather | Sofa, armchair, chairs |
| `accents` | Accents | Fabric and leather | Cushions, pouf, throws |
| `bedding` | Bedding | Fabric and leather | Bed |
| `rugs` | Rugs | Fabric and leather | Rugs |
| `woodwork` | Woodwork | Wood, Stone and tiles | Tables, sideboard, dresser |

### 6.3 Applying textures

1. Select a slot, from the slot panel or by clicking its surface in the scene.
   - The surface gets an outline.
   - Tray tabs that the slot doesn't accept dim to 30% and can't be clicked.
   - The tray jumps to the first accepted tab.
   - A "for the <slot> ×" chip shows above the tray. × clears the selection.
2. Click a swatch in the tray. The surface, the slot thumbnail and the texture card update. The change goes into undo history.
3. Or drag a swatch onto a surface. The texture spreads out from the drop point over about 0.6 s.
4. Dropping onto a surface that doesn't accept that category does nothing.
5. Hovering a surface shows a tooltip: slot name · current texture, and a hint line ("click to change").
6. Each swatch in use has a small dot.

### 6.4 Texture card

Shows the texture on the selected slot:

- Name
- Category
- Real-world size (for example "200 × 200 cm")
- "View asset" link to its poliigon.com page, opening in a new tab

### 6.5 Daylight

- A clock and a slider from 06:00 to 22:00.
- Four presets: Morning (08:00), Midday (12:00), Golden hour (18:30), Night (21:00).
- Presets tween the sun over about 2 s. The slider and `[` `]` keys set the time without a tween; `[` `]` step one hour.
- The sun moves along an arc. Light colour warms near sunrise and sunset. After sunset, lamps turn on and windows go dark.
- Time changes from presets and the slider go into undo history.

### 6.6 Camera

- Drag to orbit, scroll to zoom (eased), `R` to reset.
- Orbit and zoom have limits so the camera can't go inside walls or below the plinth.

### 6.7 Undo and redo

- Covers texture changes and time changes.
- Buttons in the toolbar, plus Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z.
- Buttons are disabled when there is nothing to undo or redo.

### 6.8 Share link and state

- Room state lives in the URL hash and is updated with `history.replaceState` on every change.
- Format is versioned and readable, keyed by slot and texture slug, for example `#v=1&floor=walnut-planks&walls=white-plaster&t=18.5`.
- "Copy link" copies the URL and shows a toast.
- Opening a link restores the room.
- If a slug isn't in the current set (for example a premium link opened on the free build), that slot uses its default and a toast says some textures weren't available.
- Malformed values are ignored and fall back to defaults. The hash is never inserted into the page as HTML.
- No local storage of room state. Reloading without a hash gives the default room.

### 6.9 Save picture

- Saves the current view as a PNG at canvas size, without the HUD.
- File name: `asset-showroom-YYYY-MM-DD.png`.

### 6.10 Help, toasts and keys

- Help modal: what the showroom is, how to apply textures, daylight, camera, keys. Opens with `?` or the toolbar button.
- Toasts appear top-centre for state changes, and say how to undo where relevant ("Interface hidden. Press / to show it.").
- Keys:

| Key | Action |
| --- | --- |
| Ctrl/Cmd+Z | Undo |
| Shift+Ctrl/Cmd+Z | Redo |
| `R` | Reset view |
| `[` `]` | Sun back / forward one hour |
| `/` | Hide or show the interface |
| `?` | Help |
| Esc | Close modal, clear selection |

### 6.11 Loading

1. Show a loader while three.js, the KTX2 transcoder, the default room's textures and all 20 thumbnails load.
2. Render the room.
3. Preload the remaining textures in the background.
4. If a texture is applied before it has loaded, its swatch shows a progress ring and the texture appears when ready.
5. If WebGL2 is not available, show a plain message instead of the room.

## 7. Texture library

### 7.1 Planned split

The same split for both sets. Suggested types are a starting point. The free set can have fewer textures in a category if the free library is short, as long as every slot has at least one texture it accepts.

| Category | Count | Suggested types |
| --- | --- | --- |
| Wood (`wood`) | 5 | Light oak planks, white oak planks, walnut, dark stained oak, herringbone parquet |
| Stone and tiles (`stone`) | 5 | Polished concrete, terrazzo, travertine, white marble, ceramic tiles |
| Fabric and leather (`fabric`) | 6 | Linen, bouclé, wool, velvet, leather, felt |
| Wall finishes (`wall`) | 4 | White plaster, lime plaster, concrete wall, wallpaper |

Slugs and Poliigon URLs: to be filled in by Ahmad or the content team.

### 7.2 Manifest

One file per set: `src/textures/free.json` and `src/textures/premium.json`.

```json
{
  "set": "premium",
  "defaults": {
    "floor": "walnut-planks",
    "featureWall": "lime-plaster",
    "walls": "white-plaster",
    "slatWall": "walnut-planks",
    "upholstery": "linen",
    "accents": "wool",
    "bedding": "linen",
    "rugs": "felt",
    "woodwork": "white-oak-planks"
  },
  "textures": [
    {
      "slug": "walnut-planks",
      "name": "Walnut Planks",
      "category": "wood",
      "poliigonUrl": "https://www.poliigon.com/texture/...",
      "sizeCm": [200, 200]
    }
  ]
}
```

### 7.3 Asset pipeline

Folder layout:

```
assets-src/              gitignored, synced from the shared drive
  free/<slug>/           raw Poliigon download
  premium/<slug>/
textures-built/          committed
  free/<slug>/color.ktx2, normal.ktx2, orm.ktx2, thumb.webp
  premium/<slug>/...
src/textures/free.json, premium.json
scripts/build-textures   reads assets-src/<set>, writes textures-built/<set>
```

Steps:

1. Download each asset at 2K, metalness workflow, into `assets-src/<set>/<slug>/`.
2. Add its entry to the set's manifest.
3. Run the build script for that set. It:
   - converts the colour map to KTX2 (ETC1S, sRGB);
   - scales the normal map to half size and converts it to KTX2 (UASTC with RDO 1.0, linear), flipping green if the source is DirectX style;
   - packs AO (red), roughness (green) and metalness (blue) into one KTX2 map (ETC1S, linear), which matches how three.js reads these maps;
   - writes a 256 px WebP thumbnail from the colour map.
4. Commit the built files and the manifest.

The script fails with a clear message if a manifest slug has no folder, a required map is missing, or a slot has no texture it accepts.

Tooling: KTX-Software `toktx` (or `basisu`). Raw downloads never go into git.

### 7.4 Free and premium switch

- Build-time setting `VITE_ASSET_SET=free|premium`. Default is `free`, so a deploy without the setting can't publish premium files.
- Only the active set's built files are copied into `dist/textures/`.
- A post-build check fails the build if `dist/` contains files from the other set.

## 8. Technical design

| Area | Choice |
| --- | --- |
| Build | Vite, TypeScript, no UI framework |
| 3D | three.js 0.183.x |
| Post-processing | EffectComposer: GTAO, bloom, SMAA, OutputPass; ACES Filmic tone mapping |
| Lighting | Directional sun on an arc, hemisphere fill, point lights for lamps at night |
| Textures | KTX2Loader with the basis transcoder; colour maps in sRGB |
| State | URL hash (6.8), in-memory undo/redo stack |
| Hosting | Cloudflare Pages (or similar) from the GitHub repo |
| Indexing | `<meta name="robots" content="noindex">`, `X-Robots-Tag: noindex` header, `robots.txt` disallow all |
| Analytics | Cloudflare Web Analytics, page views only, no cookies |
| Fonts | One UI font and one mono font, self-hosted or from Google Fonts |

## 9. Look and layout

- Our own dark neutral HUD with one accent colour. Do not reuse the reference's colour values, fonts, wordmark or copy.
- Glass-style panels over the scene are fine as a pattern.

Desktop layout:

| Zone | Position | Contents |
| --- | --- | --- |
| Title | Top-left | "Asset Showroom" |
| Slot panel | Left | 9 slot thumbnails, then the texture card for the selected slot |
| Toolbar | Top-right | Undo, Redo, Save picture, Copy link, Help |
| Daylight | Right | Clock, 4 presets, slider |
| Tray | Bottom-centre | Tabs Wood, Stone and tiles, Fabric and leather, Wall finishes; swatch row |

Narrow screens (900 px and below): slot panel, texture card and daylight presets hide. The tray stays and scrolls sideways; the time slider moves into the tray. Orbit and zoom still work. Nothing overlaps the tray at 375 px (the reference has an overlap bug here).

Copy: plain, second person, short sentences, all our own words.

## 10. Non-functional requirements

**Performance targets** (check after the first build; change if they prove wrong)

- Usable within 5 s on office Wi-Fi
- First load under 15 MB, including three.js, the transcoder, default textures and thumbnails
- 60 fps on a recent MacBook; 30 fps on a Windows laptop with integrated graphics
- If the 30 fps target is missed, turn off GTAO first

**Browsers:** latest Chrome, Edge, Safari and Firefox on desktop. WebGL2 required.

**Accessibility**

- Every HUD control works with the keyboard and has a visible focus ring and an accessible name.
- A slot can be selected and a swatch applied with the keyboard alone.
- `prefers-reduced-motion` turns off tweens and the spread animation.

**Licensing:** premium maps on a public URL can be extracted by anyone with the link. KTX2 is not protection. The repo is public, so built premium files committed to `textures-built/premium/` can also be downloaded from GitHub in bulk. Poliigon licensing sign-off is needed before premium built files are committed or a premium build goes live.

## 11. Success measures

- Reps use it in real demos.
- Page views show prospects opening shared links.
- Short feedback chat with 2 or 3 reps after v1.

## 12. Testing

Playwright:

- Page loads and the canvas renders.
- Selecting a slot dims the right tabs; applying a swatch updates the hash.
- Opening a hash restores the room.
- An unknown slug falls back to the default and shows the toast.
- Undo and redo for texture and time changes.
- Every key in 6.10.
- Screenshot of the default room for each set.

Build:

- The texture script's validation (7.3).
- The set-isolation check (7.4).

Manual: frame rate on one MacBook and one Windows laptop with integrated graphics; a real phone.

## 13. v1 milestones

1. Repo setup: Vite + TypeScript + three.js, Cloudflare Pages deploy, noindex.
2. Texture pipeline: build script, manifests, one asset end to end. Measure its size against the 15 MB budget.
3. Scene shell: flat on plinth, fixed furniture, camera, post-processing, loader.
4. Slots: picking, outline, tooltip.
5. HUD: slot panel, tray, texture card, click and drag to apply.
6. Loading: default first, background preload, progress ring.
7. Daylight.
8. Undo and redo, URL state, share link, save picture, help, toasts, keys.
9. Narrow-screen layout, accessibility, performance pass, tests.
10. Fill in 20 assets per set; trial with reps.

## 14. Open questions

| Question | Owner |
| --- | --- |
| Licensing sign-off for premium maps on a public URL and in the public repo | Poliigon licensing |
| Final product name | Ahmad |
| The 20 asset picks per set | Ahmad or content team |
| Does the free library cover every category? | Ahmad |
| Should the repo move to a Poliigon GitHub org? | Ahmad |
| Event analytics (which textures prospects apply) for v2, after a privacy check | Ahmad |
| v4 mood meter needs per-texture lightness, warmth and softness. Compute from the colour map or enter in the manifest? | Settled on 25 Nov 2026: computed from the colour and roughness maps (17.6) |

## 15. v2: Rooms and visual pass

Settled in the grilling session on 17 Nov 2026. Where this section differs from sections 6 to 13, this section wins for v2.

### 15.1 Why

The flat looks blocky, mostly because of the furniture. People also want to see textures in more kinds of space: a bathroom for tiles, and a garden for grass, snow and stone.

### 15.2 Goals and non-goals

**Goals**

- Four rooms you can switch between in one click.
- Furniture and scenes that look real at a glance, with no hard-edged boxes.
- A garden that shows ground textures in daylight, at night and in snow.
- First load and frame rate stay within section 10's targets for any room.

**Non-goals for v2**

- Uploads of any kind (v3).
- Moving furniture (v3 for uploaded models, v4 for built-in pieces).
- Local storage of room state. Section 6.8 still applies.
- Trees. The smallest CC0 tree found is 21 MB. Shrubs stand in for them.

### 15.3 Rooms

Each room is a cut-away on its own plinth. One room shows at a time. Each has its own home view and orbit limits, set so the camera stays outside walls and above the plinth.

| Key | Name | About | Contents |
| --- | --- | --- | --- |
| `living` | Living room | 7 × 5 m | Sofa, armchair, coffee table, sideboard, slat wall, rug, floor lamp, dining table and 4 chairs, plants |
| `bedroom` | Bedroom | 6 × 5 m | Bed with mattress, duvet and pillows, 2 nightstands with lamps, dresser, rug, desk and chair |
| `bathroom` | Bathroom | 4 × 3.5 m | Bathtub, walk-in shower with a glass screen, vanity with basin and countertop, toilet, mirror, towels on a rail, window |
| `garden` | Garden | 12 × 8 m | Lawn, stone path, wooden deck, low fence on two sides, house wall with a door and window on one side, rocks, shrubs, planter, bench or outdoor table set, path lights |

The v1 flat is retired. Its living room, dining corner, bedroom and study pieces move into the Living room and Bedroom.

### 15.4 Surfaces

| Room | Surfaces |
| --- | --- |
| Living room | Floor, Walls, Feature wall, Slat wall, Upholstery, Accents, Rugs, Woodwork |
| Bedroom | Floor, Walls, Feature wall, Bedding, Accents, Rugs, Woodwork |
| Bathroom | Floor, Walls, Shower wall, Vanity, Countertop, Towels |
| Garden | Ground, Path, Deck, Fence, Rocks, Cushions |

New surface keys and what they accept. The keys from section 6.2 keep their meaning and accept lists.

| Key | Name | Accepts |
| --- | --- | --- |
| `showerWall` | Shower wall | Stone and tiles, Wall finishes |
| `vanity` | Vanity | Wood, Stone and tiles |
| `countertop` | Countertop | Stone and tiles |
| `towels` | Towels | Fabric and leather |
| `ground` | Ground | Ground |
| `path` | Path | Stone and tiles |
| `deck` | Deck | Wood |
| `fence` | Fence | Wood, Stone and tiles |
| `rocks` | Rocks | Stone and tiles |
| `cushions` | Cushions | Fabric and leather |

### 15.5 Ground category

- New category `ground`, shown as "Ground": grass, snow, soil, gravel.
- The tray gets a fifth tab.
- The manifest gives a default texture per room and per surface. The set check (7.3) runs per room: every surface in every room needs a texture it accepts and a valid default.
- The free set has 5 textures: Ash Wood Board (wood), Bouclé, Bubbly Rows (fabric), Denali Quartzite and Ivory Ceramic Tile (stone and tiles), and Painted Plaster (wall). It has defaults for every surface except `garden/ground`, because it has no ground texture. Ahmad still needs to add free grass and snow textures. Until then `npm run textures -- free` stops at the set check with `garden/ground`, and testing uses the fixture set, which has plain-colour ground textures.
- Each room's defaults reuse the same few textures, so a room loads each texture once.

### 15.6 Switching rooms

- A room switcher lists the four rooms. Clicking one shows that room.
- Each room keeps its own textures while you switch, for as long as the page is open.
- Each room also keeps its own time of day and, in the Garden, its snow setting. Switching rooms shows that room's time (builder's call).
- Switching rooms is not in undo history. Each room has its own undo history, covering its textures, time and snow (builder's call).
- The share link holds the room you're in and its textures only.
- Switching takes 600 ms or less. With `prefers-reduced-motion`, it is instant.
- The first visit to each room has not been timed yet (20 Dec 2026). It needs a browser that draws WebGL2, which the cloud machine that built v4 does not have (17.13).

### 15.7 Share link

- Version 2 format: `#v=2&room=garden&ground=grass-lawn&path=slate-paving&t=18.5&snow=1`.
- `room` is one of the keys in 15.3. A missing or unknown room opens the Living room.
- Surface keys that the room doesn't have are ignored.
- `snow=1` only counts in the Garden.
- A `v=1` link opens the Living room with its textures. Keys the Living room doesn't have, such as `bedding`, are ignored.
- The rest of 6.8 still applies: unknown slugs fall back with a toast, malformed values are ignored, the hash is never inserted as HTML.

### 15.8 Light, sky and snow

- The clock, slider, presets and keys from 6.5 work the same in every room.
- Indoor rooms: sunlight through the windows, lamps after sunset, windows go dark at night. Indoor reflections come from a generated room environment (three.js `RoomEnvironment`).
- Garden: a sky drawn by code (three.js `Sky`) that follows the sun and also lights the scene. Stars come out after sunset. Path lights come on at sunset. v3's HDRI upload will be able to replace the sky.
- Snow switch: shown in the daylight panel in the Garden only (at 900 px and below it sits in the tray). It turns falling snowflakes on and off. It is in the share link and in undo. With `prefers-reduced-motion`, the flakes stay still. Snow on the ground comes from applying a snow texture to the Ground surface.

### 15.9 Furniture

- Code-built pieces for every surface you can retexture: sofa, armchair, chairs, cushions, bed, bedding, rugs, tables, sideboard, dresser, bathtub, basin, vanity, toilet, towels, deck, fence, path. They get rounded edges, separate cushions and mattresses, tapered legs and similar detail, so none of them reads as a plain box.
- Poly Haven CC0 models for decor that isn't a surface: plants, shrubs, the bathroom mirror, the garden bench or table set. Rocks are Poly Haven models too, but they are also the Rocks surface.
- The Garden's Cushions surface is code-built seat pads and cushions on the bench or table set.
- The Bedroom desk chair's seat and back are part of the Accents surface.
- Surfaces on models without metre UVs, such as rocks, use triplanar mapping, so any stone texture fits them at its real-world size.
- Candidate models, from the Poly Haven API on 17 Nov 2026 (size of the 1K glTF with textures): `potted_plant_04` 2.0 MB, `fern_02` 1.1 MB, `ornate_mirror_01` 0.7 MB, `rock_07` 2.1 MB, `rock_09` 1.9 MB, `shrub_02` 1.9 MB, `shrub_03` 1.6 MB, `planter_box_01` 2.2 MB, `painted_wooden_bench` 1.9 MB, `outdoor_table_chair_set_01` 1.2 MB. The final set is `potted_plant_04`, `ornate_mirror_01`, `rock_07`, `rock_09`, `shrub_02`, `shrub_03`, `planter_box_01` and `outdoor_table_chair_set_01`, 5,072,668 bytes built. `fern_02` and `painted_wooden_bench` were not used.

### 15.10 Model pipeline

Same pattern as textures (7.3):

```
assets-src/models/<id>/      raw 1K glTF download from Poly Haven, gitignored
models-built/<id>.glb        committed
scripts/build-models         reads assets-src/models, writes models-built
```

The script uses `@gltf-transform/cli` to compress meshes (meshopt) and turn textures into KTX2. It fails with a clear message if a model listed in a room has no built file. Models are the same for the free and premium builds. Textures are scaled down to 512 px. At 1024 px `potted_plant_04` was 1.99 MB and at 512 px it is 0.63 MB, and the two look the same at the size it shows on screen. KTX2 worked, so the webp fallback is not used.

`vite.config.ts` serves `models-built/` at `/models/` in dev and copies it into `dist/models/`, the same way it handles textures.

### 15.11 Look and feel

- The HUD's colours, fonts, panels and motion can change. It stays neutral, with no Poliigon branding.
- The redesign uses the impeccable skill.
- Every v1 function keeps working, including every key in 6.10, keyboard access and visible focus rings.
- The scene gets soft shadows, environment reflections and a warmer, more natural light balance. The builder picks the techniques within the performance targets.
- On narrow screens (900 px and below) the room switcher stays visible and does not overlap the tray at 375 px.

### 15.12 Loading and performance

- The loader waits for the room in the link (or the Living room): its textures, its models and the thumbnails. It does not wait for other rooms.
- After that, the other rooms load in the background, the active room's remaining textures first.
- First load for any one room stays under 15 MB.
- First load of a room is `dist/assets` and `dist/basis`, plus each default texture of the room once, all thumbnails, and the room's models. It is measured from the built files, before compression, on the free set, on 18 Nov 2026:

| Room | First load |
| --- | --- |
| Living room | 7,914,443 bytes (7.9 MB) |
| Bedroom | 7,285,123 bytes (7.3 MB) |
| Bathroom | 8,495,084 bytes (8.5 MB) |
| Garden | 9,917,399 bytes (9.9 MB), 12,117,399 bytes (12.1 MB) with one 2.2 MB ground texture |

Measured again for v4 on 20 Dec 2026, on commit 7a4175b, the same way, with 8 textures and 8 thumbnails in the free set:

| Room | First load |
| --- | --- |
| Living room | 8,256,985 bytes (8.3 MB) |
| Bedroom | 7,627,665 bytes (7.6 MB) |
| Bathroom | 8,837,626 bytes (8.8 MB) |
| Garden | 9,289,297 bytes (9.3 MB), 11,489,297 bytes (11.5 MB) with one 2.2 MB ground texture |

- In v3, in a real browser (Chromium, a `VITE_ASSET_SET=free` build and `vite preview`), the Bathroom downloaded 7,665,661 bytes. That is 829,423 less than the sum, because the server compresses JavaScript, CSS and the transcoder, and the page loads one font file instead of seven.
- A texture picked before it has loaded starts its own download at once, so it does not wait for the background load. Its swatch shows a progress ring until it applies.
- The 60 and 30 fps targets in section 10 apply to every room. GTAO still turns off first if a device falls under 30 fps.

### 15.13 Testing

Playwright, with the fixture set:

- Switching rooms shows the right surfaces and updates the hash.
- A `v=1` link opens the Living room with its textures.
- A `v=2` link restores the room, its textures, the time and snow.
- Undo and redo stay within a room.
- The snow switch is in the Garden only, and is in the hash and in undo.
- One default screenshot per room (4).

Build: the per-room set check, and the model check in 15.10.

Manual: frame rate in each room on one MacBook and one Windows laptop with integrated graphics.

### 15.14 Milestones

1. Room system: room list, switcher, `v=2` link, undo per room, loading per room. The Living room rebuilt from the v1 flat.
2. Model pipeline: build one Poly Haven model end to end and measure it. The candidate garden models total about 12.7 MB before compression, so check the Garden's first load against 15 MB before picking the rest.
3. Bedroom and Bathroom.
4. Garden: ground category, sky, stars, path lights, snow.
5. Furniture detail pass.
6. HUD and motion redesign with the impeccable skill.
7. Performance pass, tests, screenshots.

### 15.15 Open questions

| Question | Owner |
| --- | --- |
| Free grass and snow textures, so the free set has a `garden/ground` default and `npm run textures -- free` passes | Ahmad |
| Manual frame rate check on one MacBook (15.13). Only a Windows laptop with integrated graphics has been checked. | Ahmad |

## 16. v3: Uploads

Settled in the grilling session on 18 Nov 2026. Where this section differs from sections 6 to 15, this section wins for v3.

### 16.1 Why

People want to see their own assets in the rooms: a texture they downloaded, a model or a sky. Today the showroom only shows the bundled textures and decor.

### 16.2 Goals and non-goals

**Goals**

- Anyone can upload a .zip and use what is in it in the room they are in, straight away.
- Uploads stay in the browser after a reload, and work in every room.
- First load and frame rate stay within the targets in sections 10 and 15.12.

**Non-goals for v3**

- Sending uploads anywhere. There is no server. A share link can't carry an upload to another browser.
- Resizing models, or moving built-in furniture (v4).
- HDRIs indoors. Indoor rooms keep the generated room environment (15.8).
- `.blend`, `.max`, `.c4d`, `.ma`, `.obj` and `.usdz` files.
- Opacity, displacement, subsurface and reflection maps. They are ignored.
- Local storage of room state. Section 6.8 still applies: uploads are stored, but which surface shows what is only in the link.

### 16.3 Uploading

- An Upload button in the toolbar opens the file picker for one `.zip`. You can also drop a `.zip` anywhere on the page. Phones use the file picker.
- One zip at a time. While an upload runs, the room stays usable, the Upload button shows "Uploading…" and is disabled, and dropping another zip shows "Wait for the current upload to finish."
- The upload shows as a card with a progress bar in the Uploads tab (16.6) until it is done.
- The name comes from the zip's file name without `.zip`. Names can't be changed.
- On the first upload, the app calls `navigator.storage.persist()`, so the browser keeps uploads when space runs low. Safari can still clear them after 7 days without a visit. The help modal says uploads are kept in this browser only.

Limits:

| Limit | Value | Message |
| --- | --- | --- |
| Zip size | 250 MB | "This zip is over 250 MB." |
| Unzipped size, all files | 1 GB | "This zip unpacks to more than 1 GB." |
| Model triangles | 500,000 | "This model has more than 500,000 triangles." |
| HDRI size | 8192 × 4096 | "HDRIs up to 8K only." |
| Browser storage full | quota | "Your browser is out of space for uploads. Delete some in Uploads and try again." |
| Decoding runs out of memory | | "This file is too big for this device." |

The zip's file list is read before anything is unpacked, so the size checks and the kind (16.4) are known first.

### 16.4 Working out the kind

The app checks the file names in the zip in this order. Files with "preview" in the file name are ignored. A folder name doesn't count, here or for the `DX` test in 16.5.

To find which map an image is, its file name (without folders) is split into words on `_`, `-`, `.` and spaces, ignoring case. A word matches a map word if it starts with it, so `NormalDX` matches `normal` and `Colour` matches `col`. Then:

- The words are read from the last one back. The first word that is an ignore word or a map word decides.
- An ignore word (starting with `disp`, `height`, `bump`, `refl`, `sss`, `opacity`, `alpha` or `mask`) means the file is ignored. A map word gives that map. So `NordicOak_Roughness.jpg` is a roughness map, not a normal map, and `AlphaPine_COL.jpg` is a colour map.
- A word starting with `metal` right after a size word (`1k`, `4k`, `8k` and so on) is skipped. Poliigon puts its workflow word there, as in `Name_COL_4K_METALNESS.jpg`. It only counts as a metalness map if no other word matches, as in `Rust_4K_Metalness.jpg`.

This reads ambientCG names (`Wood049_1K-JPG_Color.jpg`) and Poly Haven names (`oak_veneer_01_diff_1k.jpg`) too. A model's maps are grouped by the words before the word that gave the map, so `PlantMonsteraVase001_COL_4K_METALNESS.jpg` is in the group `plantmonsteravase001`.

This rule changed twice on 21 Nov 2026. Before the final review, any word could match, in the order colour, normal, AO, gloss, roughness, metalness, so `NordicOak_Roughness.jpg` counted as a normal map. The first change dropped every word after a size word and ignored a file if any word was an ignore word. That turned away ambientCG names and names such as `AlphaPine_COL.jpg`, so it was corrected to the rule above the same day. The colour word `diffuse` also became `diff` then, so Poly Haven's `diff` maps count.

The kind of upload:

1. A `.glb`, `.gltf` or `.fbx` file: a model. If there are several, the largest is used.
2. Otherwise, a `.blend`, `.max`, `.c4d` or `.ma` file: "Export it as .glb or .fbx first."
3. Otherwise, an image with a colour word in its name (`basecolor`, `albedo`, `diff`, `col`): a texture.
4. Otherwise, an `.exr` or `.hdr` file: an HDRI. `.exr` wins over `.hdr`, then the largest.
5. Otherwise: "This zip has no texture, model or HDRI we can read."

Scene files come before textures because model zips such as the Monstera carry colour maps next to the `.blend`. Textures come before HDRIs because Poliigon textures can include a displacement `.exr`. Checked with a script that runs these rules on the file lists of the four example zips from 17 Nov 2026: `Poliigon_StoneQuartzite_8060.zip` is a texture, `PlantOrchid001.zip` is a model, `HdrSkySunset007.zip` is an HDRI and `PlantMonstera001.zip` gets the export message.

### 16.5 Processing and storage

Each upload is processed once. Only the result is stored, never the zip. Uploads are kept in IndexedDB, in one store, with an id such as `u-3f9a1c0e`, the kind, the name, the date, the size in bytes, a 256 px thumbnail and the files below.

**Texture**

| Map | Names | Stored as |
| --- | --- | --- |
| Colour | The colour words in 16.4 | 2K, sRGB |
| Normal | `normal`, `nrm`, `nor` | 1K. A DirectX map has a word that is or ends in `dx`, in any case, such as Poliigon's `NormalDX` or Poly Haven's `nor_dx`. Its green is flipped. If the zip has a DirectX and a non-DirectX normal map, the non-DirectX one is used. Changed on 21 Nov 2026, before it was `DX` in capitals anywhere in the file name |
| AO, roughness, metalness | `ambientocclusion`, `ao`, `occlusion`; `roughness`, `rough`; `metallic`, `metalness`, `metal` | Packed into one 2K map: AO in red, roughness in green, metalness in blue (7.3) |

- `gloss` or `glossiness` maps become roughness (1 minus gloss).
- A missing AO map counts as white, a missing metalness map as black and a missing roughness map as mid-grey.
- Maps are stored as WebP where the browser can write it, otherwise PNG. They are not KTX2, so each uploaded texture uses more GPU memory than a bundled one (about 22 MB for the 2K colour map with mipmaps).
- The `.mtlx` file has no real-world size (the quartzite one only has a UV tiling of 2), so the size starts at 100 × 100 cm (16.7).

**Model**

- `.fbx` is read with three.js `FBXLoader`. Its `UnitScaleFactor` sets the scale: 1.0 means centimetres. `FBXLoader` does not do this itself. Checked: without it, the orchid loads 100 times too big (24.9 × 42.8 × 14.9 units, which is 42.8 cm tall).
- `.glb` and `.gltf` are read with `GLTFLoader` and are in metres. A `.gltf` takes its `.bin` and images from the same zip.
- If the result is taller than 4 m or shorter than 2 cm, it is resized to 1 m tall and a toast says "This model's size looked wrong, so it's now 1 m tall."
- Separate maps in the zip are matched to materials by the same words as textures. If the zip has maps for more than one name prefix (for example `PlantMonsteraVase001_…`), each set goes to the material or mesh with that name. If there is one set, it goes to every material. Checked: the orchid's two meshes share one material.
- Materials become `MeshStandardMaterial`. Gloss becomes roughness. `REFL`, `SSS` and specular maps are ignored.
- Maps are scaled to 1K. The model is stored as one `.glb` written with three.js `GLTFExporter`.
- The thumbnail is a 256 px render of the model.

**HDRI**

- `.exr` is read with `EXRLoader` and `.hdr` with `HDRLoader`, inside a Worker, so the page doesn't freeze. Checked in Node: the 8K example (8192 × 4096, PIZ compression) took 6.4 s and 634 MB of memory to decode.
- It is scaled to 2048 × 1024 and stored as an `.exr` written with `EXRExporter` (half float).
- Sky-only HDRIs (the lower half is under 1% as bright as the upper half, leaving out the 5° just below the horizon) get their black lower half filled at upload. Just below the horizon each column takes the horizon colour above it, capped at 3 times the median so the sun can't light the ground from below. By 10° below, it blends into one even colour, and it darkens to half by the bottom. Added on 20 Nov 2026: with the sunset example, the default view showed black around the plinth.
- The brightest spot is found at upload and stored with it, for the sun (16.9). In a filled HDRI the search only looks above the horizon.
- The thumbnail is a 256 px tone-mapped picture.

### 16.6 Uploads tab

- The tray gets a last tab, "Uploads". It lists every upload, newest first. One library is shared by all rooms.
- Each swatch has its thumbnail, a small icon for its kind (texture, model, sky) and a Delete button. Hovering or focusing shows the name.
- The Uploads tab is never dimmed when a surface is selected, because uploaded textures fit every surface.
- Sky swatches can only be used in the Garden. In other rooms they are greyed out and say "Skies work in the Garden."
- Empty tab: "Upload a .zip with a texture, a model or an HDRI. It stays in this browser."
- Delete asks first. If the upload is in use, it says where, for example "Used in 2 rooms. Delete it?". After a delete, surfaces that used it go back to the room's default (or to no texture, if the set has no default for that surface), placed copies are removed, the Garden goes back to the drawn sky, and undo steps skip it. The delete itself can't be undone.

### 16.7 Uploaded textures

- They apply the same way as bundled ones (6.3): select a surface and click, or drag onto a surface. Any surface accepts them. The spread animation works the same way.
- The texture card shows the name, "Uploaded texture", and width and height fields in cm (10 to 1000). There is no "View asset" link.
- Changing the size changes the upload everywhere it is used, in every room. It is not an undo step.
- Triplanar surfaces such as the rocks use the size the same way as bundled textures.

### 16.8 Uploaded models

**Placing**

- Drag a model swatch onto the room: it stands on the surface under the drop point.
- Click it, or press Enter on it: it stands on the surface in the middle of the view. If that is not an upward-facing surface (a wall, or the sky), it stands in the middle of the room's floor, or the Garden's lawn.
- It can stand on any upward-facing surface: floor, ground, table tops, the deck. There are no collision checks, so it can overlap furniture.
- Each room holds up to 10 placed models. The same upload can be placed more than once. The 11th shows "This room has 10 models. Remove one first."
- Placed models cast and receive shadows.

**Selecting, moving and turning**

- Clicking or tapping a placed model selects it and outlines it. A new model is selected as soon as it is placed. Hovering shows "<name> · drag to move".
- Pressing on a placed model and dragging moves it. It follows the upward-facing surface under the pointer, so it can go from the floor onto a table. Pressing anywhere else still orbits. Touch works the same way.
- A selected model shows a small bar next to it: Turn left, Turn right, Remove.
- Keys while a model is selected: the arrows move it 10 cm (up and down move it away from and towards the camera), `Q` and `E` turn it 15°, Delete or Backspace removes it, Esc deselects it. None of these clash with the keys in 6.10.
- Placed models are listed under the surfaces in the slot panel ("PlantOrchid001 1", "PlantOrchid001 2"), so Tab and Enter can select them. On narrow screens, where that panel hides, you tap the model.
- Placing, one drag, each key press, each Turn button press and Remove are each one undo step in the room's history (15.6).
- Models keep the size from 16.5. There is no size control in v3.

### 16.9 HDRI sky

- Clicking a sky swatch in the Garden makes that HDRI the sky. It is the background and lights the scene through the environment map, in place of the drawn sky.
- The sun light moves to the HDRI's brightest spot and takes its colour, so shadows match the picture.
- The clock and the presets are greyed out, with the note "The HDRI sets the light." Stars and path lights are off. The snow switch still works.
- The time slider becomes a "Turn sky" slider, 0 to 360°. The sun turns with the sky.
- A "Time of day" button goes back to the drawn sky and the clock.
- Choosing a sky, turning it and going back to time of day are each one undo step. `[` and `]` do nothing while an HDRI shows.

### 16.10 Share link and undo

Undo compares link strings (`src/history.ts`), so every undo step must be in the link. The link stays `v=2`. The new keys are optional, so every older link still works.

| Key | Example | Meaning |
| --- | --- | --- |
| Surface keys | `floor=u-3f9a1c0e` | An uploaded texture on that surface |
| `m` | `m=u-7c21d4aa,1.20,0.75,0.45,90` | A placed model: upload id, x, y, z in metres (2 decimals) and turn in degrees. One `m` per model, in placing order |
| `sky` | `sky=u-91be03f2` | The Garden's HDRI sky. Garden only |
| `sr` | `sr=135` | The sky's turn in degrees. Only with `sky` |

- In the browser that holds the uploads, the link restores everything. The app reads the upload ids from IndexedDB before it reads the link.
- In any other browser, or after the upload is deleted, those surfaces show their defaults, models and the HDRI sky are left out, and a toast says: "This link uses uploads that are only on the sender's computer, so you see the defaults."
- Upload ids that this browser doesn't have don't count toward the "Some textures in this link aren't available" toast (6.8), so only one toast shows.
- When the room uses uploads, Copy link says "Link copied. Uploads only show in this browser." instead of the usual toast.
- Malformed values are ignored, as in 6.8. Any `m` after the 10th is ignored.

### 16.11 Loading and performance

- Upload code (`FBXLoader`, `EXRLoader`, `HDRLoader`, `GLTFExporter`, `EXRExporter`, `fflate`) loads only when you first upload, or when the link or library needs it. It adds nothing to first load. `fflate` comes with three.js, so there is no new dependency.
- First load stays as measured in 15.12. Measure `dist/assets` before and after v3. The JavaScript loaded at start may grow by no more than 50 KB. It was raised from 10 KB on 19 Nov 2026 after milestone 2 used 10,188 bytes, and to 50 KB the same day after Task 8 reached 27,048 bytes. About 12.6 KB of that is code that links three.js between the start-up chunk and the upload chunk, not v3 features.
- Uploads come from IndexedDB, not the network, so they don't count toward the 15 MB budget. The loader waits for the uploads the link uses, as it waits for the room's textures.
- The 60 and 30 fps targets apply with 10 placed models. Checked: the orchid has 263,960 triangles. GTAO still turns off first under 30 fps.

Measured on 21 Nov 2026, on the `v3-uploads` branch at commit 98ec516:

- Start-up JavaScript (`VITE_ASSET_SET=fixture npx vite build`, the entry script and the chunks `index.html` preloads): 916,121 bytes, measured on 21 Nov 2026 at the end of the build. Before v3 it was 877,165 bytes, so v3 adds 38,956 bytes. The limit is 928,365 bytes (877,165 plus 50 KB).
- Stored sizes of the example uploads (`bytes` in the store: the files and the thumbnail), uploaded through the Upload button in headless Chromium:

| Upload | Kind | Stored | Upload took |
| --- | --- | --- | --- |
| `Poliigon_StoneQuartzite_8060.zip` | Texture | 3,570,742 bytes (3.6 MB) | 94 s |
| `PlantOrchid001.zip` | Model, 42.8 cm tall | 11,316,128 bytes (11.3 MB) | 151 s |
| `HdrSkySunset007.zip` | HDRI | 2,657,218 bytes (2.7 MB) | 36 s |

- HDRI decode time: on 20 Nov 2026, before the horizon fill, the sunset HDRI (8192 × 4096 EXR) took 16.4 s from zip to stored sky in headless Chromium. Most of the time is the decode in the Worker (9.3 s of one 11.4 s run). The 36 s above was on a busy machine. Times on this machine ranged from 11 s to 114 s across runs, depending on load.

### 16.12 Safety

- Zips are untrusted. Only the file list and the needed files are read. Nothing from a zip is run or inserted as HTML. Names are set with `textContent`.
- The unzipped-size cap (16.3) stops zip bombs.
- The Poliigon example zips never go into this public repo. Tests use small generated files.

### 16.13 Testing

Playwright, with small fixture files made by a script (tiny images, a small `.glb`, a small hand-written ASCII `.fbx` in centimetres, a small `.hdr` and `.exr`):

- Each kind is detected, and a `.blend`-only zip gets the export message.
- The limits in 16.3 show their messages. The zip size check uses a large empty file made in the page.
- A second zip during an upload shows the wait toast.
- An uploaded texture applies to any surface, is in the hash, and comes back after a reload.
- The size fields change the texture's repeat.
- A link with upload ids in a fresh browser context shows the defaults and the toast.
- Placing, dragging, keys, Turn buttons and Remove each make one undo step, and the hash matches.
- The 11th model is refused.
- In the Garden, an HDRI sky greys out the clock, Turn sky is in the hash, and Time of day goes back.
- Sky swatches are greyed out indoors.
- Deleting an upload that is in use resets the surfaces and removes its models.
- A full quota (forced in the test) shows the message.

Build: the start-up JavaScript doesn't include the upload code (no `FBXLoader` or `EXRLoader` in the entry chunk).

Manual: the four example zips in Chrome, Edge, Safari and Firefox on desktop; one phone; frame rate with 10 orchids on the Windows laptop.

### 16.14 Milestones

1. Upload basics: IndexedDB store, reading the zip's file list, working out the kind, limits and messages, processing and storing textures (map matching and packing), Upload button and page drop, one at a time, Uploads tab with progress cards and delete. Upload code loads on demand.
2. Uploaded textures: share link keys for uploads, any surface, size fields, link and undo, restore from the link.
3. Uploaded models: FBX and glTF import, scale, materials, thumbnail; place, select, move, turn, remove, slot panel list, keys, touch, cap of 10, link and undo.
4. HDRI sky: decoding in a Worker, 2K storage, brightest spot, Garden sky and sun, greyed clock, Turn sky, link and undo.
5. Finish: deleting uploads in use, quota and persist, help text, narrow screens, performance pass with 10 models, tests, manual check with the example zips.

### 16.15 Open questions

| Question | Owner |
| --- | --- |
| Can phones decode an 8K EXR, or should phones get a lower HDRI limit? Check on one phone in milestone 4. Not checked yet (21 Nov 2026): waiting on Ahmad's check on a phone. | Ahmad |
| Is 100 × 100 cm the right starting size for uploaded textures? | Ahmad |
| Do 10 orchids (about 2.6 million triangles) hold 30 fps on the Windows laptop? If not, lower the cap or the triangle limit. Check in milestone 5. Not checked yet (21 Nov 2026): waiting on Ahmad's check on the laptop. | Ahmad |

## 17. v4: Furniture editing, recipes, mood meter and cinematic camera

Settled in the grilling session on 23 to 25 Nov 2026. Where this section differs from sections 6 to 16, this section wins for v4.

### 17.1 Why

The rooms are fixed. A rep can change every surface but can't rearrange the room, and has no quick way to show a finished look. v4 lets people arrange the furniture, jump to a ready-made look, see what mood the room gives, and let the room play on its own.

### 17.2 Goals and non-goals

**Goals**

- A rep can move, turn, add and remove the built-in furniture in every room, with the mouse, touch or keys.
- One click applies a Cozy, Bright or Moody look to a room.
- A live meter says how the room reads and which choices cause it.
- A cinematic mode shows a room without anyone touching it.
- First load and frame rate stay within sections 10 and 15.12. Start-up JavaScript stays within 17.9.

**Non-goals for v4**

- Saving your own recipes. It needs browser storage (6.8).
- Collision between pieces, or between pieces and walls.
- Moving pieces onto other pieces, or between rooms.
- Moving the room shell: plinth, floor, walls, windows, the Garden's lawn, path, deck, fence and house wall.
- Resizing pieces.
- A recipe that changes furniture, or cinematic mode that changes anything you made.
- Grass and snow textures for the free set (still open, 15.15).

### 17.3 Editing furniture

**Which pieces move.** Every built piece, as one piece each. A piece that sits on another piece moves with it.

| Room | Pieces | Moves with them |
| --- | --- | --- |
| Living room | Sofa, armchair, coffee table, rug, pouf, sideboard, floor lamp, dining table, 4 dining chairs | Scatter cushions with the sofa, the plant with the coffee table, the pendant lamp with the dining table |
| Bedroom | Bed, 2 nightstands, rug, dresser, desk, desk chair | Bedding and throw with the bed, a lamp with each nightstand, the desk lamp with the desk |
| Bathroom | Bathtub, toilet, vanity | Countertop, basin and doors with the vanity |
| Garden | Table and chairs set, 2 rocks, 2 shrubs, planter, 4 path lights | Seat pads with the table set, the small shrub with the planter |

- The shower (tray, screen, head), the mirror, the wall lamp, the towel rail and the towels are wall-mounted and stay fixed.
- A lamp's light moves with its piece. A path light stays on the lawn or the path. Other pieces stand on any fixed ground: floor, lawn, deck, the deck step and the path.
- A rock keeps its Rocks texture when it moves (triplanar, 15.9).

**Moving and turning.** The same controls as uploaded models (16.8), with one difference in where a piece can go.

- Pressing on a piece and dragging moves it. It follows the fixed ground under the pointer, so it can go from the deck to the lawn. Over a wall, the sky, another piece or off the ground, it stays at its last good spot. Its middle stays on the room's floor (the Garden's lawn), which is the fixed floor box itself, with 1 cm to spare. A piece built against a wall can therefore stay there.
- A short click selects the piece. It gets the outline and the Turn left, Turn right and Remove bar from 16.8, and it also selects its surface (6.3) when it has one.
- Keys while a piece is selected: the arrows move it 10 cm, `Q` and `E` turn it 15°, Delete or Backspace removes it, Esc deselects it. The same rules as 16.8 apply, including "never while focus is in an `input` or `textarea`".
- Selecting a piece clears the selected model, and the other way round.
- Built pieces are listed in the slot panel, under the surfaces and the placed models, so Tab and Enter can select them. On narrow screens, where that panel hides, you tap the piece.
- Hovering shows "<piece name> · drag to move".
- Placing, one drag, each key press, each Turn button press and Remove are each one undo step.
- A piece's height comes from the fixed ground under it. It is not stored.
- Turn is stored as an offset from the piece's built turn, in 15° steps. The rocks are built at 0.6 and 2.1 rad (34° and 120°), so the first press of `E` turns a rock 15° from where it was built. It does not snap to a 15° grid.

**Uploaded models on a moved piece.** An uploaded model never floats. When a piece moves, is removed, or "Put furniture back" runs, every placed model that stood on that piece drops to the fixed ground under where it stood. A model on the ground, or on a piece that did not change, stays where it is. This is part of the same undo step.

### 17.4 Furniture tab

- The tray gets a tab, "Furniture", before "Uploads". It lists the room's own piece types, one swatch each, with a thumbnail and a name. It is never dimmed.
- Clicking or pressing Enter on a swatch adds a copy at the middle of the view, if that is fixed ground, otherwise at the middle of the room's floor (the Garden's lawn). Dragging it onto the room places it at the drop point. The copy is selected.
- Up to 10 added copies per room. The 11th shows "This room has 10 added pieces. Remove one first." Putting back a built piece you removed does not count. Uploaded models keep their own cap of 10 (16.8).
- A room can only light as many lamps as `LAMP_POOL` (4 in `daylight.ts`). A lamp or path light added beyond that shows "This room has 4 lamps. Remove one first." and adds nothing.
- Pieces don't cross rooms. The Furniture tab shows only the room's own types.
- A "Put furniture back" button sits at the top of the tab. It returns every built piece to its built place and turn, takes out every added copy, and puts back every removed piece, as one undo step. Placed models stay, and drop to the ground (17.3).

### 17.5 Recipes

- Each room has 3 recipes: Cozy, Bright and Moody. A recipe is a set of textures for the room's surfaces and a time. It is written per set, per room, in the manifest (17.10).
- A "Looks" row in the daylight panel shows the 3 recipes as cards with a 5-stripe bar of their textures, the name and the time as the subtitle (golden hour, midday, after dark). On narrow screens (900 px and below) the cards become 3 buttons in the tray.
- Clicking a card applies the recipe. It sets every surface the recipe lists and the time, and is one undo step. Surfaces update as their textures arrive, as with a swatch (6.3 and 15.12).
- A recipe only sets the surfaces it lists. Surfaces it leaves out, such as the Garden's `ground` in the free set, keep their texture. An unlisted surface is not an error.
- A recipe never touches furniture, placed models or snow. In the Garden, if an HDRI sky is on, a recipe puts the drawn sky back (as "Time of day" does, 16.9), because the recipe sets the time.
- A card shows as selected while the room matches its recipe: every surface it lists has the recipe's texture, and the time is within 0.01 h of the recipe's. Any change that breaks the match clears it. This needs no new link key.
- Cozy is at 18:30, Bright at 12:00 and Moody at 21:00 in every room.
- Recipes use only textures in the set. The free set will have 8 textures (5 now, 3 added in 17.10) and one fabric, so free recipes differ in floors, walls, feature walls and time. The textures are chosen in Task 9, after the mood meter (17.6) is built, so each recipe reads its own mood.
- The set check (7.3) fails the texture build if a recipe lists a surface the room doesn't have, a slug that isn't in the set, or a texture the surface doesn't accept.

### 17.6 Mood meter

**Where it shows.** Under the toolbar, as three tiles (Cozy, Bright, Moody), each with a percentage and a bar, then one sentence. The percentages add up to 100. Bars animate over 0.6 s (none with `prefers-reduced-motion`). At 900 px and below, the meter shrinks to the winning mood and its percentage. The sentence and the cards hide.

**What it reads.** The meter is a rule of thumb. The help text says so.

Per texture, three values from 0 to 1, worked out from its maps and stored in the manifest as `mood: { l, w, s }` with two decimals:

| Value | Meaning | How it is worked out |
| --- | --- | --- |
| `l` lightness | How light it is | Mean of `0.2126 R + 0.7152 G + 0.0722 B` over the colour map, scaled to 64 × 64, sRGB values 0 to 1 |
| `w` warmth | How warm it is | `clamp(0.5 + (R − B) / 128, 0, 1)` using the mean R and B of the same image, values 0 to 255 |
| `s` softness | How soft it feels | `0.5 × mean roughness + 0.5 × category base`. Category base: fabric 0.9, wall 0.6, ground 0.6, wood 0.5, stone 0.25. For an upload there is no category, so the base is 0.5 |

- `scripts/build-textures.mjs` works the values out from the raw maps and writes them into the manifest. `scripts/make-fixtures.mjs` does the same for the fixture set.
- Uploads (16.5) get the values when they are processed, from the stored colour map and the green of the ORM map, and keep them in the store with the rest of the upload's data. Uploads saved before v4 have none. The library works them out from the stored blobs when it first loads them, once per upload, and keeps them. Until then the meter reads them as 0.5, 0.5, 0.5.

**Inputs from the room.**

- Surface weight: the area in square metres of the room's surfaces that are on screen now, from the meshes of each surface, including the pieces. Removing the sofa lowers Upholstery's weight, and adding a copy raises it. Placed models are ignored. Each piece's area is worked out once when it is built.
- `D` daylight, 0 to 1: `clamp(sin(sun elevation), 0, 1)` from the drawn sky's sun. Under an HDRI it is the stored sun's elevation in the same way, or 0.5 if the sun is below the horizon.
- `λ` lamps, 0 to 1: the lamp factor `daylight.ts` already uses (lamps come on around sunset). It is 0 under an HDRI, because lamps are off.

**Maths.** For each surface, `a` is its share of the room's area, and the texture on it has `l`, `w`, `s`. `L`, `W` and `S` are the area-weighted means of `l`, `w` and `s`. A surface with no texture yet counts with the values of its placeholder colour.

- Bright = `L × D`
- Cozy = `W × S × G`, where `G = 0.3 + 0.7 × max(λ, 1 − D)`
- Moody = `(1 − L) × (1 − D) × (0.3 + 0.7 × λ)`
- Each score gets `EPS` added (0.02), then the three are scaled to add up to 100 and rounded with the largest-remainder rule, so the total is exactly 100.
- The weights (`0.3`, `0.7`, `EPS`, the category bases and the warmth divisor 128) are named constants in `src/mood.ts`. They are tuned in Task 9 against the recipe tests (17.11), and the readings are written into this section when measured.

**Recipe readings (Task 9).** Measured on 2026-12-16 on commit 022c951, with the constants above unchanged (`GLOW_BASE` 0.3, `GLOW_SPAN` 0.7, `EPS` 0.02). Each value is Cozy / Bright / Moody for the recipe's textures (the room's default where it leaves a surface out) at its time, with the built rooms' surface areas. They were worked out in Node with `read` from `src/mood.ts`, not read off the meter in a browser. The Garden's rocks are models, which weren't built where this was measured, so they count with no area. Giving the rocks 20 m² or 100 m² in the same sums kept every winner.

| Room | Set | Cozy at 18:30 | Bright at 12:00 | Moody at 21:00 |
| --- | --- | --- | --- | --- |
| Living | fixture | 60 / 27 / 13 | 20 / 77 / 3 | 38 / 2 / 60 |
| Living | free | 57 / 28 / 15 | 21 / 75 / 4 | 49 / 2 / 49 |
| Bedroom | fixture | 61 / 25 / 14 | 20 / 77 / 3 | 38 / 2 / 60 |
| Bedroom | free | 56 / 29 / 15 | 20 / 76 / 4 | 48 / 2 / 50 |
| Bathroom | fixture | 61 / 25 / 14 | 17 / 80 / 3 | 40 / 2 / 58 |
| Bathroom | free | 55 / 29 / 16 | 12 / 84 / 4 | 41 / 2 / 57 |
| Garden | fixture | 58 / 24 / 18 | 30 / 65 / 5 | 45 / 2 / 53 |
| Garden | free | 57 / 25 / 18 | 27 / 68 / 5 | 48 / 2 / 50 |

- Every recipe reads its own mood. The free Living room's Moody recipe wins by the scores before rounding (Moody 0.515, Cozy 0.510), so both show as 49. Its free textures are already the darkest that its floor, walls and feature wall accept. The sofa, cushions and rug are the one free fabric, Bouclé, which reads cozy.
- After dark the lamps are fully on, so Cozy is `W × S` and Moody is `1 − L`. `GLOW_BASE` and `GLOW_SPAN` can't change which of the two wins at 21:00. Only the textures can.

**Sentence.** It names the two surfaces that push the winning mood most, then the light, then the mood. A surface's push is its area share times its term: `l` for Bright, `w × s` for Cozy, `1 − l` for Moody. A surface under 5% of the area is not named, so a room may name only one.

- Form: "<Texture> on the <Surface> and <Texture> on the <Surface>, in <light>. It reads <mood>." For example: "Bouclé, Bubbly Rows on the Upholstery and Ash Wood Board on the Floor, in golden-hour light. It reads cozy, with some bright."
- Light: before 10:00 "morning light", 10:00 to 16:00 "midday sun", 16:00 to sunset "golden-hour light", after sunset "lamplight", under an HDRI "the sky's light".
- ", with some <mood>" is added when the runner-up is within 15 points.
- Texture and surface names are set with `textContent`, never as HTML. An upload's name is its zip name.

**When it updates.** On any change to a surface, the time, the sky, a recipe, a room switch, or furniture. During a preset tween or the slider it updates at most 10 times a second. Snow has no effect on it.

### 17.7 Cinematic camera

- A toolbar button and `C` start it. It is off at load. While it runs, the HUD hides, and a toast says "Press any key to stop."
- It cuts between 4 to 6 shots per room, about 8 seconds each, one of them from above. The shots are set per room in its builder and stay inside the room's orbit limits (15.3).
- The time cycles from 06:00 to 22:00 over about 60 seconds, then repeats. Under an HDRI the sky turns once round in the same time instead.
- Any click, drag, touch or key stops it. The key that stops it does nothing else. It puts back the camera, the time and the HDRI turn you had before.
- It writes nothing to the share link and nothing to undo. Copy link and Save picture are off while it runs.
- It changes no textures and no furniture, and applies no recipe.
- With `prefers-reduced-motion`, it cuts between shots without moving the camera in between, and the time stays where it was.
- `C` doesn't act while focus is in an `input` or `textarea`.

### 17.8 Share link and undo

Undo compares link strings (`src/history.ts`), so every undo step must be in the link. The link stays `v=2`. The new keys are optional, so every older link still works. The order in the link is: surfaces, `f`, `fr`, `fa`, `m`, `t`, `snow`, `sky`, `sr`.

| Key | Example | Meaning |
| --- | --- | --- |
| `f` | `f=sofa,1.20,-0.35,30` | A built piece that moved or turned: its id, x and z in metres (2 decimals), and its turn in degrees from its built turn (a multiple of 15, 0 to 345). One per piece. Left out when the piece is at its built place and turn |
| `fr` | `fr=pouf` | A built piece that was removed. One per piece |
| `fa` | `fa=armchair,0.50,1.00,90` | An added copy: its type, x, z and its turn (a multiple of 15, 0 to 345). One per copy, in the order they were added. At most 10 |

- A piece's height is worked out from the fixed ground under its x and z when the link is read.
- Ids and types not in the room are ignored. An entry is ignored if a value is not a number, is outside ±50 m, is outside the room's floor area, or has a turn that isn't a multiple of 15. An `fa` after the 10th is ignored. A lamp `fa` past `LAMP_POOL` is ignored.
- Models in `m` that stood on a piece keep the y stored in the link, which was worked out when the link was made.
- Recipes and cinematic mode add no keys.
- A room with no furniture changes has the same link as in v3.

### 17.9 Loading and performance

- Start-up JavaScript may grow by no more than 30 KB over v3. It was 916,121 bytes at commit 0806b90 (the entry script and the chunks `index.html` preloads, `VITE_ASSET_SET=fixture npx vite build`). The limit is 946,841 bytes (916,121 plus 30,720). In v3, a lazy chunk that imports three.js added about 12.6 KB to start-up, so check the size after the first lazy chunk.
- At start: the mood maths and meter, the recipes and the link keys. These are small.
- On first use, with `import()`: furniture editing (dragging, the bar, keys), the Furniture tab, and cinematic mode. The editing code is also fetched when the browser is idle after the first frame, so the first press on a piece doesn't wait. That fetch is not part of start-up.
- The 3 new free textures add 3 thumbnails to every room's first load (15.12). Their maps load in the background. The first-load table in 15.12 is measured again in Task 14.
- Recipe textures are not in first load. Applying a recipe downloads what it needs, with the progress rings from 15.12.
- Rocks: the two rock models carry textures that never show, because the Rocks surface replaces their material (15.9). v4 removes them at build time (`MODEL_OPTIONS` in `scripts/build-models.mjs`), which also means building the rocks needs no `toktx`.
- Measured on 20 Dec 2026: the two rock models were 1,181,620 bytes together in v3 (`rock_07` 604,572, `rock_09` 577,048). That figure is their whole size, not their textures, as this section said before. Their KTX2 textures were 981,414 bytes. Without them the models are 210,976 bytes (`rock_07` 124,676, `rock_09` 86,300), a saving of 970,644 bytes. The decoded geometry, UVs and vertex colours are the same as in v3.
- The 60 and 30 fps targets apply with 10 added pieces and 10 placed models. GTAO still turns off first under 30 fps.

**Measured for v4 on 20 Dec 2026, on commit 7a4175b.**

- Start-up JavaScript: 937,442 bytes (`VITE_ASSET_SET=fixture npx vite build`, the entry script and the 5 chunks `index.html` preloads). That is 21,321 bytes over v3 and 9,399 bytes under the limit. `src/furniture/edit.ts`, `tab.ts` and `thumbs.ts`, `src/uploads/mood.ts` and `src/cinematic.ts` are each loaded with `import()` and are not in start-up.
- First load (15.12): every room is under 15 MB. The largest is the Garden at 9,289,297 bytes. The free set's 8 thumbnails are 34,142 bytes, 16,572 more than with 5. The Garden is 628,102 bytes smaller than in v3, because the rock models lost their textures. The built assets grew by 325,970 bytes, which includes the lazy chunks.
- Not measured yet: the first visit to each room against 600 ms (15.6), and the frame rate with 10 added pieces and 10 orchids (16.15). Both need a browser that draws WebGL2, and the frame rate needs the Windows laptop.

### 17.10 Manifest changes

- Each texture gets `mood: { l, w, s }` (17.6).
- Each set gets `recipes`, per room, per recipe:

```json
"recipes": {
  "living": {
    "cozy": { "time": 18.5, "textures": { "floor": "wood-exterior", "walls": "painted-plaster" } },
    "bright": { "time": 12, "textures": {} },
    "moody": { "time": 21, "textures": {} }
  }
}
```

- The free set gets 3 more textures from the raw downloads already in `assets-src/free/`. Looked up on poliigon.com on 25 Nov 2026 by asset id (the page opens by id whatever the name in the URL):

| Slug | Poliigon id and title | Page | Size | Plan label | Proposed category |
| --- | --- | --- | --- | --- | --- |
| `concrete-wall-stones` | 10394, Old Chiseled Concrete Block Wall Texture | `https://www.poliigon.com/texture/old-chiseled-concrete-block-wall-texture/10394` | 250 × 250 cm | Premium | stone |
| `concrete-worn` | 8690, Smooth Troweled Microcement Texture, Cool Grey | `https://www.poliigon.com/texture/smooth-troweled-microcement-texture-cool-grey/8690` | 250 × 250 cm | Free | wall |
| `wood-exterior` | 10650, Dirty Wood Panel Wall Texture | `https://www.poliigon.com/texture/dirty-wood-panel-wall-texture/10650` | 250 × 250 cm | Premium | wood |

- Two of the three are labelled Premium on Poliigon, and the free set is meant to hold free assets (decision 13). Ahmad decided on 14 Dec 2026 that all three go in the free set. Their display names are Concrete Block Wall, Microcement, Cool Grey and Dirty Wood Panel.
- `npm run textures -- free` still stops at the set check because `garden/ground` has no default (15.5). The new textures are built one at a time with `npm run textures -- free <slug>`, which skips the set check.

### 17.11 Testing

Playwright, with the fixture set. Fixture recipes and fixture textures with known colours make the mood readings fixed.

- Every piece in each room can be selected, moved, turned and removed. Each makes one undo step and the link matches.
- A piece stays at its last good spot over a wall, the sky, another piece and off the ground, with no `NaN` in the link.
- Pieces that move together do: the plant with the coffee table, the lamp with the nightstand, the seat pads with the table set.
- A lamp's light moves with it, and a lamp past `LAMP_POOL` is refused.
- The wall-mounted Bathroom items can't be selected as pieces.
- A rock keeps its texture and its built turn offset when moved and turned.
- The 11th added piece is refused. A removed built piece can be put back from the Furniture tab without counting.
- "Put furniture back" is one undo step.
- A placed model on a table drops to the ground when the table moves, is removed, or is put back, in the same undo step.
- A `v=2` link with `f`, `fr` and `fa` restores the room after a reload. Bad entries are ignored. A v3 link opens as before.
- The slot panel lists the pieces, and Tab and Enter select one. On a 375 px screen a tapped piece shows the bar, not overlapping the tray.
- Each fixture recipe reads its own mood on the meter: Cozy reads cozy, Bright reads bright, Moody reads moody. The three percentages add up to exactly 100.
- Mood maths unit tests: a room of known areas and values gives known scores; removing a piece changes the area weights; an upload without mood values reads 0.5 and is filled in after the library loads.
- A recipe is one undo step, leaves furniture, models and snow alone, puts the drawn sky back over an HDRI, and its card shows as selected only while the room matches.
- Cinematic mode starts with `C` and the button, hides the HUD, stops on any input without the stopping key acting, puts back camera and time, and leaves the link and undo unchanged.
- The 375 px layout: the meter shows the winning mood only, the recipe buttons are in the tray, and nothing overlaps the tray.
- The four room screenshots stay the same after Milestone 1 (no visible change from making pieces), and are updated once at the end, with each new image looked at.

Build:

- The set check for recipes and mood values (7.3).
- Start-up JavaScript is within 17.9, and `src/furniture/` and `src/cinematic.ts` are not in the entry chunk.
- The rock models carry no textures and are smaller than in v3 (17.9).

Manual: the open device checks from v3 (16.15) and the v4 checks, on the same devices, in one round: frame rate with 10 added pieces and 10 orchids on the Windows laptop, Edge, Firefox and Safari, and one phone.

### 17.12 Milestones

1. Pieces: rebuild the four rooms so each piece is its own object with its own place, turn, lamp lights and anchors. Nothing changes on screen.
2. Editing: the link keys, select, move, turn and remove, the slot panel list, the Furniture tab, adding, caps, "Put furniture back", models dropping to the ground.
3. Mood meter: mood values in the build scripts, the 3 new free textures, uploads and the library, the maths and the sentence, the meter in the HUD.
4. Recipes: manifest recipes, the set check, applying, cards, selected state, tuned against the meter.
5. Cinematic camera: shots, runner, toolbar button and key, help.
6. Finish: the rock trim, first-visit timing, narrow screens, the visual pass with the impeccable skill, performance, tests, docs, device checks.

### 17.13 Open questions

| Question | Owner |
| --- | --- |
| The 3 new textures in 17.10: are the names and categories right? Two (10394 and 10650) are labelled Premium on Poliigon. Do they go in the free set, wait for the premium set, or get swapped for free ones? Answered 14 Dec 2026: all three go in the free set. | Ahmad |
| Free grass and snow textures, so the free set has a `garden/ground` default (15.15) | Ahmad |
| The free set has one fabric, so recipes can't change upholstery. Add one or two more free fabrics? | Ahmad |
| The device checks still open from v3 (16.15): 10 orchids on the Windows laptop, Edge, Firefox, Safari and one phone. Do them together with the v4 checks in 17.11 | Ahmad |
| First visit to each room against the 600 ms switch target (15.6). Not timed yet. Measured in Task 14. If a room is over, Claude brings it to Ahmad before fixing anything. Still not timed (20 Dec 2026): the cloud machine that built Task 14 has no browser that draws WebGL2, so it needs Ahmad's machine | Ahmad |
| Does the full test suite pass for v4? Ahmad ran the furniture tests on 15 Dec 2026. The browser tests added in Tasks 8 to 13 (`tests/looks.spec.ts`, `tests/cinematic.spec.ts` and the new tests in `tests/showroom.spec.ts`) have never run, and the four room screenshots have not been updated for the meter, the Looks row, the Furniture tab and the Cinematic button. Not run yet (20 Dec 2026): needs `npm test` on Ahmad's Windows machine | Ahmad |

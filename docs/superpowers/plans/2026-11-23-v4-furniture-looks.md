# v4 Furniture, Looks and Cinematic Camera Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Pause before every task.** Ahmad confirms each task before it starts, not only each milestone. At the end of a task, report and wait.

**Goal:** People rearrange the built-in furniture (move, turn, add, remove), apply a Cozy, Bright or Moody look to a room, read a live mood meter with a sentence that explains it, and watch a cinematic camera.

**Architecture:** Each built piece becomes its own `Group` with an id, a built place and turn, its lamp lights and its surface areas. `roomKit.add` stays for the fixed shell. A piece's changes are plain data (`FurnitureState`: moved, removed, added) held in `RoomState`, so the share link and undo cover them with no change to `history.ts`. Editing code lives in `src/furniture/` and loads on first use (and on idle after the first frame). The mood meter and recipes are small and load at start. Cinematic mode is its own lazy module and writes nothing to the link or undo. Mood values per texture are worked out by the build scripts and by upload processing.

**Tech Stack:** Vite 8, TypeScript, three.js 0.183, Playwright 1.61, sharp (build scripts and fixtures only). No new dependency.

**Spec:** `docs/PRD.md`, section 17 (v4). Sections 6 to 16 still apply where 17 doesn't change them.

## Global Constraints

- three.js stays at 0.183.x. No UI framework. No new runtime or dev dependency.
- Start-up JavaScript may grow by no more than 30 KB over v3: `ENTRY_BYTES_V3 = 916121` (commit `0806b90`), limit `ENTRY_BYTES_V3 + 30 * 1024` = 946,841 (PRD 17.9). Measure after Task 1 and after the first task that adds a lazy chunk (Task 4). In v3 a lazy chunk that imports three.js added about 12.6 KB to start-up, so look for that.
- `src/furniture/` and `src/cinematic.ts` are only reached through `import()`. Neither may appear in the entry chunk.
- First load for any one room stays under 15 MB (15.12).
- Only built pieces and the Furniture tab are new in the scene. The fixed shell (plinth, floor, walls, windows, the Garden's lawn, path, deck, step, fence and house wall) and the Bathroom's wall-mounted items (shower, mirror, wall lamp, towel rail, towels) never move.
- A piece's height is never stored. It comes from the fixed ground under it (PRD 17.3).
- User-facing text is copied exactly from PRD 17. Every name from a manifest, a zip or the link is set with `textContent`, never as HTML.
- `prefers-reduced-motion`: no tweens, no spread, no bar animation, and cinematic mode cuts without moving, as in 17.7.
- Every HUD control works with the keyboard, has a visible focus ring and an accessible name. The existing test `every HUD button has an accessible name` must keep passing.
- Keys in PRD 6.10 and 16.8 keep working. Piece keys (arrows, `Q`, `E`, Delete, Backspace) act only while a piece or a model is selected, and never while focus is in an `input` or `textarea` or on the time slider. `C` follows the same focus rule.
- The Poliigon example zips in `C:\Users\Zainal Abidin\Downloads\` are for manual checks only. Never copy them into the repo.
- `npm test` takes about 40 minutes on 2 workers on Ahmad's machine. During a task, run only that task's spec file, for example `npx playwright test tests/furniture.spec.ts -g "move"`. Run the full suite in Task 14, in the background.
- Never leave a process on port 5174. Timeouts that pass when run alone are machine load.
- Commit messages end with the `Co-Authored-By` line the session gives.

## Review Focus

1. Making pieces must not change what the rooms look like. UVs are computed in metres from the baked world position, then the geometry is moved back to the piece's local frame. The four room screenshots must match. Test in Task 2.
2. Moving, turning, removing and adding must all be undo steps whose link strings differ. Undo compares link strings, so a step that changes nothing in the link is skipped silently. Test in Task 4.
3. Dragging a piece over a wall, the sky, another piece or off the ground. It stays at its last good spot and the link never holds `NaN`. Test in Task 4.
4. A rock built at 0.6 rad. Its first `E` press must give offset 15, not a snap to the grid. Test in Task 4.
5. A placed model on a table that then moves, is removed or is put back. It drops to the fixed ground, in the same undo step, and a later undo puts both back. Test in Task 5.
6. Lamp lights follow their pieces, and the light count never changes (`LAMP_POOL`), so switching rooms does not recompile shaders. Test in Task 1 and Task 4.
7. Mood readings are exactly 100 in total, and a room with an upload that has no mood values yet does not crash or show `NaN`. Test in Task 7.
8. Cinematic mode must put back the camera, time and HDRI turn after any way of stopping (click, drag, touch, any key, room switch), and must leave the link and undo as they were. Test in Task 11.

---

## File structure

| File | Status | Responsibility |
| --- | --- | --- |
| `src/rooms/parts.ts` | Modify | `roomKit.piece(...)`: one piece as a group with an id, home, lamp lights and attachments. `roomKit.fixed(...)` marks fixed ground. `finish()` returns `pieces`, `types`, `bounds` and `lampPositions()` |
| `src/rooms/index.ts` | Modify | `BuiltRoom` gains `pieces`, `types`, `bounds`, `ground`, `lampPositions()` |
| `src/rooms/{living,bedroom,bathroom,garden}.ts` | Modify | Furniture built as pieces. Shell stays as `add`. Each room gets `shots` for cinematic mode |
| `src/furniture/state.ts` | Create | `FurnitureState` helpers: apply to a room, snapshot, put back, count added, ground height, drop models. No three.js import beyond types |
| `src/furniture/edit.ts` | Create | Select, drag, turn, remove, keys, bar, hover tooltip. Lazy |
| `src/furniture/tab.ts` | Create | The Furniture tab swatches and "Put furniture back". Lazy |
| `src/furniture/thumbs.ts` | Create | Renders a piece type's 256 px thumbnail once. Lazy |
| `src/state.ts` | Modify | `RoomState.furniture`. Link keys `f`, `fr`, `fa` |
| `src/mood.ts` | Create | Pure: surface areas to weights, `L W S`, scores, percentages, sentence. Named constants |
| `src/recipes.ts` | Create | Pure: match a room against a recipe, list a recipe's changes |
| `src/cinematic.ts` | Create | The shot runner. Lazy |
| `src/uploads/mood.ts` | Create | Mood values from a stored colour and ORM blob. Lazy |
| `src/uploads/{texture,store,library,types}.ts` | Modify | `mood` on uploads, backfill for old uploads |
| `scripts/mood-values.mjs` | Create | Mood values from raw maps with sharp. Used by both build scripts |
| `scripts/build-textures.mjs`, `scripts/make-fixtures.mjs` | Modify | Write `mood` into the manifest. Check recipes |
| `scripts/build-models.mjs` | Modify | Strip textures from the rock models |
| `src/textures/{free,fixture,premium}.json` | Modify | `mood`, `recipes`, the 3 new free textures |
| `src/manifest.d.ts` | Modify | `mood` and `recipes` types |
| `src/hud.ts`, `src/hud.css`, `index.html` | Modify | Furniture tab button, meter, Looks row, slot panel pieces, cinematic toast, help |
| `src/toolbar.ts` | Modify | Cinematic button |
| `src/daylight.ts` | Modify | `setLamps(positions)`, `sunHeight()` for the meter |
| `src/main.ts` | Modify | Sessions with furniture, restore, meter updates, recipes, cinematic wiring |
| `tests/furniture.spec.ts` | Create | App tests for 17.3, 17.4 and 17.8 |
| `tests/looks.spec.ts` | Create | App tests for the meter and recipes (17.5, 17.6) |
| `tests/cinematic.spec.ts` | Create | App tests for 17.7 |
| `tests/units.spec.ts` | Modify | State, mood maths, recipes and mood-value tests |
| `tests/build.spec.ts` | Modify | Start-up budget against v3, lazy chunks, recipe check, rock sizes |
| `README.md`, `docs/PRD.md` | Modify | Task 14: measured numbers, readings, how to use v4 |

---

## Milestone 1: Pieces

PRD 17.12 milestone 1. Nothing changes on screen. This is the refactor everything else stands on.

### Task 1: Pieces in the room kit, and the Living room

**Files:**
- Modify: `src/rooms/parts.ts`, `src/rooms/index.ts`, `src/rooms/living.ts`, `src/daylight.ts`, `src/main.ts`
- Test: `tests/units.spec.ts`, `tests/showroom.spec.ts` (existing screenshots)

**Interfaces:**
- Produces in `parts.ts`:
  - `type Piece = { id: string; type: string; name: string; group: Group; home: { x: number; z: number; turn: number }; ground: 'any' | 'lawn-path'; lamp: boolean }`
  - `type PieceType = { type: string; name: string; lamp: boolean; make(): Promise<Group> }`. `lamp` is true when the piece's group has a mesh with the shared `shade` material, worked out when the piece is built, so the floor lamp, the dining table (pendant), the nightstands, the desk and the path lights count toward `LAMP_POOL`.
  - `roomKit(...).piece(id: string, type: string, name: string, parts: Part[], x = 0, z = 0, rotY = 0, opts?: { ground?: 'any' | 'lawn-path'; models?: ModelSpec[] }): Piece`. `id` is stable and unique in the room (`sofa`, `chair-1`). The parts are built the same way as for `add`. A piece's group holds its meshes, at the group's position `(x, 0, z)` and `rotation.y = rotY`. Meshes keep `userData.slot`. The group has `userData.piece = id`.
  - `opts.models`: Poly Haven models that move with the piece (`{ id, x, y, z, rotY, scale, slot? }`, in the piece's local frame). They load through the same code as `place`, and the piece's `group` takes them when loaded. A model with a `slot` (a rock) keeps its triplanar material.
  - `roomKit(...).fixedGround(parts: Part[], x = 0, z = 0)`: like `add`, and also records the meshes as fixed ground (floor, lawn, deck, step, path slabs).
  - `finish()` also returns `pieces: Piece[]`, `types: PieceType[]`, `bounds: { x0: number; x1: number; z0: number; z1: number }` (the fixed floor box itself, set per room, checked with 1 cm to spare), `ground: Object3D[]` (the fixed ground meshes) and `lampPositions(): Vector3[]`, the world centre of every shade mesh in the room's current pieces and fixed shell.
  - `types` has one entry per distinct piece type; `make()` builds a fresh copy of a piece's group.
- `BuiltRoom` in `index.ts` gains the same four fields. `lamps` stays as a getter that calls `lampPositions()`, so `daylight.ts` keeps working.
- `daylight.setLamps(positions: Vector3[]): void`: sets the lamp light positions and counts. Throws the existing `LAMP_POOL` error if there are more.
- UVs: `add` bakes the rotation and position into the geometry, then `metreUVs(geometry)`. `piece` does the same, then moves the geometry back by `(-x, 0, -z)` and rotates it by `-rotY`, keeping the UVs it just made. That keeps every texture exactly where it is today (Review Focus 1).
- Living room pieces (PRD 17.3): `sofa` (with its two scatter cushions), `armchair`, `coffee-table` (with `potted_plant_04` in `models`), `rug`, `pouf`, `sideboard`, `floor-lamp`, `dining-table` (with the pendant), `chair-1` to `chair-4`. The slat wall and shell stay in `add`. Floor boxes use `fixedGround`.
- `bounds` for the Living room: x from -3.5 to 3.5, z from -2.5 to 2.5 (the floor box). The built sideboard (x -3.25) and far dining chairs (z 2.25) are inside it.

- [ ] **Step 1: Write the failing tests**

Add to `tests/units.spec.ts`, using its `run` helper:

```ts
test('pieces: the Living room is built from pieces, with lamps and ground', async ({ page }) => {
  // Open the app, then through the showroom hook read the active room's built room.
  // Expect: pieces has 12 entries with ids sofa, armchair, coffee-table, rug, pouf, sideboard, floor-lamp,
  // dining-table, chair-1 to chair-4; every piece group has userData.piece equal to its id;
  // the fixed shell has no userData.piece; ground has at least one mesh; bounds is a finite box;
  // lampPositions() has 2 entries (floor lamp, pendant) and moving the floor-lamp group by +1 on x
  // moves one of them by +1 on x; types has one entry per distinct type (chair appears once).
});
```

Write it in full, with these assertions. Add a fixture-mode hook in `main.ts` next to `showroom`: `rooms: () => active.built`.

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/units.spec.ts -g "pieces:"`
Expected: FAIL, because `built.pieces` is undefined.

- [ ] **Step 3: Write `piece`, `fixedGround`, `finish` and `setLamps`, and rebuild the Living room with them**

- [ ] **Step 4: Run it and the Living room screenshot**

Run: `npx playwright test tests/units.spec.ts -g "pieces:"` then `npx playwright test tests/showroom.spec.ts -g "screenshot.*living|living.*screenshot"`
Expected: PASS. The Living room screenshot is unchanged. If it is not, UVs moved: fix `piece`, never the snapshot.

- [ ] **Step 5: Check the start-up size**

Run: `VITE_ASSET_SET=fixture npx vite build` and add up the entry script and the chunks `index.html` preloads. Write the number in the commit message. Expected: well under the limit.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "Build the Living room furniture as pieces with their own place and lamp lights"
```

---

### Task 2: Bedroom, Bathroom and Garden pieces

**Files:**
- Modify: `src/rooms/{bedroom,bathroom,garden}.ts`
- Test: `tests/units.spec.ts`, `tests/showroom.spec.ts` (existing screenshots)

**Interfaces:**
- Consumes: Task 1.
- Bedroom pieces: `bed` (bed, bedding, throw), `nightstand-1` and `nightstand-2` (each with its lamp), `rug`, `dresser`, `desk` (with the desk lamp), `desk-chair`. Bounds x -3 to 3, z -2.5 to 2.5.
- Bathroom pieces: `bathtub`, `toilet`, `vanity` (cabinet, doors, countertop, basin). The shower, towel rail, towels, wall lamp and mirror stay in `add` and `place`. Bounds x -2 to 2, z -1.75 to 1.75.
- Garden pieces: `table-set` (the Poly Haven set in `models`, plus the two seat pads), `rock-1` and `rock-2` (`rock_07` and `rock_09` with `slot: 'rocks'`, `ground: 'any'`), `shrub-1` (`shrub_02`), `planter` (`planter_box_01` with `shrub_03` in `models`), `path-light-1` to `path-light-4` (`ground: 'lawn-path'`, `lamp: true`). Lawn, deck, the step and path slabs use `fixedGround`. Bounds x -6 to 6, z -4 to 4 (the lawn).
- A rock keeps its built `rotY` (0.6 and 2.1) as the piece's `home.turn`. Piece groups for rocks hold meshes with `userData.slot = 'rocks'`, so `slotAt` and the outline still find them.

- [ ] **Step 1: Write the failing test**

Extend the test from Task 1. Add: every piece's built place `(home.x, home.z)` is inside its room's `bounds`, and a downward ray from there hits `built.ground` (so no piece is built where the ground check would refuse it). For each room, the expected piece ids and counts (Bedroom 7, Bathroom 3, Garden 9), the wall-mounted Bathroom items have no `userData.piece`, `lampPositions()` has 3 (Bedroom: two nightstand lamps and the desk lamp), 1 (Bathroom: the fixed wall lamp) and 4 (Garden: the path lights) entries, and no room has more lamps than 4.

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/units.spec.ts -g "pieces:"`
Expected: FAIL for the other three rooms.

- [ ] **Step 3: Rebuild the three rooms with pieces**

- [ ] **Step 4: Run the test and all four screenshots**

Run: `npx playwright test tests/units.spec.ts -g "pieces:"` then `npx playwright test tests/showroom.spec.ts -g "screenshot"`
Expected: PASS, and all four room screenshots unchanged.

- [ ] **Step 5: Run the v2 tests that touch room contents**

Run: `npx playwright test tests/showroom.spec.ts -g "room|surface|garden|snow|lamp|night"`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src tests
git commit -m "Build the Bedroom, Bathroom and Garden furniture as pieces"
```

---

## Milestone 2: Editing

### Task 3: Furniture in the share link

**Files:**
- Create: `src/furniture/state.ts`
- Modify: `src/state.ts`, `src/main.ts`
- Test: `tests/units.spec.ts`

**Interfaces:**
- Consumes: `Piece`, `BuiltRoom` (Tasks 1 and 2), `LAMP_POOL` through a new exported constant `LAMP_POOL` in `daylight.ts`.
- Produces in `src/furniture/state.ts` (no three.js import, so it can sit in the start-up chunk):
  - `type FurnitureState = { moved: Record<string, { x: number; z: number; turn: number }>; removed: string[]; added: { type: string; x: number; z: number; turn: number }[] }`
  - `emptyFurniture(): FurnitureState`
  - `LIMITS_FURNITURE = { added: 10, coord: 50 }`
  - `MESSAGES_FURNITURE = { cap: 'This room has 10 added pieces. Remove one first.', lamps: 'This room has 4 lamps. Remove one first.' }`
- `RoomState` gains `furniture: FurnitureState`.
- `toHash`: after the surfaces, one `f=<id>,<x>,<z>,<turn>` per moved piece in the order of the room's `pieces`, then one `fr=<id>` per removed piece in that order, then one `fa=<type>,<x>,<z>,<turn>` per added copy in adding order, then `m`, then `t`. x and z use `toFixed(2)` with the same `-0` handling as `m`. A moved piece at its built place and turn is not written.
- `fromHash(hash, uploads, pieces)`: the existing result gains `furniture: FurnitureState`. `fromHash` takes the room's piece ids, added types, bounds and the number of lamps the room already has from a new third argument `pieces: { ids: ReadonlySet<string>; types: ReadonlyMap<string, { lamp: boolean }>; bounds: Bounds; lamps?: number } | null` (`lamps` defaults to 0). With `null` (units that don't have a room) furniture keys are read without the room checks. Rules (PRD 17.8): an `f` or `fr` id not in `ids` is ignored; a value that isn't a number, an |x| or |z| over 50, a position outside `bounds`, or a turn that isn't a multiple of 15 from 0 to 345 ignores the entry; only the first 10 good `fa` count; a lamp `fa` past `LAMP_POOL` minus the room's lamps is ignored; a piece in both `f` and `fr` counts as removed.
- `main.ts` reads `pieces` from the room in the link before it calls `fromHash`. Because the room comes from the link, read the `room` key first with a small helper, then build the room, then parse the rest. Update every `RoomState` literal with `furniture: emptyFurniture()`.

- [ ] **Step 1: Write the failing test**

```ts
test('state: furniture in the link', async ({ page }) => {
  const r = await run(page, async () => {
    const s = await import('/src/state.ts');
    const f = await import('/src/furniture/state.ts');
    const pieces = { ids: new Set(['sofa', 'pouf']), types: new Map([['armchair', { lamp: false }], ['floor-lamp', { lamp: true }]]), bounds: { x0: -3.2, x1: 3.2, z0: -2.2, z1: 2.2 } };
    const base = { textures: {}, time: 12, snow: false, models: [], sky: null };
    const furniture = { moved: { sofa: { x: 1.2, z: -0.35, turn: 30 } }, removed: ['pouf'], added: [{ type: 'armchair', x: 0.5, z: 1, turn: 90 }] };
    return {
      out: s.toHash('living', { ...base, furniture }),
      none: s.toHash('living', { ...base, furniture: f.emptyFurniture() }),
      back: s.fromHash('#v=2&room=living&f=sofa,1.20,-0.35,30&fr=pouf&fa=armchair,0.50,1.00,90&t=12', new Set(), pieces).furniture,
      bad: s.fromHash('#v=2&room=living&f=nope,0,0,0&f=sofa,NaN,0,0&f=sofa,99,0,0&f=sofa,9,0,0&f=sofa,0,0,10&fr=nope&fa=sofa,0,0,0&fa=armchair,0,0,7', new Set(), pieces).furniture,
      eleven: s.fromHash(`#v=2&room=living&${Array.from({ length: 11 }, () => 'fa=armchair,0,0,0').join('&')}`, new Set(), pieces).furniture.added.length,
      both: s.fromHash('#v=2&room=living&f=pouf,1,1,15&fr=pouf', new Set(), pieces).furniture,
      lampCap: s.fromHash(`#v=2&room=living&${Array.from({ length: 4 }, () => 'fa=floor-lamp,0,0,0').join('&')}`, new Set(), { ...pieces, lamps: 2 }).furniture.added.length,
    };
  });
  expect(r.out).toBe('#v=2&room=living&f=sofa%2C1.20%2C-0.35%2C30&fr=pouf&fa=armchair%2C0.50%2C1.00%2C90&t=12');
  expect(r.none).toBe('#v=2&room=living&t=12');
  expect(r.back).toEqual({ moved: { sofa: { x: 1.2, z: -0.35, turn: 30 } }, removed: ['pouf'], added: [{ type: 'armchair', x: 0.5, z: 1, turn: 90 }] });
  expect(r.bad).toEqual({ moved: {}, removed: [], added: [] });
  expect(r.eleven).toBe(10);
  expect(r.both).toEqual({ moved: {}, removed: ['pouf'], added: [] });
  expect(r.lampCap).toBe(2);
});
```

The `lamps` field in the last case is how many lamps the room already has. Update the existing `state:` tests to expect `furniture` in their results.

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/units.spec.ts -g "state:"`
Expected: FAIL on the new fields.

- [ ] **Step 3: Write `src/furniture/state.ts` and change `src/state.ts`, `src/daylight.ts` and `src/main.ts`**

- [ ] **Step 4: Run the tests and check they pass, with the v3 link tests**

Run: `npx playwright test tests/units.spec.ts tests/uploads.spec.ts -g "state:|link|hash"`
Expected: PASS. A v3 link opens as before.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "Put moved, removed and added furniture in the share link"
```

---

### Task 4: Selecting, moving, turning and removing pieces

**Files:**
- Create: `src/furniture/edit.ts`
- Modify: `src/furniture/state.ts`, `src/main.ts`, `src/hud.ts`, `src/placement.ts`, `index.html`, `src/hud.css`, `tests/build.spec.ts`
- Test: `tests/furniture.spec.ts`, `tests/build.spec.ts`

**Interfaces:**
- Consumes: Tasks 1 to 3. `placement.ts`'s `surfaceAt`, `dropBelow`, `inside`, the `#model-bar`, the outline and the key handler from v3 (16.8).
- Produces in `edit.ts` (lazy):
  - `createFurniture({ camera, canvas, controls, getSession, onCommit, onSelect, toast }) => { hit(event: PointerEvent): Piece | null; select(id: string | null): void; startDrag(piece, event): void; turn(by: 15 | -15): void; move(dx: number, dz: number): void; remove(): void; apply(session, state: FurnitureState): void; selected(): string | null }`
  - Pieces and models share one selection: a `Selection = { kind: 'model'; index: number } | { kind: 'piece'; id: string } | null` in `main.ts`. `select` on either clears the other (PRD 17.3). The bar, the outline and the key handler read this one selection, and `placement.ts` and `edit.ts` supply `turn`, `move` and `remove` for their own kind.
  - `groundAt(session, x, z, piece): number | null` in `edit.ts` (so `state.ts` stays free of three.js): the height of the fixed ground under `(x, z)`, by a downward ray against `built.ground` only, or `null` if there is none or the piece is a `lawn-path` piece and the hit is not lawn or path. A drag, a move key and a restore all use it, so a piece never stands on furniture.
  - A drag: `pointerdown` on a piece mesh (found through `userData.piece` on the mesh or its parents) sets `controls.enabled = false`. Each `pointermove` casts a ray from the camera through the pointer onto `built.ground`, checks `bounds`, and moves the piece group to that `(x, z)` with `y` from `groundAt`. A miss leaves it at its last good spot. `pointerup` enables controls and commits once if the piece moved. A press shorter than 5 px selects it. Only the primary button and the pointer that started the drag count (v3 final-review fixes).
  - Turn: the piece group's `rotation.y` is `home.turn + offset`, offset in 15° steps, stored as `offset` degrees in the state (0 to 345). Arrow keys call `move` in camera-relative steps of 0.1 m, then check `bounds` and `groundAt`. Nothing moves if either fails.
  - Remove: sets the group invisible, takes its lamp out of `lampPositions()` and `daylight.setLamps`, takes its models out of the surface picking, and adds the id to `removed`. For an added copy it deletes the copy.
  - Surface selection: a short click on a piece selects the piece and also calls the existing `select(slot)` for the mesh's slot, if it has one.
  - The tooltip is "<piece name> · drag to move" (set with `textContent`).
- Slot panel: `hud.setPieces(items: { id: string; name: string }[], selected: string | null)` adds one `.slot.piece` button per present piece, under the models, named by the piece's `name` and a count for repeated names ("Dining chair 1", "Dining chair 2"). Clicking or Enter selects it.
- Idle fetch: after the first frame, `requestIdleCallback(() => import('./furniture/edit'))` (a `setTimeout` of 2 s where it is missing) so the first press doesn't wait. `pointerdown` on a piece before it is ready waits for the import and then starts the drag.
- `RoomSession` gains `furniture: FurnitureState`. `snapshot()` writes it. `restore()` applies it through `edit.apply`, which sets each piece's place and turn from the state, hides removed ones, removes copies that aren't in the state and makes copies that are.
- `edit.ts` is lazy, but a link or an undo step can need `apply` at once. So `createSession` and `restore()` fetch `edit.ts` with `import()` whenever the state they apply, or the room's current furniture, is not empty, and `createSession` pushes that promise into `session.loads` so the loader waits for it, as v3 did for uploads. A link with no furniture keys never loads it.
- Build test: `tests/build.spec.ts` gets `ENTRY_BYTES_V3 = 916121` (with commit `0806b90` in a comment) and the limit `ENTRY_BYTES_V3 + 30 * 1024`. Keep the V2 constant in a comment. It also checks that `src/furniture/` code is not in the entry chunk (search for the name of a function that only `edit.ts` has).

- [ ] **Step 1: Write the failing app tests in `tests/furniture.spec.ts`**

Copy the `open` and `hash` helpers from `tests/uploads.spec.ts`. Add a fixture-mode hook in `main.ts` next to `showroom`: `pieces: () => active.built.pieces.map((p) => ({ id: p.id, x: p.group.position.x, z: p.group.position.z, y: p.group.position.y, turn: p.group.rotation.y }))`.

- `a piece can be dragged to a new spot, as one undo step`: drag the Living room sofa 100 px right. Expect `f=sofa,` in the hash with a new x, the camera position unchanged, and exactly one more undo step. Undo, and expect no `f=`.
- `keys move, turn and remove a selected piece, one undo step each`: click the armchair, press ArrowUp, `E`, `E`, `Q`, Delete. Expect the hash after each press (an `f` for the armchair with turn 15, then 30, then 15, then `fr=armchair` and no `f=armchair`) and 5 more undo steps.
- `a rock's first turn is 15 degrees from where it was built` (Review Focus 4): in the Garden click a rock, press `E`, and expect `f=rock-1,` with turn `15` and the rock's `rotation.y` equal to its built value plus 15° in radians.
- `a piece stays at its last good spot over a wall, the sky and off the ground` (Review Focus 3): drag the Living room sofa to the top of the canvas, then past the plinth edge. Expect its position unchanged and no `NaN` in the hash.
- `pieces that sit on others move with them`: drag the coffee table and expect the plant model's world position to move by the same amount. Drag a nightstand and expect its lamp light position to move (`lampPositions()`).
- `a path light stays on the lawn or the path` and `the table set can go from the deck to the lawn`: in the Garden, drag each.
- `the wall-mounted Bathroom items are not pieces`: click the mirror, the towel and the shower screen, and expect no piece to be selected and no bar.
- `a removed lamp's light is gone`: remove the floor lamp and expect `lampPositions()` to have one fewer entry.
- `pieces are listed in the slot panel and can be picked with the keyboard`: expect `.slot.piece` buttons including "Dining chair 1" and "Dining chair 2", focus one with Tab, press Enter, expect the bar visible, and `E` to change only that piece.
- `selecting a piece clears the selected model and the other way round`.
- `arrow keys on the time slider don't move a selected piece`, and `Esc deselects`.
- `a link with f, fr and fa restores the room after a reload, before the loader finishes`, `undo after a reload still restores a piece`, and `a v3 link opens as before and does not fetch the editing code` (check the network log).
- `on a narrow screen a tapped piece shows the bar` at 375 × 812 with `hasTouch: true`: the bar is inside the viewport and does not overlap `#tray`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/furniture.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `edit.ts` and wire it in `main.ts`, `hud.ts` and `placement.ts`**

Reuse the v3 bar, outline, key handler and pointer rules. Do not copy `placement.ts`: pull what is shared (the ray helpers, the bar position, the key map) into functions both files call.

- [ ] **Step 4: Run them and check they pass, with the v3 model tests and the v2 keys tests**

Run: `npx playwright test tests/furniture.spec.ts tests/uploads.spec.ts tests/build.spec.ts -g "piece|model|keys|accessible name|375|start-up"`
Expected: PASS. Write the start-up size in the commit message. If it is over, move code behind `import()` before committing.

- [ ] **Step 5: Commit**

```bash
git add src index.html tests
git commit -m "Select, move, turn and remove built-in furniture"
```

---

### Task 5: The Furniture tab, adding pieces and putting furniture back

**Files:**
- Create: `src/furniture/tab.ts`, `src/furniture/thumbs.ts`
- Modify: `src/furniture/edit.ts`, `src/furniture/state.ts`, `src/hud.ts`, `src/main.ts`, `index.html`, `src/hud.css`
- Test: `tests/furniture.spec.ts`

**Interfaces:**
- Consumes: Tasks 1 to 4. `PieceType.make()`, the `MODEL_DRAG_TYPE` pattern from v3.
- Produces:
  - `FURNITURE_DRAG_TYPE = 'text/x-asset-showroom-piece'` in `types.ts`.
  - `createFurnitureTab({ onAdd, onReset }) => { setTypes(types: { type: string; name: string; lamp: boolean }[]): void; setThumb(type: string, url: string): void; element: HTMLElement }`. It draws into `#furniture-swatches`: one swatch per type with its thumbnail and name, draggable with `FURNITURE_DRAG_TYPE` and the type, plus a "Put furniture back" button at the top.
  - `renderThumb(renderer, type: PieceType): Promise<string>`: a 256 × 256 render with the app's renderer, `RoomEnvironment` and a camera framing the piece's bounding box, once per type per page, as `src/uploads/model.ts` does for models. It returns an object URL.
  - `hud.ts`: a "Furniture" tab button before "Uploads", never disabled. While it shows, the bundled and upload swatches hide and `#furniture-swatches` shows.
  - `add(type, at: Vector3 | null)` in `edit.ts`: makes the piece with `types.make()`, puts it at `at` (the drop point or the middle of the view) if that is fixed ground and inside `bounds`, otherwise at `floorCentre`. Adds it to `added`, selects it, commits once. At 10 added: `MESSAGES_FURNITURE.cap`, nothing added. A lamp type when the room already has 4 lamps (counting placed lamps, added lamps and the fixed shell's): `MESSAGES_FURNITURE.lamps`, nothing added.
  - A built piece that was removed is not in the tab as a separate swatch. Clicking its type's swatch while a built piece of that type is removed puts that piece back at its built place and turn, and does not count toward 10. Adding when none are removed adds a copy.
  - `reset(session)`: sets `moved = {}`, `removed = []`, `added = []`, applies them, drops models (below) and commits once.
  - Models on pieces: before a change that moves or removes a piece, or before a reset, cast a ray down from each placed model's position and note which piece (if any) it hits first. After the change, only the models that stood on a piece that changed get `y` from `groundAt` at their `x` and `z`. A model on the ground, or on a piece that did not change, stays put. This happens inside the same `commit`, so one undo step covers both (Review Focus 5).
  - The canvas `dragover` handler calls `preventDefault` for `FURNITURE_DRAG_TYPE` too.

- [ ] **Step 1: Write the failing app tests**

- `the Furniture tab lists the room's own types`: in the Living room expect swatches including "Sofa" and "Dining chair", no "Bathtub". Switch to the Bathroom and expect "Bathtub" and no "Sofa". The tab is never dimmed while a surface is selected.
- `clicking a swatch adds a copy in the middle of the view, or the floor centre`: click "Armchair", expect one `fa=armchair,` and the copy selected. Turn the camera so the middle of the view is the back wall and click again, and expect the second copy at the room's `floorCentre`.
- `dragging a swatch onto the floor adds a copy there`.
- `the 11th added piece is refused`: add 10, click again, expect "This room has 10 added pieces. Remove one first." and 10 `fa=` in the hash.
- `a lamp past the lamp limit is refused`: in the Garden add path lights until "This room has 4 lamps. Remove one first." shows. In the Living room (2 lamps) it takes 2 more.
- `a removed built piece comes back from its swatch without counting`: remove the pouf, click "Pouf", expect no `fr=pouf`, no `fa=pouf`, and the pouf at its built place.
- `Put furniture back is one undo step`: move two pieces, remove one, add one, click the button, expect the link to have no `f`, `fr` or `fa`, then one undo and expect them all back.
- `a model on a table drops when the table moves, is removed, or is put back` (Review Focus 5): upload `model-glb.zip` (the v3 fixture), place it on the coffee table by dragging it there, then drag the coffee table away. Expect the model's `y` back to 0 in the same undo step as the table's `f=`. Undo once and expect both back.
- `a model on a piece that did not move stays put`: put a model on the sideboard, move the sofa, and expect the model's `y` unchanged.
- `added pieces come back after a reload`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/furniture.spec.ts -g "Furniture tab|swatch|11th|lamp past|removed built|put back|Put furniture back|drops|reload"`
Expected: FAIL.

- [ ] **Step 3: Implement it**

- [ ] **Step 4: Run them and check they pass, with the v3 tab and model tests**

Run: `npx playwright test tests/furniture.spec.ts tests/uploads.spec.ts -g "Furniture|piece|model|Uploads tab|tray tab"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src index.html tests
git commit -m "Add a Furniture tab to add pieces, put removed ones back and reset the room"
```

---

## Milestone 3: Mood meter

### Task 6: Mood values for textures and uploads, and three more free textures

**Files:**
- Create: `scripts/mood-values.mjs`, `src/uploads/mood.ts`
- Modify: `scripts/build-textures.mjs`, `scripts/make-fixtures.mjs`, `src/textures/free.json`, `src/textures/fixture.json`, `src/manifest.d.ts`, `src/uploads/{types,store,texture,library}.ts`, `textures-built/free/` (3 new folders)
- Test: `tests/units.spec.ts`, `tests/build.spec.ts`

**Interfaces:**
- Produces:
  - `moodValues(colorPath: string, roughnessPath: string | null, category: string): Promise<{ l: number; w: number; s: number }>` in `scripts/mood-values.mjs`: scales the colour map to 64 × 64 with sharp, takes the mean R, G and B, and applies the formulas in PRD 17.6. Category bases are the named constants `CATEGORY_SOFTNESS = { fabric: 0.9, wall: 0.6, ground: 0.6, wood: 0.5, stone: 0.25 }`, shared with `src/mood.ts` by copying the numbers (the script is Node, the app is TypeScript, and a test checks they agree).
  - `build-textures.mjs`: after building a texture, computes its `mood` and writes it into the set's manifest, keeping the file's other fields and key order. It works with a slug (set check skipped) and without.
  - `make-fixtures.mjs`: writes `mood` for each fixture texture from its known flat colour, so fixture readings are fixed.
  - `TextureInfo` in `manifest.d.ts` gains `mood: { l: number; w: number; s: number }`.
  - Uploads: `UploadMeta` gains `mood?: { l: number; w: number; s: number }`. `processTexture` returns `mood` from the colour map (64 × 64 canvas) and the ORM map's green mean, with category base 0.5. `store.ts` gains `setMood(id, mood): Promise<void>`. `library.ts` finds metas with no `mood` on load and backfills them through `import('./mood')`, one at a time, without blocking: `library.mood(id): { l, w, s }` returns the stored values or `{ l: 0.5, w: 0.5, s: 0.5 }`, and `library.onMood(cb)` calls back after each backfill so the meter can redraw.
- The 3 new free textures (PRD 17.10): `concrete-wall-stones` (10394), `concrete-worn` (8690), `wood-exterior` (10650). The names, URLs, sizes and proposed categories are in PRD 17.10 (looked up by id on 25 Nov 2026). Two of them are labelled Premium on Poliigon. **Ask Ahmad to confirm the names and categories, and whether Premium textures go in the free set, before the manifest entry is written** (PRD 17.13). If he has not answered, stop and report. Built with `npm run textures -- free <slug>` for each, committed with their `thumb.webp`. Check the set check is not run for a slug.

- [ ] **Step 1: Write the failing tests**

- `mood values: a flat colour gives known values`: for the fixture textures, `moodValues` returns the numbers the formulas give (for `#c86432` with roughness mid-grey and category wood: `l = 0.2126*0.784 + 0.7152*0.392 + 0.0722*0.196` and so on, to 2 decimals), and `w` is 1 for a strongly red-over-blue colour and 0 for the opposite.
- `mood values: the app and the script agree on category bases`: read `CATEGORY_SOFTNESS` from `scripts/mood-values.mjs` and from `src/mood.ts` (Task 7 creates it; this test is added there and run again) and expect them equal.
- `uploads: a texture upload stores its mood values`: process `texture-metal.zip`. Expect `mood` with `l` close to the colour's lightness (±0.03) and `s` close to the roughness mean (±0.03).
- `uploads: an upload without mood values is backfilled`: put an upload with no `mood` in the store, load the library, expect `library.mood(id)` to be `{0.5, 0.5, 0.5}` first and the real values after `onMood` fires, and expect the store to hold them after a reload.
- `build: every texture in every set has mood values`: for `free`, `fixture` and `premium` manifests, each texture has `mood` with three numbers from 0 to 1.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/units.spec.ts tests/build.spec.ts -g "mood"`
Expected: FAIL.

- [ ] **Step 3: Write the script, the fixture change, the upload change and the library backfill**

- [ ] **Step 4: Build the 3 new free textures and the fixture set**

Run: `npm run textures -- free concrete-wall-stones`, then the same for `concrete-worn` and `wood-exterior`, then `npm run textures -- fixture`.
Expected: the three new folders in `textures-built/free/`, and `mood` in `free.json` and `fixture.json` for every texture. `npm run textures -- free` (no slug) still stops at the set check with `garden/ground` only.

- [ ] **Step 5: Run the tests and check they pass, with the v3 upload tests**

Run: `npx playwright test tests/units.spec.ts tests/build.spec.ts tests/uploads.spec.ts -g "mood|uploads:|texture"`
Expected: PASS. Write the new thumbnail sizes in the commit message.

- [ ] **Step 6: Commit**

```bash
git add scripts src textures-built tests
git commit -m "Work out mood values for every texture and upload, and add three free textures"
```

---

### Task 7: The mood maths and the sentence

**Files:**
- Create: `src/mood.ts`
- Modify: `src/daylight.ts`, `src/furniture/state.ts`
- Test: `tests/units.spec.ts`

**Interfaces:**
- Consumes: `mood` on textures and uploads (Task 6), pieces (Task 1).
- Produces in `src/mood.ts` (pure, no three.js import):
  - Constants: `CATEGORY_SOFTNESS`, `WARMTH_DIVISOR = 128`, `EPS = 0.02`, `GLOW_BASE = 0.3`, `GLOW_SPAN = 0.7`, `CLOSE_POINTS = 15`, `NAMED_MIN_SHARE = 0.05`.
  - `type Surface = { slot: string; slotName: string; textureName: string; area: number; l: number; w: number; s: number }`
  - `type Light = { d: number; lamps: number; hdri: boolean; hours: number }`
  - `type Reading = { cozy: number; bright: number; moody: number; winner: 'cozy' | 'bright' | 'moody'; runnerUp: 'cozy' | 'bright' | 'moody' | null; sentence: string }`
  - `read(surfaces: Surface[], light: Light): Reading`: the maths in PRD 17.6. Percentages are integers that add up to exactly 100 (largest remainder). `sentence` follows the form and the light words in 17.6, names the two surfaces with the biggest push (area share times its term) that are at least `NAMED_MIN_SHARE`, and adds ", with some <runner-up>" within `CLOSE_POINTS`. A room with no surface over the minimum names none and says "It reads <mood>."
  - `sunStrength(elevationRadians: number): number`: `clamp(sin(e), 0, 1)`. `hdriStrength(sun: SkySun): number`: the same from the stored direction's `y`, or 0.5 for `null`.
- In `src/furniture/state.ts` (or a small `src/areas.ts`): `surfaceAreas(group: Object3D): Record<string, number>` sums the triangle areas, in world space, of meshes with `userData.slot`, caching the result per piece group in `userData.areas` and recomputing only for a changed scale. The room's weights are the fixed shell's areas plus the areas of pieces that are present (not removed) and added copies. Placed models are not counted.
- `daylight.sunHeight(): number` returns `sunStrength` of the current drawn sun, or `hdriStrength` under an HDRI. `daylight.lampFactor(): number` returns the `lampsOn` factor now (0 under an HDRI).

- [ ] **Step 1: Write the failing tests**

```ts
test('mood: a known room gives known scores that add up to 100', async ({ page }) => {
  const r = await run(page, async () => {
    const m = await import('/src/mood.ts');
    const s = (slot: string, area: number, l: number, w: number, sv: number) => ({ slot, slotName: slot, textureName: `${slot} tex`, area, l, w, s: sv });
    const light = (d: number, lamps: number, hours: number) => ({ d, lamps, hdri: false, hours });
    const room = [s('floor', 10, 0.8, 0.4, 0.3), s('walls', 20, 0.9, 0.5, 0.5)];
    const dark = [s('floor', 10, 0.1, 0.8, 0.9), s('walls', 20, 0.15, 0.7, 0.6)];
    const day = m.read(room, light(1, 0, 12));
    const night = m.read(dark, light(0, 1, 21));
    return {
      day, night,
      sum: [m.read(room, light(0.37, 0, 17)), m.read(dark, light(0.5, 0, 10)), day, night].map((x) => x.cozy + x.bright + x.moody),
      empty: m.read([], light(1, 0, 12)),
    };
  });
  expect(r.day.winner).toBe('bright');
  expect(r.night.winner).toBe('moody');
  expect(r.sum).toEqual([100, 100, 100, 100]);
  expect(r.day.sentence).toMatch(/midday sun\. It reads bright/);
  expect(r.night.sentence).toMatch(/lamplight\. It reads moody/);
  expect(Number.isFinite(r.empty.cozy)).toBe(true);
});

test('mood: sentence names the two biggest pushes, skips small surfaces, adds the runner-up', async ({ page }) => {
  // Three surfaces of 50%, 47% and 3% of the area: the sentence names the first two only.
  // Two moods within 15 points add ", with some <runner-up>"; far apart ones don't.
  // An HDRI light says "the sky's light". Names are returned as given (no HTML).
});

test('mood: sun strength and HDRI strength', async ({ page }) => {
  // sunStrength(0) is 0, sunStrength(PI / 2) is 1, below the horizon is 0.
  // hdriStrength({ direction: [0, 0.5, 0.87], color: [1, 1, 1] }) is 0.5; hdriStrength(null) is 0.5.
});

test('mood: removing a piece changes the area weights', async ({ page }) => {
  // In the Living room (through the rooms hook), surfaceAreas of the fixed shell plus all pieces gives an
  // Upholstery area above 0. Without the sofa, armchair and 4 chairs it is 0. Placed models add nothing.
});
```

Write the second to fourth tests in full, with these assertions. Also add the test from Task 6 that compares the category bases.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/units.spec.ts -g "mood:"`
Expected: FAIL.

- [ ] **Step 3: Write `src/mood.ts` and the area and light helpers**

- [ ] **Step 4: Run them and check they pass**

Run: `npx playwright test tests/units.spec.ts -g "mood"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "Work out the mood of a room from its surfaces and light, with an explaining sentence"
```

---

### Task 8: The meter in the HUD

**Files:**
- Modify: `src/hud.ts`, `src/hud.css`, `index.html`, `src/main.ts`
- Test: `tests/looks.spec.ts`

**Interfaces:**
- Consumes: `read`, `Surface`, `Light` (Task 7), `library.mood`, `library.onMood` (Task 6), `FurnitureState`.
- Produces:
  - `hud.setMood(reading: Reading | null)`: updates three tiles (`#mood-cozy`, `#mood-bright`, `#mood-moody`) with the percentage and a bar width, marks the winner (`aria-current`), and sets `#mood-sentence` with `textContent`. The tiles are in a `role="group"` with the accessible name "Mood", and the sentence is in a `role="status"` region that is polite and does not interrupt.
  - `main.ts` builds the `Surface[]` list: for each slot of the room, its current texture's name and `mood` (from the manifest, or `library.mood(id)` for an upload, or the placeholder colour's values for a texture still loading), and its area weight from Task 7. It calls `read` through a throttled `updateMood()` (at most 10 a second) on: a texture change, a time change or tween step, a sky change, a room switch, a furniture change, a recipe and `library.onMood`.
  - `Light.d` is `daylight.sunHeight()`, `lamps` is `daylight.lampFactor()`, `hdri` is whether a sky is on, and `hours` is the time.
  - At 900 px and below: the meter shows the winner and its percentage only. The tiles and the sentence hide.
  - Bars animate their width over 0.6 s. With `prefers-reduced-motion` they don't.
  - The help text gets a "Mood" section saying the meter is a rule of thumb, not a measurement.
- Look: design the meter in the v2 HUD style with the impeccable skill. Neutral, no Poliigon branding, one accent colour.

- [ ] **Step 1: Write the failing app tests in `tests/looks.spec.ts`**

- `the meter shows three percentages that add up to 100 and a sentence`: open the Living room, read the three tile values, expect their sum to be 100 and `#mood-sentence` to be non-empty and to contain the name of a texture on a surface.
- `the meter changes when a surface or the time changes`: apply a darker fixture texture to the Floor and expect Bright to fall or Moody to rise. Click Night and expect Moody to be the winner.
- `the meter reads the new area when a piece is removed or added`: remove the sofa and expect the sentence not to name Upholstery. Add it back and expect it may again.
- `an upload with no mood yet reads as neutral, then updates`: upload `texture-metal.zip`, apply it to the Floor, expect no `NaN` in the tiles at any point.
- `the meter keeps working under an HDRI`: in the Garden, set the sky from `hdri-hdr.zip` and expect "the sky's light" in the sentence.
- `at 375 px the meter shows the winner only and does not overlap the tray`.
- `the meter is announced politely and its tiles have accessible names`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/looks.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Add the markup, style it, and wire it in `main.ts`**

- [ ] **Step 4: Run them and check they pass, with the v2 layout and accessibility tests**

Run: `npx playwright test tests/looks.spec.ts tests/showroom.spec.ts -g "meter|mood|accessible name|375 px|keys"`
Expected: PASS. Update screenshots only if the new meter is the only change, look at each image, and say so in the commit message.

- [ ] **Step 5: Commit**

```bash
git add src index.html tests
git commit -m "Show the mood meter and its sentence in the HUD"
```

---

## Milestone 4: Recipes

### Task 9: Recipes in the manifest, the set check, cards, and tuning

**Files:**
- Create: `src/recipes.ts`
- Modify: `scripts/build-textures.mjs`, `scripts/make-fixtures.mjs`, `src/textures/{free,fixture,premium}.json`, `src/manifest.d.ts`, `src/mood.ts`, `src/hud.ts`, `src/hud.css`, `index.html`, `src/main.ts`, `docs/PRD.md`
- Test: `tests/units.spec.ts`, `tests/build.spec.ts`, `tests/looks.spec.ts`

**Interfaces:**
- Consumes: Tasks 6 to 8.
- Produces:
  - Manifest `recipes` per set, per room, per `cozy | bright | moody`: `{ time: number; textures: Partial<Record<Slot, string>> }` (PRD 17.10). `RECIPE_TIMES = { cozy: 18.5, bright: 12, moody: 21 }` in `recipes.ts`; the manifest repeats them and the set check compares them.
  - `recipes.ts` (pure): `matches(recipe, textures: Partial<Record<Slot, string>>, time: number): boolean` (every listed surface equal, time within 0.01), `changes(recipe, textures): Partial<Record<Slot, string>>`, `RECIPE_NAMES = { cozy: 'Cozy', bright: 'Bright', moody: 'Moody' }`, `RECIPE_SUBTITLES = { cozy: 'golden hour', bright: 'midday', moody: 'after dark' }`.
  - The set check in `build-textures.mjs` fails with a clear message if a recipe lists a surface its room doesn't have, a slug not in the set, a texture its surface doesn't accept, or a time that isn't the one for its name. It runs without a slug only. A recipe that leaves out a surface is fine.
  - `applyRecipe(name)` in `main.ts`: through the existing `applyTexture` for each change and `setTime` for the time, as one `history.commit`. In the Garden under an HDRI it sets the sky to `null` first. It never touches `furniture`, `models` or `snow`.
  - `hud.setRecipes(cards: { key: string; name: string; subtitle: string; stripes: string[]; selected: boolean }[])` draws a "Looks" row in the daylight panel with 3 cards (5-stripe bar from the recipe's textures' thumbnail colours, name, subtitle). The selected card has `aria-pressed`. At 900 px and below the cards become 3 buttons in the tray.
- Tuning (do this inside the task, in this order):
  1. Write the fixture recipes and the fixture test below first, with the targets: Cozy reads cozy, Bright reads bright, Moody reads moody, in every room.
  2. Write the free-set recipes with the 8 textures. Free recipes can only differ in floors, walls, feature walls, vanity, countertop, path, deck, fence and rocks, and time (one fabric).
  3. If a target fails, change the constants in `src/mood.ts` (`GLOW_BASE`, `GLOW_SPAN`, `EPS`), not the recipes, for fixture recipes. For free recipes change the textures chosen. Never loosen the test.
  4. If no choice of free-set textures makes a free recipe read its own mood, stop and tell Ahmad. The likely cause is the single free fabric. Options: add free fabrics, or accept a weaker target for free recipes. Do not loosen the fixture test.
  5. Write each room's three readings for the free set and for the fixture set into PRD 17.6 as a table, with the date and the commit.

- [ ] **Step 1: Write the failing tests**

- `recipes: matches and changes`: `matches` is true only when every listed surface and the time agree; a recipe with `{}` textures matches on time alone.
- `build: recipes are valid in every set`: for each manifest, each room has all three recipes, times match, listed slugs exist and fit. A bad fixture manifest copy (in a temp folder) makes `build-textures.mjs` fail with the message naming the room, recipe and surface.
- `a recipe sets textures and time in one undo step`: in the Living room click Cozy and expect the floor and walls textures and the time to change, one more undo step, and undo to put all back.
- `a recipe leaves furniture, models and snow alone`: move a piece, place a model, switch snow on in the Garden, apply a recipe, and expect all of them unchanged.
- `a recipe puts the drawn sky back over an HDRI`: in the Garden with `hdri-hdr.zip` as the sky, click Cozy and expect no `sky=` in the hash and the clock enabled.
- `a recipe card is selected only while the room matches`: after Cozy, the Cozy card has `aria-pressed="true"`. Change the floor and expect none. Change it back and expect Cozy again.
- `each fixture recipe reads its own mood` (the tuning test): for each of the 4 rooms and each recipe, apply it, read the meter, and expect the winner to be the recipe's mood and the three values to add up to 100.
- `free recipes read their own mood`: through the app, import `/src/textures/free.json` and the built rooms' surface areas, and run `read` for each free recipe in each room (the areas do not depend on the set). Expect each to win its own mood. This is the check that stops the task if the free set is too narrow.
- `at 375 px the recipes are buttons in the tray and nothing overlaps`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/units.spec.ts tests/build.spec.ts tests/looks.spec.ts -g "recipe"`
Expected: FAIL.

- [ ] **Step 3: Write `recipes.ts`, the manifest recipes, the set check and the HUD, then tune as above**

Design the cards with the impeccable skill, in the v2 HUD style.

- [ ] **Step 4: Run them and check they pass, with the v2 texture and undo tests**

Run: `npx playwright test tests/units.spec.ts tests/build.spec.ts tests/looks.spec.ts tests/showroom.spec.ts -g "recipe|meter|mood|texture|undo|375 px"`
Expected: PASS.

- [ ] **Step 5: Record the readings in the PRD and commit**

Add the readings table to PRD 17.6.

```bash
git add scripts src docs tests
git commit -m "Add Cozy, Bright and Moody recipes, checked against the mood meter"
```

---

## Milestone 5: Cinematic camera

### Task 10: The shot runner

**Files:**
- Create: `src/cinematic.ts`
- Modify: `src/rooms/{living,bedroom,bathroom,garden}.ts`, `src/rooms/index.ts`
- Test: `tests/cinematic.spec.ts`

**Interfaces:**
- Consumes: the room `view`, `daylight`, the camera and controls in `main.ts`.
- Produces:
  - `BuiltRoom.shots: { position: Vector3; target: Vector3 }[]`: 4 to 6 per room, one from above, each inside the room's `view` limits (distance, azimuth) so the camera never goes inside a wall or below the plinth. A test checks every shot against the limits.
  - `createCinematic({ camera, controls, daylight, getRoom, onStop }) => { start(): void; stop(): void; running: boolean }` in `cinematic.ts` (lazy):
    - `start()` saves the camera position, target, the time and the HDRI turn, sets `controls.enabled = false`, and runs. Every 8 s it cuts to the next shot. The time goes from 6 to 22 over 60 s and repeats, through `daylight` without committing to history or the link. Under an HDRI the sky turns 0 to 360 over 60 s instead and the time is not touched. With `prefers-reduced-motion` the camera cuts and the time stays where it was.
    - `stop()` puts back the camera, target, time and HDRI turn exactly, enables controls and calls `onStop`.
    - It never calls `history.commit`, never writes the hash and never changes textures, furniture, models or snow. It keeps its own copy of the saved state and does not read the link.
    - A room switch while it runs stops it.
  - The state it saves and puts back is the one in the link (Review Focus 8): after `stop()`, `location.hash` equals the hash from before `start()`, and `canUndo` and `canRedo` are unchanged.

- [ ] **Step 1: Write the failing app tests in `tests/cinematic.spec.ts`**

Add a fixture-mode hook in `main.ts`: `cinematic: () => ({ running, shot })`.

- `every room has 4 to 6 shots, one from above, all inside the orbit limits`.
- `starting it moves the camera between shots and cycles the time without touching the link or undo`: record the hash and the undo state, start through the hook, wait for 2 shots, expect the camera to have moved, the time to have changed (drawn sky), the hash and `canUndo` unchanged.
- `stopping puts back the camera, the time and the HDRI turn`: set a camera spot and time, start, stop, expect them as before to 0.001. Repeat in the Garden with an HDRI sky turned to 90.
- `with reduced motion it cuts and the time stays`: `page.emulateMedia({ reducedMotion: 'reduce' })`.
- `switching rooms stops it`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/cinematic.spec.ts`
Expected: FAIL.

- [ ] **Step 3: Write the shots and `cinematic.ts`**

Pick each room's shots by looking at screenshots. Name them in a comment (`front corner`, `over the sofa`, `top down`).

- [ ] **Step 4: Run the tests and check they pass, and the start-up size**

Run: `npx playwright test tests/cinematic.spec.ts tests/build.spec.ts -g "cinematic|shots|start-up"`
Expected: PASS, and `src/cinematic.ts` is not in the entry chunk.

- [ ] **Step 5: Commit**

```bash
git add src tests
git commit -m "Run a cinematic camera that cuts between shots and cycles the time"
```

---

### Task 11: Cinematic button, key, toast and stopping

**Files:**
- Modify: `src/toolbar.ts`, `src/hud.ts`, `src/hud.css`, `index.html`, `src/main.ts`, `src/cinematic.ts`
- Test: `tests/cinematic.spec.ts`

**Interfaces:**
- Consumes: Task 10.
- Produces:
  - `toolbar.ts`: a Cinematic button (`data-action="cinematic"`, `aria-pressed`, `title` "Cinematic camera (C)"), `actions.cinematic`.
  - `C` starts and stops it, except while focus is in an `input` or `textarea`.
  - While it runs: the HUD hides as `/` does, a toast shows "Press any key to stop." that stays until it stops, and Copy link, Save picture, Undo and Redo do nothing.
  - Any `pointerdown`, `touchstart` or `keydown` on the window stops it. The key that stops it does nothing else (`preventDefault` and `stopPropagation` on that event, in the capture phase, so no other handler sees it).
  - `main.ts` loads `cinematic.ts` with `import()` on the first press of the button or `C`.
  - The help modal gets a "Cinematic camera" line and a `C` row in the keys table.

- [ ] **Step 1: Write the failing app tests**

- `C and the button start and stop it, and the HUD hides`: press `C`, expect the HUD hidden and the toast "Press any key to stop.". Press `C` again, expect the HUD back.
- `any key stops it and does nothing else` (Review Focus 8): start it, press `Q` with a piece selected, expect it to stop and the piece not to turn. Repeat with `Delete` and `Ctrl+Z`.
- `a click, a drag and a touch stop it`.
- `C does nothing while focus is in a size field`.
- `Copy link and Save picture do nothing while it runs`.
- `the toolbar button has an accessible name and a pressed state`.
- `the help lists C`.

- [ ] **Step 2: Run them and check they fail**

Run: `npx playwright test tests/cinematic.spec.ts -g "C and the button|any key|click, a drag|size field|Copy link|accessible|help lists"`
Expected: FAIL.

- [ ] **Step 3: Implement it**

- [ ] **Step 4: Run them and check they pass, with the v2 keys and toolbar tests**

Run: `npx playwright test tests/cinematic.spec.ts tests/showroom.spec.ts -g "cinematic|keys|accessible name|toolbar|375 px"`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src index.html tests
git commit -m "Start the cinematic camera from the toolbar or with C, and stop it on any input"
```

---

## Milestone 6: Finish

### Task 12: Trim the rock textures

**Files:**
- Modify: `scripts/build-models.mjs`, `models-built/rock_07.glb`, `models-built/rock_09.glb`
- Test: `tests/build.spec.ts`, `tests/showroom.spec.ts` (garden screenshot)

**Interfaces:**
- Consumes: the Rocks surface replaces the rock models' material with triplanar mapping (PRD 15.9), so their own textures never show.
- Produces: `build-models.mjs` removes every texture from models marked `"stripTextures": true` in a new list in the script (`rock_07`, `rock_09`), before compressing. The meshes keep their geometry and UVs. `npm run models` writes the new `.glb` files.
- Before and after sizes of each rock `.glb` go in the commit message. PRD 17.9 says the textures are 1,181,620 bytes. Check the saving matches within a few percent (the textures are compressed in the glb, so the saving can differ). Write the measured saving into PRD 17.9.

- [ ] **Step 1: Write the failing test**

`build: the rock models carry no textures`: read `models-built/rock_07.glb` and `rock_09.glb` with `GLTFLoader` in a unit run (or parse the glb JSON chunk) and expect `images` to be empty or missing, and the two files to be smaller than their v3 sizes (recorded in the test as constants from `git show 0806b90:models-built/...`).

- [ ] **Step 2: Run it and check it fails**

Run: `npx playwright test tests/build.spec.ts -g "rock models"`
Expected: FAIL.

- [ ] **Step 3: Change the script and run `npm run models`**

Run: `npm run models` (needs `toktx`; set `TOKTX` to `C:\Program Files\KTX-Software\bin\toktx.exe` if it is not on PATH).

- [ ] **Step 4: Run the test and the Garden screenshot**

Run: `npx playwright test tests/build.spec.ts -g "rock models"` then `npx playwright test tests/showroom.spec.ts -g "screenshot.*garden|garden.*screenshot"`
Expected: PASS, and the Garden screenshot unchanged. If it changed, the rock textures did show somewhere: stop and tell Ahmad.

- [ ] **Step 5: Commit**

```bash
git add scripts models-built tests docs
git commit -m "Remove the rock models' unused textures"
```

---

### Task 13: Visual pass

**Files:**
- Modify: `src/hud.css`, `src/hud.ts`, `index.html`
- Test: `tests/showroom.spec.ts`

**Interfaces:**
- Consumes: the meter, Looks row, Furniture tab, bar and cinematic toast from Tasks 4, 5, 8, 9 and 11.
- Produces: one consistent look across the new parts, in the v2 HUD style, designed with the impeccable skill: spacing, type, motion, focus rings, contrast in light and dark scenes, and the narrow layout at 375, 768 and 900 px. No new function. Nothing overlaps the tray at 375 px. Every new control keeps its accessible name and focus ring.

- [ ] **Step 1: Run the impeccable skill on the new parts and write down what it finds**

Look at each new part in the four rooms, at desktop width and at 375 px, in the daytime and at night. List problems before fixing any.

- [ ] **Step 2: Fix them**

- [ ] **Step 3: Run the layout, accessibility and key tests**

Run: `npx playwright test tests/showroom.spec.ts tests/furniture.spec.ts tests/looks.spec.ts tests/cinematic.spec.ts -g "accessible name|375|focus|keys|overlap"`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add src index.html tests
git commit -m "Give the v4 controls one consistent look"
```

---

### Task 14: Measure, test everything, document, and the device checks

**Files:**
- Modify: `README.md`, `docs/PRD.md`, any file a failing check points to
- Test: everything

- [ ] **Step 1: Start-up size**

Run: `npx playwright test tests/build.spec.ts -g "start-up JavaScript"`
Expected: PASS. Record the entry chunk's size against `ENTRY_BYTES_V3`. If it is over 30 KB, move code behind `import()` and run it again.

- [ ] **Step 2: First load of each room**

Measure each room's first load as 15.12 describes (the free set, from the built files), now that the free set has 8 textures and 8 thumbnails. Write the new table into PRD 15.12 and a line in 17.9. Every room stays under 15 MB.

- [ ] **Step 3: First visit to each room against 600 ms**

In a production build (`npm run build` then `npx vite preview`), time the first switch to each room from the click to the room's first drawn frame, on the free set and the fixture set, 5 runs each from a fresh page, with the cache cleared. Write the median and the worst for each room into PRD 15.6 and 17.9. If any median is over 600 ms, stop and tell Ahmad before changing anything.

- [ ] **Step 4: Frame rate with 10 added pieces and 10 orchids**

On the Windows laptop, in the production build, add 10 pieces in the Living room and place 10 orchids (v3 open check). Read the fps from the console (the GTAO message shows under 30). Write the result into PRD 17.9 and 16.15. If it is under 30 fps with GTAO off, tell Ahmad before changing a cap.

- [ ] **Step 5: The device checks, in one round**

Give Ahmad one list covering the v3 checks still open (PRD 16.15: 10 orchids on the Windows laptop, Edge, Firefox, Safari, one phone with the 8K sunset HDRI) and the v4 checks:
- move, turn, add and remove a piece, with mouse, keys and touch;
- apply each recipe in each room and read the meter;
- run the cinematic camera for one minute in each room, then stop it with a key and with a tap;
- the Furniture tab, the Looks row and the meter at 375 px on the phone.

Write what he finds into PRD 16.15 and 17.13.

- [ ] **Step 6: Full test suite**

Run: `npm test` in the background (about 40 minutes on 2 workers).
Expected: every test passes. If the four room screenshots changed only because of the new meter, Looks row, Furniture tab or Cinematic button, update them with `npx playwright test -g screenshot --update-snapshots`, look at each new image, and say so in the commit message.

- [ ] **Step 7: Docs**

In `README.md`, add a "Furniture, looks and cinematic camera" section: what each does, the keys, the limits (10 added pieces, 4 lamps), and that recipes and the meter come from the manifest. In `docs/PRD.md`, change the status line to "v4 built", record the measured numbers in 17.9, the readings in 17.6 and the answers in 17.13.

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "Finish v4: measured sizes and timings, README and PRD"
```

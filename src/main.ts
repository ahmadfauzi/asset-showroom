import {
  Box3,
  Color,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  RepeatWrapping,
  Scene,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Object3D,
  type Ray,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import manifest from '@manifest';
import { surfaceAreas } from './areas';
import type { createCinematic } from './cinematic';
import { createDaylight, DEFAULT_TIME } from './daylight';
import type { createFurniture } from './furniture/edit';
import { emptyFurniture, FURNITURE_DRAG_TYPE, unchanged, type FurnitureState } from './furniture/state';
import type { createFurnitureTab } from './furniture/tab';
import type { renderThumb } from './furniture/thumbs';
import { commit as record, createHistory, redo as stepForward, undo as stepBack, type History } from './history';
import { createHud, DRAG_TYPE } from './hud';
import { moodOfColour, read, roomSurfaces, type Reading } from './mood';
import { changes, matches, RECIPE_KEYS, RECIPE_NAMES, RECIPE_SUBTITLES, type RecipeName } from './recipes';
import { createPlacements, endDrag, fallback, holdDrag, inside, pieceOf, surfaceAt, type DragHandlers, type Placed } from './placement';
import { accepts, fits, PLACEHOLDER, ROOMS, SLOT_NAMES, type RoomKey, type Slot } from './room';
import { buildRoom, type BuiltRoom } from './rooms/index';
import { untextured, type Piece } from './rooms/parts';
import { createSnow } from './snow';
import { fromHash, linkRoom, toHash, type RoomState } from './state';
import { createToolbar } from './toolbar';
import { createLibrary } from './uploads/library';
import { createUploadsTab, MODEL_DRAG_TYPE } from './uploads/tab';
import { LIMITS, MESSAGES, type AnyTexture, type Sky, type UploadMeta } from './uploads/types';
import { createUploader } from './uploads/uploader';

// One per room, made the first time the room is needed. It keeps the room's textures, time, snow and undo
// history while another room shows (PRD 15.6).
type RoomSession = {
  built: BuiltRoom;
  latest: Partial<Record<Slot, string>>; // the last texture picked for each slot, even if it is still loading
  current: Partial<Record<Slot, AnyTexture>>; // the texture each slot shows
  history: History<RoomState>;
  time: number; // the room's time while another room shows
  snow: boolean;
  flakes?: ReturnType<typeof createSnow>; // the Garden only
  loads: Promise<unknown>[]; // the default textures and models, which the loader waits for
  placed: Placed[]; // uploaded models, in placing order (PRD 16.8)
  sky: Sky; // the Garden only (PRD 16.9)
  furniture: FurnitureState; // moved, removed and added pieces (PRD 17.8)
};

const canvas = document.getElementById('scene') as HTMLCanvasElement;
const loader = document.getElementById('loader')!;
const gl = canvas.getContext('webgl2');

if (!gl) {
  canvas.remove();
  loader.remove();
  document.getElementById('no-webgl')!.style.display = 'block';
} else {
  // The uploads in this browser are read before the link, so the link can use their ids (PRD 16.10).
  const library = await createLibrary();
  // A bundled texture or an uploaded one (u-xxxxxxxx).
  const findTexture = (slug: string): AnyTexture | undefined => manifest.textures.find((t) => t.slug === slug) ?? library.texture(slug);
  const renderer = new WebGLRenderer({ canvas, context: gl });
  // Neutral keeps the textures' own colours: whites stay white and wood stays brown (ACES shifts them toward
  // orange, AgX greys them). It is a little darker than ACES, so the exposure keeps the v1 brightness.
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.15;
  // PCF with a shadow radius gives soft edges. PCFSoftShadowMap is deprecated in three.js 0.183 and falls back to it.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  // Neutral tone mapping darkens the darkest colours a lot, so this shows on screen as about #16161a, the page and
  // fade colour.
  scene.background = new Color('#313132');

  const sessions: Partial<Record<RoomKey, RoomSession>> = {};
  let active!: RoomSession;

  // Each room sets the camera's home view and limits. It stays above the plinth (PRD 6.6, 15.3).
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.minPolarAngle = 0.25;
  controls.maxPolarAngle = 1.3;

  // OrbitControls zooms in steps, so the wheel sets a target distance and the loop eases towards it.
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The Turn sky slider only changes the daylight's turn, so it is copied to the room here.
  const daylight = createDaylight(scene, renderer, reducedMotion, () => {
    if (active.sky) active.sky = { ...active.sky, turn: daylight.skyTurn() };
    commit();
  });
  const ease = reducedMotion ? 1 : 0.12;
  let distance = 0;
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      const { minDistance, maxDistance } = active.built.view;
      distance = MathUtils.clamp(distance * Math.exp(event.deltaY * 0.001), minDistance, maxDistance);
    },
    { passive: false },
  );
  const resetView = () => {
    const { home } = active.built.view;
    // An update without damping drops any orbit momentum left from the last drag.
    controls.enableDamping = false;
    controls.update();
    camera.position.copy(home);
    controls.update();
    controls.enableDamping = true;
    distance = home.distanceTo(controls.target);
  };

  // Cinematic mode (PRD 17.7) loads on first use. It moves the camera itself, so the wheel's ease waits while it
  // runs, and when it stops the ease starts from where it put the camera back.
  type Cinematic = ReturnType<typeof createCinematic>;
  let cinematic: Cinematic | null = null;
  let cinematicLoad: Promise<Cinematic> | null = null;
  const cinematicMode = () =>
    (cinematicLoad ??= import('./cinematic').then(
      ({ createCinematic }) =>
        (cinematic = createCinematic({
          camera,
          controls,
          daylight,
          getRoom: () => active.built,
          // While it runs the HUD hides, the toast stays and the selection outline is off (PRD 17.7).
          onStart: () => {
            outlined = outline.selectedObjects;
            outline.selectedObjects = [];
            tooltip.hidden = true;
            document.body.classList.add('cinematic');
            toolbar.setCinematic(true);
            toolbar.toast(STOP_CINEMATIC, true);
          },
          onStop: () => {
            distance = camera.position.distanceTo(controls.target);
            outline.selectedObjects = outlined;
            outlined = [];
            document.body.classList.remove('cinematic');
            toolbar.setCinematic(false);
            toolbar.hideToast(STOP_CINEMATIC);
          },
        })),
      (error) => {
        cinematicLoad = null; // the next use tries again
        throw error;
      },
    ));
  const STOP_CINEMATIC = 'Press any key to stop.';
  let outlined: Object3D[] = [];
  // The button and C start it. Stopping is any input, which cinematic.ts catches first.
  const toggleCinematic = () =>
    cinematicMode().then(
      (mode) => (mode.running ? mode.stop() : mode.start()),
      () => toolbar.toast("Couldn't start the cinematic camera. Try again."),
    );

  // Slots: hovering shows a tooltip, clicking selects the slot and outlines it (PRD 6.3).
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const outline = new OutlinePass(new Vector2(), scene, camera);
  outline.visibleEdgeColor.set(accent);
  outline.hiddenEdgeColor.set(accent).multiplyScalar(0.3);
  outline.edgeStrength = 4;
  outline.edgeThickness = 1;

  // Built furniture editing (PRD 17.3). It loads on first use, for a link or an undo step with furniture changes,
  // or when the browser is idle after the loader hides (PRD 17.9).
  type Furniture = ReturnType<typeof createFurniture>;
  let furniture: Furniture | null = null;
  let editLoad: Promise<Furniture> | null = null;
  const editing = () =>
    (editLoad ??= import('./furniture/edit').then(
      ({ createFurniture }) =>
        (furniture = createFurniture({
          camera,
          canvas,
          controls,
          getSession: () => active,
          onCommit() {
            lampsChanged(active);
            commit();
          },
          onSelect(id, slot = null) {
            if (id !== null) {
              placements.select(null);
              selected = slot;
              hud.setSelected(slot);
            }
            showSelection();
          },
          toast: (message) => toolbar.toast(message),
        })),
      (error) => {
        editLoad = null; // the next use tries again
        throw error;
      },
    ));
  // The Furniture tab (PRD 17.4) loads the first time it opens, with the editing code and the thumbnail maker.
  type FurnitureTab = { tab: ReturnType<typeof createFurnitureTab>; renderThumb: typeof renderThumb };
  let tabLoad: Promise<FurnitureTab> | null = null;
  const furnitureTab = () =>
    (tabLoad ??= Promise.all([import('./furniture/tab'), import('./furniture/thumbs'), editing()]).then(
      ([{ createFurnitureTab }, { renderThumb }]) => ({
        tab: createFurnitureTab({
          // The middle of the view, or the middle of the floor (PRD 17.4).
          onAdd: (type) => addPiece(type, aim(0, 0).ray.clone()),
          onReset: () => furniture?.reset(),
        }),
        renderThumb,
      }),
      (error) => {
        tabLoad = null; // the next opening tries again
        throw error;
      },
    ));
  // Fills the tab with the room's own types. Each thumbnail shows once it is made, if the room still shows.
  const showTypes = () =>
    furnitureTab().then(
      ({ tab, renderThumb }) => {
        const session = active;
        tab.setTypes(session.built.types.map(({ type, name, lamp }) => ({ type, name, lamp })));
        for (const type of session.built.types) {
          renderThumb(renderer, type).then(
            (url) => session === active && tab.setThumb(type.type, url),
            (error) => console.warn(error),
          );
        }
      },
      (error) => console.error(error),
    );
  // Adds a piece of a type where the ray meets the fixed ground (PRD 17.4). The lamp lights follow once the copy
  // is in.
  const addPiece = (type: string, ray: Ray) => {
    const session = active;
    editing().then(
      (edit) => void (session === active && edit.add(type, ray).then(() => lampsChanged(session))),
      (error) => console.error(error),
    );
  };
  // The lamp lights follow the room's lamps as pieces move, go or come back. The number of lights stays the same.
  // Every furniture change comes through here, so the mood meter reads the new surface areas too.
  const lampsChanged = (session: RoomSession) => {
    if (session !== active) return;
    daylight.setLamps(session.built.lampPositions());
    updateMood();
  };
  // Makes a room's furniture match its state, at once if the editing code is in. Settles when added copies are in.
  const applyFurniture = (session: RoomSession) => {
    const run = (edit: Furniture) => {
      const made = edit.apply(session, session.furniture);
      lampsChanged(session);
      if (session === active) showSelection();
      return made.then(() => lampsChanged(session));
    };
    return furniture ? run(furniture) : editing().then(run);
  };

  // The selected surface, and the selected model or piece (PRD 16.8, 17.3). Selecting a surface, or none, clears
  // the model or piece. A click on a piece selects the piece and its surface. A model and a piece are never both
  // selected: placement.ts and furniture/edit.ts each keep their own, and selecting one clears the other.
  let selected: Slot | null = null;
  const select = (slot: Slot | null) => {
    selected = slot;
    hud.setSelected(slot);
    placements.select(null);
    furniture?.select(null);
  };
  type Selection = { kind: 'model'; index: number } | { kind: 'piece'; id: string } | null;
  const selection = (): Selection => {
    const index = placements.selected();
    if (index !== null) return { kind: 'model', index };
    const id = furniture?.selected() ?? null;
    return id === null ? null : { kind: 'piece', id };
  };
  // The pieces in the room now. Until the editing code loads, nothing has changed them.
  const presentPieces = (): Piece[] => furniture?.pieces() ?? active.built.pieces;
  const selectedObject = (chosen = selection()) =>
    chosen?.kind === 'model' ? active.placed[chosen.index]?.object : chosen ? presentPieces().find((p) => p.id === chosen.id)?.group : undefined;
  // What the bar and the keys act on.
  const editor = () => (selection()?.kind === 'piece' ? furniture : selection() ? placements : null);
  // Each model is named after its upload, counted from 1 in this room: "PlantOrchid001 2" (PRD 16.8).
  const modelNames = () => {
    const counts = new Map<string, number>();
    return active.placed.map(({ placement: { id } }) => {
      counts.set(id, (counts.get(id) ?? 0) + 1);
      return `${library.get(id)?.name ?? id} ${counts.get(id)}`;
    });
  };
  // A slot's meshes, inside pieces too.
  const slotMeshes = (group: Object3D, slot: Slot) => {
    const meshes: Mesh[] = [];
    group.traverse((object) => object.userData.slot === slot && meshes.push(object as Mesh));
    return meshes;
  };
  const showSelection = () => {
    const chosen = selection();
    const object = selectedObject(chosen);
    // A selected piece is outlined, not its surface.
    outline.selectedObjects = chosen?.kind === 'piece' && object ? [object] : selected ? slotMeshes(active.built.group, selected) : object ? [object] : [];
    hud.setModels(modelNames(), chosen?.kind === 'model' ? chosen.index : null);
    hud.setPieces(presentPieces(), chosen?.kind === 'piece' ? chosen.id : null);
    document.getElementById('model-bar')!.setAttribute('aria-label', chosen?.kind === 'piece' ? 'Selected piece' : 'Selected model');
  };
  const use = (texture: AnyTexture) => {
    if (!selected || !fits(selected, texture)) return;
    applyTexture(active, selected, texture);
    commit();
  };
  const hud = createHud({
    onSelect: select,
    onApply: use,
    onSize: (id, sizeCm) => void library.setSize(id, sizeCm),
    onRoom: (key) => void showRoom(key),
    onModel: (index) => placements.select(index),
    onPiece: (id) => void editing().then((edit) => edit.select(id)),
    onTab: (tab) => tab === 'furniture' && void showTypes(),
    onRecipe: (key) => applyRecipe(key as RecipeName),
  });

  // Looks (PRD 17.5). A recipe sets the surfaces it lists and the time, as one undo step, through the same path as
  // a swatch, so surfaces change as their textures arrive. It never touches furniture, placed models or snow. It
  // sets the time, so an HDRI sky gives way to the drawn one, as "Time of day" does.
  const recipesOf = (session: RoomSession) => manifest.recipes?.[session.built.key];
  const applyRecipe = (name: RecipeName) => {
    const recipe = recipesOf(active)?.[name];
    if (!recipe) return;
    if (active.sky) {
      active.sky = null;
      showSky(active);
    }
    for (const [slot, slug] of Object.entries(changes(recipe, active.latest)) as [Slot, string][]) {
      const texture = findTexture(slug);
      if (texture && active.built.materials[slot] && fits(slot, texture)) void applyTexture(active, slot, texture);
    }
    daylight.setTime(recipe.time);
    commit();
    showRecipes();
  };
  // The cards for the room that shows. Each bar shows the textures of the room's first five surfaces under the
  // recipe: its own, or the room's default where it leaves a surface out. A card is selected while the room matches
  // its recipe, and never while an HDRI is the sky, since the recipe would put the drawn sky back.
  const showRecipes = () => {
    if (!active) return;
    const recipes = recipesOf(active);
    if (!recipes) return hud.setRecipes([]);
    const key = active.built.key;
    const defaults = manifest.defaults[key] ?? {};
    hud.setRecipes(
      RECIPE_KEYS.map((name) => {
        const recipe = recipes[name];
        return {
          key: name,
          name: RECIPE_NAMES[name],
          subtitle: RECIPE_SUBTITLES[name],
          stripes: (ROOMS[key].slots as Slot[])
            .map((slot) => recipe.textures[slot] ?? defaults[slot])
            .filter((slug): slug is string => !!slug)
            .slice(0, 5),
          selected: !active.sky && matches(recipe, active.latest, daylight.target()),
        };
      }),
    );
  };

  // The mood meter (PRD 17.6). Each surface counts with the texture on it, or its placeholder colour until one is
  // in, and with its area in the room now, pieces included. Placed models have no surface, so they don't count.
  const moodSurfaces = (session: RoomSession) => {
    const areas = surfaceAreas(session.built.group);
    return roomSurfaces(
      (ROOMS[session.built.key].slots as Slot[]).map((slot) => {
        const texture = session.current[slot] ?? (session.latest[slot] ? findTexture(session.latest[slot]) : undefined);
        return {
          slot,
          slotName: SLOT_NAMES[slot],
          area: areas[slot],
          shown: texture && {
            name: texture.name,
            mood: 'uploaded' in texture ? library.mood(texture.slug) : texture.mood,
            ready: session.current[slot] === texture,
          },
          placeholder: moodOfColour(PLACEHOLDER[slot], untextured(slot).roughness),
        };
      }),
    );
  };
  const readMood = (): Reading =>
    read(moodSurfaces(active), { d: daylight.sunHeight(), lamps: daylight.lampFactor(), hdri: daylight.hdri(), hours: daylight.hours() });
  // At most 10 readings a second, during a preset or a slider drag too (PRD 17.6). A change inside the wait is
  // read when it ends, so the last change always shows.
  const MOOD_GAP_MS = 100;
  let moodTimer = 0;
  let moodAt = -Infinity;
  const updateMood = () => {
    if (moodTimer) return;
    moodTimer = window.setTimeout(
      () => {
        moodTimer = 0;
        moodAt = performance.now();
        hud.setMood(readMood());
      },
      Math.max(0, moodAt + MOOD_GAP_MS - performance.now()),
    );
  };
  // The time, each step of a preset, the slider, the sky and the lamps all come through the daylight.
  daylight.onChange(updateMood);
  // A slider drag changes the time without an undo step, so the cards follow every change to the light too.
  daylight.onChange(() => showRecipes());
  // An older upload's mood values are worked out after it loads.
  library.onMood(updateMood);

  const raycaster = new Raycaster();
  const pointer = new Vector2();
  // A ray through a point on the canvas, from -1 to 1 across and up.
  const aim = (x: number, y: number) => {
    pointer.set(x, y);
    camera.updateMatrixWorld(); // a slow frame may not have done it yet since the camera last moved
    raycaster.setFromCamera(pointer, camera);
    return raycaster;
  };
  const rayAt = (event: MouseEvent) => aim((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
  const hitAt = (event: MouseEvent) => rayAt(event).intersectObject(active.built.group)[0];
  const slotAt = (event: MouseEvent): Slot | null => hitAt(event)?.object.userData.slot ?? null;

  const tooltip = document.getElementById('tooltip')!;
  const tooltipTitle = tooltip.firstElementChild!;
  const tooltipHint = tooltip.lastElementChild as HTMLElement;
  canvas.addEventListener('pointermove', (event) => {
    const object = event.buttons ? null : (hitAt(event)?.object ?? null);
    const model = active.placed.find((p) => inside(object, p.object));
    const id = model ? null : pieceOf(object);
    const piece = id === null ? undefined : presentPieces().find((p) => p.id === id);
    const slot: Slot | null = object?.userData.slot ?? null;
    canvas.style.cursor = model || piece ? 'grab' : slot ? 'pointer' : '';
    tooltip.hidden = !model && !piece && !slot;
    if (tooltip.hidden) return;
    tooltipTitle.textContent = model
      ? `${library.get(model.placement.id)?.name ?? model.placement.id} · drag to move`
      : piece
        ? `${piece.name} · drag to move`
        : `${SLOT_NAMES[slot!]} · ${active.current[slot!]?.name ?? 'No texture'}`;
    tooltipHint.hidden = !!model || !!piece;
    const x = Math.min(event.clientX + 14, window.innerWidth - tooltip.offsetWidth - 8);
    const y = Math.min(event.clientY + 14, window.innerHeight - tooltip.offsetHeight - 8);
    tooltip.style.transform = `translate(${x}px, ${y}px)`;
  });
  canvas.addEventListener('pointerleave', () => (tooltip.hidden = true));

  // Placed models (PRD 16.8). A new model shows on the surface the ray meets, or in the middle of the floor.
  const placements = createPlacements({
    camera,
    canvas,
    controls,
    library,
    active: () => active,
    onCommit: () => commit(),
    onSelect(index) {
      if (index !== null) {
        if (selected) {
          selected = null;
          hud.setSelected(null);
        }
        furniture?.select(null);
      }
      showSelection();
    },
    // As for a texture that fails to load, the link and history are brought back in line with the room, without an
    // undo step. Every session main.ts passes in is a RoomSession.
    onFailed(session, id) {
      const room = session as RoomSession;
      room.history.committed = snapshot(room);
      if (room !== active) return;
      placements.select(null); // the selected model's index may have changed
      save();
      toolbar.toast(`Couldn't load ${library.get(id)?.name ?? 'the model'}. Try again.`);
    },
  });
  const placeModel = (id: string, ray: Raycaster) => {
    if (library.get(id)?.kind !== 'model') return;
    if (active.placed.length >= LIMITS.modelsPerRoom) return toolbar.toast(MESSAGES.cap);
    placements.place(active, id, surfaceAt(ray, active.built.group) ?? fallback(active.built));
  };

  // A click is a press and release less than 5 px apart, so orbit drags don't change the selection.
  // Pressing on a placed model or a piece drags it instead. This runs before orbit's own listener, so orbit never
  // starts.
  let pressedAt: [number, number] | null = null;
  canvas.addEventListener(
    'pointerdown',
    (event) => {
      const index = placements.hit(event);
      const hit = index === null && event.button === 0 ? hitAt(event) : undefined;
      const id = pieceOf(hit?.object ?? null);
      const piece = id === null ? undefined : presentPieces().find((p) => p.id === id);
      pressedAt = index === null && !piece ? [event.clientX, event.clientY] : null;
      if (index !== null) placements.startDrag(active, index, event);
      else if (piece) dragPiece(piece, event);
    },
    { capture: true },
  );
  // The editing code may still be loading when a piece is pressed. The drag holds from the press, as any drag does,
  // and moves the piece once the code is in. A drag that ended before then ends the piece's drag as it did.
  const dragPiece = (piece: Piece, event: PointerEvent) => {
    if (furniture) return void furniture.startDrag(piece, event);
    let drag: DragHandlers | null = null;
    let ended: [boolean, boolean] | null = null;
    const held = holdDrag(controls, event, {
      move: (moved) => drag?.move(moved),
      end: (dragging, cancelled) => (drag ? drag.end(dragging, cancelled) : (ended = [dragging, cancelled])),
    });
    if (!held) return;
    editing().then(
      (edit) => {
        if (ended?.[1]) return; // cancelled, maybe by a room switch, so the piece may not be in the room that shows
        drag = edit.dragOf(piece, event);
        if (ended) drag.end(...ended);
      },
      () => ended || endDrag(),
    );
  };
  canvas.addEventListener('pointerup', (event) => {
    if (pressedAt && Math.hypot(event.clientX - pressedAt[0], event.clientY - pressedAt[1]) < 5) select(slotAt(event));
    pressedAt = null;
  });

  // Dropping a swatch on a surface applies it there. A surface that doesn't accept the category ignores it.
  // A model swatch dropped on the room places that model.
  canvas.addEventListener('dragover', (event) => {
    const types = event.dataTransfer?.types ?? [];
    if (types.includes(DRAG_TYPE) || types.includes(MODEL_DRAG_TYPE) || types.includes(FURNITURE_DRAG_TYPE)) event.preventDefault();
  });
  canvas.addEventListener('drop', (event) => {
    event.preventDefault();
    const model = event.dataTransfer?.getData(MODEL_DRAG_TYPE);
    if (model) return placeModel(model, rayAt(event));
    const piece = event.dataTransfer?.getData(FURNITURE_DRAG_TYPE);
    if (piece) return addPiece(piece, rayAt(event).ray.clone());
    const texture = findTexture(event.dataTransfer?.getData(DRAG_TYPE) ?? '');
    const hit = hitAt(event);
    const slot: Slot | undefined = hit?.object.userData.slot;
    if (!texture || !hit || !slot || !fits(slot, texture)) return;
    select(slot);
    applyTexture(active, slot, texture, hit.point);
    commit();
  });

  // Undo and redo (PRD 6.7, 15.6). Each room has its own history of its textures, time and snow.
  // The room shown is also kept in the URL hash, so the address is always a share link (PRD 6.8, 15.7).
  const snapshot = (session: RoomSession): RoomState => ({
    textures: { ...session.latest },
    time: session === active ? daylight.target() : session.time,
    snow: session.snow,
    models: session.placed.map((p) => p.placement),
    sky: session.sky,
    // A copy, so a later change to the session's furniture can't change a saved state.
    furniture: structuredClone(session.furniture),
  });
  // A saved state without the uploads deleted since (PRD 16.6): their surfaces take the room's default.
  const clean = (saved: RoomState): RoomState => {
    const ids = library.ids();
    const defaults = manifest.defaults[active.built.key] ?? {};
    const textures = { ...saved.textures };
    for (const [slot, slug] of Object.entries(textures) as [Slot, string][]) if (!findTexture(slug)) textures[slot] = defaults[slot];
    return {
      ...saved,
      textures,
      models: saved.models.filter((m) => ids.has(m.id)),
      sky: saved.sky && ids.has(saved.sky.id) ? saved.sky : null,
    };
  };
  // The link of a state of the room that shows. Pieces go in the room's order, so equal rooms give equal links.
  const hashOf = (state: RoomState) => toHash(active.built.key, state, active.built.pieces);
  const save = () => {
    const { past, committed, future } = active.history;
    const now = hashOf(committed);
    window.history.replaceState(null, '', now);
    // Undo and redo are on only while a step would change the room (see step).
    const differs = (state: RoomState) => hashOf(clean(state)) !== now;
    toolbar.setHistory(past.some(differs), future.some(differs));
    // Every change to the room's textures, sky or time ends here, so the Looks cards follow it.
    showRecipes();
  };
  const commit = () => {
    if (record(active.history, snapshot(active), hashOf)) save();
  };
  // A slot the state has no texture for goes back to none, as a slot with no default in the set starts.
  const restore = (state: RoomState) => {
    for (const slot of ROOMS[active.built.key].slots as Slot[]) {
      const slug = state.textures[slot];
      const texture = slug ? findTexture(slug) : undefined;
      if (!slug && (active.latest[slot] || active.current[slot])) clearTexture(active, slot);
      else if (texture && slug !== active.latest[slot] && fits(slot, texture)) applyTexture(active, slot, texture);
    }
    void placements.sync(active, state.models);
    // The selected model stays selected while it is still in the list.
    const model = placements.selected();
    placements.select(model !== null && active.placed[model] ? model : null);
    daylight.setTime(state.time);
    active.sky = state.sky;
    showSky(active);
    active.snow = state.snow;
    showSnow();
    const had = active.furniture;
    active.furniture = structuredClone(state.furniture);
    if (furniture || !unchanged(had) || !unchanged(active.furniture)) void applyFurniture(active);
    save();
  };
  // The switch shows in the Garden only. The flakes are in the scene only while the Garden shows with snow on.
  const snowButton = document.getElementById('snow')!;
  const showSnow = () => {
    for (const session of Object.values(sessions)) session.flakes?.set(session === active && session.snow);
    snowButton.hidden = !active.flakes;
    snowButton.setAttribute('aria-pressed', String(active.snow));
  };
  // On narrow screens the switch moves into the time row in the tray, as the time row itself does (PRD 9).
  const narrow = matchMedia('(max-width: 900px)');
  const placeSnow = () => (narrow.matches ? document.querySelector('.time')! : document.getElementById('daylight')!).append(snowButton);
  narrow.addEventListener('change', placeSnow);
  placeSnow();
  snowButton.addEventListener('click', () => {
    active.snow = !active.snow;
    showSnow();
    commit();
  });
  // Shows the room's sky. An HDRI shows once it is read from the store, if it is still the sky of the room that
  // shows (PRD 16.9). If it can't be read, the room goes back to the drawn sky, as a texture does to its last one.
  const showSky = (session: RoomSession) => {
    const { sky } = session;
    if (!sky) return daylight.setSky(null);
    daylight.setSkyTurn(sky.turn);
    library.loadSky(sky.id).then(
      (loaded) => session === active && session.sky?.id === sky.id && daylight.setSky({ ...loaded, turn: session.sky.turn }),
      (error) => {
        console.error(error);
        if (session.sky?.id !== sky.id) return;
        session.sky = null;
        session.history.committed = snapshot(session);
        if (session !== active) return;
        daylight.setSky(null);
        save();
        toolbar.toast(`Couldn't load ${library.get(sky.id)?.name ?? 'the sky'}. Try again.`);
      },
    );
  };
  // Back to the drawn sky and the clock. The button hides, so focus moves to the time slider.
  document.getElementById('time-of-day')!.addEventListener('click', () => {
    active.sky = null;
    showSky(active);
    commit();
    document.querySelector<HTMLInputElement>('.time input')!.focus();
  });
  // Undo and redo. A step that changes nothing once deleted uploads are taken out is skipped, so each press
  // changes the room (PRD 16.6). The cleaned states replace the saved ones.
  const step = (move: (history: History<RoomState>) => RoomState | undefined) => {
    const now = hashOf(active.history.committed);
    for (let saved = move(active.history); saved; saved = move(active.history)) {
      const state = (active.history.committed = clean(saved));
      if (hashOf(state) !== now) return restore(state);
    }
    save();
  };
  // Undo, redo, Copy link and Save picture do nothing while cinematic mode runs (PRD 17.7).
  const undo = () => cinematic?.running || step(stepBack);
  const redo = () => cinematic?.running || step(stepForward);

  // Saves the view without the HUD or the selection outline, at the canvas size (PRD 6.9).
  const savePicture = () => {
    if (cinematic?.running) return;
    const outlined = outline.selectedObjects;
    outline.selectedObjects = [];
    composer.render();
    canvas.toBlob((blob) => {
      if (!blob) return toolbar.toast("Couldn't save the picture.");
      const link = document.createElement('a');
      const date = new Date();
      const pad = (n: number) => String(n).padStart(2, '0');
      link.download = `asset-showroom-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.png`;
      link.href = URL.createObjectURL(blob);
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      toolbar.toast('Picture saved.');
    }, 'image/png');
    outline.selectedObjects = outlined;
  };

  const toolbar = createToolbar({
    undo,
    redo,
    save: savePicture,
    copy: () =>
      cinematic?.running ||
      navigator.clipboard.writeText(location.href).then(
        () => toolbar.toast(/=u-/.test(location.hash) ? 'Link copied. Uploads only show in this browser.' : 'Link copied. Anyone who opens it sees this room.'),
        () => toolbar.toast("Couldn't copy the link. Copy it from the address bar instead."),
      ),
    upload: () => uploader.pick(),
    cinematic: toggleCinematic,
  });

  // Uploads (PRD 16.3, 16.6).
  const uploadsTab = createUploadsTab({
    thumb: library.thumb,
    onUse(meta) {
      if (meta.kind === 'model') return placeModel(meta.id, aim(0, 0));
      // Sky swatches only work in the Garden, where the tab enables them.
      if (meta.kind === 'hdri') {
        active.sky = { id: meta.id, turn: 0 };
        showSky(active);
        return commit();
      }
      const texture = library.texture(meta.id);
      if (texture) use(texture);
    },
    onDelete(meta) {
      const rooms = usage(meta.id);
      const n = rooms.length;
      if (!confirm(n ? `Used in ${n} room${n > 1 ? 's' : ''}. Delete it?` : `Delete ${meta.name}?`)) return;
      library.remove(meta.id).then(
        async () => {
          uploadsTab.setUploads(library.list());
          await Promise.all(rooms.map((key) => forget(sessions[key]!, meta.id)));
          release(meta);
        },
        () => toolbar.toast(`Couldn't delete ${meta.name}. Try again.`),
      );
    },
  });
  // The rooms that use an upload on a surface, in a placement or as the sky.
  const usage = (id: string) =>
    (Object.keys(sessions) as RoomKey[]).filter((key) => {
      const { latest, current, placed, sky } = sessions[key]!;
      return (
        Object.values(latest).includes(id) ||
        Object.values(current).some((texture) => texture?.slug === id) ||
        placed.some((p) => p.placement.id === id) ||
        sky?.id === id
      );
    });
  // Takes a deleted upload out of a room: surfaces go back to the room's defaults (or to no texture if the set has
  // none), its placements go and the sky goes back to the drawn one. It isn't an undo step (PRD 16.6). Settles once
  // the defaults show.
  const forget = (session: RoomSession, id: string) => {
    const defaults = manifest.defaults[session.built.key] ?? {};
    const resets = (ROOMS[session.built.key].slots as Slot[])
      .filter((slot) => session.latest[slot] === id || session.current[slot]?.slug === id)
      .map((slot) => (defaults[slot] ? applyTexture(session, slot, findTexture(defaults[slot])!) : clearTexture(session, slot)));
    const models = session.placed.filter((p) => p.placement.id !== id).map((p) => p.placement);
    const removed = models.length < session.placed.length;
    void placements.sync(session, models);
    const sky = session.sky?.id === id;
    if (sky) session.sky = null;
    session.history.committed = snapshot(session);
    if (session === active) {
      if (removed) placements.select(null); // the selected model's index may have changed
      if (sky) showSky(session);
      save();
    }
    return Promise.all(resets);
  };
  uploadsTab.setUploads(library.list());
  const uploader = createUploader({ library, tab: uploadsTab, toolbar, renderer, onAdded: () => {} });

  // The selected model's bar sits above the model on screen, inside the window (PRD 16.8). On narrow screens the
  // tray runs across the bottom, so the bar stays above it.
  const bar = document.getElementById('model-bar')!;
  const tray = document.getElementById('tray')!;
  for (const button of bar.querySelectorAll<HTMLButtonElement>('[data-turn]')) {
    button.addEventListener('click', () => editor()?.turn(Number(button.dataset.turn) as 15 | -15));
  }
  bar.querySelector('[data-action="remove"]')!.addEventListener('click', () => editor()?.remove());
  const bounds = new Box3();
  const corner = new Vector3();
  let barSize = [0, 0]; // read when the bar shows, not every frame
  const placeBar = () => {
    // A stale selection hides the bar rather than throwing every frame.
    const object = selectedObject();
    if (!object) return void (bar.hidden = true);
    if (bar.hidden) {
      bar.hidden = false;
      barSize = [bar.offsetWidth, bar.offsetHeight];
    }
    const [width, height] = barSize;
    // A model that is still loading has no size, so its own position stands in.
    bounds.setFromObject(object).expandByPoint(object.getWorldPosition(corner));
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z).project(camera);
      const x = ((corner.x + 1) / 2) * innerWidth;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, ((1 - corner.y) / 2) * innerHeight);
    }
    const bottom = narrow.matches ? tray.getBoundingClientRect().top : innerHeight;
    const x = MathUtils.clamp((left + right) / 2 - width / 2, 8, innerWidth - width - 8);
    const y = MathUtils.clamp(top - height - 8, 8, bottom - height - 8);
    bar.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  };

  // Keys for the selected model or piece (PRD 16.8, 17.3): [right, towards the camera] in steps of 0.1 m.
  const ARROWS: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

  // Keys (PRD 6.10). Esc also closes the help dialog, which the browser does itself.
  window.addEventListener('keydown', (event) => {
    // Keys typed in a field, such as an uploaded texture's size, stay in the field. The time slider isn't one.
    if ((event.target as Element).closest?.('input:not([type=range]),textarea,select,[contenteditable]')) return;
    if (event.key === 'Escape') {
      endDrag();
      return select(null);
    }
    if (toolbar.help.open || event.altKey) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      return event.shiftKey ? redo() : undo();
    }
    if (event.ctrlKey || event.metaKey) return;
    // Not while focus is in the time slider, which uses the arrows itself.
    const target = editor();
    if (target && !(event.target as Element).closest?.('input')) {
      const key = event.key.toLowerCase();
      if (ARROWS[event.key]) {
        event.preventDefault();
        target.move(...ARROWS[event.key]);
      }
      if (key === 'q' || key === 'e') target.turn(key === 'e' ? 15 : -15);
      if (event.key === 'Delete' || event.key === 'Backspace') target.remove();
    }
    // C starts cinematic mode, but not while focus is in the time slider (PRD 17.7). Any key stops it.
    if ((event.key === 'c' || event.key === 'C') && !event.repeat && !(event.target as Element).closest?.('input')) toggleCinematic();
    if (event.key === 'r' || event.key === 'R') resetView();
    // The HDRI sets the light, so there is no time to move (PRD 16.9).
    if ((event.key === '[' || event.key === ']') && !active.sky) {
      daylight.setTime(daylight.target() + (event.key === ']' ? 1 : -1));
      commit();
    }
    if (event.key === '/') {
      event.preventDefault();
      toolbar.toggleInterface();
    }
    if (event.key === '?') toolbar.toggleHelp();
  });
  // Editing the hash by hand loads that room.
  window.addEventListener('hashchange', () => location.reload());

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const gtao = new GTAOPass(scene, camera);
  composer.addPass(gtao);
  // The Playwright tests read the camera and the room's materials, and switch GTAO off for steady screenshots.
  if (manifest.set === 'fixture') {
    Object.assign(window, {
      showroom: {
        camera,
        gtao,
        renderer,
        scene,
        materials: () => active.built.materials,
        placed: () => active.placed.map((p) => p.placement),
        rooms: () => active.built,
        furniture: () => active.furniture,
        committed: () => active.history.committed,
        pieces: () => active.built.pieces.map((p) => ({ id: p.id, x: p.group.position.x, z: p.group.position.z, y: p.group.position.y, turn: p.group.rotation.y })),
        // The pieces in the room now, added copies included, with their types.
        present: () =>
          presentPieces().map((p) => ({ id: p.id, type: p.type, x: p.group.position.x, z: p.group.position.z, y: p.group.position.y, turn: p.group.rotation.y })),
        steps: () => active.history.past.length,
        // The mood meter's surfaces (texture names, values and area weights) and its reading now.
        moodSurfaces: () => moodSurfaces(active),
        reading: () => readMood(),
        // Whether every surface shows the texture last picked for it, so none still counts with its placeholder.
        settled: () => (ROOMS[active.built.key].slots as Slot[]).every((slot) => active.current[slot]?.slug === active.latest[slot]),
        controls,
        // Cinematic mode: whether it runs and which shot shows, and starting and stopping it from a test.
        cinematic: () => ({ running: cinematic?.running ?? false, shot: cinematic?.shot ?? -1 }),
        startCinematic: () => cinematicMode().then((mode) => mode.start()),
        cinematicLoaded: () => cinematicLoad !== null,
        stopCinematic: () => cinematic?.stop(),
        pieceAt: (x: number, y: number) => pieceOf(hitAt({ clientX: x, clientY: y } as MouseEvent)?.object ?? null),
      },
    });
  }
  composer.addPass(new UnrealBloomPass(new Vector2(), 0.2, 0.4, 0.9));
  composer.addPass(outline);
  composer.addPass(new SMAAPass());
  composer.addPass(new OutputPass());

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio, 2);
    renderer.setPixelRatio(ratio);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    composer.setPixelRatio(ratio);
    composer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    // On screens narrower than 1.3:1, widen the view so the whole room still fits across.
    const tan = Math.tan(MathUtils.degToRad(20)) * Math.max(1, 1.3 / camera.aspect);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(tan));
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', resize);
  resize();

  // After the loader hides, time frames 30 to 150. Under 30 fps, turn GTAO off, the first step in PRD 10.
  // The count restarts if the tab is hidden, since hidden tabs get few frames, and when another room shows.
  let frame = -1;
  let loaderDone = false;
  let timedFrom = 0;
  document.addEventListener('visibilitychange', () => frame >= 0 && (frame = 0));
  const timeFrames = () => {
    if (frame < 0 || ++frame < 30) return;
    if (frame === 30) timedFrom = performance.now();
    if (frame < 150) return;
    if ((performance.now() - timedFrom) / 120 > 1000 / 30) {
      gtao.enabled = false;
      console.info('Asset Showroom: under 30 fps, so ambient occlusion (GTAO) is off.');
    }
    frame = -1;
  };

  renderer.setAnimationLoop(() => {
    timeFrames();
    if (!cinematic?.running) {
      const now = camera.position.distanceTo(controls.target);
      camera.position
        .sub(controls.target)
        .setLength(now + (distance - now) * ease)
        .add(controls.target);
    }
    controls.update();
    daylight.update();
    active.flakes?.update(performance.now() / 1000);
    placeBar();
    composer.render();
  });

  // Textures
  const ktx2 = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(renderer);
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const loaded = new Map<string, Promise<Texture[]>>();
  const ready = new Set<string>();
  const progress = new Map<string, number>();
  const waiting = new Set<string>(); // slugs someone applied before they finished loading
  // Uploaded maps come from the library, which sets their wrapping and size.
  const load = (texture: AnyTexture) => {
    const { slug, sizeCm } = texture;
    if (!loaded.has(slug)) {
      const files = [0, 0, 0];
      const maps =
        'uploaded' in texture
          ? library.loadTexture(slug)
          : Promise.all(
              ['color', 'normal', 'orm'].map((map, i) =>
                ktx2.loadAsync(`/textures/${slug}/${map}.ktx2`, (event) => {
                  files[i] = event.total ? event.loaded / event.total : 0;
                  progress.set(slug, (files[0] + files[1] + files[2]) / 3);
                  if (waiting.has(slug)) hud.setProgress(slug, progress.get(slug)!);
                }),
              ),
            ).then((textures) => {
              for (const map of textures) {
                map.wrapS = map.wrapT = RepeatWrapping;
                map.repeat.set(100 / sizeCm[0], 100 / sizeCm[1]);
              }
              return textures;
            });
      loaded.set(
        slug,
        maps
          .then((textures) => {
            for (const texture of textures) {
              texture.anisotropy = anisotropy;
              // The Playwright tests read which texture a material shows.
              if (manifest.set === 'fixture') texture.name = slug;
            }
            ready.add(slug);
            return textures;
          })
          .catch((error) => {
            // Forget the failed load so the next pick tries again.
            loaded.delete(slug);
            throw error;
          }),
      );
    }
    return loaded.get(slug)!;
  };
  // Frees what a deleted upload still holds, once no room shows it (PRD 16.6).
  const release = ({ id, kind }: UploadMeta) => {
    const maps = loaded.get(id);
    loaded.delete(id);
    progress.delete(id);
    // A load still running is freed when it ends.
    maps?.then(
      (textures) => {
        ready.delete(id);
        for (const texture of textures) texture.dispose();
      },
      () => {},
    );
    library.release(id);
    if (kind === 'hdri') daylight.dropSky();
  };
  const apply = (material: MeshStandardMaterial, [color, normal, orm]: Texture[]) => {
    Object.assign(material, { map: color, normalMap: normal, aoMap: orm, roughnessMap: orm, metalnessMap: orm });
    material.color.set('#fff');
    material.roughness = material.metalness = 1;
    material.needsUpdate = true;
  };

  // Draws the new maps over the slot inside a sphere that grows from the drop point for 0.6 s (PRD 6.3 step 3).
  const spread = ({ built }: RoomSession, slot: Slot, maps: Texture[], center: Vector3) =>
    new Promise<void>((resolve) => {
      const meshes = slotMeshes(built.group, slot);
      const bounds = new Box3();
      for (const mesh of meshes) bounds.expandByObject(mesh);
      const reach = new Vector3(
        Math.max(center.x - bounds.min.x, bounds.max.x - center.x),
        Math.max(center.y - bounds.min.y, bounds.max.y - center.y),
        Math.max(center.z - bounds.min.z, bounds.max.z - center.z),
      ).length();

      const radius = { value: 0 };
      // The clone keeps the slot's own shader patch, such as triplanar mapping on the rocks, under this one.
      const source = built.materials[slot]!;
      const material = source.clone();
      apply(material, maps);
      Object.assign(material, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      material.customProgramCacheKey = () => `spread ${source.customProgramCacheKey()}`;
      material.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile.call(material, shader, renderer);
        shader.uniforms.spreadCenter = { value: center };
        shader.uniforms.spreadRadius = radius;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vSpreadPosition;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nvSpreadPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\nuniform vec3 spreadCenter;\nuniform float spreadRadius;\nvarying vec3 vSpreadPosition;',
          )
          .replace('void main() {', 'void main() {\n  if (distance(vSpreadPosition, spreadCenter) > spreadRadius) discard;');
      };
      // Each overlay sits beside its mesh, in the room's group or a piece's, with the mesh's own position, turn
      // and scale (models placed as a surface have their own).
      const overlays = meshes.map((mesh) => {
        const overlay = new Mesh(mesh.geometry, material);
        overlay.applyMatrix4(mesh.matrix);
        overlay.receiveShadow = true;
        overlay.raycast = () => {};
        overlay.userData.overlay = true; // a copy of the piece made now leaves it out (rooms/parts.ts)
        mesh.parent!.add(overlay);
        return overlay;
      });

      const start = performance.now();
      const step = () => {
        const t = Math.min((performance.now() - start) / 600, 1);
        radius.value = reach * (1 - (1 - t) ** 3);
        if (t < 1) return void requestAnimationFrame(step);
        for (const overlay of overlays) overlay.removeFromParent();
        material.dispose();
        resolve();
      };
      requestAnimationFrame(step);
    });

  // Takes a slot back to no texture, as roomKit made it. A texture still loading for it is dropped when it lands.
  const clearTexture = (session: RoomSession, slot: Slot) => {
    const material = session.built.materials[slot]!;
    material.setValues({ map: null, normalMap: null, aoMap: null, roughnessMap: null, metalnessMap: null, ...untextured(slot) });
    material.needsUpdate = true;
    delete session.latest[slot];
    delete session.current[slot];
    if (session === active) {
      hud.setTexture(slot);
      updateMood();
    }
  };

  // The last texture picked for a slot wins, even if an earlier one finishes loading later. A texture that
  // finishes after a room switch still lands on the room it was picked in.
  const applyTexture = async (session: RoomSession, slot: Slot, texture: AnyTexture, dropPoint?: Vector3) => {
    session.latest[slot] = texture.slug;
    if (session === active && !session.current[slot]) updateMood(); // the sentence names the texture on its way
    // A texture that isn't loaded yet shows a progress ring on its swatch until it is (PRD 6.11 step 4).
    if (!ready.has(texture.slug)) {
      waiting.add(texture.slug);
      hud.setProgress(texture.slug, progress.get(texture.slug) ?? 0);
    }
    let maps: Texture[];
    try {
      maps = await load(texture);
    } catch (error) {
      console.error(error);
      // Point the slot back at what it shows, so the link and history match the room.
      if (session.latest[slot] === texture.slug) {
        session.latest[slot] = session.current[slot]?.slug;
        session.history.committed = snapshot(session);
        if (session === active) save();
      }
      if (session === active) toolbar.toast(`Couldn't load ${texture.name}. Try again.`);
      return;
    } finally {
      waiting.delete(texture.slug);
      hud.setProgress(texture.slug, null);
    }
    if (session.latest[slot] !== texture.slug) return;
    if (dropPoint && !reducedMotion && session === active) await spread(session, slot, maps, dropPoint);
    if (session.latest[slot] !== texture.slug) return;
    apply(session.built.materials[slot]!, maps);
    session.current[slot] = texture;
    if (session === active) {
      hud.setTexture(slot, texture);
      updateMood();
    }
  };

  // A room opens with its defaults. The room in the link also takes the link's textures, time, snow and furniture
  // (PRD 6.8, 15.7, 17.8). The furniture is checked against that room's pieces, so the room is built first.
  const linked = buildRoom(linkRoom(location.hash), ktx2);
  const link = fromHash(location.hash, library.ids(), {
    ids: new Set(linked.pieces.map((piece) => piece.id)),
    types: new Map(linked.types.map((type) => [type.type, type])),
    bounds: linked.bounds,
    lamps: linked.lampPositions().length,
    lampIds: new Set(linked.pieces.filter((piece) => piece.lamp).map((piece) => piece.id)),
  });
  const sessionFor = (key: RoomKey) => (sessions[key] ??= createSession(key));
  const createSession = (key: RoomKey) => {
    const fromLink = key === link.room;
    const built = fromLink ? linked : buildRoom(key, ktx2);
    const time = fromLink ? (link.time ?? DEFAULT_TIME) : DEFAULT_TIME;
    const snow = fromLink && link.snow;
    const session: RoomSession = {
      built,
      latest: {},
      current: {},
      history: createHistory<RoomState>({ textures: {}, time, snow, models: [], sky: null, furniture: emptyFurniture() }), // replaced below, once the picks are in
      time,
      snow,
      // The link's sky, if it is an HDRI in this browser. The loader waits for it (PRD 16.11).
      sky: fromLink && link.sky && library.get(link.sky.id)?.kind === 'hdri' ? link.sky : null,
      loads: [
        built.models.then((failed) => {
          // Models that carry a surface, such as the rocks, change the surface areas once they are in.
          if (session === active) updateMood();
          if (failed.length && session === active) toolbar.toast("Couldn't load some decor. The room still works.");
        }),
      ],
      placed: [],
      furniture: fromLink ? structuredClone(link.furniture) : emptyFurniture(),
    };
    // The link's models, if they are uploaded models in this browser (PRD 16.10).
    if (fromLink) session.loads.push(placements.sync(session, link.models.filter((m) => library.get(m.id)?.kind === 'model')));
    // The link's furniture. An entry with no ground under it is dropped, so the history and link follow.
    if (!unchanged(session.furniture)) {
      session.loads.push(
        applyFurniture(session).then(() => {
          session.history.committed = snapshot(session);
          if (session === active) save();
        }),
      );
    }
    if (session.sky) session.loads.push(library.loadSky(session.sky.id));
    const picks = { ...(manifest.defaults[key] ?? {}), ...(fromLink ? link.textures : {}) };
    for (const [slot, slug] of Object.entries(picks) as [Slot, string][]) {
      const texture = findTexture(slug);
      if (texture && built.materials[slot]) session.loads.push(applyTexture(session, slot, texture));
    }
    // The flakes fall inside the garden's bounds, with the top 4 m higher.
    if (key === 'garden') {
      const area = new Box3().setFromObject(built.group);
      area.max.y += 4;
      session.flakes = createSnow(scene, area, reducedMotion);
    }
    session.history = createHistory(snapshot(session));
    return session;
  };

  // Shows a room: its group, home view, light, surfaces and link. A switch isn't an undo step.
  const swap = (key: RoomKey) => {
    // First, so the room keeps the time it had before cinematic mode.
    cinematic?.stop();
    endDrag();
    const session = sessionFor(key);
    if (active) {
      active.time = daylight.target();
      scene.remove(active.built.group);
    }
    active = session;
    scene.add(session.built.group);
    const { view } = session.built;
    controls.target.copy(view.target);
    controls.minAzimuthAngle = view.minAzimuth;
    controls.maxAzimuthAngle = view.maxAzimuth;
    resetView();
    daylight.setRoom(session.built);
    daylight.setTime(session.time);
    showSky(session);
    // After setRoom, which empties the slot panel, so the room's models are listed again.
    hud.setRoom(key, session.current);
    select(null);
    uploadsTab.setRoom(key);
    showSnow();
    save();
    updateMood();
    if (loaderDone && gtao.enabled) frame = 0;
  };

  // The room fades out and back in, 0.25 s each way (the same as #fade in hud.css). The last room clicked
  // wins, even while an earlier switch is still fading. Clicking the room that shows during a fade cancels the
  // switch: the fade goes back and nothing swaps.
  const fade = document.getElementById('fade')!;
  let wanted = link.room;
  const showRoom = async (key: RoomKey) => {
    if (key === wanted) return;
    wanted = key;
    if (key === active.built.key) return void fade.classList.remove('on');
    if (!reducedMotion) {
      fade.classList.add('on');
      await new Promise((resolve) => setTimeout(resolve, 250));
      if (key !== wanted) return;
    }
    try {
      if (key !== active.built.key) swap(key);
    } catch (error) {
      console.error(error);
      wanted = active.built.key;
    } finally {
      fade.classList.remove('on');
    }
  };

  swap(link.room);

  // The loader stays up until the transcoder, this room's textures and models, and all thumbnails are in.
  // Other rooms don't hold it up (PRD 6.11, 15.12).
  const tasks: Promise<unknown>[] = [ktx2.init(), ...active.loads, ...hud.thumbnails];
  let done = 0;
  const tick = () => (loader.textContent = `Loading the room… ${Math.round((++done / tasks.length) * 100)}%`);
  for (const task of tasks) task.then(tick, tick);
  Promise.allSettled(tasks).then(async () => {
    requestAnimationFrame(() => {
      loader.classList.add('done');
      loaderDone = true;
      frame = 0;
      // The editing code, so the first press on a piece doesn't wait for it (PRD 17.9).
      const fetchEditing = () => void editing().catch(() => {});
      if ('requestIdleCallback' in window) requestIdleCallback(fetchEditing);
      else setTimeout(fetchEditing, 2000);
    });
    // Only one toast: the uploads one wins (PRD 16.10).
    if (link.uploadsMissing) toolbar.toast("This link uses uploads that are only on the sender's computer, so you see the defaults.");
    else if (link.missing) toolbar.toast("Some textures in this link aren't available, so those surfaces show their defaults.");
    // Then, one texture at a time to leave bandwidth for a texture someone picks: the rest of this room's
    // textures, then each other room with its textures and models.
    const others = (Object.keys(ROOMS) as RoomKey[]).filter((key) => key !== link.room);
    for (const key of [link.room, ...others]) {
      for (const texture of manifest.textures) {
        if ((ROOMS[key].slots as Slot[]).some((slot) => accepts(slot, texture.category))) await load(texture).catch(() => {});
      }
      await Promise.allSettled(sessionFor(key).loads);
    }
  });
}

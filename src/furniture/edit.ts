import { Group, MathUtils, Plane, Raycaster, Vector3, type Camera, type Material, type Object3D, type Ray } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LAMP_POOL } from '../daylight';
import { holdDrag, inside, keyStep, pieceOf, pointerRay, round, type DragHandlers, type Placed } from '../placement';
import type { Slot } from '../room';
import type { BuiltRoom } from '../rooms/index';
import type { Piece } from '../rooms/parts';
import { LIMITS_FURNITURE, MESSAGES_FURNITURE, onFloor, unchanged, type FurnitureState } from './state';

// Moving, turning, removing and adding furniture, and putting it all back (PRD 17.3, 17.4). Loaded with import() on
// first use, or when a link or an undo step has furniture changes, so it stays out of the start-up JavaScript
// (PRD 17.9).

type Session = { built: BuiltRoom; furniture: FurnitureState; placed: Placed[] };
// Where a piece stands: x and z in metres, turn in degrees from its built turn (a copy's built turn is 0).
type Spot = { x: number; z: number; turn: number };

// Each room's added copies, in the order of its state's added list.
const copies = new WeakMap<BuiltRoom, Piece[]>();
const copiesOf = (built: BuiltRoom) => {
  if (!copies.has(built)) copies.set(built, []);
  return copies.get(built)!;
};
let made = 0; // for each copy's own id

// The pieces in the room now: the built ones not removed, then the copies.
export const present = ({ built }: Session) => [...built.pieces.filter((piece) => piece.group.parent === built.group), ...copiesOf(built)];

// The height of the fixed ground under (x, z): floor, lawn, deck, step or path, never another piece. null if there
// is none, or if the piece stays on the lawn or the path (a path light) and the ground there is something else.
const down = new Raycaster();
const DOWN = new Vector3(0, -1, 0);
export function groundAt({ built }: Pick<Session, 'built'>, x: number, z: number, piece: Pick<Piece, 'ground'>): number | null {
  down.set(new Vector3(x, 50, z), DOWN);
  const hit = down.intersectObjects(built.ground, false)[0];
  if (!hit) return null;
  if (piece.ground === 'lawn-path' && hit.object.userData.slot !== 'ground' && hit.object.userData.slot !== 'path') return null;
  return Math.round(hit.point.y * 1e6) / 1e6 + 0;
}

// The placed models that stand on one of these pieces: a ray down from just above a model's base meets that piece
// before anything else. Other placed models are looked through. Find them before the pieces change (PRD 17.3).
export function standingOn({ built, placed }: Session, ids: ReadonlySet<string>) {
  if (!ids.size) return [];
  built.group.updateMatrixWorld(true);
  return placed.filter(({ object }) => {
    down.set(new Vector3(object.position.x, object.position.y + 0.05, object.position.z), DOWN);
    const hit = down.intersectObject(built.group).find((h) => !placed.some((p) => inside(h.object, p.object)));
    const id = pieceOf(hit?.object ?? null);
    return id !== null && ids.has(id);
  });
}

// Drops placed models to the fixed ground under them, after the pieces they stood on changed. It is part of the
// change's own undo step, so it doesn't commit. A model with no ground under it stays where it is.
const ANY = { ground: 'any' } as const;
export function drop(session: Session, models: Placed[]) {
  for (const entry of models) {
    const { x, z } = entry.placement;
    const y = groundAt(session, x, z, ANY);
    if (y === null) continue;
    entry.placement = { ...entry.placement, y: round(y) };
    entry.object.position.y = entry.placement.y;
  }
}

// The lamps in the room now: the fixed shell's shades (the Bathroom's wall lamp) and each present lamp piece.
// A copy still loading counts, so two quick adds can't go past LAMP_POOL.
const shellLamps = (object: Object3D, shade: Material): number =>
  object.userData.piece
    ? 0
    : ((object as Object3D & { material?: unknown }).material === shade ? 1 : 0) + object.children.reduce((n, child) => n + shellLamps(child, shade), 0);
export const lampCount = (session: Session) =>
  shellLamps(session.built.group, session.built.shade) + present(session).filter((piece) => piece.lamp).length;

export function createFurniture({
  camera,
  canvas,
  controls,
  getSession,
  onCommit,
  onSelect,
  toast,
}: {
  camera: Camera;
  canvas: HTMLCanvasElement;
  controls: OrbitControls;
  getSession: () => Session; // the room that shows
  onCommit: () => void;
  onSelect: (id: string | null, slot?: Slot | null) => void; // slot is the surface a click on the piece picked
  toast: (message: string) => void;
}) {
  const raycaster = new Raycaster();

  // A piece's spot in the state. A built piece that never moved is at its built place and turn.
  const spotOf = ({ built, furniture }: Session, piece: Piece): Spot => {
    const i = copiesOf(built).indexOf(piece);
    if (i >= 0) return { x: furniture.added[i].x, z: furniture.added[i].z, turn: furniture.added[i].turn };
    return furniture.moved[piece.id] ?? { x: piece.home.x, z: piece.home.z, turn: 0 };
  };
  const save = ({ built, furniture }: Session, piece: Piece, spot: Spot) => {
    const i = copiesOf(built).indexOf(piece);
    if (i >= 0) furniture.added[i] = { type: piece.type, ...spot };
    else furniture.moved[piece.id] = spot;
  };
  // Stands the piece at a spot, on the fixed ground there. Returns false, and leaves it where it was, if the spot
  // is off the floor box or has no ground the piece can stand on.
  const put = (session: Session, piece: Piece, { x, z, turn }: Spot) => {
    const y = onFloor(session.built.bounds, x, z) ? groundAt(session, x, z, piece) : null;
    if (y === null) return false;
    piece.group.position.set(x, y, z);
    piece.group.rotation.y = piece.home.turn + MathUtils.degToRad(turn);
    return true;
  };
  // Where a ray first meets the fixed ground, looking through furniture and models, or null if a wall, a fixed
  // fitting or nothing is first. Only the fixed shell's own meshes sit straight in the room's group.
  const groundUnder = ({ built }: Session, ray: Ray) => {
    raycaster.ray.copy(ray);
    built.group.updateMatrixWorld(true);
    const hit = raycaster.intersectObject(built.group).find((h) => h.object.parent === built.group && pieceOf(h.object) === null);
    return hit && built.ground.includes(hit.object) ? hit.point : null;
  };

  // A change to the selected piece: stand it there, keep it in the state, drop the models that stood on it and make
  // one undo step.
  const change = (piece: Piece, spot: Spot) => {
    const session = getSession();
    const riders = standingOn(session, new Set([piece.id]));
    if (!put(session, piece, spot)) return;
    save(session, piece, spot);
    drop(session, riders);
    onCommit();
  };

  let chosen: string | null = null;
  const select = (id: string | null, slot?: Slot | null) => {
    chosen = id;
    onSelect(id, slot);
  };
  const selectedPiece = () => present(getSession()).find((piece) => piece.id === chosen);

  // What a drag of a piece pressed by this event does, for holdDrag. It follows the fixed ground, keeping the offset
  // between the pointer and the piece. A press that moves less than 5 px is a click: it selects the piece and the
  // surface under the pointer. A drag that moved it is one undo step. Off the floor box or the ground it can stand
  // on, it stays at its last good spot. A cancelled drag puts it back.
  const dragOf = (piece: Piece, event: PointerEvent): DragHandlers => {
    const session = getSession();
    const start = spotOf(session, piece);
    let spot = start;
    // The pointer's ray meets the plane at the piece's height. The piece keeps its offset from that point.
    const plane = new Plane(new Vector3(0, 1, 0), -piece.group.position.y);
    const ray = pointerRay(raycaster, camera, canvas, event);
    const slot: Slot | null = ray.intersectObject(piece.group)[0]?.object.userData.slot ?? null;
    const grab = ray.ray.intersectPlane(plane, new Vector3());
    const offset = grab ? piece.group.position.clone().sub(grab) : new Vector3();
    const riders = standingOn(session, new Set([piece.id]));
    return {
      move(moved) {
        const at = pointerRay(raycaster, camera, canvas, moved).ray.intersectPlane(plane, new Vector3());
        if (!at) return;
        const next = { ...spot, x: round(at.x + offset.x), z: round(at.z + offset.z) };
        if (put(session, piece, next)) spot = next;
      },
      end(dragging, cancelled) {
        if (cancelled) return void put(session, piece, start);
        if (!dragging) return select(piece.id, slot);
        if (spot === start) return;
        save(session, piece, spot);
        drop(session, riders);
        onCommit();
      },
    };
  };

  const api = {
    pieces: () => present(getSession()),
    select,
    selected: () => chosen,
    dragOf,
    // Drags a piece (holdDrag in placement.ts: one drag at a time, primary button, the pressing pointer only).
    startDrag: (piece: Piece, event: PointerEvent) => holdDrag(controls, event, dragOf(piece, event)),
    // Turns the selected piece 15° either way from its built turn, kept from 0 to 345.
    turn(by: 15 | -15) {
      const piece = selectedPiece();
      if (!piece) return;
      const spot = spotOf(getSession(), piece);
      change(piece, { ...spot, turn: (spot.turn + by + 360) % 360 });
    },
    // Moves the selected piece 0.1 m: dx to the camera's right, dz towards the camera. Nothing moves off the floor
    // box or the ground it can stand on.
    move(dx: number, dz: number) {
      const piece = selectedPiece();
      if (!piece) return;
      const spot = spotOf(getSession(), piece);
      const step = keyStep(camera, dx, dz);
      change(piece, { ...spot, x: round(spot.x + step.x), z: round(spot.z + step.z) });
    },
    // Removes the selected piece. It leaves the room's group, so its lamp, surfaces and picking go with it. A
    // built piece is listed in removed; an added copy is deleted.
    remove() {
      const session = getSession();
      const piece = selectedPiece();
      if (!piece) return;
      const riders = standingOn(session, new Set([piece.id]));
      const list = copiesOf(session.built);
      const i = list.indexOf(piece);
      if (i >= 0) {
        list.splice(i, 1);
        session.furniture.added.splice(i, 1);
      } else {
        session.furniture.removed.push(piece.id);
        delete session.furniture.moved[piece.id];
      }
      session.built.group.remove(piece.group);
      drop(session, riders);
      select(null);
      onCommit();
    },
    // Makes the room's furniture match the state, as a link, undo or redo needs: each built piece at its place
    // and turn, or out of the room if removed, and one copy per added entry. An entry with no ground under it is
    // dropped from the state. Settles when the new copies are in.
    apply(session: Session, state: FurnitureState) {
      const { built } = session;
      for (const piece of built.pieces) {
        if (state.removed.includes(piece.id)) {
          built.group.remove(piece.group);
          continue;
        }
        if (!piece.group.parent) built.group.add(piece.group);
        const spot = state.moved[piece.id] ?? { x: piece.home.x, z: piece.home.z, turn: 0 };
        if (!put(session, piece, spot)) {
          delete state.moved[piece.id];
          put(session, piece, { x: piece.home.x, z: piece.home.z, turn: 0 });
        }
      }
      // A copy stays while its entry's type is the same, as placed models do.
      const list = copiesOf(built);
      const loads: Promise<unknown>[] = [];
      const kept: FurnitureState['added'] = [];
      for (const entry of state.added) {
        const i = kept.length;
        const kind = built.types.find((t) => t.type === entry.type);
        const like = built.pieces.find((p) => p.type === entry.type);
        if (!kind || !like) continue;
        let copy = list[i];
        if (copy?.type !== entry.type) {
          if (copy) built.group.remove(copy.group);
          const id = `${entry.type}+${++made}`;
          const group = new Group();
          group.userData.piece = id;
          loads.push(kind.make(id).then((made) => group.add(made)));
          copy = { id, type: entry.type, name: kind.name, group, home: { x: 0, z: 0, turn: 0 }, ground: like.ground, lamp: kind.lamp };
        }
        if (!put(session, copy, entry)) continue;
        list[i] = copy;
        if (!copy.group.parent) built.group.add(copy.group);
        kept.push(entry);
      }
      state.added = kept;
      for (const extra of list.splice(kept.length)) built.group.remove(extra.group);
      if (chosen !== null && !present(session).some((piece) => piece.id === chosen)) select(null);
      return Promise.all(loads);
    },
    // Adds a piece of a type from the Furniture tab (PRD 17.4). If a built piece of that type was removed, it comes
    // back at its built place and turn instead, and doesn't count toward the 10 added copies. A copy stands where the
    // ray first meets the fixed ground (the drop point, or the middle of the view), or at the middle of the floor if
    // that is a wall, the sky, off the floor box or ground the piece can't stand on. Furniture in the way doesn't
    // count. The piece is selected, as one undo step. Settles when a new copy is in.
    add(type: string, ray: Ray | null): Promise<unknown> {
      const session = getSession();
      const { built, furniture: state } = session;
      const kind = built.types.find((t) => t.type === type);
      const like = built.pieces.find((p) => p.type === type);
      if (!kind || !like) return Promise.resolve();
      const back = built.pieces.find((p) => p.type === type && state.removed.includes(p.id));
      const refused =
        !back && state.added.length >= LIMITS_FURNITURE.added
          ? MESSAGES_FURNITURE.cap
          : kind.lamp && lampCount(session) >= LAMP_POOL
            ? MESSAGES_FURNITURE.lamps
            : null;
      if (refused) {
        toast(refused);
        return Promise.resolve();
      }
      if (back) {
        state.removed = state.removed.filter((id) => id !== back.id);
        delete state.moved[back.id];
        void api.apply(session, state);
        select(back.id);
        onCommit();
        return Promise.resolve();
      }
      const at = ray && groundUnder(session, ray);
      const middle = at && { x: round(at.x), z: round(at.z) };
      const spot =
        middle && onFloor(built.bounds, middle.x, middle.z) && groundAt(session, middle.x, middle.z, like) !== null
          ? middle
          : { x: round(built.floorCentre.x), z: round(built.floorCentre.z) };
      state.added.push({ type, ...spot, turn: 0 });
      const count = state.added.length;
      const loaded = api.apply(session, state);
      // An entry with no ground under it is dropped by apply. The floor centre always has ground.
      if (state.added.length === count) select(copiesOf(built)[count - 1].id);
      onCommit();
      return loaded;
    },
    // Puts every built piece back at its built place and turn, puts back every removed one and takes out every
    // added copy, as one undo step (PRD 17.4). Placed models that stood on a piece that moved or went drop to the
    // ground.
    reset(): void {
      const session = getSession();
      const { built, furniture: state } = session;
      if (unchanged(state)) return;
      const riders = standingOn(session, new Set([...Object.keys(state.moved), ...copiesOf(built).map((copy) => copy.id)]));
      state.moved = {};
      state.removed = [];
      state.added = [];
      void api.apply(session, state);
      drop(session, riders);
      onCommit();
    },
  };
  return api;
}

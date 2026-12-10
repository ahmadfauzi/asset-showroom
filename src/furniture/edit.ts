import { Group, MathUtils, Plane, Raycaster, Vector3, type Camera } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { keyStep, pointerRay, round } from '../placement';
import type { Slot } from '../room';
import type { BuiltRoom } from '../rooms/index';
import type { Piece } from '../rooms/parts';
import { onFloor, type FurnitureState } from './state';

// Moving, turning and removing built furniture (PRD 17.3). Loaded with import() on first use, or when a link or an
// undo step has furniture changes, so it stays out of the start-up JavaScript (PRD 17.9).

type Session = { built: BuiltRoom; furniture: FurnitureState };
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
export function groundAt({ built }: Session, x: number, z: number, piece: Piece): number | null {
  down.set(new Vector3(x, 50, z), DOWN);
  const hit = down.intersectObjects(built.ground, false)[0];
  if (!hit) return null;
  if (piece.ground === 'lawn-path' && hit.object.userData.slot !== 'ground' && hit.object.userData.slot !== 'path') return null;
  return Math.round(hit.point.y * 1e6) / 1e6 + 0;
}

export function createFurniture({
  camera,
  canvas,
  controls,
  getSession,
  onCommit,
  onSelect,
}: {
  camera: Camera;
  canvas: HTMLCanvasElement;
  controls: OrbitControls;
  getSession: () => Session; // the room that shows
  onCommit: () => void;
  onSelect: (id: string | null, slot?: Slot | null) => void; // slot is the surface a click on the piece picked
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
  // A change to the selected piece: stand it there, keep it in the state and make one undo step.
  const change = (piece: Piece, spot: Spot) => {
    const session = getSession();
    if (!put(session, piece, spot)) return;
    save(session, piece, spot);
    onCommit();
  };

  let chosen: string | null = null;
  const select = (id: string | null, slot?: Slot | null) => {
    chosen = id;
    onSelect(id, slot);
  };
  const selectedPiece = () => present(getSession()).find((piece) => piece.id === chosen);

  // Only one piece drag at a time, so a second finger can't start another or turn orbit back on early.
  let held = false;
  const plane = new Plane();

  return {
    pieces: () => present(getSession()),
    select,
    selected: () => chosen,
    // Moves a piece with the pointer over the fixed ground, keeping the offset between the pointer and the piece.
    // Orbit is off until the release. A press that moves less than 5 px is a click: it selects the piece and the
    // surface under the pointer. A drag that moved it is one undo step. Only the pointer that pressed counts, and
    // only the primary button drags. Off the floor box or the ground it can stand on, it stays at its last good spot.
    startDrag(piece: Piece, event: PointerEvent) {
      if (held || event.button !== 0) return;
      held = true;
      const session = getSession();
      const start = spotOf(session, piece);
      let spot = start;
      // The pointer's ray meets the plane at the piece's height. The piece keeps its offset from that point.
      plane.set(new Vector3(0, 1, 0), -piece.group.position.y);
      const ray = pointerRay(raycaster, camera, canvas, event);
      const slot: Slot | null = ray.intersectObject(piece.group)[0]?.object.userData.slot ?? null;
      const grab = ray.ray.intersectPlane(plane, new Vector3());
      const offset = grab ? piece.group.position.clone().sub(grab) : new Vector3();
      let dragging = false;
      controls.enabled = false;
      const move = (moved: PointerEvent) => {
        if (moved.pointerId !== event.pointerId) return;
        dragging ||= Math.hypot(moved.clientX - event.clientX, moved.clientY - event.clientY) >= 5;
        const at = dragging && pointerRay(raycaster, camera, canvas, moved).ray.intersectPlane(plane, new Vector3());
        if (!at) return;
        const next = { ...spot, x: round(at.x + offset.x), z: round(at.z + offset.z) };
        if (put(session, piece, next)) spot = next;
      };
      const up = (released: PointerEvent) => {
        if (released.pointerId !== event.pointerId) return;
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        controls.enabled = true;
        held = false;
        if (!dragging) return select(piece.id, slot);
        if (spot === start) return;
        save(session, piece, spot);
        onCommit();
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    },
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
  };
}

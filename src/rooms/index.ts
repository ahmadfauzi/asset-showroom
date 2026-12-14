import type { Group, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { RoomKey, Slot } from '../room';
import { buildBathroom } from './bathroom';
import { buildBedroom } from './bedroom';
import { buildGarden } from './garden';
import { buildLiving } from './living';
import type { Piece, PieceType } from './parts';

export type BuiltRoom = {
  key: RoomKey;
  group: Group;
  materials: Partial<Record<Slot, MeshStandardMaterial>>; // only this room's surfaces
  glass: MeshStandardMaterial | null; // null outdoors
  shade: MeshStandardMaterial; // glows at night (lamp shades, path light heads)
  lamps: Vector3[]; // where the lamp lights go now: lampPositions(), read each time
  lampPositions(): Vector3[]; // the world centre of every lamp shade, in the pieces and the fixed shell
  pieces: Piece[]; // the furniture, each its own group (PRD 17.3)
  types: PieceType[]; // one per kind of piece in the room
  bounds: { x0: number; x1: number; z0: number; z1: number }; // the fixed floor box pieces stay inside
  ground: Object3D[]; // the fixed ground meshes a piece stands on
  lampPower: number; // each lamp light's intensity at night
  mirrors: MeshStandardMaterial[]; // model materials that reflect the room, filled in as the models load
  outdoor: boolean;
  extent: number; // half-size of the sun's shadow area, metres
  view: { home: Vector3; target: Vector3; minDistance: number; maxDistance: number; minAzimuth: number; maxAzimuth: number };
  floorCentre: Vector3; // the middle of the floor (the Garden's lawn), at floor height
  models: Promise<string[]>; // settles when the decor models are placed, with the ids of any that failed to load
};

export function buildRoom(key: RoomKey, ktx2: KTX2Loader): BuiltRoom {
  if (key === 'living') return buildLiving(ktx2);
  if (key === 'bedroom') return buildBedroom(ktx2);
  if (key === 'bathroom') return buildBathroom(ktx2);
  return buildGarden(ktx2);
}

// Every mesh of a surface in the room, in the fixed shell and inside the pieces.
export function slotMeshes(built: BuiltRoom, slot: Slot): Mesh[] {
  const meshes: Mesh[] = [];
  built.group.traverse((object) => {
    if ((object as Mesh).isMesh && object.userData.slot === slot) meshes.push(object as Mesh);
  });
  return meshes;
}

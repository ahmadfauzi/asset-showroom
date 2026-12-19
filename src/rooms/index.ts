import type { Group, MeshStandardMaterial, Object3D, Vector3 } from 'three';
import type { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import type { RoomKey, Slot } from '../room';
import { buildBathroom } from './bathroom';
import { buildBedroom } from './bedroom';
import { buildGarden } from './garden';
import { buildLiving } from './living';
import type { Bounds, Piece, PieceType, Shot } from './parts';

export type BuiltRoom = {
  key: RoomKey;
  group: Group;
  materials: Partial<Record<Slot, MeshStandardMaterial>>; // only this room's surfaces
  glass: MeshStandardMaterial | null; // null outdoors
  shade: MeshStandardMaterial; // glows at night (lamp shades, path light heads)
  lamps: Vector3[]; // lampPositions() now
  lampPositions(): Vector3[]; // the centre of every lamp shade in the room as it is now
  lampPower: number; // each lamp light's intensity at night
  mirrors: MeshStandardMaterial[]; // model materials that reflect the room, filled in as the models load
  outdoor: boolean;
  extent: number; // half-size of the sun's shadow area, metres
  view: { home: Vector3; target: Vector3; minDistance: number; maxDistance: number; minAzimuth: number; maxAzimuth: number };
  floorCentre: Vector3; // the middle of the floor (the Garden's lawn), at floor height
  models: Promise<string[]>; // settles when the decor models are placed, with the ids of any that failed to load
  pieces: Piece[]; // the built furniture (PRD 17.3)
  types: PieceType[]; // one per kind of piece, for the Furniture tab
  bounds: Bounds; // the floor box (the Garden's lawn) a piece's middle stays on
  ground: Object3D[]; // the fixed ground meshes pieces stand on
  shots: Shot[]; // the cinematic camera's shots, inside the view's limits (PRD 17.7)
};

export function buildRoom(key: RoomKey, ktx2: KTX2Loader): BuiltRoom {
  if (key === 'living') return buildLiving(ktx2);
  if (key === 'bedroom') return buildBedroom(ktx2);
  if (key === 'bathroom') return buildBathroom(ktx2);
  return buildGarden(ktx2);
}

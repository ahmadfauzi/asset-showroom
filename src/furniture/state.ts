// A room's furniture changes (PRD 17.8). moved holds built pieces by id, with x and z in metres and turn in
// degrees from the built turn. removed holds built piece ids. added holds copies in adding order.
// No three.js here, so it can sit in the start-up chunk with the share link code.
import type { Bounds } from '../rooms/parts';

export type FurnitureState = {
  moved: Record<string, { x: number; z: number; turn: number }>;
  removed: string[];
  added: { type: string; x: number; z: number; turn: number }[];
};

export const emptyFurniture = (): FurnitureState => ({ moved: {}, removed: [], added: [] });

// True when nothing moved, was removed or was added, as in every v3 link.
export const unchanged = ({ moved, removed, added }: FurnitureState) => !Object.keys(moved).length && !removed.length && !added.length;

// Whether a piece's middle at (x, z) is on the room's floor box, with 1 cm to spare (PRD 17.3), plus a little
// for rounding.
const SPARE = 0.01 + 1e-9;
export const onFloor = (bounds: Bounds, x: number, z: number) =>
  x >= bounds.x0 - SPARE && x <= bounds.x1 + SPARE && z >= bounds.z0 - SPARE && z <= bounds.z1 + SPARE;

export const LIMITS_FURNITURE = { added: 10, coord: 50 };

export const MESSAGES_FURNITURE = {
  cap: 'This room has 10 added pieces. Remove one first.',
  lamps: 'This room has 4 lamps. Remove one first.',
};

// A piece type to add travels in the drag data under this type (PRD 17.4).
export const FURNITURE_DRAG_TYPE = 'text/x-asset-showroom-piece';

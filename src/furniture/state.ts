// A room's furniture changes (PRD 17.8). moved holds built pieces by id, with x and z in metres and turn in
// degrees from the built turn. removed holds built piece ids. added holds copies in adding order.
// No three.js here, so it can sit in the start-up chunk with the share link code.
export type FurnitureState = {
  moved: Record<string, { x: number; z: number; turn: number }>;
  removed: string[];
  added: { type: string; x: number; z: number; turn: number }[];
};

export const emptyFurniture = (): FurnitureState => ({ moved: {}, removed: [], added: [] });

export const LIMITS_FURNITURE = { added: 10, coord: 50 };

export const MESSAGES_FURNITURE = {
  cap: 'This room has 10 added pieces. Remove one first.',
  lamps: 'This room has 4 lamps. Remove one first.',
};

import manifest from '@manifest';
import { LAMP_POOL } from './daylight';
import { emptyFurniture, LIMITS_FURNITURE, type FurnitureState } from './furniture/state';
import { accepts, isRoom, ROOMS, type RoomKey, type Slot } from './room';
import type { Bounds } from './rooms/parts';
import { LIMITS, type Placement, type Sky } from './uploads/types';

export type RoomState = { textures: Partial<Record<Slot, string>>; time: number; snow: boolean; models: Placement[]; sky: Sky; furniture: FurnitureState };

// What the link reader needs to know about the room's furniture: its built piece ids in order, the types a copy
// can be, its floor box, how many lamps it has, and which built pieces are lamps (PRD 17.8).
export type LinkPieces = {
  ids: ReadonlySet<string>;
  types: ReadonlyMap<string, { lamp: boolean }>;
  bounds: Bounds;
  lamps?: number;
  lampIds?: ReadonlySet<string>;
} | null;

const UPLOAD_ID = /^u-[0-9a-f]{8}$/;
const NUMBER = /^-?\d+(\.\d+)?$/;
// A piece's middle may be 1 cm past the floor box (PRD 17.3), plus a little for rounding.
const SPARE = 0.01 + 1e-9;

// Two decimals, never "-0.00": a link and its reload must give the same string.
const fixed = (n: number) => (Number(n.toFixed(2)) + 0).toFixed(2);

// Share link format (PRD 15.7, 17.8): #v=2&room=garden&ground=grass&t=18.5&snow=1
// Only the room's own slots are saved, in the order of rooms.json. Then one f=id,x,z,turn per moved piece and
// one fr=id per removed piece, both in the order of the room's pieces, then one fa=type,x,z,turn per added copy,
// then one m=id,x,y,z,turn per placed model, then t. snow=1 and sky=id&sr=turn are only written in the Garden.
// pieces gives the order and the built places. A piece at its built place and turn, or removed, has no f.
export function toHash(room: RoomKey, state: RoomState, pieces: readonly { id: string; home: { x: number; z: number } }[] = []) {
  const params = new URLSearchParams({ v: '2', room });
  for (const slot of ROOMS[room].slots as Slot[]) {
    const slug = state.textures[slot];
    if (slug) params.set(slot, slug);
  }
  const { moved, removed, added } = state.furniture;
  const homes = new Map(pieces.map(({ id, home }) => [id, home]));
  const ids = new Set([...homes.keys(), ...Object.keys(moved), ...removed]);
  for (const id of ids) {
    const at = moved[id];
    const home = homes.get(id);
    if (!at || removed.includes(id)) continue;
    if (home && at.turn === 0 && fixed(at.x) === fixed(home.x) && fixed(at.z) === fixed(home.z)) continue;
    params.append('f', [id, fixed(at.x), fixed(at.z), at.turn].join(','));
  }
  for (const id of ids) if (removed.includes(id)) params.append('fr', id);
  for (const { type, x, z, turn } of added) params.append('fa', [type, fixed(x), fixed(z), turn].join(','));
  for (const { id, x, y, z, turn } of state.models) params.append('m', [id, fixed(x), fixed(y), fixed(z), turn].join(','));
  params.set('t', String(state.time));
  if (room === 'garden' && state.snow) params.set('snow', '1');
  if (room === 'garden' && state.sky) {
    params.set('sky', state.sky.id);
    params.set('sr', String(state.sky.turn));
  }
  return `#${params}`;
}

// The room a share link opens: the v2 room, or the Living room for a v1 link, another version or an unknown room.
// The app reads it first, so it can build the room before it reads the furniture.
export function linkRoom(hash: string): RoomKey {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const room = params.get('room') ?? '';
  return params.get('v') === '2' && isRoom(room) ? room : 'living';
}

// x, z and turn of an f or fa entry, or null if a value isn't a number, is outside ±50 m or the floor box, or the
// turn isn't a multiple of 15 from 0 to 345.
function spot(values: string[], bounds?: Bounds) {
  if (values.length !== 3 || !values.every((n) => NUMBER.test(n))) return null;
  const [x, z, turn] = values.map((n) => Number(n) + 0);
  if ([x, z].some((n) => Math.abs(n) > LIMITS_FURNITURE.coord) || turn % 15 !== 0 || turn < 0 || turn > 345) return null;
  if (bounds && (x < bounds.x0 - SPARE || x > bounds.x1 + SPARE || z < bounds.z0 - SPARE || z > bounds.z1 + SPARE)) return null;
  return { x, z, turn };
}

// Reads a share link, v2 or v1 (v1 is always the Living room). An unknown room counts as the Living room.
// Slugs that aren't in this set are counted in `missing`. Upload ids (u-xxxxxxxx) that aren't in `uploads` are counted
// in `uploadsMissing` instead. Anything else that doesn't fit, such as another version, a slot the room doesn't have,
// a texture on a slot that doesn't accept it, a time outside 6 to 22, or a model outside ±50 m, is ignored.
// Furniture follows PRD 17.8, checked against the room's pieces. With null it skips the checks against the room.
export function fromHash(hash: string, uploads: ReadonlySet<string> = new Set(), pieces: LinkPieces = null) {
  const link: {
    room: RoomKey;
    textures: Partial<Record<Slot, string>>;
    time?: number;
    snow: boolean;
    missing: number;
    models: Placement[];
    sky: Sky;
    uploadsMissing: number;
    furniture: FurnitureState;
  } = { room: 'living', textures: {}, snow: false, missing: 0, models: [], sky: null, uploadsMissing: 0, furniture: emptyFurniture() };
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const version = params.get('v');
  if (version !== '1' && version !== '2') return link;
  link.room = linkRoom(hash);

  for (const slot of ROOMS[link.room].slots as Slot[]) {
    const slug = params.get(slot);
    if (!slug) continue;
    if (UPLOAD_ID.test(slug)) {
      if (uploads.has(slug)) link.textures[slot] = slug;
      else link.uploadsMissing++;
      continue;
    }
    const texture = manifest.textures.find((t) => t.slug === slug);
    if (!texture) link.missing++;
    else if (accepts(slot, texture.category)) link.textures[slot] = slug;
  }

  // A piece in both f and fr counts as removed. Removed ids come out in the room's piece order.
  const known = (id: string) => !pieces || pieces.ids.has(id);
  const removed = new Set(params.getAll('fr').filter(known));
  link.furniture.removed = pieces ? [...pieces.ids].filter((id) => removed.has(id)) : [...removed];
  for (const value of params.getAll('f')) {
    const [id, ...rest] = value.split(',');
    const at = spot(rest, pieces?.bounds);
    if (at && known(id) && !removed.has(id)) link.furniture.moved[id] = at;
  }
  // The first 10 good fa count. A lamp past the room's free lamp lights is not good. A removed built lamp frees
  // its light.
  const removedLamps = link.furniture.removed.filter((id) => pieces?.lampIds?.has(id)).length;
  let lamps = LAMP_POOL - ((pieces?.lamps ?? 0) - removedLamps);
  for (const value of params.getAll('fa')) {
    if (link.furniture.added.length >= LIMITS_FURNITURE.added) break;
    const [type, ...rest] = value.split(',');
    const at = spot(rest, pieces?.bounds);
    const kind = pieces?.types.get(type);
    if (!at || (pieces && !kind)) continue;
    if (kind?.lamp) {
      if (lamps <= 0) continue;
      lamps--;
    }
    link.furniture.added.push({ type, ...at });
  }

  // A bad m is dropped. The first 10 good ones count, whether or not the upload is still here.
  let good = 0;
  for (const value of params.getAll('m')) {
    const [id, ...rest] = value.split(',');
    if (good >= LIMITS.modelsPerRoom) break;
    if (!UPLOAD_ID.test(id) || rest.length !== 4 || !rest.every((n) => NUMBER.test(n))) continue;
    const [x, y, z, turn] = rest.map(Number);
    if ([x, y, z].some((n) => Math.abs(n) > 50) || turn % 15 !== 0 || turn < 0 || turn > 345) continue;
    good++;
    if (uploads.has(id)) link.models.push({ id, x, y, z, turn });
    else link.uploadsMissing++;
  }

  // The sky only exists in the Garden.
  const sky = params.get('sky');
  if (link.room === 'garden' && sky && UPLOAD_ID.test(sky)) {
    const sr = params.get('sr') ?? '';
    const turn = NUMBER.test(sr) ? Number(sr) + 0 : 0;
    if (uploads.has(sky)) link.sky = { id: sky, turn: turn >= 0 && turn <= 355 && turn % 5 === 0 ? turn : 0 };
    else link.uploadsMissing++;
  }

  const time = Number(params.get('t'));
  if (params.get('t') && time >= 6 && time <= 22) link.time = time;
  link.snow = link.room === 'garden' && params.get('snow') === '1';
  return link;
}

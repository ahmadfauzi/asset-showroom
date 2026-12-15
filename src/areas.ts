// Surface areas for the mood meter (PRD 17.6): square metres per surface slot, from the triangles of the meshes
// that carry userData.slot. Only three.js types are imported, so this stays small.
// Placed models have no slot, so they add nothing. Removed pieces are out of the room's group, so they add nothing,
// and added copies are in it, so they count.
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute, Mesh, Object3D } from 'three';

export type Areas = Record<string, number>;

const slotMeshes = (root: Object3D) => {
  const meshes: Mesh[] = [];
  root.traverse((object) => (object as Mesh).isMesh && typeof object.userData.slot === 'string' && meshes.push(object as Mesh));
  return meshes;
};

// The scale of an object's world matrix, which with the geometry is all a world-space area depends on. Moving
// and turning a piece leave it the same.
const scaleKey = (object: Object3D) => {
  const e = object.matrixWorld.elements;
  return [0, 4, 8].map((i) => Math.hypot(e[i], e[i + 1], e[i + 2]).toFixed(6)).join(',');
};

// The sum of a mesh's triangle areas in world space, square metres.
function meshArea(mesh: Mesh) {
  const geometry = mesh.geometry as BufferGeometry;
  const position = geometry.attributes.position as BufferAttribute | InterleavedBufferAttribute | undefined;
  if (!position) return 0;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const e = mesh.matrixWorld.elements;
  const p = new Float64Array(9);
  let total = 0;
  for (let t = 0; t + 2 < count; t += 3) {
    for (let k = 0; k < 3; k++) {
      const i = index ? index.getX(t + k) : t + k;
      const x = position.getX(i);
      const y = position.getY(i);
      const z = position.getZ(i);
      p[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const ax = p[3] - p[0], ay = p[4] - p[1], az = p[5] - p[2];
    const bx = p[6] - p[0], by = p[7] - p[1], bz = p[8] - p[2];
    total += Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx) / 2;
  }
  return total;
}

const addTo = (into: Areas, from: Areas) => {
  for (const [slot, area] of Object.entries(from)) into[slot] = (into[slot] ?? 0) + area;
  return into;
};

// A piece's areas, kept in its userData.areas and worked out again only when its scale or its slot meshes
// change (a rock model that loads late, for example). A copy of a piece starts with the same cache, which holds,
// since it shares the geometry.
function pieceAreas(piece: Object3D): Areas {
  const meshes = slotMeshes(piece);
  const key = `${scaleKey(piece)}|${meshes.map((mesh) => `${mesh.geometry.uuid}:${scaleKey(mesh)}`).join(';')}`;
  const cached = piece.userData.areas as { key: string; areas: Areas } | undefined;
  if (cached?.key === key) return { ...cached.areas };
  const areas: Areas = {};
  for (const mesh of meshes) addTo(areas, { [mesh.userData.slot]: meshArea(mesh) });
  piece.userData.areas = { key, areas: { ...areas } };
  return areas;
}

function collect(object: Object3D): Areas {
  if (object.userData.piece !== undefined) return pieceAreas(object);
  const areas: Areas = {};
  if ((object as Mesh).isMesh && typeof object.userData.slot === 'string') addTo(areas, { [object.userData.slot]: meshArea(object as Mesh) });
  for (const child of object.children) addTo(areas, collect(child));
  return areas;
}

// The area in square metres of each surface slot in a room's group (the fixed shell and the pieces in it), or in
// one piece's group.
export function surfaceAreas(group: Object3D): Areas {
  group.updateWorldMatrix(true, true);
  return collect(group);
}

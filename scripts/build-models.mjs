// Compresses each room model with gltf-transform: meshopt for the mesh and KTX2 for the textures.
// See docs/PRD.md section 15.10.
// Usage: npm run models [-- <id>]
// With no id, every model listed in src/rooms.json is built.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';

// Models whose own textures never show. The rocks take the Rocks surface with triplanar mapping (PRD 15.9),
// so their textures are removed before compressing (17.9). The meshes keep their geometry and UVs.
const MODEL_OPTIONS = {
  rock_07: { stripTextures: true },
  rock_09: { stripTextures: true },
};
const stripsTextures = (id) => MODEL_OPTIONS[id]?.stripTextures === true;

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const rooms = JSON.parse(readFileSync('src/rooms.json', 'utf8'));
const listed = [...new Set(Object.values(rooms).flatMap((room) => room.models))];
const [only] = process.argv.slice(2);
const ids = only ? [only] : listed;
if (only && !listed.includes(only)) fail(`${only} is not listed in src/rooms.json.`);

const missing = ids.filter((id) => !existsSync(join('assets-src/models', id, `${id}_1k.gltf`)));
if (missing.length) {
  fail(`Model build failed:\n${missing.map((id) => `- ${id}: no file at assets-src/models/${id}/${id}_1k.gltf`).join('\n')}`);
}

// gltf-transform runs toktx from PATH. TOKTX points at it when it isn't there, the same as for textures.
// A model with no textures left needs no toktx, so the rocks build without it.
const env = { ...process.env };
if (process.env.TOKTX) env.PATH = `${dirname(process.env.TOKTX)}${delimiter}${env.PATH}`;
if (!ids.every(stripsTextures)) {
  try {
    execFileSync('toktx', ['--version'], { stdio: 'ignore', env });
  } catch {
    fail('toktx not found. Install KTX-Software, or set TOKTX to the full path of toktx.');
  }
}

// Writes a copy of the model with every texture removed, and returns its path.
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const withoutTextures = async (input, dir, id) => {
  const document = await io.read(input);
  for (const texture of document.getRoot().listTextures()) texture.dispose();
  const output = join(dir, `${id}.glb`);
  await io.write(output, document);
  return output;
};

mkdirSync('models-built', { recursive: true });
const scratch = mkdtempSync(join(tmpdir(), 'models-'));
try {
  for (const id of ids) {
    console.log(`Building ${id}`);
    const strip = stripsTextures(id);
    const source = join('assets-src/models', id, `${id}_1k.gltf`);
    const input = strip ? await withoutTextures(source, scratch, id) : source;
    // With no textures, the UVs are no longer used by the material, so pruning would drop them. Keep them.
    const textureArgs = strip
      ? ['--texture-compress', 'false', '--prune-attributes', 'false']
      : ['--texture-compress', 'ktx2', '--texture-size', '512'];
    execFileSync(
      process.execPath,
      [
        'node_modules/@gltf-transform/cli/bin/cli.js',
        'optimize',
        input,
        join('models-built', `${id}.glb`),
        '--compress', 'meshopt',
        ...textureArgs,
      ],
      { stdio: 'inherit', env },
    );
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

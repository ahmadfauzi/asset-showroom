import {
  Box3,
  Color,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  Sphere,
  SRGBColorSpace,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PieceType } from '../rooms/parts';

// The Furniture tab's thumbnails (PRD 17.4). Loaded with the tab, so it stays out of the start-up JavaScript.

const SIZE = 256;
// One render per type per page. A type belongs to one room, so it is its own key.
const made = new WeakMap<PieceType, Promise<string>>();

// A 256 × 256 render of a piece of this type in a RoomEnvironment, on a clear background, framed from the front and a
// little above, as uploaded models are (src/uploads/model.ts). The piece wears the room's surfaces as they are now.
// Settles with an object URL for the picture.
export function renderThumb(renderer: WebGLRenderer, type: PieceType): Promise<string> {
  if (!made.has(type)) {
    made.set(
      type,
      type.make(`${type.type}-thumb`).then(async (piece) => {
        const pmrem = new PMREMGenerator(renderer);
        const environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        const scene = new Scene();
        scene.environment = environment;
        scene.add(piece);
        piece.updateMatrixWorld(true);
        const sphere = new Box3().setFromObject(piece).getBoundingSphere(new Sphere());
        const camera = new PerspectiveCamera(30, 1, sphere.radius / 100, sphere.radius * 100);
        const distance = sphere.radius / Math.sin((camera.fov * Math.PI) / 360);
        camera.position.copy(sphere.center).addScaledVector(new Vector3(0.6, 0.55, 1).normalize(), distance);
        camera.lookAt(sphere.center);

        // An sRGB target, so the pixels read back are already sRGB.
        const target = new WebGLRenderTarget(SIZE, SIZE, { colorSpace: SRGBColorSpace });
        const previous = { target: renderer.getRenderTarget(), color: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha() };
        renderer.setRenderTarget(target);
        renderer.setClearColor(0x000000, 0);
        renderer.clear();
        renderer.render(scene, camera);
        const pixels = new Uint8Array(SIZE * SIZE * 4);
        renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, pixels);
        renderer.setRenderTarget(previous.target);
        renderer.setClearColor(previous.color, previous.alpha);
        // The piece shares its geometry and materials with the room, so only the render's own things are freed.
        scene.remove(piece);
        target.dispose();
        environment.dispose();
        pmrem.dispose();

        // WebGL rows run bottom to top.
        const image = new ImageData(SIZE, SIZE);
        const row = SIZE * 4;
        for (let y = 0; y < SIZE; y++) image.data.set(pixels.subarray((SIZE - 1 - y) * row, (SIZE - y) * row), y * row);
        const canvas = new OffscreenCanvas(SIZE, SIZE);
        canvas.getContext('2d')!.putImageData(image, 0, 0);
        return URL.createObjectURL(await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 }));
      }),
    );
  }
  return made.get(type)!;
}

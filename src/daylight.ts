import {
  BufferGeometry,
  Color,
  CubeCamera,
  type DataTexture,
  DirectionalLight,
  Float32BufferAttribute,
  HalfFloatType,
  HemisphereLight,
  MathUtils,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  Scene,
  Vector3,
  WebGLCubeRenderTarget,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { hdriStrength, sunStrength } from './mood';
import type { BuiltRoom } from './rooms/index';
import type { SkySun } from './uploads/types';

const SUNRISE = 6;
const SUNSET = 20;
const PRESETS = { Morning: 8, Midday: 12, 'Golden hour': 18.5, Night: 21 };
export const DEFAULT_TIME = PRESETS.Midday;

const noonSun = new Color('#fff3e0');
const lowSun = new Color('#ffa45c');
const daySky = new Color('#dde6f2');
const nightSky = new Color('#1c2333');
const dayGlass = new Color('#cfe0ee');
const nightGlass = new Color('#1a2230');

// Point lights for the lamps, made once. The number of lights stays the same in every room, so switching rooms
// doesn't recompile the shaders. Unused ones stay at intensity 0. This is the most lamps any room has.
export const LAMP_POOL = 4;
const SKY_BACKGROUND = 0.1;
const SKY_LIGHT = 0.1;
// Indoors a generated room lights the scene and shows in reflections (PRD 15.8), so the sky fill is lower than
// outdoors. Both dim after sunset. The garden has no walls to catch the lamp light, so its night fill is higher.
const ROOM_LIGHT = { day: 0.15, night: 0.03 };
// A mirror reflects the room at about the brightness of its sunlit walls, far above the room light above.
const MIRROR = { day: 1, night: 0.1 };
const FILL = { day: 0.3, night: 0.2 };
const FILL_OUTDOORS = { day: 1.2, night: 1.6 };
// An uploaded HDRI's brightness as the background and as the light (PRD 16.9). A tuning knob.
const HDRI_LIGHT = 1;
// The hemisphere fill while an HDRI shows. The HDRI's own light is the fill, so it is off. A tuning knob.
const HDRI_FILL = 0;
const UP = new Vector3(0, 1, 0);

// Stars, about 1500 points 70 m from the middle of the room, inside the camera's far plane (100 m). They go all the way
// round, since the camera looks down on the garden and sees the sky around the plinth, not above it.
function makeStars() {
  const positions: number[] = [];
  for (let i = 0; i < 1500; i++) positions.push(...new Vector3().randomDirection().multiplyScalar(70).toArray());
  const geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
  return new Points(geometry, new PointsMaterial({ size: 2, sizeAttenuation: false, transparent: true, depthWrite: false }));
}

// How far through the day the time is (0 at sunrise, 1 at sunset), and the drawn sun's elevation in radians then.
// It rises to 60 degrees and is 0 before sunrise and after sunset.
const dayPart = (hours: number) => (hours - SUNRISE) / (SUNSET - SUNRISE);
const sunElevation = (hours: number) => {
  const day = dayPart(hours);
  return day > 0 && day < 1 ? Math.sin(Math.PI * day) * MathUtils.degToRad(60) : 0;
};
// The lamps come on around sunset: 0 before 19:30, 1 after 20:30.
const lampsOnAt = (hours: number) => MathUtils.smoothstep(hours, SUNSET - 0.5, SUNSET + 0.5);

// Daylight and lamps for the mood meter at a time of day under the drawn sky (PRD 17.6): the sun's strength and
// how far on the lamps are. The Looks tests read each recipe's light with it.
export const lightAt = (hours: number) => ({ d: sunStrength(sunElevation(hours)), lamps: lampsOnAt(hours) });

const format = (hours: number) => {
  const minutes = Math.round(hours * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
};

// Sun, sky fill, lamps and the daylight panel (PRD 6.5). setRoom points them at the room that shows.
// Outdoors it also adds the sky, which lights the scene, and the stars (PRD 15.8).
export function createDaylight(scene: Scene, renderer: WebGLRenderer, reducedMotion: boolean, onUserChange: () => void) {
  const sky = new HemisphereLight(daySky, '#5a4f45', 1.2);
  const sun = new DirectionalLight(noonSun, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { near: 1, far: 40 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4; // softens the shadow edges (PCF)
  scene.add(sky, sun);
  let room: BuiltRoom | null = null;
  const lamps = Array.from({ length: LAMP_POOL }, () => new PointLight('#ffcf8a', 0, 7, 2));
  scene.add(...lamps);
  let lampCount = 0; // the lights in use, from the start of lamps
  // Puts the first lights at these points. Unused ones stay where they were, at intensity 0.
  const placeLamps = (key: string, positions: Vector3[]) => {
    if (positions.length > LAMP_POOL) throw new Error(`The ${key} room has ${positions.length} lamps. LAMP_POOL is ${LAMP_POOL}.`);
    positions.forEach((position, i) => lamps[i].position.copy(position));
    lampCount = positions.length;
  };

  // The Sky shader draws the sky into a small cube map, the garden's background, and from that into an
  // environment map, which lights the garden. Both are made again only when the sun moves more than 1 degree (4
  // during a preset). A plain cube map is much quicker to draw behind the scene than the environment map. The sky
  // leaves out the sun's disc, since the sun light already lights the scene. The shader's colours are physical, far
  // brighter than the lights here, so the scene turns both down.
  const skyDome = new Sky();
  const skyUniforms = skyDome.material.uniforms;
  skyDome.material.fragmentShader = skyDome.material.fragmentShader.replace('L0 += ( vSunE * 19000.0 * Fex ) * sundisk;', '');
  const skyScene = new Scene().add(skyDome);
  const skyCube = new WebGLCubeRenderTarget(64, { type: HalfFloatType });
  const skyCamera = new CubeCamera(0.1, 10, skyCube);
  const indoorBackground = scene.background;
  scene.backgroundIntensity = SKY_BACKGROUND;
  scene.environmentIntensity = SKY_LIGHT;
  const pmrem = new PMREMGenerator(renderer);
  const roomEnvironment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  let environment: WebGLRenderTarget | null = null;
  const lastSun = new Vector3(); // the sun direction the environment was made with
  let environmentDirty = false;
  const stars = makeStars();
  // The uploaded HDRI that is the sky, if any (PRD 16.9). Its environment map is kept for the last sky shown, so
  // undo and room switches don't make it again.
  type HdriSky = { texture: DataTexture; sun: SkySun };
  let hdri: HdriSky | null = null;
  let hdriEnvironment: { texture: DataTexture; target: WebGLRenderTarget } | null = null;
  let turn = 0; // degrees

  const panel = document.getElementById('daylight')!;
  const clock = document.querySelector<HTMLElement>('#daylight .clock')!;
  const slider = document.querySelector<HTMLInputElement>('#daylight input')!;
  const note = document.querySelector<HTMLElement>('#daylight .note')!;
  const timeOfDay = document.getElementById('time-of-day')!;
  const presetButtons = Object.entries(PRESETS).map(([label, hours]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      tweenTo(hours);
      onUserChange();
    });
    document.querySelector('#daylight .presets')!.append(button);
    return { button, hours };
  });

  let time = DEFAULT_TIME;
  let tween: { from: number; to: number; start: number } | null = null;
  // Told after every change to the light: the time (each step of a preset too), the sky, the room and the lamps.
  const changeListeners = new Set<() => void>();

  function setTime(hours: number) {
    time = MathUtils.clamp(hours, 6, 22);
    for (const listener of changeListeners) listener();
    clock.textContent = format(time);
    for (const { button, hours } of presetButtons) button.setAttribute('aria-pressed', String(hours === time));
    // The HDRI sets the light. The time is still kept for the link and for when the drawn sky comes back.
    if (hdri) {
      sky.intensity = HDRI_FILL;
      for (const lamp of lamps) lamp.intensity = 0;
      if (room) room.shade.emissiveIntensity = 0;
      stars.visible = false;
      return;
    }

    // The sun rises on the right (+x), is highest over the open front (+z) at 13:00 and sets on the left.
    const day = dayPart(time);
    const elevation = sunElevation(time);
    const azimuth = MathUtils.degToRad(75) * (1 - 2 * MathUtils.clamp(day, 0, 1));
    sun.position
      .set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
      .multiplyScalar(20);

    // The sky's sun keeps going down after sunset, so the sky turns dark instead of staying at dusk.
    const skyElevation = Math.sin(Math.PI * day) * MathUtils.degToRad(60);
    skyUniforms.sunPosition.value.set(
      Math.sin(azimuth) * Math.cos(skyElevation),
      Math.sin(skyElevation),
      Math.cos(azimuth) * Math.cos(skyElevation),
    );
    // During a preset the sun moves fast, so it must move 4 degrees, which keeps the rebuilds to about a dozen.
    const guard = MathUtils.degToRad(tween ? 4 : 1);
    if (room?.outdoor && (!environment || lastSun.angleTo(skyUniforms.sunPosition.value) > guard)) {
      environmentDirty = true;
    }

    const height = Math.sin(elevation);
    const light = MathUtils.smoothstep(height, 0, 0.25); // 0 at the horizon, 1 once the sun is up
    sun.color.copy(noonSun).lerp(lowSun, 1 - MathUtils.smoothstep(height, 0.2, 0.8));
    sun.intensity = 3 * light;
    sun.visible = light > 0;
    sky.color.copy(nightSky).lerp(daySky, light);
    const fill = room?.outdoor ? FILL_OUTDOORS : FILL;
    sky.intensity = MathUtils.lerp(fill.night, fill.day, light);
    scene.environmentIntensity = room?.outdoor ? SKY_LIGHT : MathUtils.lerp(ROOM_LIGHT.night, ROOM_LIGHT.day, light);
    for (const mirror of room?.mirrors ?? []) {
      mirror.envMap = roomEnvironment;
      mirror.envMapIntensity = MathUtils.lerp(MIRROR.night, MIRROR.day, light);
    }

    // After sunset the lamps come on and the windows go dark.
    const lampsOn = lampsOnAt(time);
    lamps.forEach((lamp, i) => (lamp.intensity = room && i < lampCount ? room.lampPower * lampsOn : 0));
    if (room) room.shade.emissiveIntensity = 2 * lampsOn;
    stars.material.opacity = MathUtils.smoothstep(time, SUNSET, SUNSET + 1);
    stars.visible = stars.material.opacity > 0;
    if (room?.glass) {
      room.glass.color.copy(nightGlass).lerp(dayGlass, light);
      room.glass.emissiveIntensity = 0.4 * light;
    }

    slider.value = String(time);
    slider.setAttribute('aria-valuetext', format(time));
  }

  // Turns the HDRI, its light and the sun together. A turn of 360 is stored as 0.
  function setSkyTurn(degrees: number) {
    turn = degrees % 360;
    if (!hdri) return;
    const angle = MathUtils.degToRad(turn);
    scene.backgroundRotation.y = scene.environmentRotation.y = angle;
    if (hdri.sun) sun.position.fromArray(hdri.sun.direction).multiplyScalar(20).applyAxisAngle(UP, angle);
    // Not while the slider is held at 360, so its thumb doesn't jump back to 0.
    if (Number(slider.value) % 360 !== turn) slider.value = String(turn);
    slider.setAttribute('aria-valuetext', `${turn} degrees`);
  }

  // With an HDRI the clock and presets grey out and the slider turns the sky. On narrow screens the time row is in
  // the tray, so it gets the class too.
  function showHdriControls(on: boolean) {
    panel.classList.toggle('hdri', on);
    timeRow.classList.toggle('hdri', on);
    note.hidden = timeOfDay.hidden = !on;
    for (const { button } of presetButtons) button.disabled = on;
    Object.assign(slider, on ? { min: '0', max: '360', step: '5' } : { min: '6', max: '22', step: '0.25' });
    slider.setAttribute('aria-label', on ? 'Turn sky' : 'Time of day');
  }

  // Presets move the sun over 2 s. The slider and the [ ] keys set the time at once.
  function tweenTo(hours: number) {
    if (reducedMotion) return setTime(hours);
    tween = { from: time, to: hours, start: performance.now() };
  }

  // The slider moves the sun while it is dragged, and counts as one change when it is let go.
  slider.addEventListener('input', () => {
    if (hdri) return setSkyTurn(Number(slider.value));
    tween = null;
    setTime(Number(slider.value));
  });
  slider.addEventListener('change', onUserChange);

  // On narrow screens the clock and slider move into the tray (PRD 9).
  const timeRow = document.querySelector('#daylight .time')!;
  const narrow = matchMedia('(max-width: 900px)');
  const placeTimeRow = () => document.getElementById(narrow.matches ? 'tray' : 'daylight')!.prepend(timeRow);
  narrow.addEventListener('change', placeTimeRow);
  placeTimeRow();

  setTime(DEFAULT_TIME);

  return {
    // The time the room is at, or is moving to during a preset.
    target: () => tween?.to ?? time,
    // Sets the time at once and stops any preset that is running.
    setTime(hours: number) {
      tween = null;
      setTime(hours);
    },
    // Moves the lamps, shadow area, glass and shades to this room, at the current time, and adds or removes the
    // sky, its environment and the stars. Indoors the generated room is the environment.
    setRoom(next: BuiltRoom) {
      placeLamps(next.key, next.lamps);
      for (const lamp of lamps) lamp.distance = next.outdoor ? 4 : 7;
      if (next.outdoor) {
        scene.add(stars);
      } else {
        scene.remove(stars);
        environmentDirty = false;
        scene.background = indoorBackground;
        scene.environment = roomEnvironment;
        environment?.dispose();
        environment = null;
      }
      const e = next.extent;
      Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e });
      sun.shadow.camera.updateProjectionMatrix();
      room = next;
      setTime(time);
      // The mirrors are known once the models load.
      next.models.then(() => room === next && setTime(time)).catch(console.error);
    },
    // An uploaded HDRI as the Garden's sky, or null for the drawn sky and the clock (PRD 16.9). Call it after setRoom.
    setSky(next: (HdriSky & { turn: number }) | null) {
      if (!next) {
        if (!hdri) return;
        hdri = null;
        scene.backgroundRotation.y = scene.environmentRotation.y = 0;
        scene.backgroundIntensity = SKY_BACKGROUND;
        showHdriControls(false);
        // As setRoom does. Outdoors the drawn sky is made again on the next frame.
        if (room?.outdoor) environmentDirty = true;
        else {
          scene.background = indoorBackground;
          scene.environment = roomEnvironment;
        }
        return setTime(time);
      }
      if (hdriEnvironment?.texture !== next.texture) {
        hdriEnvironment?.target.dispose();
        hdriEnvironment = { texture: next.texture, target: pmrem.fromEquirectangular(next.texture) };
      }
      hdri = { texture: next.texture, sun: next.sun };
      environmentDirty = false;
      scene.background = next.texture;
      scene.environment = hdriEnvironment.target.texture;
      scene.backgroundIntensity = scene.environmentIntensity = HDRI_LIGHT;
      sun.visible = !!next.sun;
      if (next.sun) {
        sun.color.fromArray(next.sun.color);
        sun.intensity = 3;
      }
      showHdriControls(true);
      setSkyTurn(next.turn);
      setTime(time);
    },
    // Frees the environment map kept for the last HDRI, unless it shows. For a deleted HDRI (PRD 16.6).
    dropSky() {
      if (hdri || !hdriEnvironment) return;
      hdriEnvironment.target.dispose();
      hdriEnvironment = null;
    },
    // Moves the room's lamp lights to these points, as its lamps move, are added or are removed.
    setLamps(positions: Vector3[]) {
      placeLamps(room?.key ?? '', positions);
      setTime(time);
    },
    setSkyTurn,
    skyTurn: () => turn,
    // Daylight for the mood meter (PRD 17.6), 0 to 1: the drawn sun's strength now, or under an HDRI its stored
    // sun's (0.5 when that is below the horizon).
    sunHeight: () => (hdri ? hdriStrength(hdri.sun) : sunStrength(sunElevation(time))),
    // The lamps for the mood meter, 0 to 1: how far on they are now. 0 under an HDRI, where the lamps are off.
    lampFactor: () => (hdri ? 0 : lampsOnAt(time)),
    // The time the sun is at now, part-way through a preset too. target() is where it is going.
    hours: () => time,
    // Whether an uploaded HDRI lights the room now. While one is still loading, the drawn sky does.
    hdri: () => !!hdri,
    // Calls back after every change to the light. Returns a function that stops it.
    onChange(callback: () => void) {
      changeListeners.add(callback);
      return () => changeListeners.delete(callback);
    },
    // Call once per frame.
    update() {
      if (environmentDirty) {
        environmentDirty = false;
        skyCamera.update(renderer, skyScene);
        environment = pmrem.fromCubemap(skyCube.texture, environment); // reuses the last map's target
        scene.environment = environment.texture;
        scene.background = skyCube.texture;
        lastSun.copy(skyUniforms.sunPosition.value);
      }
      if (!tween) return;
      const { from, to, start } = tween;
      const t = Math.min((performance.now() - start) / 2000, 1);
      const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      if (t === 1) tween = null; // so the last step uses the 1 degree guard
      setTime(MathUtils.lerp(from, to, eased));
    },
  };
}

import type { PerspectiveCamera, Vector3 } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { createDaylight } from './daylight';
import type { BuiltRoom } from './rooms/index';

// Cinematic mode (PRD 17.7). It cuts between the room's shots and cycles the time, and writes nothing to the link or
// undo: it keeps its own copy of what it changes and puts it back when it stops. Any click, drag, touch or key stops
// it, and that input does nothing else. Only import() loads this file.

// How long each shot lasts, and how long the time takes to go from 06:00 to 22:00 (or the HDRI to turn once round).
export const SHOT_SECONDS = 8;
export const CYCLE_SECONDS = 60;
const FIRST_HOUR = 6;
const LAST_HOUR = 22;
// How far the camera drifts round its shot's target during a shot, in radians. Not with reduced motion.
export const DRIFT = 0.12;
// The drift stops this far inside the room's azimuth limits.
const EDGE = 0.02;

type View = BuiltRoom['view'];
type Shot = BuiltRoom['shots'][number];

// A shot's camera as distance, azimuth (round from +z toward +x, as OrbitControls measures it) and polar angle (down
// from straight above).
export const spherical = ({ position, target }: Shot) => {
  const x = position.x - target.x;
  const y = position.y - target.y;
  const z = position.z - target.z;
  const distance = Math.hypot(x, y, z);
  return { distance, azimuth: Math.atan2(x, z), polar: Math.acos(Math.min(1, Math.max(-1, y / distance))) };
};

// The time after seconds of cinematic mode that started at hours: on through the day, back to 06:00 after 22:00.
export const cycleTime = (hours: number, seconds: number) => {
  const span = LAST_HOUR - FIRST_HOUR;
  const start = Math.min(Math.max(hours, FIRST_HOUR), LAST_HOUR) - FIRST_HOUR;
  return FIRST_HOUR + ((start + (span * seconds) / CYCLE_SECONDS) % span);
};

// The HDRI's turn in degrees after seconds, from a turn of degrees.
export const cycleTurn = (degrees: number, seconds: number) => (degrees + (360 * seconds) / CYCLE_SECONDS) % 360;

// Where the camera is part-way through a shot (within, 0 to 1). It drifts round the target toward the middle of the
// room's azimuth range and never past its limits. The distance and the height above the target stay the same.
export const shotPosition = (shot: Shot, view: View, within: number): [number, number, number] => {
  const { distance, azimuth, polar } = spherical(shot);
  const middle = (view.minAzimuth + view.maxAzimuth) / 2;
  const end = Math.min(Math.max(azimuth + (azimuth < middle ? DRIFT : -DRIFT), view.minAzimuth + EDGE), view.maxAzimuth - EDGE);
  const angle = azimuth + (end - azimuth) * within;
  const across = distance * Math.sin(polar);
  return [shot.target.x + across * Math.sin(angle), shot.target.y + distance * Math.cos(polar), shot.target.z + across * Math.cos(angle)];
};

type Daylight = Pick<ReturnType<typeof createDaylight>, 'target' | 'setTime' | 'skyTurn' | 'setSkyTurn' | 'hdri'>;
type Options = {
  camera: PerspectiveCamera;
  controls: OrbitControls;
  daylight: Daylight;
  getRoom: () => BuiltRoom;
  onStart: () => void;
  onStop: () => void;
};

// The inputs that stop it. They are caught on the window in the capture phase, before any other handler sees them.
const STOPPERS = ['pointerdown', 'touchstart', 'keydown'] as const;

export function createCinematic({ camera, controls, daylight, getRoom, onStart, onStop }: Options) {
  let running = false;
  let frame = 0;
  let startedAt = 0;
  let shot = -1;
  let reduced = false;
  let room: BuiltRoom | null = null;
  // What it puts back: the camera, its target, the time (where a preset is going, as in the link) and the HDRI turn.
  let saved: { position: Vector3; target: Vector3; time: number; turn: number; enabled: boolean } | null = null;

  // Moves the camera to the shot at once, with no orbit momentum left from before.
  const show = (index: number, within: number) => {
    const current = room!.shots[index];
    controls.target.copy(current.target);
    camera.position.fromArray(shotPosition(current, room!.view, within));
    camera.lookAt(current.target);
  };
  const settle = () => {
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
  };

  // The input that stops it does nothing else: no other handler sees it and the browser doesn't act on it. A key held
  // from before it started repeats without stopping it, and the repeats do nothing either.
  const halt = (event: Event) => {
    swallow(event);
    if (event instanceof KeyboardEvent) {
      if (event.repeat) return;
      hold(event.code);
    }
    stop();
  };
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  // Keys pressed while the key that stopped it is still down, such as the Z of Ctrl+Z or the ? after Shift, do
  // nothing either. They act again once that key comes up, or the window loses focus.
  let holding = '';
  const hold = (code: string) => {
    holding = code;
    window.addEventListener('keydown', swallow, true);
    window.addEventListener('keyup', release, true);
    window.addEventListener('blur', letGo);
  };
  const release = (event: KeyboardEvent) => event.code === holding && letGo();
  const letGo = () => {
    holding = '';
    window.removeEventListener('keydown', swallow, true);
    window.removeEventListener('keyup', release, true);
    window.removeEventListener('blur', letGo);
  };
  const listen = (on: boolean) => {
    for (const type of STOPPERS) {
      if (on) window.addEventListener(type, halt, { capture: true, passive: false });
      else window.removeEventListener(type, halt, { capture: true });
    }
  };

  const tick = (now: number) => {
    if (!running) return;
    // A room switch stops it (main.ts stops it first, so the room's time is saved as it was).
    if (getRoom() !== room) return stop();
    const seconds = (now - startedAt) / 1000;
    const index = Math.floor(seconds / SHOT_SECONDS) % room!.shots.length;
    if (!reduced) {
      show(index, (seconds % SHOT_SECONDS) / SHOT_SECONDS);
      // Under an HDRI the sky turns and the time is left alone.
      if (daylight.hdri()) daylight.setSkyTurn(cycleTurn(saved!.turn, seconds));
      else daylight.setTime(cycleTime(saved!.time, seconds));
    } else if (index !== shot) show(index, 0);
    shot = index;
    frame = requestAnimationFrame(tick);
  };

  function start() {
    if (running) return;
    letGo();
    room = getRoom();
    if (!room.shots.length) return;
    saved = {
      position: camera.position.clone(),
      target: controls.target.clone(),
      time: daylight.target(),
      turn: daylight.skyTurn(),
      enabled: controls.enabled,
    };
    settle();
    controls.enabled = false;
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    running = true;
    startedAt = performance.now();
    shot = 0;
    show(0, 0);
    frame = requestAnimationFrame(tick);
    listen(true);
    onStart();
  }

  function stop() {
    if (!running || !saved) return;
    running = false;
    cancelAnimationFrame(frame);
    listen(false);
    shot = -1;
    camera.position.copy(saved.position);
    controls.target.copy(saved.target);
    camera.lookAt(saved.target);
    daylight.setSkyTurn(saved.turn);
    daylight.setTime(saved.time);
    settle();
    controls.enabled = saved.enabled;
    saved = null;
    room = null;
    onStop();
  }

  return {
    start,
    stop,
    get running() {
      return running;
    },
    // The shot showing, from 0, or -1 when it isn't running.
    get shot() {
      return shot;
    },
  };
}

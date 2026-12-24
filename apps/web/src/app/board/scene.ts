import type { Locale } from '@ask-twice/core';
import {
  DirectionalLight,
  type Material,
  Mesh,
  NeutralToneMapping,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  Scene,
  ShadowMaterial,
  type Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { buildCord, buildPlug } from './cord';
import type { BoardState, Lamp, Plate } from './state';
import { buildUnit, type Fonts, face, jackAt, messageJackAt, personJacks } from './unit';
import { between, isNarrow, type View, type ViewName, views } from './views';

type Options = {
  fonts: Fonts;
  view: ViewName;
  /** Called when someone has moved the cord to a jack, or pulled it out. */
  onPlug: (jack: number | null) => void;
};

export type Board = ReturnType<typeof createBoard>;

const steps = 1 / 120;
const brightness: Record<Lamp, number> = { off: 0, soft: 0.4, on: 1, blink: 1 };
/** Where on the plug people take hold of it. */
const grip = 0.8;

export const ease = (progress: number) =>
  progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;

/** Draws the switchboard on a canvas. Throws if the browser can't do WebGL. */
export function createBoard(canvas: HTMLCanvasElement, { fonts, view, onPlug }: Options) {
  const room = canvas.parentElement as HTMLElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const stopped = new AbortController();

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 0.94;

  const scene = new Scene();
  const camera = new PerspectiveCamera(24, 1, 0.5, 200);
  light(scene, renderer);
  const { unit, stand, display, plates, lamps, holdLabel, press } = buildUnit(fonts);
  scene.add(unit, stand);

  const intoJack = unit.quaternion
    .clone()
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.3));
  const lying = new Quaternion().setFromUnitVectors(
    new Vector3(0, 0, 1),
    new Vector3(-0.93, 0.04, 0.36).normalize(),
  );
  const onDesk = new Vector3(4.7, 0.33, 3.95);
  const seat = (jack: number, out?: number) => jackAt(unit, personJacks[jack] as number, out);

  const fixed = buildPlug();
  fixed.position.copy(messageJackAt(unit));
  fixed.quaternion.copy(intoJack);
  const plug = buildPlug();
  plug.position.copy(onDesk);
  plug.quaternion.copy(lying);
  const cord = buildCord(unit, fixed, plug);
  scene.add(fixed, plug, cord.mesh);

  let state: BoardState = {
    display: ['', '', ''],
    lamps: ['off', 'off', 'off'],
    onHold: false,
    cordTo: null,
  };
  let canGrab = false;

  let size = { width: 0, height: 0 };
  let current: ViewName = view;
  let leftFrom: View | null = null;
  let moved = 1;
  let textEnds = 0;
  let shownTextEnds = 0;

  function seen() {
    const target = views[current](size.width, size.height, shownTextEnds);
    return leftFrom && moved < 1 ? between(leftFrom, target, ease(moved)) : target;
  }

  function aim() {
    const { width, height } = size;
    const { turn, tilt, x, y, z, left, top, span, pixels } = seen();
    const halfAngle = (camera.fov * Math.PI) / 360;
    const away = (span * height) / (2 * Math.tan(halfAngle) * pixels);
    const around = (turn * Math.PI) / 180;
    const above = (tilt * Math.PI) / 180;
    camera.position.set(
      x + away * Math.sin(around) * Math.cos(above),
      y + away * Math.sin(above),
      z + away * Math.cos(around) * Math.cos(above),
    );
    camera.lookAt(x, y, z);
    camera.aspect = width / height;
    camera.setViewOffset(width, height, width / 2 - left, height / 2 - top, width, height);
    camera.updateMatrixWorld();
  }

  // It draws only while something moves, so that an open page doesn't drain the battery.
  let frame = 0;
  let lastFrame = 0;
  let awakeUntil = 0;
  let stillFor = 0;
  let leftOver = 0;
  let pressed = 0;
  let jump = true;

  function wake(ms = 250) {
    awakeUntil = Math.max(awakeUntil, performance.now() + ms);
    stillFor = 0;
    if (frame || !size.width) return;
    lastFrame = performance.now();
    frame = requestAnimationFrame(draw);
  }

  function draw(time: number) {
    const seconds = Math.min(0.05, (time - lastFrame) / 1000);
    lastFrame = time;
    let busy = time < awakeUntil || held !== null || flying;

    if (moved < 1) {
      moved = Math.min(1, moved + seconds / 1.15);
      busy = true;
    }
    if (Math.abs(textEnds - shownTextEnds) > 0.5) {
      shownTextEnds += (textEnds - shownTextEnds) * (jump ? 1 : Math.min(1, seconds * 9));
      busy = true;
    }
    jump = false;

    if (held) {
      plug.position.lerp(held.to, 1 - 0.0004 ** (seconds * 2));
      plug.quaternion.slerp(intoJack, 1 - 0.001 ** (seconds * 2));
    }
    leftOver = Math.min(0.05, leftOver + seconds);
    let furthest = 0;
    for (; leftOver >= steps; leftOver -= steps) furthest = cord.fall();
    if (furthest > 2e-6 && stillFor < 420) {
      stillFor = held || flying ? 0 : stillFor + 1;
      busy = true;
    }
    cord.drape();

    for (const [i, lamp] of lamps.entries()) {
      const set = state.lamps[i] ?? 'off';
      const blinks = set === 'blink' && !calm.matches;
      const wanted = blinks && Math.sin(time / 150) < -0.2 ? 0.06 : brightness[set];
      if (blinks || Math.abs(wanted - lamp.brightness) > 0.01) busy = true;
      lamp.brightness += (wanted - lamp.brightness) * Math.min(1, seconds * 16);
    }
    const wanted = state.onHold ? 1 : 0;
    if (Math.abs(wanted - pressed) > 0.004) busy = true;
    pressed += (wanted - pressed) * Math.min(1, seconds * 14);
    press(pressed);

    aim();
    renderer.render(scene, camera);
    frame = busy ? requestAnimationFrame(draw) : 0;
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = room;
    if (!width || !height || (width === size.width && height === size.height)) return;
    size = { width, height };
    jump = true;
    renderer.setPixelRatio(Math.min(isNarrow(width) ? 1.5 : 2, devicePixelRatio));
    renderer.setSize(width, height, false);
    // On a phone the right half of the desk is out of sight, except beside the setup form.
    if (isNarrow(width) && current !== 'beside') onDesk.set(0.75, 0.33, 4.7);
    else onDesk.set(4.7, 0.33, 3.95);
    if (state.cordTo === null && !held && !flying) plug.position.copy(onDesk);
    wake();
  }

  type Stop = { to: Vector3; turned: Quaternion; ms: number; lift?: number };
  let flying = false;
  let flights = 0;

  /** Carries the plug from stop to stop. Returns false if something else took it on the way. */
  async function fly(stops: Stop[]) {
    const flight = ++flights;
    flying = true;
    for (const { to, turned, ms, lift = 0 } of stops) {
      const [from, before] = [plug.position.clone(), plug.quaternion.clone()];
      await play(calm.matches ? 0 : ms, (progress) => {
        if (flight !== flights) return false;
        plug.position.lerpVectors(from, to, ease(progress));
        plug.position.y += Math.sin(ease(progress) * Math.PI) * lift;
        plug.quaternion.slerpQuaternions(before, turned, ease(progress));
        wake();
        return true;
      });
      if (flight !== flights) return false;
    }
    flying = false;
    wake(600);
    return true;
  }

  const toDesk = () => fly([{ to: onDesk, turned: lying, ms: 520, lift: 0.5 }]);
  const toJack = (jack: number, isClose = false) => {
    const intoIt = { to: seat(jack), turned: intoJack, ms: isClose ? 150 : 190 };
    const before = { to: seat(jack, 1.5), turned: intoJack, ms: 620, lift: 0.5 };
    return fly(isClose ? [intoIt] : [before, intoIt]);
  };
  const move = (jack: number | null, isClose?: boolean) =>
    jack === null ? toDesk() : toJack(jack, isClose);

  type Held = { to: Vector3; jack: number | null; x: number; y: number; dragged: boolean };
  let held: Held | null = null;
  const ray = new Raycaster();
  /** The plug is dragged along this plane, a little in front of the board. */
  const sheet = new Plane().setFromNormalAndCoplanarPoint(
    new Vector3(0, 0, 1).applyQuaternion(unit.quaternion),
    unit.localToWorld(new Vector3(0, 0, face + 1.1)),
  );

  const onScreen = (point: Vector3) => {
    const { x, y } = point.clone().project(camera);
    return new Vector2(((x + 1) * size.width) / 2, ((1 - y) * size.height) / 2);
  };
  type Pointer = { clientX: number; clientY: number };
  const pointerAt = ({ clientX, clientY }: Pointer) => {
    const { left, top } = canvas.getBoundingClientRect();
    return new Vector2(clientX - left, clientY - top);
  };
  const distanceTo = (pointer: Pointer, point: Vector3) =>
    pointerAt(pointer).distanceTo(onScreen(point));
  const betweenJacks = () => onScreen(seat(1)).distanceTo(onScreen(seat(0)));

  function isOnPlug(pointer: Pointer) {
    const middle = new Vector3(0, 0, grip).applyQuaternion(plug.quaternion).add(plug.position);
    return distanceTo(pointer, middle) < Math.max(44, betweenJacks() * 0.4);
  }
  function jackUnder(pointer: Pointer) {
    const reach = betweenJacks() * 0.42;
    const under = personJacks.findIndex(
      (_, jack) =>
        distanceTo(pointer, seat(jack)) < reach || distanceTo(pointer, seat(jack, 1.3)) < reach,
    );
    return under === -1 ? null : under;
  }

  function drag(event: PointerEvent, from: Held) {
    const { x, y } = pointerAt(event);
    ray.setFromCamera(new Vector2((x / size.width) * 2 - 1, 1 - (y / size.height) * 2), camera);
    const hit = ray.ray.intersectPlane(sheet, new Vector3());
    if (!hit) return;
    from.jack = jackUnder(event);
    if (from.jack === null) hit.sub(new Vector3(0, 0, grip).applyQuaternion(intoJack));
    else hit.copy(seat(from.jack, 1.15));
    from.to.set(Math.min(8.5, Math.max(-8.5, hit.x)), Math.max(0.4, hit.y), hit.z);
    from.dragged ||= Math.hypot(event.clientX - from.x, event.clientY - from.y) > 6;
    wake();
  }

  async function drop() {
    if (!held) return;
    const { jack, dragged } = held;
    const before = state.cordTo;
    held = null;
    canvas.style.cursor = '';
    const next = dragged ? jack : before;
    state = { ...state, cordTo: next };
    if ((await move(next, next !== null)) && next !== before) onPlug(next);
  }

  const { signal } = stopped;
  canvas.addEventListener(
    'pointerdown',
    async (event) => {
      if (!canGrab || event.button) return;
      if (isOnPlug(event)) {
        flights++;
        flying = false;
        const { clientX: x, clientY: y, pointerId } = event;
        held = { to: plug.position.clone(), jack: null, x, y, dragged: false };
        canvas.setPointerCapture(pointerId);
        canvas.style.cursor = 'grabbing';
        drag(event, held);
        return;
      }
      const jack = jackUnder(event);
      if (jack === null || jack === state.cordTo) return;
      state = { ...state, cordTo: jack };
      if (await toJack(jack)) onPlug(jack);
    },
    { signal },
  );
  canvas.addEventListener(
    'pointermove',
    (event) => {
      if (held) drag(event, held);
      else if (event.pointerType === 'mouse' && canGrab) {
        const over = isOnPlug(event) ? 'grab' : jackUnder(event) === null ? '' : 'pointer';
        canvas.style.cursor = over;
      }
    },
    { signal },
  );
  canvas.addEventListener('pointerup', drop, { signal });
  canvas.addEventListener('pointercancel', drop, { signal });
  // Dragging the plug must not scroll the page. Dragging anything else still does.
  canvas.addEventListener(
    'touchstart',
    (event) => {
      const [touch] = event.touches;
      if (canGrab && touch && isOnPlug(touch)) event.preventDefault();
    },
    { signal, passive: false },
  );

  for (let i = 0; i < 500; i++) cord.fall();
  const watcher = new ResizeObserver(resize);
  watcher.observe(room);
  resize();

  return {
    show(next: BoardState) {
      display.draw(next.display);
      const isMoved = next.cordTo !== state.cordTo;
      state = next;
      if (isMoved) move(next.cordTo);
      wake();
    },
    name(people: Plate[]) {
      for (const [i, plate] of plates.entries()) plate.draw(people[i] ?? null);
      wake();
    },
    /** Sets the language of the key that puts a parent on hold. */
    speak(locale: Locale) {
      holdLabel.draw(locale);
      wake();
    },
    look(next: ViewName) {
      if (next === current) return;
      leftFrom = seen();
      current = next;
      moved = calm.matches ? 1 : 0;
      wake();
    },
    /** Tells the board how far down the text above it reaches. */
    below(y: number) {
      textEnds = y;
      wake();
    },
    grabbable(can: boolean) {
      canGrab = can;
      canvas.style.cursor = '';
    },
    /** Hops, to show that the plug can be picked up. */
    async nudge() {
      if (state.cordTo !== null || held || flying || calm.matches) return;
      const up = onDesk.clone().add(new Vector3(-0.1, 0.75, -0.35));
      const lifted = lying.clone().slerp(intoJack, 0.22);
      await fly([
        { to: up, turned: lifted, ms: 300 },
        { to: onDesk, turned: lying, ms: 260 },
      ]);
    },
    dispose() {
      stopped.abort();
      watcher.disconnect();
      cancelAnimationFrame(frame);
      flights++;
      size = { width: 0, height: 0 };
      empty(scene);
      renderer.dispose();
    },
  };
}

/** Calls `show` with 0 to 1 until the time is up or it returns false. */
function play(ms: number, show: (progress: number) => boolean) {
  return new Promise<void>((done) => {
    const start = performance.now();
    const next = (time: number) => {
      const progress = ms === 0 ? 1 : Math.min(1, Math.max(0, (time - start) / ms));
      if (show(progress) && progress < 1) requestAnimationFrame(next);
      else done();
    };
    next(start);
  });
}

function light(scene: Scene, renderer: WebGLRenderer) {
  const generator = new PMREMGenerator(renderer);
  scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.36;
  generator.dispose();

  const sun = new DirectionalLight('#fff3df', 2.3);
  sun.position.set(-7, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  const reach = { left: -11, right: 11, top: 9, bottom: -9, near: 2, far: 34 };
  Object.assign(sun.shadow.camera, reach);

  const desk = new Mesh(
    new PlaneGeometry(120, 90),
    new ShadowMaterial({ opacity: 0.27, color: '#3a3428' }),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.receiveShadow = true;
  scene.add(sun, desk);
}

/** three.js leaves it to us to free what is on the graphics card. */
function empty(scene: Scene) {
  scene.traverse((object) => {
    if (!('material' in object)) return;
    if (object instanceof Mesh) object.geometry.dispose();
    const material = object.material as Material & { map?: Texture; bumpMap?: Texture };
    material.map?.dispose();
    material.bumpMap?.dispose();
    material.dispose();
  });
  scene.environment?.dispose();
}

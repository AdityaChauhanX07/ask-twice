import {
  CatmullRomCurve3,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  RepeatWrapping,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { drawing, face, height, place, placeFacing, plastic, width } from './unit';

const points = 46;
const length = 12.6;
const gap = length / (points - 1);
const thickness = 0.125;
/** From the middle of a plug to where the cord leaves it. */
const plugTail = 1.57;

/** Lies along z, with its tip at the front and the cord behind. */
export function buildPlug() {
  const plug = new Group();
  const steel = plastic('#d6d4ce', { metalness: 1, roughness: 0.24 });
  const rubber = plastic('#1d1c18', { roughness: 0.8 });
  placeFacing(plug, new CylinderGeometry(0.19, 0.19, 0.5, 32), steel, [0, 0, -0.02]);
  placeFacing(plug, new CylinderGeometry(0.29, 0.31, 0.95, 40), rubber, [0, 0, 0.68]);
  for (let ridge = 0; ridge < 4; ridge++) {
    place(plug, new TorusGeometry(0.305, 0.022, 10, 40), rubber, [0, 0, 0.42 + ridge * 0.13]);
  }
  placeFacing(plug, new CylinderGeometry(0.24, 0.13, 0.5, 28), rubber, [0, 0, 1.38]);
  return plug;
}

/**
 * A chain of points between the two plugs. They fall, keep their distance from each other, and
 * slide off the board and along the desk.
 */
export function buildCord(unit: Group, from: Group, to: Group) {
  const now: Vector3[] = [];
  const before: Vector3[] = [];
  const intoUnit = new Matrix4().copy(unit.matrixWorld).invert();
  const step = new Vector3();
  const at = (i: number) => now[i] as Vector3;

  const leaving = (plug: Group, out: number, target: Vector3) =>
    target
      .set(0, 0, plugTail + out)
      .applyQuaternion(plug.quaternion)
      .add(plug.position);

  const start = leaving(from, 0, new Vector3());
  const end = leaving(to, 0, new Vector3());
  for (let i = 0; i < points; i++) {
    const along = i / (points - 1);
    const point = start.clone().lerp(end, along);
    point.z += Math.sin(along * Math.PI) * 3.2;
    now.push(point);
    before.push(point.clone());
  }

  // Two points at each end stick out straight from the plug.
  function holdEnds() {
    leaving(from, 0, at(0));
    leaving(from, gap, at(1));
    leaving(to, 0, at(points - 1));
    leaving(to, gap, at(points - 2));
  }

  function pull(a: Vector3, b: Vector3, apart: number, strength: number) {
    step.subVectors(b, a);
    const distance = step.length() || 1e-6;
    step.multiplyScalar((((distance - apart) / distance) * strength) / 2);
    a.add(step);
    b.sub(step);
  }

  // Without this the cord would fold up on itself like string.
  function straighten(hop: number, apart: number, strength: number) {
    for (let i = 0; i < points - hop; i++) {
      const [a, b] = [at(i), at(i + hop)];
      if (a.distanceTo(b) < apart) pull(a, b, apart, strength);
    }
  }

  function keepOut(point: Vector3) {
    step.copy(point).applyMatrix4(intoUnit);
    const inside =
      Math.abs(step.x) < width / 2 &&
      Math.abs(step.y) < height / 2 + thickness &&
      step.z < face + thickness &&
      step.z > -face;
    if (inside) {
      const toFace = face + thickness - step.z;
      const toEdge = step.y + height / 2 + thickness;
      if (toEdge < toFace) step.y -= toEdge;
      else step.z += toFace;
      point.copy(step).applyMatrix4(unit.matrixWorld);
    }
    point.y = Math.max(thickness, point.y);
  }

  /** Moves on by 1/120 of a second. Returns the square of the furthest any point went. */
  function fall() {
    const free = now.slice(2, -2);
    for (const [i, point] of free.entries()) {
      const last = before[i + 2] as Vector3;
      const drag = point.y < thickness + 0.02 ? 0.86 : 0.965;
      step.subVectors(point, last).multiplyScalar(drag).clampLength(0, 0.4);
      last.copy(point);
      point.add(step);
      point.y -= 0.0068;
    }
    for (let round = 0; round < 14; round++) {
      holdEnds();
      for (let i = 1; i < points - 2; i++) pull(at(i), at(i + 1), gap, 1);
      straighten(2, gap * 1.93, 0.5);
      straighten(5, gap * 4.3, 0.3);
      free.forEach(keepOut);
    }
    return Math.max(...free.map((point, i) => point.distanceToSquared(before[i + 2] as Vector3)));
  }

  const curve = new CatmullRomCurve3(now, false, 'catmullrom', 0.5);
  const tube = () => new TubeGeometry(curve, 230, thickness, 14);
  const weave = weaveTexture();
  const material = plastic('#ffffff', {
    map: weave,
    roughness: 0.82,
    bumpMap: weave,
    bumpScale: 1.6,
  });
  const mesh = new Mesh(tube(), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;

  /** Bends the tube along the points. */
  function drape() {
    const bent = tube();
    for (const name of ['position', 'normal']) {
      const attribute = mesh.geometry.getAttribute(name);
      attribute.array.set(bent.getAttribute(name).array);
      attribute.needsUpdate = true;
    }
    bent.dispose();
  }

  return { mesh, fall, drape };
}

function weaveTexture() {
  const { texture, draw } = drawing(64, 64, (context) => {
    context.fillStyle = '#e63420';
    context.fillRect(0, 0, 64, 64);
    context.strokeStyle = '#b81f0f';
    context.lineWidth = 9;
    for (const x of [-64, 0, 64]) {
      context.beginPath();
      context.moveTo(x, 64);
      context.lineTo(x + 64, 0);
      context.stroke();
    }
  });
  draw();
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(120, 4);
  return texture;
}

import type { Locale } from '@ask-twice/core';
import {
  BoxGeometry,
  type BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  type Material,
  Mesh,
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { BoardState, Plate } from './state';

/** CSS font families, as next/font names them. */
export type Fonts = { text: string; hindi: string; dots: string };

export const width = 14.6;
export const height = 6.1;
const depth = 1.15;
/** How far the front plate is from the middle of the box. */
export const face = depth / 2;
export const jackRow = -1.42;
const messageJack = -5.55;
export const personJacks = [1, 3.05, 5.1];

const ink = '#17160f';
const faceForward = Math.PI / 2;

export const plastic = (color: string, more?: MeshPhysicalMaterialParameters) =>
  new MeshPhysicalMaterial({ color, roughness: 0.45, ...more });

const materials = () => ({
  black: plastic(ink),
  steel: plastic('#d6d4ce', { metalness: 1, roughness: 0.24 }),
  hole: plastic('#050504', { roughness: 1 }),
});

export function place(
  parent: Group,
  shape: BufferGeometry,
  material: Material,
  [x, y, z]: [number, number, number] = [0, 0, 0],
) {
  const mesh = new Mesh(shape, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

/** A disc or tube that points out of the plate instead of along it. */
export function placeFacing(...args: Parameters<typeof place>) {
  const mesh = place(...args);
  mesh.rotation.x = faceForward;
  return mesh;
}

/** A texture that can be drawn again when what it says changes. */
export function drawing<Args extends unknown[]>(
  width: number,
  height: number,
  paint: (context: CanvasRenderingContext2D, ...args: Args) => void,
) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d') as CanvasRenderingContext2D;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const draw = (...args: Args) => {
    context.clearRect(0, 0, width, height);
    paint(context, ...args);
    texture.needsUpdate = true;
  };
  return { texture, draw };
}

/** The switchboard, leaning back on the desk. */
export function buildUnit(fonts: Fonts) {
  const { black, steel, hole } = materials();
  const unit = new Group();
  unit.position.y = 2.2;
  unit.rotation.x = -1.02;

  place(unit, new RoundedBoxGeometry(width, height, depth, 8, 0.34), paint());
  place(unit, new RoundedBoxGeometry(width - 0.3, height - 0.3, 0.4, 4, 0.15), black, [
    0,
    0,
    -face,
  ]);
  unit.updateMatrixWorld(true);

  const flat = (size: [number, number], texture: CanvasTexture, at: [number, number, number]) => {
    const material = new MeshStandardMaterial({ map: texture, roughness: 0.6, transparent: true });
    const mesh = place(unit, new PlaneGeometry(...size), material, at);
    mesh.castShadow = false;
    return mesh;
  };

  const lines = drawing(width * 200, height * 200, (context) => printPlate(context, fonts));
  lines.draw();
  const printed = flat([width, height], lines.texture, [0, 0, face + 0.004]).material;
  printed.polygonOffset = true;
  printed.polygonOffsetFactor = -2;

  place(unit, new RoundedBoxGeometry(5.5, 2.2, 0.3, 6, 0.13), black, [-3.78, 0.82, face]);
  const display = drawing(1530, 540, (context, [first, second, third]: BoardState['display']) => {
    context.fillStyle = '#b3c096';
    context.fillRect(0, 0, 1530, 540);
    context.fillStyle = '#1b2116';
    context.textBaseline = 'top';
    context.font = `900 122px ${fonts.dots}`;
    context.fillText(first, 58, 42);
    context.fillText(second, 58, 178);
    context.font = `900 86px ${fonts.dots}`;
    context.fillText(third, 58, 374);
  });
  flat([5.1, 1.8], display.texture, [-3.78, 0.82, face + 0.156]);

  for (const x of [messageJack, ...personJacks]) {
    const at = (out: number): [number, number, number] => [x, jackRow, face + out];
    placeFacing(unit, new CylinderGeometry(0.43, 0.46, 0.13, 48), steel, at(0.05));
    place(unit, new TorusGeometry(0.33, 0.085, 20, 56), steel, at(0.13));
    placeFacing(unit, new CylinderGeometry(0.27, 0.27, 0.15, 40), hole, at(0.05));
  }

  const glow = glowTexture();
  const lamps = personJacks.map((x) => {
    placeFacing(unit, new CylinderGeometry(0.27, 0.3, 0.14, 40), steel, [x, 1.45, face + 0.04]);
    const glass = plastic('#4a1a13', { roughness: 0.16, clearcoat: 1, emissive: '#ff1b06' });
    const bulb = place(unit, new SphereGeometry(0.215, 40, 24), glass, [x, 1.45, face + 0.1]);
    bulb.scale.z = 0.8;
    const halo = new Sprite(
      new SpriteMaterial({ map: glow, transparent: true, depthWrite: false }),
    );
    halo.position.set(x, 1.45, face + 0.42);
    halo.scale.setScalar(1.9);
    unit.add(halo);
    let brightness = 0;
    return {
      get brightness() {
        return brightness;
      },
      set brightness(next) {
        brightness = next;
        glass.emissiveIntensity = next * 0.62;
        halo.material.opacity = next * 0.8;
      },
    };
  });

  const plates = personJacks.map((x) => {
    place(unit, new RoundedBoxGeometry(1.78, 0.96, 0.12, 4, 0.05), black, [x, 0.46, face]);
    const plate = drawing(498, 252, (context, who: Plate) => writeName(context, fonts, who));
    flat([1.66, 0.84], plate.texture, [x, 0.46, face + 0.064]);
    return plate;
  });

  place(unit, new RoundedBoxGeometry(1.95, 1.5, 0.16, 4, 0.1), black, [-2.55, jackRow, face]);
  const holdKey = new Group();
  holdKey.position.set(-2.55, jackRow, face);
  unit.add(holdKey);
  const cap = plastic('#fffaf0', { emissive: '#ffcf5a', roughness: 0.42 });
  place(holdKey, new RoundedBoxGeometry(1.68, 1.23, 0.5, 6, 0.1), cap);
  const label = drawing(450, 315, (context, locale: Locale) => {
    context.fillStyle = ink;
    context.textAlign = 'center';
    context.font = `700 132px ${fonts.text}, ${fonts.hindi}`;
    context.fillText({ en: 'Wait', hi: 'रुकिए' }[locale], 225, 146);
    context.font = `600 62px ${fonts.text}`;
    context.fillText('don’t pay', 225, 246);
  });
  const labelMaterial = new MeshStandardMaterial({ map: label.texture, transparent: true });
  const labelMesh = new Mesh(new PlaneGeometry(1.5, 1.05), labelMaterial);
  labelMesh.position.z = 0.254;
  holdKey.add(labelMesh);

  for (const x of [-width / 2 + 0.42, width / 2 - 0.42]) {
    for (const y of [-height / 2 + 0.42, height / 2 - 0.42]) {
      placeFacing(unit, new CylinderGeometry(0.13, 0.13, 0.06, 28), steel, [x, y, face + 0.01]);
      const slot = place(unit, new BoxGeometry(0.2, 0.032, 0.02), hole, [x, y, face + 0.042]);
      slot.rotation.z = x + y;
    }
  }

  return {
    unit,
    stand: buildStand(unit),
    display,
    plates,
    lamps,
    holdLabel: label,
    /** From 0, up, to 1, pressed in and lit. */
    press(amount: number) {
      holdKey.position.z = face + 0.17 - amount * 0.19;
      cap.emissiveIntensity = amount * 0.3;
    },
  };
}

/** The middle of a jack in world coordinates, or a point straight out from it. */
export const jackAt = (unit: Group, x: number, out = 0.1) =>
  unit.localToWorld(new Vector3(x, jackRow, face + out));
export const messageJackAt = (unit: Group) => jackAt(unit, messageJack);

/** Yellow enamel with a little grain, so that the light catches on it. */
function paint() {
  const grain = drawing(256, 256, (context) => {
    const pixels = context.createImageData(256, 256);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const shade = 118 + Math.random() * 20;
      pixels.data.set([shade, shade, shade, 255], i);
    }
    context.putImageData(pixels, 0, 0);
  });
  grain.draw();
  grain.texture.wrapS = grain.texture.wrapT = RepeatWrapping;
  grain.texture.repeat.set(5, 5);
  return plastic('#f6ab00', {
    roughness: 0.52,
    clearcoat: 0.25,
    clearcoatRoughness: 0.5,
    bumpMap: grain.texture,
    bumpScale: 0.35,
  });
}

function printPlate(context: CanvasRenderingContext2D, fonts: Fonts) {
  const left = (x: number) => (x + width / 2) * 200;
  const top = (y: number) => (height / 2 - y) * 200;
  context.fillStyle = context.strokeStyle = ink;
  context.lineWidth = 5;
  context.font = `600 42px ${fonts.text}`;
  context.fillText('Someone says they’re family', left(-6.5), top(2.24));
  context.fillText('Who we can ask', left(0.13), top(2.24));
  context.textAlign = 'center';
  context.fillText('hold', left(-2.55), top(-2.45));

  context.beginPath();
  context.moveTo(left(-0.45), top(2.4));
  context.lineTo(left(-0.45), top(-2.45));
  const rings = [[messageJack, -0.3], ...personJacks.map((x) => [x, 0.02])] as [number, number][];
  for (const [x, upTo] of rings) {
    context.moveTo(left(x) + 118, top(jackRow));
    context.arc(left(x), top(jackRow), 118, 0, Math.PI * 2);
    context.moveTo(left(x), top(jackRow) - 118);
    context.lineTo(left(x), top(upTo));
  }
  context.stroke();
}

function writeName(context: CanvasRenderingContext2D, fonts: Fonts, who: Plate) {
  context.fillStyle = who ? '#f7f4ea' : '#e6e1d2';
  context.fillRect(0, 0, 498, 252);
  if (!who) return;
  context.fillStyle = who.joined ? ink : '#a39d8b';
  context.textAlign = 'center';
  const write = (text: string, baseline: number, weight: number, largest: number) => {
    let size = largest;
    do {
      context.font = `${weight} ${size}px ${fonts.text}, ${fonts.hindi}`;
      size -= 4;
    } while (context.measureText(text).width > 458 && size > 30);
    context.fillText(text, 249, baseline);
  };
  write(who.name, 122, 700, 112);
  write(who.about, 210, 500, 60);
}

function glowTexture() {
  const { texture, draw } = drawing(128, 128, (context) => {
    const light = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    light.addColorStop(0, 'rgba(255, 60, 20, 0.75)');
    light.addColorStop(0.35, 'rgba(255, 50, 20, 0.28)');
    light.addColorStop(1, 'rgba(255, 40, 10, 0)');
    context.fillStyle = light;
    context.fillRect(0, 0, 128, 128);
  });
  draw();
  return texture;
}

/** The wedge that holds the unit at its angle. */
function buildStand(unit: Group) {
  const front = unit.localToWorld(new Vector3(0, -height / 2 + 0.4, -face - 0.1));
  const back = unit.localToWorld(new Vector3(0, height / 2 - 0.5, -face - 0.1));
  const side = new Shape()
    .moveTo(-front.z, 0)
    .lineTo(-front.z, front.y)
    .lineTo(-back.z, back.y)
    .lineTo(-back.z + 0.3, 0);
  const length = width - 1.4;
  const shape = new ExtrudeGeometry(side, { depth: length, bevelEnabled: false });
  const stand = new Mesh(shape, plastic(ink));
  stand.position.x = -length / 2;
  stand.rotation.y = Math.PI / 2;
  stand.castShadow = true;
  return stand;
}

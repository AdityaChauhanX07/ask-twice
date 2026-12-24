/** Where the camera stands, and where on the canvas the board ends up. */
export type View = {
  /** The angle around the board and the angle above the desk, in degrees. */
  turn: number;
  tilt: number;
  /** The point it looks at. That point is drawn at `left`, `top`. */
  x: number;
  y: number;
  z: number;
  left: number;
  top: number;
  /** `span` units of the desk are drawn `pixels` wide. */
  span: number;
  pixels: number;
};

/** `textEnds` is how far down the canvas the text above the board reaches. */
type Frame = (width: number, height: number, textEnds: number) => View;

export const isNarrow = (width: number) => width < 760;

const home: Frame = (width, height, textEnds) => {
  if (isNarrow(width)) {
    const top = Math.max(height * 0.7, textEnds + 20 + 0.39 * width);
    return {
      turn: 0,
      tilt: 34,
      x: -2.1,
      y: 1.9,
      z: 1.2,
      span: 9.4,
      pixels: width,
      left: width / 2,
      top,
    };
  }
  const start = Math.max(250, textEnds + 14);
  const pixels = Math.min(width * 0.76, (height - start - 40) * 1.98);
  const top = start + 6 + 0.259 * pixels;
  return { turn: 0, tilt: 31, x: 0, y: 1.75, z: 1.5, span: 14.6, pixels, left: width / 2, top };
};

const answered: Frame = (width, height, textEnds) => {
  if (isNarrow(width)) {
    const top = Math.max(height * 0.72, textEnds + 30 + 0.4 * width);
    return {
      turn: -5,
      tilt: 34,
      x: -2.6,
      y: 2.2,
      z: 0.8,
      span: 8.4,
      pixels: width,
      left: width / 2,
      top,
    };
  }
  const start = Math.max(226, textEnds + 14);
  const pixels = Math.min(width, (height - start - 24) * 2.25);
  const top = start + 6 + 0.262 * pixels;
  return {
    turn: -11,
    tilt: 30,
    x: -1.15,
    y: 2.2,
    z: 0.8,
    span: 12.6,
    pixels,
    left: width / 2,
    top,
  };
};

const beside: Frame = (width, height) => ({
  turn: 7,
  tilt: 33,
  x: 0,
  y: 1.8,
  z: 1.3,
  span: 14.6,
  pixels: Math.min(width * 0.9, (height - 160) * 1.5),
  left: width / 2,
  top: height * 0.47,
});

const betweenPhones: Frame = (width, height) => ({
  turn: 0,
  tilt: 36,
  x: 0,
  y: 1.7,
  z: 1.4,
  span: 14.6,
  pixels: Math.max(300, width - 2 * 390),
  left: width / 2,
  top: Math.max(440, height * 0.61),
});

export const views = { home, answered, beside, betweenPhones };
export type ViewName = keyof typeof views;

export function between(from: View, to: View, progress: number): View {
  const mixed = { ...to };
  for (const key of Object.keys(to) as (keyof View)[]) {
    mixed[key] = from[key] + (to[key] - from[key]) * progress;
  }
  return mixed;
}

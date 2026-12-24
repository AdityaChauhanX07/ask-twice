'use client';

import type { Locale } from '@ask-twice/core';
import { type RefObject, useEffect, useRef, useState } from 'react';
import type { Board as Scene } from './scene';
import type { BoardState, Plate } from './state';
import type { Fonts } from './unit';
import type { ViewName } from './views';

type Props = {
  state: BoardState;
  plates: Plate[];
  /** What the parent reads. */
  locale: Locale;
  view: ViewName;
  /** The text that the board has to stay clear of. */
  below?: RefObject<HTMLElement | null>;
  /** Lets people move the cord. Without it the board only shows what is going on. */
  onPlug?: (jack: number | null) => void;
  /** Makes the plug hop now and then, to show that it can be picked up. */
  hint?: boolean;
};

/**
 * The switchboard, drawn over the whole of the nearest positioned parent. Everything it says is on
 * the page as text too, so nothing is lost where WebGL doesn't work.
 */
export function Board({ state, plates, locale, view, below, onPlug, hint = false }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const plugged = useRef(onPlug);
  const firstView = useRef(view);
  const [scene, setScene] = useState<Scene | null>(null);

  useEffect(() => {
    plugged.current = onPlug;
  }, [onPlug]);

  useEffect(() => {
    let made: Scene | undefined;
    let isGone = false;
    async function start() {
      const [{ createBoard }, fonts] = await Promise.all([import('./scene'), loadFonts()]);
      if (isGone || !canvas.current) return;
      made = createBoard(canvas.current, {
        fonts,
        view: firstView.current,
        onPlug: (jack) => plugged.current?.(jack),
      });
      setScene(made);
    }
    start().catch((error) => console.warn('The board needs WebGL.', error));
    return () => {
      isGone = true;
      made?.dispose();
    };
  }, []);

  useEffect(() => scene?.show(state), [scene, state]);
  useEffect(() => scene?.name(plates), [scene, plates]);
  useEffect(() => scene?.speak(locale), [scene, locale]);
  useEffect(() => scene?.look(view), [scene, view]);
  useEffect(() => scene?.grabbable(onPlug !== undefined), [scene, onPlug]);

  useEffect(() => {
    const text = below?.current;
    if (!scene || !text) return;
    const measure = () => scene.below(text.offsetTop + text.offsetHeight);
    const watcher = new ResizeObserver(measure);
    watcher.observe(text);
    return () => watcher.disconnect();
  }, [scene, below]);

  useEffect(() => {
    if (!scene || !hint) return;
    const timer = setInterval(() => !document.hidden && scene.nudge(), 5200);
    return () => clearInterval(timer);
  }, [scene, hint]);

  return (
    <div aria-hidden="true" className="absolute inset-0">
      <canvas
        ref={canvas}
        data-ready={scene ? '' : undefined}
        className="block size-full touch-pan-y opacity-0 transition-opacity duration-700 data-ready:opacity-100"
      />
    </div>
  );
}

/** Text drawn on a canvas needs its font to be there already. */
async function loadFonts(): Promise<Fonts> {
  const style = getComputedStyle(document.documentElement);
  const family = (name: string) => style.getPropertyValue(name).trim();
  const fonts = {
    text: family('--font-instrument'),
    hindi: family('--font-mukta'),
    dots: family('--font-doto'),
  };
  await Promise.allSettled([
    document.fonts.load(`900 40px ${fonts.dots}`),
    document.fonts.load(`600 40px ${fonts.text}`),
    document.fonts.load(`700 40px ${fonts.hindi}`, 'रोहन'),
  ]);
  return fonts;
}

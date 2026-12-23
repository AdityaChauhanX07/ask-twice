import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { expect, test } from 'vitest';
import { readImage } from './ocr.ts';

test('reads every line of a small Hindi screenshot', async () => {
  const screenshot = await readFile(new URL('fixtures/small-screenshot-hi.jpg', import.meta.url));
  const reading = await readImage(screenshot);

  expect(reading?.text).toContain('मैं रोहन बोल रहा हूँ');
  expect(reading?.text).toMatch(/20000 रुपये भेज दो\nrohan\.k@examplebank/);
});

test('a picture without text counts as unread', async () => {
  const noise = { type: 'gaussian', mean: 128, sigma: 60 } as const;
  const picture = sharp({
    create: { width: 600, height: 400, channels: 3, background: 'gray', noise },
  });
  expect(await readImage(await picture.blur(4).png().toBuffer())).toBeNull();
});

test('so does a file that is not an image', async () => {
  expect(await readImage(Buffer.from('<html>'))).toBeNull();
});

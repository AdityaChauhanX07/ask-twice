import { execFile } from 'node:child_process';
import sharp from 'sharp';

// Pictures without text score up to 56. Real chat screenshots, wallpaper and all, start around 75.
const minConfidence = 60;

export type Reading = { text: string; confidence: number };

/** Reads English and Hindi text from an image. Null if it won't open or has no legible text. */
export async function readImage(image: Buffer): Promise<Reading | null> {
  let page: Buffer;
  try {
    page = await sharp(image, { limitInputPixels: 50_000_000 })
      .rotate()
      .flatten({ background: 'white' })
      .grayscale()
      // On small screenshots Tesseract skips whole lines and still reports high confidence.
      .resize({ width: 1400, withoutReduction: true })
      .png()
      .toBuffer();
  } catch {
    return null;
  }

  const lines = new Map<string, string[]>();
  const confidences: number[] = [];
  for (const row of (await tesseract(page)).split('\n')) {
    // level, page, block, paragraph, line, word, left, top, width, height, confidence, text
    const cells = row.split('\t');
    const word = cells[11]?.trim();
    if (cells[0] !== '5' || !word) continue;
    const line = cells.slice(1, 5).join();
    lines.set(line, [...(lines.get(line) ?? []), word]);
    confidences.push(Number(cells[10]));
  }
  const confidence = confidences.reduce((sum, c) => sum + c, 0) / confidences.length;
  // Written this way round so that NaN, from no words at all, is rejected too.
  if (!(confidence >= minConfidence)) return null;
  return { text: [...lines.values()].map((words) => words.join(' ')).join('\n'), confidence };
}

function tesseract(png: Buffer): Promise<string> {
  return new Promise((resolve, reject) => {
    const args = ['stdin', 'stdout', '-l', 'eng+hin', '--psm', '4', 'tsv'];
    // Its threads spin while they wait, which is far slower than one thread on a busy machine.
    const options = { timeout: 30_000, env: { ...process.env, OMP_THREAD_LIMIT: '1' } };
    const child = execFile('tesseract', args, options, (err, stdout) =>
      err ? reject(err) : resolve(stdout),
    );
    // If tesseract dies early the callback above reports why, and this write fails with EPIPE.
    child.stdin?.on('error', () => {});
    child.stdin?.end(png);
  });
}

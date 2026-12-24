import sharp from 'sharp';

// iPhones turn their own HEIC pictures into JPEG for a page that asks for these.
const formats = ['png', 'jpeg', 'webp'];

/**
 * Redraws a picture somebody uploaded, which leaves behind whatever else was in the file, such as
 * where a photo was taken. Null if it isn't a picture.
 */
export async function redraw(file: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(file, { limitInputPixels: 50_000_000 });
    const { format } = await image.metadata();
    if (!formats.includes(format)) return null;
    return await image
      .rotate()
      .resize({ width: 2000, height: 10_000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90 })
      .toBuffer();
  } catch {
    return null;
  }
}

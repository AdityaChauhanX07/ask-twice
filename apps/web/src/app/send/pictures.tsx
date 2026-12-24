'use client';

import { type ChangeEvent, useEffect, useState } from 'react';

const maxBytes = 20 * 1024 * 1024;

type Props = { choose: string; chosen: string; tooMuch: string; max: number };

/** Shows the screenshots before they are sent. Without JavaScript it is still a file field. */
export function Pictures({ choose, chosen, tooMuch, max }: Props) {
  const [previews, setPreviews] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  useEffect(() => () => previews.forEach(URL.revokeObjectURL), [previews]);

  function show({ currentTarget }: ChangeEvent<HTMLInputElement>) {
    const files = [...(currentTarget.files ?? [])];
    const size = files.reduce((sum, file) => sum + file.size, 0);
    const found = files.length > max || size > maxBytes ? tooMuch : '';
    currentTarget.setCustomValidity(found);
    setProblem(found);
    setPreviews(found ? [] : files.map((file) => URL.createObjectURL(file)));
  }

  return (
    <div>
      <label className="block cursor-pointer rounded-lg border-2 border-muted border-dashed px-4 py-8 text-center font-semibold has-focus-visible:outline-2">
        {previews.length > 0 ? chosen : choose}
        <input
          type="file"
          name="pictures"
          accept="image/png,image/jpeg,image/webp"
          multiple
          onChange={show}
          className="sr-only"
        />
      </label>
      <p role="alert" className="mt-2 text-stop empty:hidden">
        {problem}
      </p>
      <div className="mt-3 flex flex-wrap gap-3 empty:hidden">
        {previews.map((url) => (
          // biome-ignore lint/performance/noImgElement: a file on their own phone
          <img key={url} src={url} alt="" className="h-40 rounded border border-line" />
        ))}
      </div>
    </div>
  );
}

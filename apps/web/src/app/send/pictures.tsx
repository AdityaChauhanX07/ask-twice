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
      <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl bg-hold px-4 py-7 text-center font-semibold text-xl has-focus-visible:outline-3 has-focus-visible:outline-offset-3">
        <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true">
          <g stroke="currentColor" strokeWidth="2.4">
            <rect x="7" y="2" width="20" height="30" rx="4" />
            <path d="M17 11v12M11 17h12" />
          </g>
        </svg>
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
          <img key={url} src={url} alt="" className="h-40 rounded-lg border-2 border-ink" />
        ))}
      </div>
    </div>
  );
}

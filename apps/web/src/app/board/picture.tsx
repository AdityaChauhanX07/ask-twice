/**
 * A photo of the board, there until the real one has loaded, and for good in a browser without
 * WebGL. Goes inside the element that has `<Board />`, which must have the class `group`.
 */
export function BoardPicture({ className = '' }: { className?: string }) {
  return (
    // biome-ignore lint/performance/noImgElement: already the right size and format
    <img
      src="/pictures/board.webp"
      alt=""
      width={1697}
      height={855}
      className={`transition-opacity duration-700 group-has-data-ready:opacity-0 ${className}`}
    />
  );
}

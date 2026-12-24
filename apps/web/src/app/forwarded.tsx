import type { originalMessage } from '@/server/message';

type Props = {
  parent: string;
  message: Awaited<ReturnType<typeof originalMessage>>;
  /** Where `/screenshot/<position>` is served for this viewer. */
  path: string;
};

export function Forwarded({ parent, message, path }: Props) {
  const { text, screenshots, otherFiles, deleted } = message;
  return (
    <figure className="mt-6 rounded-lg border border-line p-4">
      <figcaption className="text-base text-muted">What {parent} forwarded</figcaption>
      {text && <p className="mt-2 whitespace-pre-wrap break-words">{text}</p>}
      {screenshots.map((position) => (
        <a
          key={position}
          href={`${path}/screenshot/${position}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 block max-w-sm"
        >
          {/* biome-ignore lint/performance/noImgElement: private, so it must not be cached */}
          <img
            src={`${path}/screenshot/${position}`}
            alt="The screenshot they forwarded. Opens full size."
            className="w-full rounded border border-line"
          />
        </a>
      ))}
      {deleted && <p className="mt-2">We deleted it after 7 days, as we do with every message.</p>}
      {otherFiles > 0 && (
        <p className="mt-3 text-base text-muted">
          {otherFiles === 1 ? 'There’s a file' : `There are ${otherFiles} files`} we can’t show
          here. Ask {parent} what’s in {otherFiles === 1 ? 'it' : 'them'}.
        </p>
      )}
    </figure>
  );
}

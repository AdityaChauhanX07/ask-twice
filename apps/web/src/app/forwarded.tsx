import type { originalMessage } from '@/server/message';
import { Day } from './time';

type Props = {
  parent: string;
  message: Awaited<ReturnType<typeof originalMessage>>;
  /** Where `/screenshot/<position>` is served for this viewer. */
  path: string;
};

/** What a parent sent us, for the people who have to judge it. */
export function Forwarded({ parent, message, path }: Props) {
  const { text, screenshots, otherFiles, deletedAt } = message;
  return (
    <>
      {text && <p className="whitespace-pre-wrap font-medium text-lg wrap-anywhere">{text}</p>}
      {screenshots.map((position) => (
        <a
          key={position}
          href={`${path}/screenshot/${position}`}
          target="_blank"
          rel="noreferrer"
          className="mt-3 block max-w-64"
        >
          {/* biome-ignore lint/performance/noImgElement: private, so it must not be cached */}
          <img
            src={`${path}/screenshot/${position}`}
            alt="The screenshot they sent us. Opens full size."
            className="w-full rounded-lg border-2 border-ink"
          />
        </a>
      ))}
      {deletedAt && (
        <p>
          We deleted the message on <Day at={deletedAt} />, after 7 days. Only what we read from it
          is left.
        </p>
      )}
      {otherFiles > 0 && (
        <p className="mt-3">
          {otherFiles === 1 ? 'There’s a file' : `There are ${otherFiles} files`} we can’t show
          here. Ask {parent} what’s in {otherFiles === 1 ? 'it' : 'them'}.
        </p>
      )}
    </>
  );
}

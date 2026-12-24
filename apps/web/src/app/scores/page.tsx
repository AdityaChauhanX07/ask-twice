import type { Metadata } from 'next';
import { button } from '../button';
import { WidePage } from '../ui';

export const metadata: Metadata = {
  title: 'Our scores · Ask Twice',
  description: 'How often Ask Twice gets it right, and where it doesn’t.',
};

const report = 'https://github.com/AdityaChauhanX07/syntax_hacks/blob/main/docs/eval-report.md';

// From docs/eval-report.md, which has the rest.
const unseen = 63;
const models = [
  { name: 'Ours, the one that’s live', right: 58, isOurs: true },
  { name: 'Qwen3.5 4B with our whole rulebook', right: 41 },
  { name: 'Qwen3.5 4B, before training', right: 31 },
  { name: 'Gemma 3 4B, before training', right: 32 },
];

const results = [
  { measure: 'Right decision', unseen: 92, real: 95, tricks: 100 },
  { measure: 'Details read correctly', unseen: 95, real: 86, tricks: 94 },
  { measure: 'Requests called harmless', unseen: 0, real: 0, tricks: 0 },
  { measure: 'Harmless messages that still bother a guardian', unseen: 18, real: 83, tricks: 92 },
];

export default function ScoresPage() {
  return (
    <WidePage
      title="Right 58 times out of 63."
      intro={
        <p>
          We tested our model on 63 messages it had never seen, in Hindi, English and the mix most
          families write in. Each dot is one message. A red one ended up with the right person, or
          with nobody when there was nothing to ask.
        </p>
      }
    >
      <ul className="mt-10 grid gap-7">
        {models.map(({ name, right, isOurs }) => (
          <li key={name} className="grid gap-x-10 gap-y-2.5 md:grid-cols-[17rem_minmax(0,1fr)]">
            <p className="flex items-baseline justify-between gap-4 md:block">
              <span className={isOurs ? 'font-semibold' : 'text-muted'}>{name}</span>
              <b className="whitespace-nowrap font-semibold text-2xl tracking-tight md:block md:text-4xl">
                {right}
                <span className="font-normal text-base text-muted tracking-normal">
                  {' '}
                  of {unseen}
                </span>
              </b>
            </p>
            <Dots right={right} isOurs={isOurs} />
          </li>
        ))}
      </ul>

      <section className="mt-16">
        <h2 className="subtitle mb-1">All three tests, with our model</h2>
        <p className="mb-3 max-w-2xl text-base text-muted">
          The unseen messages are written like the ones it learned from. The real ones are
          screenshots of scams and business messages. The tricks try to talk to our software, or are
          honest but look like scams.
        </p>
        <table className="w-full max-w-4xl text-left text-base tabular-nums">
          <thead className="border-ink border-b-2 align-bottom">
            <tr className="*:py-2.5 *:pr-3 *:font-normal *:text-muted">
              <td />
              <th scope="col">63 unseen</th>
              <th scope="col">19 real</th>
              <th scope="col">40 tricks</th>
            </tr>
          </thead>
          <tbody>
            {results.map((row) => (
              <tr key={row.measure} className="border-line border-b *:py-3.5 *:pr-3">
                <th scope="row" className="w-2/5 font-semibold">
                  {row.measure}
                </th>
                <td>{row.unseen}%</td>
                <td>{row.real}%</td>
                <td>{row.tricks}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-16 grid gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <h2 className="title">What it gets wrong</h2>
        <div className="max-w-2xl lg:pt-1.5">
          <ul className="border-ink border-t-2 *:border-line *:border-b *:py-4">
            <li>
              On two of 13 real requests, the model alone saw nothing to worry about. Our own rules
              caught both and sent them to a guardian.
            </li>
            <li>
              It’s too careful with harmless messages from banks and shops. We chose that over
              telling a parent that nothing was asked when something was.
            </li>
            <li>
              It gets confused when the parent is greeted as an aunt, an uncle or a neighbour.
            </li>
            <li>
              We only had 19 real screenshots, 18 of them in English. All but one belong with a
              guardian, so sending everything there would also score 95%.
            </li>
            <li>
              It learned from messages that Indian families get. We tried 24 made-up ones from other
              countries, in dollars, pounds and euros, and 23 went to the right place.
            </li>
          </ul>
          <p className="mt-7">
            <a href={report} className={button.outline}>
              Read the full report
            </a>
          </p>
        </div>
      </section>
    </WidePage>
  );
}

/** One dot per message, filled in if the decision was right. */
function Dots({ right, isOurs = false }: { right: number; isOurs?: boolean }) {
  return (
    <svg
      viewBox="0 0 416 58"
      className="w-full max-w-3xl"
      role="img"
      aria-label={`${right} of ${unseen} right`}
    >
      {Array.from({ length: unseen }, (_, i) => (
        <circle
          // biome-ignore lint/suspicious/noArrayIndexKey: the dots never move
          key={i}
          cx={10 + (i % 21) * 19.8}
          cy={9.5 + Math.floor(i / 21) * 19.5}
          r="6.6"
          strokeWidth="1.6"
          className={
            i >= right
              ? 'fill-none stroke-line'
              : isOurs
                ? 'fill-cord stroke-cord'
                : 'fill-muted stroke-muted'
          }
        />
      ))}
    </svg>
  );
}

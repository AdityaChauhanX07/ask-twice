import type { historyOf } from '@/server/cases';
import { Time } from './ui';

type Entries = Awaited<ReturnType<typeof historyOf>>['entries'];

export function Timeline({ entries }: { entries: Entries }) {
  return (
    <ol className="mt-3 border-line border-l-2 pl-4">
      {entries.map(({ id, at, text }) => (
        <li key={id} className="pb-4">
          <Time at={at} />
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}

import type { historyOf } from '@/server/cases';
import { Clock } from './time';

type Entries = Awaited<ReturnType<typeof historyOf>>['entries'];

export function Timeline({ entries }: { entries: Entries }) {
  return (
    <ol className="space-y-1.5">
      {entries.map(({ id, at, text }) => (
        <li key={id} className="grid grid-cols-[5.25rem_minmax(0,1fr)]">
          <Clock at={at} />
          <p>{text}</p>
        </li>
      ))}
    </ol>
  );
}

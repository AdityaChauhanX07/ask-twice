'use client';

import type { Locale } from '@ask-twice/core';
import { useSyncExternalStore } from 'react';

type Props = { at: Date; locale?: Locale };

const never = () => () => {};

/**
 * Only the browser knows which time zone the reader is in. Until it has taken over, the time is there
 * but invisible, so that nothing moves.
 */
function Local({ at, locale = 'en', ...options }: Props & Intl.DateTimeFormatOptions) {
  const isInBrowser = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const zone = isInBrowser ? undefined : 'UTC';
  const written = new Intl.DateTimeFormat(`${locale}-IN`, { timeZone: zone, ...options }).format(
    at,
  );
  return (
    <time dateTime={at.toISOString()} className={`tabular-nums ${isInBrowser ? '' : 'invisible'}`}>
      {written.replace(',', '')}
    </time>
  );
}

export const Clock = (props: Props) => <Local {...props} hour="numeric" minute="2-digit" />;

export const Day = ({ short, ...props }: Props & { short?: boolean }) =>
  short ? (
    <Local {...props} weekday="short" day="numeric" month="short" />
  ) : (
    <Local {...props} day="numeric" month="long" />
  );

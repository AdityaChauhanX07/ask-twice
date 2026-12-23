'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Keeps a page about something that is still going on up to date. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 4000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

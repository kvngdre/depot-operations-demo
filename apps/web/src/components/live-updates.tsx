'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Change, concerns, retryDelay, SIGNED_OUT } from '@/lib/live';

/**
 * Loads the page's data again when the API says that something changed. Anything typed into a form
 * stays. Without a connection the app still works, but needs reloading by hand.
 */
export function LiveUpdates() {
  const { state, change } = useConnection();
  useRefresh(change);

  const live = state !== 'lost';
  return (
    <span
      // Kept in place while connecting, so that the header does not move.
      className={`flex items-center gap-2 text-sm text-slate-700 ${state === 'connecting' ? 'invisible' : ''}`}
      title={live ? 'This page updates by itself' : 'Changes may be missing until this reconnects'}
    >
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${live ? 'bg-emerald-600' : 'bg-amber-500'}`}
      />
      {live ? 'Live' : 'Reconnecting'}
    </span>
  );
}

type Listener = (change: Change) => void;

function useConnection() {
  const router = useRouter();
  const [state, setState] = useState<'connecting' | 'live' | 'lost'>('connecting');
  const listener = useRef<Listener>(undefined);

  useEffect(() => {
    let socket: WebSocket;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let stopped = false;

    const connect = () => {
      clearTimeout(retry);
      retry = undefined;
      socket = new WebSocket(new URL('/live', window.location.href.replace(/^http/, 'ws')));
      socket.onopen = () => {
        failures = 0;
        setState('live');
        // Something may have changed between loading the page and getting here.
        listener.current?.('everything');
      };
      socket.onmessage = ({ data }: MessageEvent<string>) => {
        listener.current?.((JSON.parse(data) as { changed: Change }).changed);
      };
      socket.onclose = ({ code }) => {
        if (stopped) return;
        setState('lost');
        // Asking for the page again leads to the sign-in page.
        if (code === SIGNED_OUT) router.refresh();
        retry = setTimeout(connect, retryDelay(failures++));
      };
    };
    const connectNow = () => {
      if (retry && !document.hidden) connect();
    };

    connect();
    window.addEventListener('online', connectNow);
    document.addEventListener('visibilitychange', connectNow);
    return () => {
      stopped = true;
      clearTimeout(retry);
      window.removeEventListener('online', connectNow);
      document.removeEventListener('visibilitychange', connectNow);
      socket.close();
    };
  }, [router]);

  const change = useCallback((next: Listener) => {
    listener.current = next;
  }, []);
  return { state, change };
}

function useRefresh(onChange: (listener: Listener) => void) {
  const router = useRouter();
  const path = usePathname();
  const waiting = useRef(new Set<Change>());
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Runs again when the path changes, because a change that one page ignored may matter to the next.
  useEffect(() => {
    const refreshSoon = () => {
      const due = [...waiting.current].some((change) => concerns(path, change));
      // A hidden page waits until someone looks at it.
      if (!due || timer.current || document.hidden) return;
      // The pause joins changes that come together, and spreads out the pages that heard them.
      timer.current = setTimeout(
        () => {
          timer.current = undefined;
          waiting.current.clear();
          router.refresh();
        },
        400 + Math.random() * 600,
      );
    };
    onChange((change) => {
      waiting.current.add(change);
      refreshSoon();
    });
    refreshSoon();
    document.addEventListener('visibilitychange', refreshSoon);
    return () => {
      document.removeEventListener('visibilitychange', refreshSoon);
      clearTimeout(timer.current);
      timer.current = undefined;
    };
  }, [onChange, path, router]);
}

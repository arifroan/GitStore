import { useCallback, useEffect, useRef, useState } from 'react';

export interface NetworkToastState {
  id: number;
  kind: 'offline' | 'online';
  title: string;
  message: string;
}

const OFFLINE_TOAST_DURATION_MS = 4500;
const ONLINE_TOAST_DURATION_MS = 3200;

function readBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine;
}

export function useNetworkStatus() {
  const [isOnline, setIsOnline] = useState<boolean>(readBrowserOnline);
  const [networkToast, setNetworkToast] = useState<NetworkToastState | null>(null);
  const timerRef = useRef<number | null>(null);
  const toastCounterRef = useRef(0);

  const clearToastTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const showToast = useCallback(
    (kind: 'offline' | 'online', title: string, message: string, durationMs: number) => {
      clearToastTimer();
      toastCounterRef.current += 1;
      const nextId = toastCounterRef.current;
      setNetworkToast({ id: nextId, kind, title, message });

      if (typeof window !== 'undefined') {
        timerRef.current = window.setTimeout(() => {
          setNetworkToast((current) => (current && current.id === nextId ? null : current));
          timerRef.current = null;
        }, durationMs);
      }
    },
    [clearToastTimer]
  );

  const dismissNetworkToast = useCallback(() => {
    clearToastTimer();
    setNetworkToast(null);
  }, [clearToastTimer]);

  const notifyOfflineBlocked = useCallback(
    (message = 'Live search and repository navigation are unavailable while offline.') => {
      showToast('offline', 'Working offline', message, OFFLINE_TOAST_DURATION_MS);
    },
    [showToast]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOffline = () => {
      setIsOnline(false);
      showToast(
        'offline',
        'Working offline',
        'No internet connection detected. Search and navigation are paused.',
        OFFLINE_TOAST_DURATION_MS
      );
    };

    const handleOnline = () => {
      setIsOnline(true);
      showToast(
        'online',
        'Back online',
        'Connection restored. Live search and repository navigation are ready.',
        ONLINE_TOAST_DURATION_MS
      );
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      clearToastTimer();
    };
  }, [showToast, clearToastTimer]);

  const checkIsOffline = useCallback((): boolean => {
    return !isOnline || !readBrowserOnline();
  }, [isOnline]);

  return {
    isOnline,
    isOffline: !isOnline,
    checkIsOffline,
    networkToast,
    notifyOfflineBlocked,
    dismissNetworkToast,
  };
}

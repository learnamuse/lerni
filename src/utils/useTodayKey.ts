import { useEffect, useState } from 'react';
import { getTodayKey } from './dateUtils';

/**
 * Returns the local YYYY-MM-DD key for "today" and refreshes it right after
 * local midnight as well as when the tab regains focus or becomes visible.
 */
export function useTodayKey(): string {
  const [todayKey, setTodayKey] = useState<string>(() => getTodayKey());

  useEffect(() => {
    let timeoutId: number | undefined;

    const syncToday = () => {
      const next = getTodayKey();
      setTodayKey((prev) => (prev === next ? prev : next));
    };

    const scheduleNextMidnight = () => {
      const now = new Date();
      const nextMidnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
        0,
        0,
        0,
        0
      );
      const delay = Math.max(100, nextMidnight.getTime() - now.getTime() + 100);
      timeoutId = window.setTimeout(() => {
        syncToday();
        scheduleNextMidnight();
      }, delay);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncToday();
      }
    };

    const handleFocus = () => {
      syncToday();
    };

    scheduleNextMidnight();
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);

    return () => {
      if (timeoutId !== undefined) {
        window.clearTimeout(timeoutId);
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
    };
  }, []);

  return todayKey;
}

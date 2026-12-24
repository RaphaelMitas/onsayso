import { useSyncExternalStore } from 'react';

const WIDE = '(width >= 48rem)';

function onChange(notify: () => void) {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}

export function useIsWide() {
  return useSyncExternalStore(
    onChange,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}
